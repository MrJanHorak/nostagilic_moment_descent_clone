# Menu look: console keys and panels (Dec 9, 2026)

Every menu button in the game now shares one look, defined in `src/js/ui/Theme.js`.

## The idea
A Kestrel Salvage flight-deck console.
- **Keys:** buttons are backlit keys, a dark steel face with a lit status strip on the left edge. The strip's colour says what the key does:
  - **Amber** (`dk-primary`): the screen's main action: start or continue the campaign, Continue, Next mission, Create room, Done. On the results screen, the first action is always amber.
  - **Cyan** (default): everything else.
  - **Red** (`dk-danger`): leaving or destroying something: Return to base, Leave room, Delete account, Reset campaign progress.
  - **Quiet** (`dk-quiet`): text-only, for minor links.
- **Details:** a key can carry a quieter detail on its right (`dk-meta`), such as "330 credits" on HANGAR or today's mission on DAILY CHALLENGE.
  - The detail is hidden from the accessible name, so the key is still announced and found as "HANGAR".
  - It is offered as the tooltip instead.
- **Panels** (`dk-panel`): quiet dark steel with a thin edge. The glowing DESCENDED wordmark stays the one loud element.
- **Type:** Bahnschrift, the DIN-style industrial face that ships with Windows. The fallbacks are DIN Alternate (macOS), Roboto Condensed (Android) and Arial Narrow. No web font is downloaded.

## How to use it
- `createKey(label, { id, meta, variant, onClick, small, block })` makes a key.
- `styleKey(button, variant)` gives an existing button (or link) the look.
- `setKeyLabel(button, label, meta)` relabels a key.
- Putting `dk-scope` on a panel gives every button inside it the key look; add `dk-plain` to a button to opt out.
- Older screens still style buttons inline and restyle them on hover, so the key rules use `!important` and win.
- Hover, press, keyboard focus (white outline), disabled and reduced-motion states are all covered.

## Screens changed
- **Start menu:** a wide two-column console (up to 1080 px wide; larger on 1600×950 and bigger screens).
  - Left column: campaign (amber), select mission, daily challenge.
  - Right column: hangar with credits, play online, My Levels, level designer, settings.
  - The account button sits in the header.
  - A controls strip along the bottom uses the player's own key bindings.
  - At 1366×768 and 1280×720 it no longer scrolls (it was 994 px tall in a 734 px window). Below 760 px wide it stacks into one column.
- **Pause menu:** rewritten compactly. Continue is full width; Settings, Select mission, Restart mission and Return to base sit in a two-column grid. Same class names and labels as before. No longer scrolls at 1366×768.
- **Results screens** (mission complete, briefings, epilogue): a panel with the actions on one row, the first one amber. These used browser-default grey buttons and a Times-style font.
- **Game over:** keys and the theme font.
- **Settings:** grouped into Flight, Display and Sound columns, with controls full width below. No longer scrolls (it was 1,101 px tall). Every input ID is unchanged.
- **Hangar:** keys for its buttons, and the nine ships in a grid. No longer scrolls.
- **Mission select:** campaign missions in a two-column grid, which cuts the list from about 3,500 px to 2,480 px tall. It still scrolls, as a long list should.
- **My Levels, online lobby, account:** keys and the shared panel.
- **Not changed:** the in-flight HUD, and the level editor (a separate tool with its own toolbar).

## Checked at
- 1280×720, 1366×768 and 1920×1080: no screen scrolls except the mission list and the pause menu's comms log.
