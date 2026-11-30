"""重新生成剧情、日程和战斗短音。运行 python -B tools/make-game-sfx.py（需要 NumPy）。"""

from pathlib import Path

import numpy as np

from sfx_synthesis import (
    RATE, day_advance, envelope, level, mix, modes, noise, place, stereo,
    sword_impact, sword_swing, tail, timebase, warehouse_metal, write_wav,
)


AUDIO = Path(__file__).resolve().parents[1] / "public/assets/audio"


def tap(rng, root, ratios, decay, band=(400, 4500), grit=.35, pan=0):
    t = timebase(decay * 6 + .03)
    partials = [(root * ratio, gain, decay / np.sqrt(ratio)) for ratio, gain in ratios]
    body = modes(t, partials) + grit * noise(rng, t, *band) * envelope(t, .0006, min(.013, decay / 3))
    return stereo(tail(body, .022), pan)


WOOD = [(1, .8), (1.57, .47), (2.91, .23), (5.02, .12)]
IRON = [(1, .42), (1.58, .65), (2.48, .52), (3.83, .31), (5.37, .15)]


def brush(rng, seconds, low, high, grains=35, pan=0):
    t = timebase(seconds)
    ripples = .46 + .54 * np.sin(2 * np.pi * grains * t + 1.3 * np.sin(34 * t))**4
    sweep = np.sin(np.pi * t / seconds)**1.6
    return stereo(noise(rng, t, low, high) * sweep * ripples, pan)


def glide(seconds, start, end, rise, decay, harmonics=(1, .29, .1), pan=0):
    t = timebase(seconds)
    phase = 2 * np.pi * (start * t + .5 * (end - start) * t**2 / seconds)
    signal = sum(gain * np.sin((i + 1) * phase) for i, gain in enumerate(harmonics))
    return stereo(tail(signal * envelope(t, rise, decay), .04), pan)


def room(sound, seconds, echoes):
    return mix(seconds, (0, sound, 1), *((at, sound[:, ::-1], gain) for at, gain in echoes))


def knocks(rng):
    return mix(.86, *((at, tap(rng, hz, WOOD, .052, (210, 2400)), gain)
                      for at, hz, gain in [(0, 178, .83), (.185, 186, 1), (.43, 171, .82)]))


def steps(rng, times, away=True):
    track = mix(times[-1] + .31)
    for index, at in enumerate(times):
        pan = (-1)**index * .22
        place(track, tap(rng, 83 + rng.uniform(-11, 11), WOOD, .036, (160, 1600), .42, pan),
              at, .83**index if away else .78 + .04 * index)
        place(track, brush(rng, .075, 630, 3000, 44, pan), at + .026, .12)
    return track


def throat(seconds, pitch, end, formants):
    t = timebase(seconds)
    hz = np.linspace(pitch, end, len(t)) * (1 + .045 * np.sin(2 * np.pi * 15 * t))
    phase = np.cumsum(hz) * 2 * np.pi / RATE
    body = np.zeros_like(t)
    for n in range(1, 26):
        centres = sum(gain * np.exp(-.5 * ((n * hz - f) / width)**2) for f, width, gain in formants)
        body += centres * np.sin(n * phase) / n**.6
    return stereo(body * np.sin(np.pi * t / seconds)**1.3)


def distant(rng):
    return room(mix(1.32, (.03, steps(rng, [0, .23, .46, .70, .93]), .4),
                    (.21, throat(.44, 149, 131, [(520, 140, 1), (1110, 250, .6)]), .54),
                    (.71, throat(.31, 176, 152, [(600, 150, 1), (1290, 270, .4)]), .33)),
                1.55, [(.087, .31), (.154, .15)])


def bell(rng, dismissal):
    strikes = [(0, 740, 1), (.22, 740, .72)] if not dismissal else [
        (0, 740, 1), (.31, 590, .91), (.65, 740, .87), (.96, 590, .83)]
    return mix(strikes[-1][0] + 1.10, *((at, tap(rng, hz, IRON, .24, grit=.04), gain)
                                         for at, hz, gain in strikes))


