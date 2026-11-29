/**
 * 离线生成 4 段方案 2 专用 UI 交互短音效（44.1kHz 16-bit 单声道 PCM WAV）。
 * 零外部依赖，输出至 public/assets/audio/sfx/ui_*.wav。
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SAMPLE_RATE = 44100;
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(rootDir, 'public/assets/audio/sfx');

function encodeWav(durationSec, sampleFn) {
  const count = Math.floor(SAMPLE_RATE * durationSec);
  const dataBytes = count * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // Mono
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  for (let i = 0; i < count; i++) {
    const t = i / SAMPLE_RATE;
    const raw = sampleFn(t);
    const clamped = Math.max(-1, Math.min(1, raw));
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  return buf;
}

const specs = {
  // 清脆晶石轻点（对话推进 / 普通按钮，60ms）
  ui_click: [0.06, (t) => {
    const env = Math.exp(-t * 68) * Math.min(1, t / 0.0025);
    const f1 = 1120 - t * 2400;
    const f2 = 2240 - t * 3200;
    return (Math.sin(2 * Math.PI * f1 * t) * 0.65 + Math.sin(2 * Math.PI * f2 * t) * 0.25) * env * 0.55;
  }],
  // 暖金双音上扬和弦（确认 / 选关 / 选项，130ms）
  ui_confirm: [0.13, (t) => {
    const e1 = Math.exp(-t * 28) * Math.min(1, t / 0.003);
    const t2 = Math.max(0, t - 0.032);
    const e2 = t >= 0.032 ? Math.exp(-t2 * 24) * Math.min(1, t2 / 0.003) : 0;
    const n1 = (Math.sin(2 * Math.PI * 659.25 * t) * 0.6 + Math.sin(2 * Math.PI * 1318.5 * t) * 0.22) * e1;
    const n2 = (Math.sin(2 * Math.PI * 987.77 * t2) * 0.65 + Math.sin(2 * Math.PI * 1975.5 * t2) * 0.2) * e2;
    return (n1 + n2) * 0.45;
  }],
  // 温和低沉微降收尾（取消 / 返回 / 关闭浮窗，90ms）
  ui_cancel: [0.09, (t) => {
    const env = Math.exp(-t * 42) * Math.min(1, t / 0.003);
    const freq = 520 - t * 1900;
    return (Math.sin(2 * Math.PI * freq * t) * 0.72 + Math.sin(2 * Math.PI * freq * 1.5 * t) * 0.16) * env * 0.52;
  }],
  // 轻柔沉闷双击提示（锁定关卡 / 禁用按钮，110ms）
  ui_deny: [0.11, (t) => {
    const e1 = t < 0.045 ? Math.exp(-t * 65) * Math.min(1, t / 0.002) : 0;
    const t2 = t - 0.048;
    const e2 = t2 >= 0 ? Math.exp(-t2 * 55) * Math.min(1, t2 / 0.002) : 0;
    const w1 = Math.sin(2 * Math.PI * 235 * t) * 0.7 + Math.sin(2 * Math.PI * 352 * t) * 0.22;
    const w2 = Math.sin(2 * Math.PI * 195 * t2) * 0.75 + Math.sin(2 * Math.PI * 292 * t2) * 0.2;
    return (w1 * e1 + w2 * e2) * 0.55;
  }],
};

mkdirSync(outDir, { recursive: true });
for (const [name, [dur, fn]] of Object.entries(specs)) {
  const wav = encodeWav(dur, fn);
  const file = resolve(outDir, `${name}.wav`);
  writeFileSync(file, wav);
  console.log(`Generated ${name}.wav (${wav.length} bytes)`);
}
