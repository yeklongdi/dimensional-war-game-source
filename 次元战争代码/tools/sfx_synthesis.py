"""游戏短音的离线合成与 PCM 写出。采样率与试听母带一致。"""

import wave

import numpy as np


RATE = 44100


def timebase(seconds):
    return np.arange(round(seconds * RATE)) / RATE


def envelope(t, rise, decay):
    return -np.expm1(-t / rise) * np.exp(-t / decay)


def noise(rng, t, low, high):
    frequency = np.fft.rfftfreq(len(t), 1 / RATE)
    weight = frequency**3 / (frequency**3 + low**3)
    weight /= 1 + (frequency / high)**4
    samples = np.fft.irfft(np.fft.rfft(rng.normal(size=len(t))) * weight, n=len(t))
    return samples / np.sqrt(np.mean(samples**2))


def modes(t, partials, rise=.0008):
    sound = np.zeros_like(t)
    for hz, level, decay in partials:
        sound += level * np.sin(2 * np.pi * hz * t) * envelope(t, rise, decay)
    return sound


def stereo(mono, pan=0):
    return np.column_stack((mono * (1 - max(0, pan)), mono * (1 + min(0, pan))))


def tail(sound, seconds):
    length = min(len(sound), round(seconds * RATE))
    ramp = np.cos(np.linspace(0, np.pi / 2, length))**2
    sound[-length:] *= ramp if sound.ndim == 1 else ramp[:, None]
    return sound


def level(sound, peak):
    return sound * (peak / np.max(np.abs(sound)))


def place(track, sound, when, gain=1):
    start = round(when * RATE)
    length = min(len(sound), len(track) - start)
    if length > 0:
        track[start:start + length] += gain * sound[:length]


def mix(seconds, *layers):
    track = np.zeros((round(seconds * RATE), 2))
    for at, sound, gain in layers:
        place(track, sound, at, gain)
    return track


def write_wav(path, sound):
    if not np.isfinite(sound).all() or not 0 < np.max(np.abs(sound)) < 1:
        raise ValueError(f"音效电平异常 {path.name}")
    with wave.open(str(path), "wb") as output:
        output.setparams((2, 2, RATE, 0, "NONE", "not compressed"))
        output.writeframes(np.rint(sound * 32767).astype("<i2").tobytes())


def warehouse_metal(rng):
    t = timebase(.82)
    sound = .16 * noise(rng, t, 1300, 8800) * envelope(t, .00035, .009)
    sound += .055 * noise(rng, t, 290, 2300) * envelope(t, .00028, .019)
    sound += modes(t, [
        (412, .138, .086), (695, .119, .135), (1129, .118, .139),
        (1691, .178, .176), (2137, .091, .121), (2974, .099, .094),
        (3817, .067, .051), (5361, .045, .037), (6710, .024, .020),
    ])
    rebound = .048 * noise(rng, t, 860, 4900) * envelope(t, .00045, .018)
    place(sound, rebound, .014)
    tail(sound, .085)
    result = stereo(sound, -.08)
    for at, gain, pan in [(.026, .11, .34), (.049, .10, -.28), (.093, .055, .18), (.124, .038, -.14)]:
        place(result, stereo(sound, pan), at, gain)
    return level(result, .54)


def day_advance(rng):
    t = timebase(.44)
    rustle = .046 * noise(rng, t, 520, 4400) * envelope(t, .003, .017)
    wood = modes(t, [(372, .073, .056), (558, .093, .072), (934, .039, .033)], .0025)
    hollow = .031 * noise(rng, t, 200, 1400) * envelope(t, .0023, .014)
    high = modes(t, [(496, .069, .072), (744, .061, .082), (1241, .024, .029)], .003)
    result = mix(.44, (0, stereo(rustle + wood + hollow, -.07), 1), (.061, stereo(high, .09), 1))
    # 点选与时段完成之间的间距来自 B 版试听；短音随场景统一释放。
    return mix(.82, (.38, level(tail(result, .048), .24), 1))


def sword_swing(rng):
    t = timebase(.245)
    body = .23 * noise(rng, t, 260, 2350) * np.exp(-.5 * ((t - .111) / .041)**2)
    air = .17 * noise(rng, t, 1440, 8500) * np.exp(-.5 * ((t - .127) / .035)**2)
    low = .039 * np.sin(2 * np.pi * (435 * t - 660 * t**2)) * np.exp(-.5 * ((t - .13) / .042)**2)
    sound = body + air + low
    onset = round(.014 * RATE)
    sound[:onset] *= np.linspace(0, 1, onset)
    return level(stereo(tail(sound, .039), -.09), .40)


def sword_impact(rng):
    t = timebase(.40)
    phase = 2 * np.pi * (68 * t + 7.5 * (1 - np.exp(-t / .062)))
    body = .29 * np.sin(phase) * envelope(t, .00065, .041)
    contact = .20 * noise(rng, t, 600, 7000) * envelope(t, .00048, .010)
    grit = .066 * noise(rng, t, 160, 1800) * envelope(t, .0018, .033)
    ring = modes(t, [(418, .094, .058), (1086, .089, .062), (1971, .058, .046), (2896, .051, .030)], .0013)
    return level(stereo(tail(body + contact + grit + ring, .051), .09), .60)