def resonance(rng):
    t = timebase(1.17)
    ring = modes(t, [(293.7, .53, .39), (440, .35, .55), (881, .34, .34),
                     (1322, .22, .38), (1768, .13, .52)], .028)
    return mix(1.20, (0, stereo(tail(ring, .14)), 1), (.018, brush(rng, .31, 1800, 6800), .11))


def dream_door(rng):
    track = mix(1.82)
    for at, pitch, gain in [(0, 117, .65), (.57, 109, .83), (1.14, 96, 1)]:
        place(track, glide(.15, 590, 320, .031, .075, (1, .6, .33)), at, .18 * gain)
        place(track, tap(rng, pitch, WOOD, .079, (160, 3100), .49), at + .12, gain)
        place(track, tap(rng, 600, IRON, .032, grit=.14), at + .143, .21 * gain)
    return track


def warning(seconds, low, high, pulses):
    return mix(seconds, *((at, glide(.165, low, high, .009, .16, (1, .2, .23, .09)), 1) for at in pulses))


def page(rng):
    return mix(.45, (0, brush(rng, .18, 1150, 7800, 63, -.18), .59),
               (.085, brush(rng, .27, 540, 4800, 28, .15), .83),
               (.27, tap(rng, 265, WOOD, .019, (1000, 4200), .22), .23))


def rift(rng):
    return room(mix(1.25, (0, brush(rng, .86, 80, 1600, 12), .58),
                    (.06, glide(.99, 120, 560, .23, .64, (1, .47, .22), -.24), .59),
                    (.19, glide(.91, 830, 320, .19, .65, (1, .25), .25), .30),
                    (.69, tap(rng, 230, IRON, .12), .47)), 1.48, [(.08, .17), (.17, .08)])


