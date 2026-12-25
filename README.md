# Kestrel Salvage — Zero Gravity Shooter

Kestrel Salvage is a browser-based six-degree-of-freedom shooter in the tradition of classic zero-gravity mine shooters. Fly through connected mines, fight robots, rescue miners, restore systems and find your way out. Play the campaign alone or online with friends, compete in Anarchy, or build your own missions.

**[Play Kestrel Salvage](https://kestrel-salvage.netlify.app/)** · [Developer guide](DEVELOPER_GUIDE.md) · [Controls](docs/CONTROLS.md) · [Level editor tutorial](docs/LEVEL_EDITOR_TUTORIAL.md)

![Cockpit view in Breaker Yard, facing the Warden boss on the breaker floor while dispatch radios in](docs/screenshots/boss-the-warden.jpg)

| | |
| --- | --- |
| ![The Seal: cockpit view at the start of the mission, with Vey's radio message from Kestrel dispatch](docs/screenshots/cockpit-story-radio.jpg) | ![The online waiting room: three pilots, three hard bots and the invite link](docs/screenshots/online-waiting-room.jpg) |
| **Story missions.** Radio messages, data logs and miners to rescue. | **Online play.** Share an invite, add bots and start when everyone is ready. |
| ![The level designer with Core of the Matter open in the 3D view](docs/screenshots/level-editor.jpg) | ![The Kestrel hangar with ship upgrades for sale](docs/screenshots/hangar-upgrades.jpg) |
| **Level designer.** Build, validate and playtest your own missions. | **Hangar.** Spend credits from missions on ship upgrades. |

## Play

The campaign has **11 missions across three acts**: Signal Breach, Vector Foundry, Nightfall Reactor, Asterion Deepworks, The Seal, Witness, Fabricator, Moving Day, Dead Signal, Breaker Yard and Core of the Matter. Its story includes radio messages, collectible logs, miner rescues and a final choice. Mission progress, best results and collected records are saved in browser storage.

**You need** a computer with a keyboard and mouse or a game controller, or a WebXR headset. There are no touch controls, so phones and tablets can open the menu but not fly.

**Pilot accounts (currently off on the public site):** progress is kept in your browser. The game also supports optional email accounts that sync campaign progress, the hangar and daily records between computers; the main menu shows a sign-in button only when the game server has them switched on (see `deploy/gcp/README.md`).

What the game stores is described in [Privacy and credits](https://kestrel-salvage.netlify.app/about.html).

- **Single player:** Continue the campaign, select a mission or try the practice and prototype levels. Earn credits for the hangar and buy ship upgrades. Four difficulty settings adjust the challenge.
- **Online co-op:** Create or join a room for up to four pilots. Share the invite link from the waiting room, see who has joined, and start when the host is ready. Fly campaign missions or the two dedicated team missions, Twin Valves and Deep Freight. Teams share lives and can revive teammates, send quick messages and mark targets.
- **Online Anarchy:** Free-for-all in Foundry Ring for up to eight pilots. The host starts the match from the waiting room after sharing the room code or invite link.
- **Daily challenge:** Each UTC day selects an authored mission and modifier. The challenge uses the stock ship and saves local results and streaks.
- **My Levels:** Play, import, export and organize custom missions and user campaigns. With a configured game server, players can also share and browse levels online.

The public site is connected to a game server. If you host your own copy, online play needs its own server. See [Online setup](#online-setup) and the [co-op](docs/COOP.md) and [Anarchy](docs/ANARCHY.md) guides.

## Default controls

| Input | Action |
| --- | --- |
| W / S | Thrust forward / backward |
| A / D | Slide left / right |
| Space / Shift or Ctrl | Slide up / down |
| Mouse or arrow keys | Look / turn |
| Q / E | Roll left / right |
| Left click / F | Fire; one shot per press |
| R | Activate a nearby relay |
| 1–4 | Select an unlocked weapon |
| M | Toggle the explored-area map |
| J | Mission and communications log |
| C / L / H | Cycle camera / toggle headlights / toggle HUD |
| T / G | Quick chat / mark a target online |
| Escape | Pause |

**VR (prototype):** with a WebXR headset, pause a mission and click **Enter VR**; see [the VR guide](docs/VR.md) for setup, controller layout and current limits.

The first click captures the mouse. Keyboard bindings can be changed in **Settings → Controls**. Standard-mapping gamepads are supported, including analog flight and menu navigation; see [the controller layout and current limitations](docs/CONTROLS.md).

## Combat and progression

Scouts lunge and retreat; fighters reposition and fire in telegraphed bursts; bombers threaten an area; destroyers have directional armor; and bosses change phases. Defeated robots can drop weapon salvage. Laser shots can penetrate, while missile and plasma blasts have falloff and are blocked by walls. Missions also use relays, doors, force fields, generators, lava and timed reactor escapes.

Mission medals consider time, rescues and logs. Single-player completions award hangar credits for shield, damage, ammunition and thruster upgrades. Online play and daily challenges use a stock ship. Leaderboards are separate for each difficulty and ship type. The server replays a run to check its time where it can; runs with an upgraded hangar ship stay unverified. See [mission ratings and sharing](docs/PHASE_5.md) and [daily challenges and hangar](docs/PHASE_6.md).

## Level designer

Choose **Level Designer** from the menu or open `/editor.html` when running the development server. Pick a starter world or an empty room, click a wall to add hallways and rooms, click the floor to place robots and items, and playtest in the game runtime. In a headset, build the same way with the trigger. Drafts and the My Levels library are stored in the browser; export JSON for a portable backup. The editor supports linked team relays, choice relays and robot generators; generator locations are managed through the list rather than drawn as markers.

Start with the [editor tutorial](docs/LEVEL_EDITOR_TUTORIAL.md), [My Levels guide](docs/USER_LEVELS.md), and [level document format](docs/LEVEL_DOCUMENT_FORMAT.md).

## Local development

Use Node.js **24.22.0** and npm **11.21.1**, as pinned in the project configuration:

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. The designer is at `/editor.html`.

```sh
npm run verify          # scoped lint, typecheck, tests and production build
npm run browser:install # install Chromium for Playwright
npm run test:browser    # build and run browser tests
npm run server          # separate multiplayer and sharing server
```

See [toolchain and verification](docs/TOOLCHAIN.md) for CI, profiling and the scope of the checks. Historical acceptance and performance reports describe the revisions on which they were recorded, not necessarily the current build.

## Online setup

Run `npm run server` on a publicly reachable host. A site served over HTTPS needs a secure WebSocket endpoint, for example `wss://your-server.example.com/play`. Set `VITE_GAME_SERVER` to that address in Netlify with the **Builds** scope and the appropriate deploy context, then trigger a new build and deploy. Vite embeds this value in the client at build time. It is public, and that is fine: the server trusts nothing a client sends. The lobby plays on this official server without showing its address; players can tick **Use a custom server** to play elsewhere, and an invite naming another server shows a warning first. Accounts, scores and shared levels always use the official server.

For a GCP VM with TLS, origin configuration, health checks and server updates, follow [the hosting guide](deploy/gcp/README.md). The health endpoint checks that the HTTP service responds; a successful room connection also depends on WebSocket access and the allowed origin.

Scores and shared levels use the same server. A pilot name from the online lobby is needed to submit scores. Server data persists only when the server is configured with a data directory; the GCP guide describes backups.

## Project layout

- `src/js/core/` — game session, controls, campaign, missions and progression.
- `src/js/entities/` — ship, robots, projectiles and pickups.
- `src/js/net/` and `server/` — online client, authoritative rooms and HTTP API.
- `src/js/ui/` and `src/js/editor/` — game interfaces and level designer.
- `tests/` — simulation, server, contract and browser tests.
- `docs/` — feature guides and dated development and verification records.

Built with JavaScript, Three.js, Vite and Web Audio. Some older roadmap and checkpoint documents describe historical states; use their dates and the current source when evaluating present behavior.
