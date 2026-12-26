# Kestrel Salvage: roadmap and status (updated Dec 10, 2026)

This is the current roadmap. It replaced the October 22 version on Dec 10 (see git history for that one); [PROJECT_ASSESSMENT.md](PROJECT_ASSESSMENT.md) and the M1–M4 acceptance notes describe earlier history. The latest session handoff is [progress/NEXT_SESSION.md](progress/NEXT_SESSION.md).

First written as an evaluation on Nov 23 from commit 8865550 (74 commits, 507 tests). **Current state (Dec 10):** `main` at `e0b8a40`, 121 commits; 780 unit, simulation and server tests pass; lint and typecheck pass. The browser suite has not been run since the Dec 10 changes.

## Where the project stands (Dec 10)
- **Built end to end:** the original plan (single player, then online Anarchy, then a 2–4 player co-op campaign) is complete, along with an 11-mission story campaign, progression, accounts and community features. No major planned system is missing except the online side of the Hangar.
- **The main risk is now feedback, not features.** Almost every playtest so far has been the owner's. Next step: first-session playtests with new players (`docs/PLAYTEST_KIT.md`), then fix the top three problems by count before adding features.

### Biggest gaps (Dec 10, in priority order)
1. **No new-player playtests yet.** The first 15 minutes (controls, orientation, finding objectives, understanding failure) are unproven. Owner is recruiting players (Dec 10).
2. **Recent server work not confirmed live.** The Dec 6 load fix, Dec 7 abuse limits and Dec 10 replay verification, moderation, upload caps, admin token and backups have only run in tests. The hard-bot lag from Dec 6 has not been re-checked. Replay verification costs CPU on the e2-micro (it runs only while no online match is in progress).
3. **The Hangar is single player only** (Phase 8 steps 3–4): ships and paint are not shown online, online play pays no credits, and the Anarchy *Open hangar / Stock* room rule is not built. Prices against earnings are not balanced.
4. **Acts 2–3 barely playtested.** Only The Seal has been flown by the owner. Not yet played: the Warden and Executor, the 90 s Breaker Yard escape, the final choice and both epilogues. Par times are hand-set guesses, and they now drive medals and the leaderboard's minimum believable time (a third of par).
5. **Co-op rough edges:** each screen's map and radio follow its own pilot; solo linked-relay windows not playtested.
6. **Older docs describe history:** several docs from October (assessment, milestone notes) predate multiplayer and the campaign; this file and `docs/progress/NEXT_SESSION.md` are current.
7. **Smaller:** controller button remapping, shared-level ratings (one vote per account), a data-log archive, leaderboard verification for hangar ships (their fit is not in the replay), full test suite over 6 minutes.

## Playtest plan (Dec 10)
- **Kit:** `docs/PLAYTEST_KIT.md`: recruit 5 players (at least 2 Descent veterans and 2 newcomers to six-degree-of-freedom flight, one on a controller if possible). Fresh browser profile; read the script and stay quiet; 15 minutes on Signal Breach; observation sheet with categories C (controls), N (navigation), K (combat), U (UI), F (failure/retry), Q (quit), D (delight); three questions afterwards.
- **Record:** times to first movement, first door and relay; deaths and their cause; whether they used the map and roll; whether they read the debrief's NEXT GOAL.
- **After:** list problems by how many players hit them, fix the top three (watch orientation recovery, finding the next objective, understanding failure), write `docs/progress/PLAYTEST_<date>.md`, then rerun with three new players.
- **Also worth asking a second group:** a co-op session on Asterion Deepworks or The Seal, an Anarchy match with bots, and someone who reaches Nightfall Reactor (does the new escape drama make the countdown readable?).

