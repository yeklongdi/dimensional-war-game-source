"""在独立 Chrome 中检查正式入口的实际播放与部署的 PCM。传 --dev-url 可加测三档战斗演出。"""

import argparse
import hashlib
import json
import re
from pathlib import Path
from runpy import run_path
from urllib.parse import urljoin

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
DEPLOY = run_path(str(ROOT / "tools/check-chess-release.py"))["snapshot_for_deploy"]
TRACE = """
window.sounds = []; window.voices = new Set();
const play = HTMLMediaElement.prototype.play;
function log(sound, event) {
  const file = (sound.getAttribute('src') || '').split('/').pop();
  window.sounds.push({id: file.replace(/\\.[^.]+$/, ''), event, at: performance.now(), rate: sound.playbackRate});
}
HTMLMediaElement.prototype.play = function() {
  if (!voices.has(this)) {
    voices.add(this);
    for (const event of ['playing', 'ended', 'error', 'pause']) this.addEventListener(event, () => log(this, event));
  }
  log(this, 'request');
  return play.call(this);
};
"""


def story_ids(data):
    if isinstance(data, dict):
        if data.get("kind") == "sfx":
            yield data["name"]
        for value in data.values():
            yield from story_ids(value)
    elif isinstance(data, list):
        for value in data:
            yield from story_ids(value)


def check_library(page, url):
    library = ROOT / "src/game/story/library.ts"
    scripts = re.findall(r"import \w+ from '([^']+\.json)'", library.read_text("utf-8"))
    used = [cue for path in scripts for cue in story_ids(json.loads((library.parent / path).read_text("utf-8")))]
    bindings = json.loads((ROOT / "src/content/sfx-map.json").read_text("utf-8"))
    assert used and set(used) <= bindings.keys(), set(used) - bindings.keys()
    result = page.evaluate("""async urls => {
      const context = new OfflineAudioContext(2, 1, 44100), results = [];
      for (const [id, url] of Object.entries(urls)) {
        const response = await fetch(url);
        if (!response.ok) throw new Error(id + ' HTTP ' + response.status);
        const bytes = await response.arrayBuffer(), hash = await crypto.subtle.digest('SHA-256', bytes);
        const buffer = await context.decodeAudioData(bytes);
        let peak = 0;
        for (const value of buffer.getChannelData(0)) peak = Math.max(peak, Math.abs(value));
        results.push({id, peak, seconds: buffer.duration, hash: Array.from(new Uint8Array(hash), x => x.toString(16).padStart(2,'0')).join('')});
      }
      return results;
    }""", {key: urljoin(url, path.lstrip("/")) for key, path in bindings.items()})
    for item in result:
        local = ROOT / "public" / bindings[item["id"]].lstrip("/")
        assert item["hash"] == hashlib.sha256(local.read_bytes()).hexdigest(), item
        assert .002 < item["peak"] <= 1 and item["seconds"] > .02, item
    print(f"{len(scripts)} 份剧情 / {len(used)} 处指令 / {len(set(used))} 种剧情音；{len(result)} 个绑定均已解码，SHA-256 与仓库相同", flush=True)


def click(page, name):
    page.get_by_test_id(name).click()


def wait_sound(page, name, event="playing"):
    page.wait_for_function("([id,e]) => sounds.some(x => x.id === id && x.event === e)", arg=[name, event])


def count(page, name, event="playing"):
    return page.evaluate("([id,e]) => sounds.filter(x => x.id === id && x.event === e).length", [name, event])


def load_save(page, data):
    slot = {"revision": 1, "data": {"version": 2, "savedAt": 1792800000000, **data}}
    vault = {"version": 5, "contentVersion": "post_prologue_demo_v1", "activeRunId": "audio-isolated",
             "revision": 1, "auto": slot, "manual": [None] * 6}
    page.evaluate("""vault => {
      localStorage.setItem('dw.save.v5', JSON.stringify(vault));
      localStorage.setItem('dw.settings.v1', JSON.stringify({version:1,bgm:65,sfx:100,textMs:10}));
    }""", vault)
    page.reload()
    for name in ("load-game", "slot-0", "system-confirm"):
        click(page, name)


