# Sound

Updated December 22, 2026. All sounds are generated in code; no recordings ship with the game.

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

## Measured (December 22, 2026, desktop browser)

- A shot 5 units to one side is 4.6 dB louder in that ear; at 20 units it is 12 dB quieter than at 5.
- Mixing 20 headphone-placed sounds takes about 3% of one processor core, plus about 0.1 ms of script a frame. Not measured on a Quest.
