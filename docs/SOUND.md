# Sound

Updated December 22, 2026. Sound effects are generated in code. The music is five original tracks, also synthesized for this game, shipped as MP3 files in `public/music`.

## 3D sound

A sound played with `at` (`AudioManager.playSound(id, { at, moving })`) gets a place in the mine. Without `at` it plays flat, as cockpit and interface sounds do.

- **Direction:** the browser's own headphone panning (HRTF), which tells left from right, and also behind, above and below. *Settings → Sound → 3D sound for: Speakers* uses plain left/right panning instead. A VR headset always uses the headphone kind, and there it follows the head too. This is ordinary stereo output, not Dolby Atmos.
- **Distance:** full level within 5 units, then half for each doubling; nothing beyond 70.
- **Rock:** a sound with a wall in between is duller and quieter, checked about eight times a second.
- **Limit:** 20 placed sounds at once, 12 in the VR low-power profile. The quietest gives way.

| Placed | Flat |
| --- | --- |
| Robot shots, attack warnings, explosions, bombs, engines of the nearest four robots (34 units), doors, other pilots' shots and losses | Your weapons, hits you land, damage, pickups, radio, alarms, engine hum, music |

`SoundField.js` places sounds, `MineSoundscape.js` watches the game each frame, `MineSounds.js` makes the new sounds. They only read the game, so leaderboard replays are unaffected, and a fault turns off robot engines, doors and direction updates rather than stopping a mission.

## Music

| Track | Plays | Loop |
| --- | --- | --- |
| `menu` | Title screen, after the first click or key (browsers block sound before that) | 1:31 |
| `exploring`, `deeper` | In flight, alternating by campaign order | 2:40, 2:30 |
| `combat` | A robot within 24 units in plain sight, a hostile shot within 40, or damage taken; until 9 s after the last of these | 2:19 |
| `escape` | A boss within 48 units in plain sight, and the reactor countdown | 2:12 |

- `Soundtrack.js` picks the track each frame and fades between them. Exploring music resumes where it was left; combat and escape start past their quiet openings.
- A track is fetched when first needed (1.3 to 2.3 MB each, 9.5 MB in all). Until it is ready the one before plays on. If none can be loaded, the old generated loop plays.
- Music is decoded at 32 kHz to save memory (24 to 41 MB a track), and tracks the current part of the game does not use are dropped.
- **Replacing a track:** each file is a quarter second of the loop's end, one whole loop, then half a second of its start. The loop points are inside the file, so MP3 padding is never heard. Set its length in `TRACKS`.
- The title track plays on through the menus and fades into the mission's track.
- Pausing, results and failure screens have no music.

## Measured (December 22, 2026, desktop browser)

- All five tracks sit within 1 dB of each other in the game, about 8 dB above the engine hum. The jump at each loop join is smaller than those inside the track.

- A shot 5 units to one side is 4.6 dB louder in that ear; at 20 units it is 12 dB quieter than at 5.
- Mixing 20 headphone-placed sounds takes about 3% of one processor core, plus about 0.1 ms of script a frame. Not measured on a Quest.
