# Pilot accounts and cloud saves

Added November 29, 2026. Replaces the short-lived EXPORT/IMPORT PROGRESS buttons.

## What players see

- The main menu shows **SIGN IN · SAVE PROGRESS TO AN ACCOUNT** once the game server reports that accounts are on. Without a server, or with accounts off, the button stays hidden and nothing changes.
- Accounts always talk to the **official** game server (the build's `VITE_GAME_SERVER`, or this machine when playing locally), never a custom server typed in the lobby or named by an invite link. A stranger's server therefore never receives sign-in tokens and cannot hand out its own sign-in key (Dec 7).
- The account screen offers sign in, create account and forgot password (email and password). A confirmation email is sent on sign-up but is not required.
- When signed in, the button reads `ACCOUNT · email · SYNCED / SYNCING / OFFLINE / SIGN IN AGAIN`. The screen has **SYNC NOW**, **SIGN OUT** and **DELETE ACCOUNT**.
- Playing without an account works as before: progress stays in the browser.

## What is saved

The campaign (`descended.campaign.v1`), the hangar (`descended.hangar.v1`) and daily records (`descended.daily.v1`), in the `descended-progress` v1 format (`src/js/core/ProgressBackup.js`). Settings, key bindings, My Levels and user campaigns stay on the computer.

## How syncing works (`src/js/core/ProgressSync.js`)

- **Browser storage stays the working copy**, so the game is unchanged and plays offline. The account copy wins whenever the two are reconciled.
- **First sign-in on a computer:**
  - If the account is empty, it takes this computer's progress.
  - If the account already has progress, it keeps its hangar, so first-clear credits are never paid twice. It also gains any mission and daily records this computer had.
  - What the computer had before signing in is set aside (`descended.guest-progress.v1`). **Signing out puts it back.**
- **Later syncs** happen after every mission, after closing the hangar, after a campaign reset, every 2 minutes while the tab is visible, when the tab becomes visible, and when the browser comes back online. Each sync reads the account, merges and writes back:
  - **Missions:** best score and time, hardest difficulty, best medal, most miners, every log. A mission removed by a campaign reset on this computer stays removed.
  - **Hangar:** credits and earnings changed on this computer since the last sync are added to the account's total. Upgrade levels take the higher of the two copies; cleared missions are combined.
  - **Daily records:** best time and medal per day; runs are added.
- **Revisions:** the server refuses a write based on an old revision (409). The client then merges against the newer copy and retries.
- **Auth failures:** a revoked or deleted account signs the browser out.

## Server

- `GET /account/config` returns `{enabled, apiKey}`. The website takes the Identity Platform / Firebase web API key from here, so Netlify needs no extra variable.
- `GET`, `PUT {revision, progress}` and `DELETE /account/progress`, with `Authorization: Bearer <Firebase ID token>`.
- Tokens are checked against Google's published certificates (RS256, audience, issuer, expiry). The client uses Firebase's REST endpoints, so there is no SDK dependency.
- Saves are stored in `DATA_DIR/accounts/<sha256(uid)>.json`.
- **Environment:**
  - `FIREBASE_PROJECT_ID`: on the GCP VM this defaults to the VM's own project.
  - `FIREBASE_WEB_API_KEY`: VM metadata `firebase-web-api-key`.
  - Setup steps are in `deploy/gcp/README.md`.

## Tests

`tests/accounts.test.mjs` covers:
- the config endpoint;
- revision conflicts, separate accounts and deletion;
- the token verifier (signature, audience, expiry, unknown key);
- three-way merges and the first-sign-in rules;
- offline play followed by a reconnect;
- sign-out restoring the guest save;
- the browser client (sign-in errors, token refresh, session restore).
