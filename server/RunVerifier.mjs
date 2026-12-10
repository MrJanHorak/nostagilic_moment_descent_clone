// Verifies leaderboard replays in worker threads, a few at a time. A run that cannot
// be checked right now (too many in flight, timeout, crash) is simply left unverified:
// verification adds trust, it never blocks a score.
import { Worker } from 'node:worker_threads';

export const VERIFIER_LIMITS = Object.freeze({ concurrent: 2, timeoutMs: 30_000 });

/** @param {{concurrent?: number, timeoutMs?: number}} [options]
 * @returns {(replay: unknown) => Promise<{verified: boolean, reason: string | null, ms?: number}>} */
export function createRunVerifier({ concurrent = VERIFIER_LIMITS.concurrent, timeoutMs = VERIFIER_LIMITS.timeoutMs } = {}) {
  let running = 0;
  return replay => {
    if (running >= concurrent) return Promise.resolve({ verified: false, reason: 'busy' });
    running++;
    return new Promise(resolve => {
      const worker = new Worker(new URL('./verify-worker.mjs', import.meta.url), { workerData: { replay } });
      const done = /** @param {{verified: boolean, reason: string | null, ms?: number}} result */ result => {
        clearTimeout(timer); running--; resolve(result); void worker.terminate();
      };
      const timer = setTimeout(() => done({ verified: false, reason: 'timeout' }), timeoutMs);
      worker.once('message', result => done(result));
      worker.once('error', error => done({ verified: false, reason: `error: ${error.message}` }));
      worker.once('exit', code => { if (code !== 0) done({ verified: false, reason: `exit ${code}` }); });
    });
  };
}