def level(scene):
    return {"completedLevelIds": ["prologue_01"], "flags": {},
            "checkpoint": {"kind": "level", "levelId": "prologue_02", "sceneId": scene}}


def advance_to_sound(page, name):
    page.wait_for_function("""id => {
      if (sounds.some(x => x.id === id && x.event === 'request')) return true;
      const stage = document.querySelector('[data-testid="story-stage"]');
      if (stage?.dataset.sceneLoading === 'false' && stage.dataset.waitKind === 'text')
        stage.dispatchEvent(new MouseEvent('click', {bubbles:true,detail:1}));
      return false;
    }""", arg=name, polling=55)
    wait_sound(page, name)


def story(page):
    click(page, "start-game")
    expect(page.get_by_test_id("story-stage")).to_have_attribute("data-scene-id", "p001")
    wait_sound(page, "ui_confirm", "ended")
    advance_to_sound(page, "sfx_door_knock")
    wait_sound(page, "sfx_door_knock", "ended")
    assert count(page, "sfx_door_knock") == 1
    load_save(page, level("p005"))
    expect(page.get_by_test_id("story-stage")).to_have_attribute("data-scene-id", "p005")
    page.wait_for_function("document.querySelector('audio').volume > .649")
    page.evaluate("""() => {
      const bgm = document.querySelector('audio'), start = performance.now(); window.volumes = [];
      const sample = () => { volumes.push([performance.now(), bgm.volume]);
        if (performance.now() - start < 15000) requestAnimationFrame(sample); };
      sample();
    }""")
    advance_to_sound(page, "sfx_metal_collision")
    wait_sound(page, "sfx_metal_collision", "ended")
    floor, recovery = page.evaluate("""() => {
      const start = sounds.find(x => x.id === 'sfx_metal_collision' && x.event === 'playing').at;
      const points = volumes.filter(([t]) => t >= start && t < start + 750);
      return [Math.min(...points.map(([,v]) => v)), points.find(([t,v]) => t > start+150 && v >= .649)?.[0] - start];
    }""")
    assert abs(floor - .65 * 10**(-3.5 / 20)) < .012 and 460 <= recovery < 650, (floor, recovery)
    assert count(page, "sfx_door_knock", "request") == 0
    print(f"P001 敲门与新游戏确认音均播完；P005 配乐 0.650 → {floor:.3f} → 0.650，{recovery:.0f} 毫秒恢复", flush=True)


def daily(page):
    save = DEPLOY(); save["postPrologue"]["phase"] = {"kind": "city"}
    load_save(page, save)
    stage = page.get_by_test_id("city-map")
    expect(stage).to_have_attribute("data-slot", "after_school")
    page.get_by_test_id("location-high_school").press("Enter")
    assert count(page, "daily_advance", "request") == 0
    click(page, "loop-event-social")
    expect(stage).to_have_attribute("data-slot", "evening")
    wait_sound(page, "ui_click", "ended"); wait_sound(page, "daily_advance", "ended")
    assert count(page, "daily_advance") == 1
    for name in ("open-system", "system-save", "slot-1"):
        click(page, name)
    # 空槽直接存，已有档的覆盖才需要确认。
    page.wait_for_function("JSON.parse(localStorage.getItem('dw.save.v5')).manual[0]?.data?.postPrologue?.slot === 'evening'")
    page.reload()
    for name in ("load-game", "slot-1", "system-confirm"):
        click(page, name)
    expect(stage).to_have_attribute("data-slot", "evening")
    assert count(page, "daily_advance", "request") == 0
    print("角色日常点击与时段音各自播完；查看地点和读回手动槽均未重播时段音", flush=True)


