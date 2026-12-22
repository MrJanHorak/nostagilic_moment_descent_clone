// Production build for the browser tests: always against the local test game server
// (Playwright starts one on 127.0.0.1:8787), never the official one a local .env names.
// An empty VITE_GAME_SERVER in the environment overrides .env; the build then falls
// back to this machine's default port (see officialServerUrl in src/js/ui/OnlineLobby.js).
import { build } from 'vite';

process.env.VITE_GAME_SERVER = '';
await build();
await import('./check-bundle.mjs');