## Progress
- **Phase 0 done (Nov 23):** housekeeping, campaign save (`docs/CAMPAIGN_PROGRESS.md`), difficulty tiers (`docs/DIFFICULTY.md`), key remapping and standard gamepad (`docs/CONTROLS.md`).
- **Phase 1 done (Nov 24):**
  - Bomber area denial and the Bomber Drill (`docs/BOMBER.md`).
  - Story layer, format v13: radio messages, data logs, rescuable miners (`docs/LEVEL_DOCUMENT_FORMAT.md`). Story for all four Act 1 missions (`docs/STORY.md`).
  - Mission 05 "The Seal" opens Act 2 (`docs/THE_SEAL.md`). Owner playtest: works well and is challenging.
  - Mission log and status in the pause menu; comms chirp and cockpit COMMS lamp; cockpit is the default view; miner figures.
  - Editor: Story & radio dialog, right-click placement for logs and miners, grouped toolbar, camera presets, shortcuts, named undo steps, multi-select, room names (v14), first-run hint and 10-step tutorial (`docs/LEVEL_EDITOR_TUTORIAL.md`), playtest from a chosen room.
  - User campaigns in My Levels with briefings and `.campaign.json` bundles (`docs/USER_LEVELS.md`).
  - Balance: mine robots drawn at 80% size with full hit boxes; fighters wait 1.2 s before their first shot.
- **Phase 2 done (Nov 24): multiplayer-ready simulation** (`docs/MULTIPLAYER_REFACTOR.md`): seeded randomness, a `Pilot` model, robots target the nearest visible pilot, shots carry owners, per-pilot pickups, headless two-pilot tests.
- **Phase 3 done (Nov 25): online Anarchy** (`docs/ANARCHY.md`): frags, respawns, Foundry Ring arena (31 spaces, 6 loops); authoritative WebSocket server running the real simulation at 60 Hz with 20 Hz snapshots; client prediction and interpolation; lobby with room codes and invite links.
- **Phase 4 done (Nov 25): co-op campaign** (`docs/COOP.md`): shared lives, relay checkpoints, team extraction, scaling robot toughness; co-op server rooms (4 pilots); quick-chat, pings and revives; team missions with linked relays (format v15): Twin Valves and Deep Freight.
- **Phase 5 done (Nov 25): Acts 2–3, heavy robots, ratings, sharing** (`docs/PHASE_5.md`):
  - Destroyer directional armour, boss phases, robot generators (v16).
  - Act 2 (Witness, Fabricator, Moving Day) and Act 3 (Dead Signal; Breaker Yard with the Warden; Core of the Matter with the Executor and the release/purge choice, v17 choice relays). Two endings in three versions each by miners rescued.
  - Medals against hand-set par times; server leaderboards; online level sharing (`/levels`, 500 levels, validated uploads).
- **Phase 6 done (Nov 25): first impressions and replay** (`docs/PHASE_6.md`): early-mission rebalance (4/3/4 robots), lag compensation, daily challenge (seeded mission plus one of six modifiers per UTC day), hangar credits and four upgrades.
- **Phase 7 done (Nov 26–Dec 7): bots, server-owned world, accounts, server load and security:**
  - Online waiting room; Anarchy bots with lobby difficulty.
  - Server-owned co-op world (doors, reactor, logs, miners, late joiners); epilogue online; daily top 3 on the main menu; editor generator markers.
  - Pilot accounts and cloud saves via Identity Platform REST (`docs/ACCOUNTS.md`), with three-way merge and offline play.
  - Server load fix (Dec 6): wall broad-phase grid, one queued input per step, `server load WARNING` logging, F8 network panel.
  - Official server and abuse limits (Dec 7): invite-link hijack fixed (accounts, scores and levels always use the official server), room and connection caps, `X-Forwarded-For` trusted only from loopback.
  - Still open from this phase: controller remapping, shared co-op map, shared-level ratings, log archive.
