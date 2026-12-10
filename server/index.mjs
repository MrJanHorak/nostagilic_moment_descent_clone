// Start the game server: npm run server  (PORT, HOST, ALLOW_ORIGINS, DATA_DIR, ADMIN_TOKEN and the optional
// MAX_ROOMS, MAX_CONNECTIONS, MAX_CONNECTIONS_PER_ADDRESS and VERIFY_RUNS=0 from the environment).
import { startGameServer } from './GameServer.mjs';

const origins = process.env.ALLOW_ORIGINS ? process.env.ALLOW_ORIGINS.split(',').map(origin => origin.trim()).filter(Boolean) : null;
const number = name => (Number(process.env[name]) > 0 ? Number(process.env[name]) : undefined);
const limits = Object.fromEntries(Object.entries({ maxRooms: number('MAX_ROOMS'), maxConnections: number('MAX_CONNECTIONS'),
  connectionsPerAddress: number('MAX_CONNECTIONS_PER_ADDRESS') }).filter(([, value]) => value !== undefined));
const server = await startGameServer({ limits, port: Number(process.env.PORT ?? 8787), host: process.env.HOST ?? '0.0.0.0', allowOrigins: origins,
  dataDir: process.env.DATA_DIR || null, adminToken: process.env.ADMIN_TOKEN || null, firebaseProjectId: process.env.FIREBASE_PROJECT_ID || null,
  firebaseApiKey: process.env.FIREBASE_WEB_API_KEY || null, verifyRuns: process.env.VERIFY_RUNS !== '0' });
const stop = () => server.close().then(() => process.exit(0));
process.on('SIGINT', stop); process.on('SIGTERM', stop);
