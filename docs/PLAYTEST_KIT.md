# First-session playtest kit

The point: find where new players get stuck in their first 15 minutes, before adding anything else. Five sessions are enough to find the big problems.

## Who to recruit

Five players, at least two of each:

- **Descent veterans** (or anyone who has played a six-degree-of-freedom shooter).
- **Newcomers** to six-degree-of-freedom flight, ideally people who play other games on a PC.

Include at least one controller player if you can.

## Setup (5 minutes before each session)

1. Use a fresh browser profile or a private window, so there is no saved progress, settings, hangar or ghost. Check that **Start campaign** reads *Mission 1*.
2. Use the player's usual setup if you can (their laptop, mouse or controller). Note the browser, the screen size and roughly how fast the machine is.
3. Turn on screen recording with the microphone if they agree. Otherwise take notes with timestamps.
4. Have the observation sheet below ready, one copy per player.

## What to say (and not say)

Read this, then stay quiet:

> "This is a game in development. I'm testing the game, not you. Please think out loud: say what you're trying to do and what you expect to happen. I won't help unless you're completely stuck for two minutes. Play for about 15 minutes, or stop whenever you like."

**Do not explain the controls, the goal or the map.** If they ask, answer: *"What do you think?"* Step in only after two minutes of being completely stuck, and write down that you did.

## The session (15 minutes)

1. **Main menu to first flight.** They start from the main menu. Note what they click first.
2. **Signal Breach (mission 1).** Let them play. Watch for the moments on the sheet.
3. **If they finish early:** let them choose what to do next. That choice is data too (Next mission? Replay? Hangar?).
4. **Optional, for creators:** give one player five minutes in the **Level Designer** with only this instruction: *"Make a small mine with an enemy and an exit, and play it."*

## Observation sheet (one per player)

| Time | What happened | Category |
| --- | --- | --- |
| | | |

Categories (write the letter):

- **C:** controls confusion (cannot move, aim, roll, or turned upside down and could not recover)
- **N:** navigation (does not know where to go, cannot find the door or relay, opens the map?)
- **K:** combat (took damage without knowing why, ran out of ammo, could not hit)
- **U:** UI (missed or misread text, overlapping messages, did not see the objective)
- **F:** failure and retry (died: did they understand why? how long until they tried again?)
- **Q:** quit or wanted to quit (when, and what they said)
- **D:** delight (laughed, said "oh cool", leaned in)

Also record:

- Time to first **forward movement**: ____ s
- Time to first **door opened**: ____ s
- Time to **relay activated**: ____ s
- Deaths: ____ (cause from the failure screen: ____)
- Finished mission 1? Y / N, in ____ (medal: ____)
- Did they **open the map** (M)? Y / N · Did they **use roll**? Y / N
- What the **debrief NEXT GOAL** said, and whether they read it

## Three questions afterwards (2 minutes)

1. "What was the hardest part?"
2. "What was the goal of that mission, in your own words?"
3. "Would you play another mission right now? Why or why not?"

## Ranking what you found

After all five sessions, list every problem and how many players hit it. Fix the **top three by count** first, with special attention to:

1. Recovering orientation (C)
2. Finding the next objective (N)
3. Understanding failure and retrying quickly (F)

Write the results in `docs/progress/PLAYTEST_<date>.md` (problems, counts, quotes, and the three you will fix) so later sessions can compare.

## What to measure after fixes

Run the same kit with three new players. You are looking for a lower time to first door and relay, fewer **C** and **N** entries, and more players saying yes to question 3.
