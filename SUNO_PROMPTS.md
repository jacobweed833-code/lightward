# The Claus Contingency · Suno soundtrack prompts

Five instrumental tracks. Generate each in Suno, download the take you like as MP3, rename it to the exact
filename below and drop it into `/audio/`. Then mark it present (either edit `audio/manifest.json` and set its
entry to `true`, or run `python3 tools/audio-manifest.py`, which checks the folder and does it for you).
Until a file is marked present the game simply plays silence for that mood: it never requests a missing file,
so there are no errors.

| Filename | Plays during | Behaviour in game |
|---|---|---|
| `title-theme.mp3` | Title screen, setup | Loops |
| `workshop-loop-1.mp3` | The main game (nights 1 to 5) | Alternates with loop 2, crossfading |
| `workshop-loop-2.mp3` | The main game (nights 1 to 5) | Alternates with loop 1, crossfading |
| `final-year-rush.mp3` | Christmas Eve (night 6) | Loops |
| `victory-fanfare.mp3` | Christmas Morning scoring reveal | Plays once, then fades |

Moods crossfade over 2.5 seconds, and the music dips briefly under big moments (a Bow, the dice, the finale).

## How to use these in Suno

- Use **Custom** mode. Paste the **Style** block into *Style of Music*, paste the **Lyrics** block (which is only
  structure tags and `[Instrumental]`) into *Lyrics*, and switch **Instrumental** on.
- Keep the title as the filename (without `.mp3`) so the takes are easy to find later.
- If a take drifts into vocals or modern pop, regenerate; adding "no vocals, no modern drums" to the end of the
  Style box helps.
- **Loop-friendly tips** (title, workshop and rush): pick a take that ends on the tonic chord at the same tempo
  and density it started with, without a big ritardando or a cold stop. Trim any silence at the start and the end
  before saving (Suno's editor or any audio editor). The game crossfades the last 2.5 seconds into the next play,
  so a tail that stays steady is better than a dramatic ending. If a take fades out, that's fine too.
- Aim for 2 to 3 minutes per loop; the fanfare should be 20 to 40 seconds.

---

## 1. `title-theme.mp3` · Menu / Setup

**Style**
```
1950s holiday jazz, cozy and mischievous, spy-caper mood, brushed snare, walking upright bass, celesta melody,
muted trumpet, vibraphone, sleigh bells, finger snaps, light big-band horns, vintage mono warmth, 112 bpm,
swing feel, instrumental, loopable, no vocals, no modern drums
```

**Lyrics**
```
[Instrumental]
[Intro: sleigh bells and walking bass, snaps on 2 and 4]
[Theme A: celesta and muted trumpet, sneaky and playful]
[Theme B: horns answer, vibraphone shimmer]
[Theme A returns, a little brighter]
[Outro: back to bass and sleigh bells, hold the groove, no ritardando]
```

**Notes:** this is the "Santa's missing, Christmas is still on" theme: curious, sly and warm, not frantic. It
loops under the title and setup screens, so keep the ending in tempo.

---

## 2. `workshop-loop-1.mp3` · Main gameplay rotation A

**Style**
```
1960s cozy Christmas lounge jazz, gentle heist groove, brushed drums, upright bass, Hammond organ pads, glockenspiel,
celesta, soft clarinet melody, vibraphone, occasional sleigh bells, vintage tape warmth, 96 bpm, relaxed swing,
background music for concentration, instrumental, loopable, no vocals, no modern drums
```

**Lyrics**
```
[Instrumental]
[Intro: brushes and bass, organ pad]
[Verse: clarinet melody over glockenspiel, unhurried]
[Bridge: vibraphone takes the tune, light sleigh bells]
[Verse: clarinet returns with celesta counter-line]
[Outro: steady groove, same tempo, end on the tonic]
```

**Notes:** this plays for most of the game, under thinking time. Keep it low-key, with no big hits or
breakdowns, and the melody in a gentle mid range so the sound effects sit on top.

---

## 3. `workshop-loop-2.mp3` · Main gameplay rotation B

**Style**
```
late-1950s holiday cocktail jazz, sly and twinkly, caper mood, brushed snare, walking bass, piano comping,
muted trumpet lead, flute, celesta sparkles, toy piano accents, sleigh bells, vintage mono, 100 bpm, swing,
background music, instrumental, loopable, no vocals, no modern drums
```

**Lyrics**
```
[Instrumental]
[Intro: piano comping and walking bass]
[Theme: muted trumpet, sneaky and charming]
[Interlude: flute and celesta, toy piano accents]
[Theme: trumpet returns, horns lightly underneath]
[Outro: piano and bass carry the groove out in tempo]
```

**Notes:** a sibling to loop 1 in the same key family (try generating both in F major, or add "in F major" to
both Style boxes) so the crossfade between them feels seamless.

---

## 4. `final-year-rush.mp3` · Christmas Eve tension (night 6)

**Style**
```
1960s spy-caper Christmas jazz, urgent but playful, ticking clock feel, driving upright bass ostinato, tight snare
with brushes switching to sticks, staccato big-band brass stabs, surf-twang guitar accents, sleigh bells
doubled-time, celesta and glockenspiel countermelody, vintage warmth, 132 bpm, instrumental, loopable,
no vocals, no modern drums
```

**Lyrics**
```
[Instrumental]
[Intro: bass ostinato and ticking hi-hat, sleigh bells in double time]
[Build: brass stabs, guitar twang, rising tension]
[Chase: full band, glockenspiel countermelody, playful not scary]
[Break: four bars of bass and bells only]
[Chase returns, then hold the ostinato to the end in tempo]
```

**Notes:** the last night, with everything to play for. It should feel like the clock is running down on
Christmas while still staying cozy. Avoid a big finish; the game will move on to the fanfare.

---

## 5. `victory-fanfare.mp3` · End-of-game scoring reveal

**Style**
```
triumphant 1950s Christmas big-band fanfare, brass flourish, timpani roll, sleigh bells, celesta and glockenspiel
sparkle, warm swing horns, joyful and cozy, short, 120 bpm, instrumental, no vocals, no modern drums
```

**Lyrics**
```
[Instrumental]
[Intro: timpani roll and sleigh bells]
[Fanfare: brass flourish up the major chord]
[Celebration: swing horns, celesta sparkle]
[Ending: big final chord with bells ringing out]
```

**Notes:** this plays once over Christmas Morning (the piles count up, the bigger one is halved and the winner
is crowned), about 5 to 8 seconds of reveal followed by the final table. A clear ending is right here: it does
not loop. Aim for 20 to 40 seconds.

---

## Optional: recorded sound effects

Every sound effect is synthesised in the browser, so none are needed. To replace one with a recording, drop it in
`/audio/sfx/` and add one line to `SOUND_FILES` at the top of `sfx.js`, for example
`ribbon: 'audio/sfx/ribbon.mp3'`. The keys are listed at the top of that file.