- **Phase 8 in progress (Dec 8): hangar ships, workshop and paint** (`docs/HANGAR_SHIPS.md`; design notes are kept in the Claude project). Committed by the owner Dec 8.
  - Step 1 done: four-tab Hangar (SHIPS with nine hulls from free Kestrel to 2,200-credit Pathfinder; WORKSHOP with 14 parts; PAINT; ENGINEERING). Sync merge charges for everything added (fixes offline double-spend).
  - Step 2 done: ships fly in single player (stats, size-scaled hit radius, parts in flight, painted external model). Daily and online stay stock.
  - Decided: the screen is the Hangar; Anarchy rooms get *Open hangar* (default, equal points budget) or *Stock*; no ships copied from film or TV.
  - **Next:** step 3 balance (prices against earnings, hull extremes, maybe a secondary-fire key); step 4 online (paint and loadouts in `hello`, the Anarchy room rule, co-op credits, revive perks).
- **Owner work (Dec 8–9):** stronger hit feedback for players, bots and robots; ship health bars; restyled menus and buttons; smarter bots that strafe when chased or shot at.
- **Phase 9 done (Dec 10): review follow-ups and polish** (merged to `main`; details in commit messages and `docs/progress/NEXT_SESSION.md`):
  - **HUD notices stack** in one column below the objective strip instead of drawing over each other (`ui/MessageStack.js`).
  - **Fair leaderboards:** boards split by difficulty and ship (stock Kestrel or hangar ship; `core/LeaderboardRules.js`); times under a third of par are rejected.
  - **Replay-verified runs:** solo campaign, team and daily runs record their inputs (`core/RunRecorder.js`); the server replays them headless in a worker thread (`net/RunVerification.js`, `server/RunVerifier.mjs`). Verified times get a ✓, edited claims are refused, hangar ships stay unverified. About 19 s to check a 7-minute Deepworks run; runs only while no online match is in progress; `VERIFY_RUNS=0` turns it off.
  - **Moderation:** Report button on shared levels; three reporters hide a level until reviewed; `scripts/moderate.mjs` lists, keeps, deletes and features levels. Uploads capped at 5 per address and 60 per server per day.
  - **Operations:** the GCP startup script creates an admin token once (`/etc/descended/env`) and a daily backup (14 days in `/var/backups/descended`); restore steps in `deploy/gcp/README.md`; startup warnings when ADMIN_TOKEN, DATA_DIR or ALLOW_ORIGINS is missing.
  - **Debrief:** accuracy, damage by source, secrets, ghost comparison and one NEXT GOAL; the failure screen names what did the most damage.
  - **Personal-best ghost** (Settings) flies your fastest route; **featured mission** on the main menu, set by the admin.
  - **Editor save line** says when work exists only in this browser and when it was last exported.
  - **Playtest kit** (`docs/PLAYTEST_KIT.md`).
  - **Reactor escape drama** (merged as PR #1): during the countdown a klaxon, rising rumble, quickening alarm pulses, red emergency light and screen edge, camera tremor, call-outs at 60/30/20 s and a big 10…1; when time runs out a blast, fire filling the tunnel and embers, then the meltdown screen, which says how far the exit was and whether the boost went unused. Presentation only (replays unaffected); gentler with Visual hit cues off. (`core/EscapeTension.js`, `core/AlarmSounds.js`, `effects/ReactorDrama.js`.)
- **Hosting:** free e2-micro VM on GCP (`deploy/gcp/`) with Caddy, sslip.io TLS and systemd; `VITE_GAME_SERVER` set on Netlify (Nov 27). About 6–15% of one core per room and, compressed, 21–25 MB/hour of traffic per pilot (160–230 MB before December 26). CI browser checks are informational because hosted runners time out.

## Owner to-do (Dec 10)
1. **Run the five first-session playtests** (see Playtest plan) and fix the top three problems.
2. **Deploy** the server and the Netlify client (covers Dec 6, 7 and 10). Then:
   - read the admin token (`sudo cat /etc/descended/env`), run `node scripts/moderate.mjs`, and do one practice restore from a backup;
   - replay Anarchy with hard bots and check the F8 panel and `server load` lines; if it still warns, move to e2-small;
   - finish one campaign mission with a server set and check the ✓ on the results screen (or `busy` while someone plays online).
3. **Run locally:** `npm run typecheck`, `npm run build` and `npm run test:browser`. Some editor browser tests failed in the Dec 10 session, probably from its improvised setup.
4. **Accounts setup** if not done: VM metadata `firebase-web-api-key`, Netlify domain in Authorized domains, API key restrictions, `/account/config` returns `enabled: true`; then test sign-up, a second browser, offline play and sign-out.
5. **Playtest Acts 2–3** and tune `PAR_SECONDS` from real runs (and `MIN_PAR_FRACTION` if speedruns get close to a third of par).
6. **Playtest balance:** the rebalanced first three missions, a daily challenge, the hangar economy.
7. The browser tests `experience.spec.js` and `fighter-movement.spec.js` fly Signal Breach and may need their robot counts updated.

## Are the levels multiplayer-worthy? (assessment, Nov 25)
| Mission | Rooms | Loops | Robots | Verdict |
| --- | --- | --- | --- | --- |
| Signal Breach | 11 | 2 | 4 | Solo onboarding only |
| Vector Foundry | 7 | 0 | 3 | Solo only |
| Nightfall Reactor | 7 | 1 | 4 | Solo only |
| Asterion Deepworks | 48 | 9 | 7 | Best campaign map for co-op (the default co-op room) |
| The Seal | 26 | 3 | 8 | Good for 2-player co-op |
| Witness / Fabricator / Moving Day | 17–19 | 2 | 5–7 plus fabricators | Good co-op; Moving Day has a linked pair |
| Dead Signal / Breaker Yard / Core of the Matter | 17–22 | 2–3 | 7–8 plus fabricators and bosses | Good co-op; linked pairs in 09 and 11, bosses in 10 and 11 |
| Crossfire Relay | 9 | 2 | 2 | Too small |
| Twin Valves | 13 | 2 | 6 | Built for teams (linked valves) |
| Deep Freight | 14 | 1 | 8 | Built for teams (two linked pairs, two levels) |

## Strengths
- Fixed 60 Hz simulation with session-generation tokens and sim-time timers: a strong base for netcode, and deterministic enough that the server can replay leaderboard runs.
- Validated, versioned JSON level documents (v1–17) shared by the editor, campaign, My Levels and the sharing server.
- Scripted mission authoring (`scripts/lib/missionKit.mjs`) for reproducible, validated missions.
- The simulation runs headless in Node with several pilots; the server runs it directly for Anarchy, co-op and run verification.
- Mature editor, portal visibility, CI and thorough docs.

## Gaps (cumulative)
1. ~~Thin combat in early missions~~ Rebalanced in Phase 6.
2. ~~No persistence~~ Saves and an optional synced account.
3. ~~Story~~ All three acts and the ending.
4. ~~No gamepad or remapping~~ Done; remapping controller buttons still open.
5. ~~Leaderboards on an honour system~~ Split by ruleset and replay-verified (Phase 9); hangar-ship runs still unverified.
6. ~~Single-player assumptions in code~~ Done.
7. ~~Housekeeping~~ Done. M2 hardware acceptance still open.
8. ~~Editor cannot author linked relays or generators~~ Done.
9. **Test time:** the full suite exceeds 6 minutes in the VM; run in batches there. Worth splitting or parallelising in CI.
10. **Netcode:** lag compensation, server-owned world, online epilogue, load visibility, invite hijack and caps all done. Map and radio still per screen.
11. **Progression online:** online play pays no credits; ships and paint not shown online (Phase 8 step 4).
12. ~~No moderation or backups for the shared library~~ Done in Phase 9 (reports, review script, upload caps, daily backups).
13. ~~Silent reactor countdown~~ Escape drama done in Phase 9.
14. **Unproven with new players** (see Biggest gaps).

## Multiplayer approach
- **Order:** refactor to N players, then online Anarchy, then 2–4 player co-op. All three are done.
- **Architecture:** an authoritative Node server running the simulation headless (WebSocket rooms with codes), plus an HTTP API on the same port for leaderboards (with replay verification in worker threads), shared levels (with moderation), the featured mission and account saves. Netlify hosts the static client.
  - Clients send sequenced inputs; the server applies one per step and sends 20 Hz snapshots. Each client predicts its own ship; other ships and co-op robots are interpolated ~100 ms behind.
  - The HTTP API only ever uses the official server; custom servers are for matches only.
- **Hooks:** `setPilotInput`, `pilotFire`, `pilotInteract`; `startSession({ seed, coop })`; `game.anarchy`, `game.coop`, `game.online`, `game.dedicated`; `EnemyManager.remote`; `ProjectileManager.harmless`; `RelayController` network state; `StoryController.syncDiscoveries`; `ProgressSync`; `MatchRoom.queueInput`; `ColliderGrid.markDynamic`; `officialServer()`; `startGameServer({ limits, verifyRuns })`; `Game.applyHangarShip(fly)`, `Pilot.loadout`, `Spaceship.setHull()`; `RunRecorder` / `RunPlayer` / `verifyRun`; `LeaderboardRules.rulesOf()` and `minimumTimeMs()`; `Game.reactorDrama` (presentation only).

## Story (see docs/STORY.md)
- **Premise:** You are Two, a pilot for Kestrel Salvage, a co-op of up to 4 pilots. Your handler is Vey. The Asterion Consortium's mines were sealed by their mine-control AI, FOREMAN, with miners inside.
- **Twist:** FOREMAN is protecting the miners from a Consortium "controlled closure".
- **Act 1 (missions 1–4)** ends on "we need to talk about who we're actually working for." **Act 2 (5–8):** The Seal, Witness, Fabricator, Moving Day. **Act 3 (9–11):** Dead Signal, Breaker Yard (the Warden), Core of the Matter (the Executor, then release or purge FOREMAN). The epilogue depends on the choice and how many miners came home.
- **Side jobs:** Twin Valves and Deep Freight.

## Challenge and longevity
- Done: difficulty tiers, bomber, destroyer armour, boss phases, generators, Anarchy bots (now strafing), rescues, linked and choice relays, medals and par times, verified leaderboards, daily challenge, hangar ships and parts, accounts, user campaigns, level sharing with moderation, debrief and NEXT GOAL, personal-best ghost, featured mission.
- Still ideas: reaction-delayed dodging, energy centers, coloured key doors, secret levels, a log archive, a procedural "Deep Run", shared-level ratings.

## Phases
0. ✅ Housekeeping, campaign save, difficulty, gamepad and remapping
1. ✅ Story scaffolding, Act 1, The Seal, rescue, bomber, editor story tools, user campaigns, editor clean-up, balance
2. ✅ MP-ready refactor
3. ✅ Online Anarchy
4. ✅ Co-op campaign and team missions
5. ✅ Heavy robots, Acts 2–3 and the ending, medals and leaderboards, level sharing
6. ✅ Early-mission balance, lag compensation, daily challenge, hangar upgrades
7. ✅ Waiting room, bots, server-owned co-op world, accounts, server load fix, server security. (Leftovers: controller remapping, shared co-op map, ratings, log archive.)
8. 🔄 Hangar ships: ✅ catalog, screen, nine hulls, single-player flight. To do: balance, online paint and loadouts, the Anarchy room rule, co-op credits.
9. ✅ Review follow-ups (notices, fair and verified leaderboards, moderation, backups, debrief, ghost, featured mission, editor save line, playtest kit) and the reactor escape drama.
10. ⏭ **Next: new-player playtests**, deploy and verify the server, then fix the top playtest problems before choosing between Phase 8 step 4 and further content.
