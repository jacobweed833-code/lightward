#!/usr/bin/env python3
# Marks which soundtrack files are present in /audio/ so the MusicManager only ever requests files that exist.
# Run after dropping Suno downloads into /audio/:   python3 tools/audio-manifest.py
import json, os
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'audio')
NAMES = ['title-theme.mp3', 'workshop-loop-1.mp3', 'workshop-loop-2.mp3', 'final-year-rush.mp3', 'victory-fanfare.mp3']
m = {n: os.path.isfile(os.path.join(ROOT, n)) for n in NAMES}
with open(os.path.join(ROOT, 'manifest.json'), 'w') as f: json.dump(m, f, indent=2); f.write('\n')
for n, ok in m.items(): print(('found   ' if ok else 'missing ') + n)
