# Kestrel Salvage: name and look (Dec 22, 2026)

The game was called DESCENDED until December 2026.

## Colors
| Name | Value | Use |
|---|---|---|
| Deep Charcoal | `#0D0F12` | Backgrounds, panels |
| Hazard Amber | `#F59E0B` | Wordmark, main action |
| Steel Gray | `#64748B` | Edges, secondary parts |
| Electric Cyan | `#22D3EE` | Other keys, HUD accents |

Set as `--dk-*` variables in `src/js/ui/Theme.js`. Small text uses lighter steel (`#A3B1C2`), because `#64748B` on charcoal is hard to read.

## Type
- **Black Ops One** for screen titles. It has one weight, already heavy.
- **Rajdhani** (500, 600, 700) for the rest, drawn at 112% because it looks small for its size.
- Files, sizes and licenses (SIL Open Font License) are in `public/fonts`. Nothing is loaded from another site.

## Pictures
- `public/brand/title-card.webp`: the loading screen, on the desktop (`index.html`, `src/js/ui/LoadingScreen.js`) and in VR (`src/js/xr/VrSplash.js`).
- `public/brand/link-preview.jpg`: the title card cropped to 1200 × 630, shown when someone shares a link to the game (tags in `index.html`; change the addresses there if the site moves).
- `public/brand/emblem.svg`: a drawn version of the emblem for the main menu and the browser tab.

**Direction:** gritty, retro-industrial; worn metal, one-point perspective, amber emergency lights, cyan glows, light scanlines. Keep the emblem and lettering out of unrelated scenes.

## Where the old name stays
Players never see these, and changing them would lose saves or break the running server:
- browser storage keys (`descended.*`) and the `descended-progress` and `descended-campaign` file formats;
- the game server's machine, service and folder names (`deploy/gcp`).

`scripts/moderate.mjs` reads `KESTREL_SERVER`, and still accepts `DESCENDED_SERVER`.
