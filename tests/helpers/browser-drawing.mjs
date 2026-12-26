// Hosted runners draw WebGL in software: a frame takes far longer than the script that asks
// for it. A real graphics card holds a page back when it falls behind; here nothing does, so
// unfinished frames pile up and clicks, screenshots and closing the page wait for all of them.
// On Windows, Chromium also runs its drawing process above normal priority: on a machine with
// few cores, constant drawing leaves the page and the test runner almost no time.

/** Runs in the page. `held`: the test moves the clock, so most frames need no pixels. */
function installDrawing({ held, every }) {
  const first = !window.testDrawing, state = window.testDrawing ??= { contexts: new Set() }, { contexts } = state;
  if (first) {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, options) {
      // Kept between frames, so a picture taken between two drawn frames is not blank.
      const context = getContext.call(this, type, state.held && type === 'webgl2' ? { ...options, preserveDrawingBuffer: true } : options);
      if (context instanceof WebGL2RenderingContext) contexts.add(context);
      return context;
    };
  }
  state.held ||= held;
  /** Wait here until everything asked for is drawn: reading a pixel back does that. */
  const finish = () => {
    for (const gl of contexts) {
      if (gl.isContextLost()) { contexts.delete(gl); continue; }
      const bound = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, bound);
    }
  };
  // Without pixels a frame still runs all its script, shaders and vertices; only the fill is left out.
  const skipPixels = skip => { for (const gl of contexts) if (skip) gl.enable(gl.RASTERIZER_DISCARD); else gl.disable(gl.RASTERIZER_DISCARD); };
  const request = window.requestAnimationFrame.bind(window), cancel = window.cancelAnimationFrame.bind(window), now = performance.now.bind(performance);
  // A callback asked for again is a frame loop. `loops` holds the ones waiting for their next frame.
  const seen = new WeakSet(), loops = new Map(), booked = new Map();
  let redrawing = false, frame = 0, lastId = 0;
  // Clock running: a frame starts once the last one is drawn and the page has rested as long as
  // that took. It asks and never waits, so the page's own script goes on. One answer per screen
  // refresh, for every callback in it.
  let unfinished = [], askedAt = 0, restUntil = 0, refresh = -1, open = true;
  const mayDraw = time => {
    if (time === refresh) return open;
    refresh = time;
    if (unfinished.length) {
      unfinished = unfinished.filter(({ gl, sync }) => !gl.isContextLost() && gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED);
      if (!unfinished.length) restUntil = now() * 2 - askedAt;
    }
    open = !unfinished.length && now() >= restUntil;
    return open;
  };
  const watch = () => {
    askedAt = now(); unfinished = [];
    for (const gl of contexts) { const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); if (sync) unfinished.push({ gl, sync }); }
  };
  window.requestAnimationFrame = callback => {
    if (redrawing && loops.has(callback)) return loops.get(callback); // Its next frame is already booked.
    const loop = seen.has(callback); seen.add(callback);
    const id = ++lastId;
    const run = time => {
      if (!held && !mayDraw(time)) { booked.set(id, request(run)); return; }
      booked.delete(id); loops.delete(callback);
      const skip = held && loop && ++frame % every !== 0;
      if (skip) skipPixels(true);
      try { callback(time); } finally { if (skip) skipPixels(false); }
      if (held) finish(); else watch();
    };
    booked.set(id, request(run));
    if (loop) loops.set(callback, id);
    return id;
  };
  window.cancelAnimationFrame = id => {
    for (const [callback, waiting] of loops) if (waiting === id) loops.delete(callback);
    if (booked.has(id)) cancel(booked.get(id)); booked.delete(id);
  };
  if (!held) return;
  /** Draw the present moment: the clock stands still, so the game takes no step. */
  state.draw = () => { redrawing = true; try { for (const callback of [...loops.keys()]) callback(performance.now()); } finally { redrawing = false; } finish(); };
  // Headless Chromium on Linux now and then reports the cursor jumping to the corner of the
  // window when the game captures it, which turns the ship. These tests steer with keys only.
  window.addEventListener('mousemove', event => { if (document.pointerLockElement) event.stopImmediatePropagation(); }, true);
}

/** Never more than one unfinished frame, and a rest after each. @param {import('@playwright/test').Page | import('@playwright/test').BrowserContext} target */
export const paceDrawing = target => target.addInitScript(installDrawing, { held: false, every: 1 });

/** For a page whose clock the test holds (after `page.clock.install`): one frame in thirty is
 * drawn in full, and so is the moment of every `page.screenshot`. @param {import('@playwright/test').Page} page */
export async function drawOnDemand(page) {
  await page.addInitScript(installDrawing, { held: true, every: 30 });
  const screenshot = page.screenshot.bind(page);
  page.screenshot = async options => {
    for (const frame of page.frames()) await frame.evaluate(() => window.testDrawing?.draw?.());
    return screenshot(options);
  };
}