def lifecycle(page):
    page.reload()
    click(page, "open-settings"); wait_sound(page, "ui_click", "ended")
    slider = page.get_by_test_id("setting-sfx")
    slider.evaluate("""node => {
      for (let i = 0; i < 30; i++)
        node.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, button: 0}));
    }""")
    assert page.evaluate("voices.size") == 8
    slider.fill("0")
    assert page.evaluate("[...voices].every(sound => sound.paused)")
    mark = count(page, "ui_click", "request")
    slider.dispatch_event("pointerdown", {"button": 0})
    assert count(page, "ui_click", "request") == mark
    slider.fill("100")
    assert page.evaluate("[...voices].every(sound => sound.paused)")
    # 隔离上下文中发送页面隐藏/恢复事件；通过真实播放器的 paused 属性核对清理。
    slider.dispatch_event("pointerdown", {"button": 0})
    assert page.evaluate("[...voices].some(sound => !sound.paused)")
    page.evaluate("""() => {
      Object.defineProperty(document, 'hidden', { configurable:true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    }""")
    mark = count(page, "ui_click", "request")
    slider.dispatch_event("pointerdown", {"button": 0})
    page.evaluate("""() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); }""")
    assert count(page, "ui_click", "request") == mark and page.evaluate("[...voices].every(sound => sound.paused)")
    load_save(page, level("p005"))
    click(page, "open-system"); click(page, "system-skip")
    expect(page.get_by_test_id("battle-stage")).to_have_attribute("data-battle-id", "battle_prologue_tutorial", timeout=30000)
    assert count(page, "sfx_metal_collision", "request") == 0
    print("连续 30 次点击复用 8 路；静音、页面隐藏事件和剧情快进均未补播旧音", flush=True)


def battle(page):
    load_save(page, level("p006"))
    stage = page.get_by_test_id("battle-stage")
    if not stage.is_visible():
        click(page, "open-system"); click(page, "system-skip")
    expect(stage).to_have_attribute("data-battle-id", "battle_prologue_tutorial")
    click(page, "inspiration-decline")
    expect(stage).to_have_attribute("data-chess-busy", "false")
    click(page, "cell-5-3"); wait_sound(page, "fx_select")
    # 再从出战按钮结算正式巡逻，包含致死的三枚魔法飞弹。
    load_save(page, DEPLOY())
    for name in ("loop-deploy-solo", "action-category-spells", "ability-magic_missile", "cell-9-3", "battle-ability-use"):
        click(page, name)
    wait_sound(page, "fx_force"); wait_sound(page, "fx_down")
    assert count(page, "fx_force") == count(page, "fx_down") == 1
    click(page, "battle-continue-story"); wait_sound(page, "daily_advance")
    print("正式教学战点选有声；巡逻的三枚同拍飞弹合播一次，倒地声和胜利后时段声各一次", flush=True)


def samples(page, dev_url):
    page.goto(urljoin(dev_url, "dev-chess.html"))
    stage = page.get_by_test_id("battle-stage")
    for speed in (1, 2, 4):
        for scenario, expected in [("melee", ["fx_punch", "fx_fist_impact"]),
                                   ("area", ["fx_fail", "fx_acid"]), ("cast", ["fx_force", "fx_down"])]:
            click(page, "sample-" + scenario)
            expect(stage).to_have_attribute("data-chess-assets", "ready")
            for _ in range({1: 0, 2: 1, 4: 2}[speed]):
                click(page, "chess-speed")
            page.evaluate("sounds.length = 0")
            click(page, "sample-play")
            wait_sound(page, expected[-1]); expect(stage).to_have_attribute("data-chess-busy", "false")
            actual = page.evaluate("sounds.filter(x => x.event === 'playing').map(x => [x.id, x.rate])")
            assert actual == [[name, speed] for name in expected], (scenario, speed, actual)
            if scenario == "area":
                log = json.loads(stage.get_attribute("data-sample-snapshot"))["log"]
                assert sum(row["kind"] == "ability-save" for row in log) == sum(row["kind"] == "damage" for row in log) == 3
    print("1×、2×、4× 均核对实际播放 ID 与速度；酸液的三个目标各保留一条豁免与一条受击", flush=True)


def main(url, dev_url):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True)
        context = browser.new_context(viewport={"width": 1440, "height": 900})
        context.add_init_script(TRACE)
        page = context.new_page()
        page.set_default_timeout(20000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(url + "?seed=42")
        check_library(page, url)
        story(page); daily(page); lifecycle(page); battle(page)
        if dev_url:
            samples(page, dev_url)
        assert not errors, errors
        context.close(); browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("url", help="正式入口根路径")
    parser.add_argument("--dev-url", help="本地 Vite 开发入口")
    args = parser.parse_args()
    main(args.url.rstrip("/") + "/", (args.dev_url.rstrip("/") + "/") if args.dev_url else None)
