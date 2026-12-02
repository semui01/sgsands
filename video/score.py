"""Score for the Marina Bay Sands promo (44 s). All times come from cues.json (shot cuts, titles, firework bursts).
usage: python3 score.py cues.json out.wav
Layers: warm pad bed (chord per shot, brightness follows the light), pentatonic mallet arpeggio, 120 BPM pulse from the
sunset on, whoosh + impact at every cut, risers into the two big cuts, title bells, window-light sparkles, laser shimmer,
firework launches / booms / crackle, and a water / city ambience bed."""
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sound import (Score, bell, boom, curve, fft_filter, highpass, hz, lowpass, mallet, noise, riser, stft_filter, tick,  # noqa: E402
                   tt, whoosh, SR)

cues = json.load(open(sys.argv[1]))
dur = cues['dur']
sc = Score(dur, seed=21)
rng = np.random.default_rng(5)

# ------------------------------------------------------------------ bed: D major / B minor world
bright = curve([(0, 500), (7, 950), (13, 1250), (19, 1400), (26, 2300), (33, 1700), (39, 2700), (44, 1900)])
chords = [
    (0.0, 7.6, ['D3', 'A3', 'D4', 'E4', 'F#4']),
    (7.0, 13.6, ['B2', 'F#3', 'B3', 'D4', 'F#4']),
    (13.0, 19.6, ['G2', 'D3', 'G3', 'B3', 'D4', 'F#4']),
    (19.0, 26.6, ['A2', 'E3', 'A3', 'C#4', 'E4']),
    (26.0, 33.6, ['B2', 'F#3', 'B3', 'D4', 'F#4', 'A4']),
    (33.0, 39.6, ['G2', 'D3', 'G3', 'B3', 'D4', 'F#4']),
    (39.0, 44.6, ['D3', 'A3', 'D4', 'F#4', 'A4', 'D5']),
]
for a, b, notes in chords:
    notes = notes if a == 0 else (notes[1:] if a < 39 else notes)   # drop the bass roots (small speakers)
    sc.chord(notes, a, b, bright, gain=.062 if a < 39 else .07, att=.9 if a else .6, rel=.9, rev=.3)

# ------------------------------------------------------------------ arpeggio (D major pentatonic over each chord)
arp_sets = {
    0: ['D5', 'F#5', 'A5', 'E5'], 7: ['B4', 'D5', 'F#5', 'A5'], 13: ['G4', 'B4', 'D5', 'F#5'],
    19: ['A4', 'C#5', 'E5', 'A5'], 26: ['B4', 'D5', 'F#5', 'A5', 'B5'], 33: ['G4', 'B4', 'D5', 'F#5', 'A5'], 39: ['D5', 'F#5', 'A5', 'D6'],
}
starts = sorted(arp_sets)
def arp_for(t):
    k = max(s for s in starts if s <= t)
    return arp_sets[k]
