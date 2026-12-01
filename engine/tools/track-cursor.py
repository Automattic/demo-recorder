"""Summarise cursor motion from an ffmpeg find_rect metadata log: how often the cursor
moves vs holds while it's travelling. Usage: python3 -I track-cursor.py track.txt"""
import sys, re
frames = []; cur = {}
for line in open(sys.argv[1]):
    m = re.match(r'frame:(\d+)\s+pts:(\d+)\s+pts_time:([\d.]+)', line)
    if m:
        if cur: frames.append(cur)
        cur = {'n': int(m.group(1)), 't': float(m.group(3))}
    m = re.match(r'lavfi\.rect\.(x|y)=([\d.]+)', line)
    if m: cur[m.group(1)] = float(m.group(2))
if cur: frames.append(cur)
steps = []
for a, b in zip(frames, frames[1:]):
    if 'x' in a and 'x' in b:
        d = ((b['x'] - a['x']) ** 2 + (b['y'] - a['y']) ** 2) ** 0.5
        steps.append(d if d < 400 else None)  # >400 px in a frame = tracker lost the cursor
# Travelling = within a run where the cursor moved in the last 4 frames and next 4 frames.
moving = [i for i, d in enumerate(steps) if d and d > 2]
travel = [i for i in range(len(steps)) if steps[i] is not None and any(j in moving for j in range(i - 4, i)) and any(j in moving for j in range(i + 1, i + 5))]
holds = [i for i in travel if steps[i] < 0.5]
print(f'frames {len(frames)}, travelling {len(travel)}, held while travelling {len(holds)} ({100 * len(holds) / max(1, len(travel)):.0f}%)')
print('steps:', ' '.join('-' if s is None else f'{s:.0f}' for s in steps[:160]))
