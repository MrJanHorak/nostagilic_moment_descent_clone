// Start the game server: npm run server  (PORT, HOST, ALLOW_ORIGINS, DATA_DIR, ADMIN_TOKEN and the optional
// MAX_ROOMS, MAX_CONNECTIONS, MAX_CONNECTIONS_PER_ADDRESS, VERIFY_RUNS=0 and COMPRESS=0 from the environment).
import { startGameServer } from './GameServer.mjs';

const origins = process.env.ALLOW_ORIGINS ? process.env.ALLOW_ORIGINS.split(',').map(origin => origin.trim()).filter(Boolean) : null;
const number = name => (Number(process.env[name]) > 0 ? Number(process.env[name]) : undefined);
const limits = Object.fromEntries(Object.entries({ maxRooms: number('MAX_ROOMS'), maxConnections: number('MAX_CONNECTIONS'),
  connectionsPerAddress: number('MAX_CONNECTIONS_PER_ADDRESS') }).filter(([, value]) => value !== undefined));
const server = await startGameServer({ limits, port: Number(process.env.PORT ?? 8787), host: process.env.HOST ?? '0.0.0.0', allowOrigins: origins,
  dataDir: process.env.DATA_DIR || null, adminToken: process.env.ADMIN_TOKEN || null, firebaseProjectId: process.env.FIREBASE_PROJECT_ID || null,
  firebaseApiKey: process.env.FIREBASE_WEB_API_KEY || null, verifyRuns: process.env.VERIFY_RUNS !== '0', compress: process.env.COMPRESS !== '0' });
// Say plainly when moderation or persistence is off, so it is not discovered later.
if (!process.env.ADMIN_TOKEN) console.warn('ADMIN_TOKEN is not set: shared levels cannot be moderated (reports are collected but nobody can review them).');
if (!process.env.DATA_DIR) console.warn('DATA_DIR is not set: leaderboards, shared levels and accounts are kept in memory and lost on restart.');
if (!process.env.ALLOW_ORIGINS) console.warn('ALLOW_ORIGINS is not set: any website may call this server.');
const stop = () => server.close().then(() => process.exit(0));
process.on('SIGINT', stop); process.on('SIGTERM', stop);