step = .25
t = 3.0
i = 0
while t < 39.0:
    notes = arp_for(t)
    vel = np.interp(t, [3, 13, 26, 33, 39], [.025, .05, .085, .075, .06])
    if t > 13 or i % 2 == 0:
        n = notes[(i * 3 + (i // 4)) % len(notes)]
        sc.add(mallet(hz(n), .55, .15), t, vel * (1.25 if i % 4 == 0 else 1.0), pan=np.sin(i * .7) * .55, rev=.5)
        sc.add(tick(4600, .008, .0015), t, .024 * (vel / .05), pan=np.sin(i * .7) * .55)
    t += step * (2 if t < 13 else 1)
    i += 1

# ------------------------------------------------------------------ pulse (120 BPM): soft kick on the bar, ticks on off-beats
t = 19.0
while t < 39.0:
    if abs((t - 19.0) % 2.0) < 1e-6:
        sc.add(boom(.7, 150, 92, .14, .16), t, .15, rev=.12)
    if t >= 26.0 and abs(((t - 26.0) % 1.0) - .5) < 1e-6:
        sc.add(tick(6800, .01, .002), t, .028, pan=.2, rev=.2)
    t += .5

# ------------------------------------------------------------------ cuts: whoosh into the cut, impact on it
for k, c in enumerate(cues['cuts']):
    big = c in (26, 39)
    sc.add(whoosh(1.1, 260, 3600, .5, .85), c - .85, .22 if not big else .3, rev=.3)
    sc.add(boom(1.8, 92, 58, .5, .42), c, .30 if not big else .46, rev=.35)
sc.add(riser(2.4), 26 - 2.4, .3, rev=.35)
sc.add(riser(2.6), 39 - 2.6, .26, rev=.35)

# ------------------------------------------------------------------ titles
for t0, nt, g in [(1.2, 'D6', .12), (13.5, 'A5', .11), (19.7, 'F#5', .11)]:
    sc.add(bell(hz(nt), 3.0, .9, 2.0, 1.2), t0, g, pan=.2, rev=.7)
for k, nt in enumerate(['D5', 'F#5', 'A5', 'D6', 'F#6']):
    sc.add(bell(hz(nt), 3.2, .95, 2.0, 1.2), 40.15 + k * .42, .085 + .01 * k, pan=-.4 + .2 * k, rev=.75)
sc.add(bell(hz('D4'), 4.0, 1.4, 3.5, 1.4), 40.0, .1, rev=.8)

# ------------------------------------------------------------------ the city lights come on: glass sparkles
for t0 in np.arange(cues['windows'][0], cues['windows'][1], .55):
    t0 += rng.uniform(-.2, .2)
    nt = ['E6', 'A6', 'F#6', 'D6', 'B6'][rng.integers(0, 5)]
    sc.add(bell(hz(nt), 1.6, .5, 3.5, 1.0), t0, .028 * np.interp(t0, [24.5, 28, 31], [.5, 1, .8]), pan=rng.uniform(-.8, .8), rev=.7)

# ------------------------------------------------------------------ laser shimmer
sc.add(whoosh(3.2, 1800, 9500, .4, .5), cues['lasersOn'] - .3, .12, pan=-.3, rev=.5)
sc.add(whoosh(3.2, 9500, 2200, .4, .5), cues['lasersOn'] + 2.4, .09, pan=.4, rev=.5)

# ------------------------------------------------------------------ fireworks
for b in cues['bursts']:
    tb = b['t']; pan = float(np.clip(b['x'] / 340.0, -.9, .9))
    sc.add(whoosh(.9, 1000, 5600, .35, .85), tb - .9, .11, pan=pan * .6, rev=.3)
    sc.add(boom(1.5, 135, 70, .4, .6), tb, .22, pan=pan * .5, rev=.55)
    for j in range(46):
        tj = tb + .08 + rng.exponential(.55)
        if tj < tb + 2.3 and tj < dur - .2:
            sc.add(tick(rng.uniform(2800, 8200), .02, .004), tj, rng.uniform(.012, .05), pan=pan + rng.uniform(-.35, .35), rev=.35)

# ------------------------------------------------------------------ ambience
n = int(dur * SR)
water = lowpass(noise(dur), 650) * (.55 + .45 * np.sin(np.linspace(0, 40 * np.pi, n) + 1))
water = stft_filter(water, lambda tc, f: np.exp(-(np.log(f / 420) / 1.6) ** 2))
sc.add(np.vstack([water, np.roll(water, 4800)]), 0, .05 * 0.5, rev=.2)
wind = highpass(lowpass(noise(dur), 1500), 180) * np.interp(np.linspace(0, dur, n), [0, 7, 19, 26, 44], [.8, .55, .35, .25, .2])
sc.add(np.vstack([wind, np.roll(wind, 3100)]), 0, .035, rev=.3)
hum = lowpass(noise(dur), 300) * np.interp(np.linspace(0, dur, n), [0, 24, 30, 44], [0, 0, .7, 1.0])
sc.add(np.vstack([hum, np.roll(hum, 900)]), 0, .02)

sc.write(sys.argv[2])
