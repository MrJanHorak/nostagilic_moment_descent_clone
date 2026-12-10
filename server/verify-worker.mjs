// Worker thread for replay verification: flies one recorded run headless and posts
// the result. Kept off the main thread so a long replay never stalls live matches.
import { parentPort, workerData } from 'node:worker_threads';

console.log = () => {}; // The headless game logs level loading; keep the server log clean.
const { verifyRun } = await import('../src/js/net/RunVerification.js');
parentPort?.postMessage(verifyRun(workerData.replay));