def render():
    (AUDIO / "story").mkdir(exist_ok=True)
    (AUDIO / "sfx").mkdir(exist_ok=True)
    rng = np.random.default_rng(291126)
    # 四个已试听的独立素材共享母带随机序列。
    metal, daily, swing, contact = warehouse_metal(rng), day_advance(rng), sword_swing(rng), sword_impact(rng)
    write_wav(AUDIO / "story/sfx_metal_collision.wav", metal)
    for name, sound in [("daily_advance", daily), ("fx_sword_swing", swing), ("fx_sword_impact", contact)]:
        write_wav(AUDIO / "sfx" / (name + ".wav"), sound)

    def story(name, peak, sound):
        write_wav(AUDIO / "story" / ("sfx_" + name + ".wav"), level(tail(sound, .022), peak))

    story("door_knock", .43, knocks(rng))
    story("distant_warehouse_noise", .20, distant(rng))
    heartbeat = mix(.65, (0, glide(.21, 93, 48, .009, .068, (1, .25)), 1),
                    (.145, glide(.17, 80, 46, .007, .054, (1, .18)), .66))
    story("low_heartbeat", .39, heartbeat)
    story("master_sword_resonance", .35, resonance(rng))
    story("fainting", .29, mix(.80, (0, brush(rng, .37, 220, 2600, 14), .56),
                              (.24, tap(rng, 67, WOOD, .089, (90, 1200), .42), 1),
                              (.31, brush(rng, .32, 370, 2200, 19), .34)))
    story("school_bell", .34, bell(rng, False))
    story("light_switch", .29, mix(.14, (0, tap(rng, 1100, WOOD, .011), 1),
                                  (.018, tap(rng, 610, WOOD, .012), .48)))
    story("clock_tick_stop", .30, mix(.78, (0, tap(rng, 1470, IRON, .014), .70),
                                     (.36, tap(rng, 1120, IRON, .017), .88),
                                     (.52, glide(.12, 900, 380, .016, .055), .38),
                                     (.61, tap(rng, 680, WOOD, .019), 1)))
    story("door_loop", .44, dream_door(rng))
    story("sword_cuts_dream", .44, mix(1.03, (0, swing, 1.2), (.16, glide(.56, 1780, 420, .004, .14), .62),
                                       (.18, resonance(rng), .46)))
    story("search_vehicle_alarm", .35, room(warning(1.29, 630, 970, [0, .27, .67, .94]),
                                            1.45, [(.09, .18)]))
    story("sword_energy_clash", .53, mix(.99, (0, contact, .85), (.016, metal, .68),
                                        (.021, glide(.71, 250, 72, .005, .19, (1, .55, .24)), .57)))
    story("barrier_impact", .49, mix(.94, (0, tap(rng, 70, WOOD, .09, grit=.52), 1),
                                    (.018, glide(.64, 270, 139, .015, .22, (1, .4, .3)), .66),
                                    (.052, glide(.77, 773, 522, .023, .29), .32)))
    story("laptop_shut_snap", .32, mix(.29, (0, brush(rng, .085, 400, 2100), .24),
                                       (.071, tap(rng, 214, WOOD, .035, (1000, 6500), .73), 1),
                                       (.085, tap(rng, 771, IRON, .020), .25)))
    story("chair_pull_sit", .32, mix(.88, (0, brush(rng, .37, 180, 2600, 38), .65),
                                     (.045, glide(.29, 450, 326, .045, .13, (1, .7, .26)), .44),
                                     (.49, tap(rng, 118, WOOD, .062, grit=.31), 1)))
    story("book_slide_table", .29, mix(.57, (0, tap(rng, 173, WOOD, .035), .48),
                                       (.025, brush(rng, .39, 200, 3100, 22), .76),
                                       (.39, tap(rng, 126, WOOD, .04), .50)))
    story("page_turn", .26, page(rng))
    story("footsteps_run_away", .38, steps(rng, [0, .175, .33, .50, .67, .85, 1.05]))
    story("game_monster_jumpscare", .33, mix(.58, (0, glide(.17, 1550, 720, .004, .07, (1, .5)), .40),
                                             (.045, throat(.39, 234, 111, [(780, 180, 1), (1440, 230, .75)]), 1)))
    story("spirit_dissolve_soft", .075, mix(1.18, (0, brush(rng, .95, 1400, 6200, 9), .28),
                                            (.09, glide(.98, 904, 1140, .16, .30, (1, .20)), .43)))
    story("pen_drop_floor", .30, mix(.71, *((at, tap(rng, hz, IRON, .027, (1200, 6600)), gain)
                                            for at, hz, gain in [(0, 700, 1), (.17, 920, .61),
                                                                 (.27, 850, .37), (.33, 780, .16)]),
                                     (.35, brush(rng, .27, 450, 2100, 18), .13)))
    story("paper_unfold", .27, mix(.88, (0, brush(rng, .22, 900, 5000, 47), .62),
                                  (.18, page(rng), .66), (.48, brush(rng, .29, 1650, 7700, 66), .89)))
    story("school_dismissal_bell", .34, bell(rng, True))
    story("spatial_rift_open", .42, rift(rng))
    story("roof_landing_light", .32, mix(.53, (0, tap(rng, 124, WOOD, .035, (230, 3300)), 1),
                                         (.048, tap(rng, 94, WOOD, .046, (140, 2600)), .85),
                                         (.08, brush(rng, .27, 620, 4000), .35)))
    story("flashlight_alert_footsteps", .36, mix(1.27, (0, tap(rng, 1120, WOOD, .014), .94),
                                                (.085, steps(rng, [0, .22, .41, .61, .80], False), .87)))
    story("cage_open_roar", .43, mix(1.36, (0, tap(rng, 307, IRON, .093), .70),
                                        (.04, brush(rng, .51, 320, 3900, 33), .63),
                                        (.28, throat(.90, 96, 53, [(390, 155, 1), (880, 240, .7)]), 1)))
    story("heavy_door_alarm_red", .43, mix(1.58, (0, brush(rng, .49, 60, 930, 13), .66),
                                          (.39, tap(rng, 73, IRON, .12, (90, 1800)), 1),
                                          (.48, warning(1.10, 588, 652, [0, .32, .64]), .48)))
    fist = mix(.32, (0, glide(.19, 124, 46, .0016, .046, (1, .22)), 1),
               (0, tap(rng, 94, WOOD, .032, (120, 2700), .59), .72))
    arrow = mix(.36, (0, tap(rng, 238, WOOD, .03, (620, 5200), .76), 1),
                (.008, glide(.26, 427, 301, .004, .052, (1, .33)), .43))
    write_wav(AUDIO / "sfx/fx_fist_impact.wav", level(fist, .51))
    write_wav(AUDIO / "sfx/fx_arrow_impact.wav", level(arrow, .45))


if __name__ == "__main__":
    render()
