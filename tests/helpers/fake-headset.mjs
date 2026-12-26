/** Runs in the page (`page.addInitScript(fakeHeadset)`): a two-eyed headset with two
 * controllers, enough of WebXR for three.js to start a real session and draw through it.
 * `layers: true` draws through a projection layer, as the Quest browser does.
 * Drive it with `window.headset`. @param {{ layers?: boolean }} [options] */
export function fakeHeadset({ layers = true } = {}) {
  const WIDTH = 480, HEIGHT = 480;
  const head = (x) => { const yaw = window.headset.yaw, pitch = window.headset.pitch, c = Math.cos(yaw), s = Math.sin(yaw), a = Math.cos(pitch), b = Math.sin(pitch); return { transform: { matrix: new Float32Array([c, 0, -s, 0, s * b, a, c * b, 0, s * a, -b, c * a, 0, x * c, 0, -x * s, 1]), position: { x: x * c, y: 0, z: -x * s, w: 1 }, orientation: { x: Math.cos(yaw / 2) * Math.sin(pitch / 2), y: Math.sin(yaw / 2) * Math.cos(pitch / 2), z: -Math.sin(yaw / 2) * Math.sin(pitch / 2), w: Math.cos(yaw / 2) * Math.cos(pitch / 2) } } }; };
  const pose = (x, y, z) => ({ transform: { matrix: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]), position: { x, y, z, w: 1 }, orientation: { x: 0, y: 0, z: 0, w: 1 } } });
  const projection = (near, far) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -(far + near) / (far - near), -1, 0, 0, -2 * far * near / (far - near), 0]);
  const pad = () => ({ mapping: 'xr-standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 6 }, () => ({ pressed: false, touched: false, value: 0 })), hapticActuators: [] });
  const source = (handedness, x) => ({ handedness, targetRayMode: 'tracked-pointer', targetRaySpace: { at: [x, -0.3, -0.3] }, gripSpace: { at: [x, -0.3, -0.3] }, gamepad: pad(), profiles: ['oculus-touch-v3'], hand: null });

  // In a session time runs by frames, 72 to the second: on a slow machine "hold the stick for
  // five frames" must not become seconds of flight or a menu that repeats.
  const realNow = performance.now.bind(performance); let clock = null;
  performance.now = () => clock ?? realNow();

  class Session extends EventTarget {
    constructor() {
      super(); this.inputSources = [source('left', -0.2), source('right', 0.2)]; this.visibilityState = 'visible'; this.environmentBlendMode = 'opaque';
      this.renderState = { depthNear: 0.1, depthFar: 1000 }; this.enabledFeatures = []; this.frames = 0; this.ended = false; this.announced = false;
    }
    updateRenderState(state) { Object.assign(this.renderState, state); }
    async requestReferenceSpace() { return { at: [0, 0, 0] }; }
    requestAnimationFrame(callback) {
      return window.requestAnimationFrame(() => {
        if (this.ended) return;
        clock = (clock ?? realNow()) + 1000 / 72; const time = clock;
        if (!this.announced) { this.announced = true; const event = new Event('inputsourceschange'); event.added = this.inputSources; event.removed = []; this.dispatchEvent(event); }
        this.frames++;
        const { depthNear, depthFar } = this.renderState;
        // Software drawing is slow, so a frame gets pixels only when a test reads them. The
        // others still run all their script, shaders and vertices.
        const { gl, readers } = window.headset, skip = gl && !readers.length;
        if (skip) gl.enable(gl.RASTERIZER_DISCARD);
        try { callback(time, {
          session: this, getPose: space => pose(...space.at), getJointPose: () => null,
          getViewerPose: () => ({ ...head(0), views: [-0.03, 0.03].map((x, index) => ({ eye: index ? 'right' : 'left', index, projectionMatrix: projection(depthNear, depthFar), ...head(x) })) }),
        }); } finally { if (skip) gl.disable(gl.RASTERIZER_DISCARD); }
        if (!skip && readers.length) { const pixels = window.headset.read(); for (const done of readers.splice(0)) done(pixels); }
      });
    }
    cancelAnimationFrame(id) { window.cancelAnimationFrame(id); }
    async end() { if (this.ended) return; this.ended = true; this.dispatchEvent(new Event('end')); }
  }
  const eye = view => ({ x: view.index * WIDTH, y: 0, width: WIDTH, height: HEIGHT });
  window.XRWebGLLayer = class {
    constructor() { this.framebuffer = null; this.framebufferWidth = WIDTH * 2; this.framebufferHeight = HEIGHT; this.ignoreDepthValues = false; }
    getViewport(view) { return eye(view); }
  };
  window.XRWebGLBinding = layers ? class {
    constructor(session, gl) { this.gl = gl; }
    createProjectionLayer(init) {
      const { gl } = this, texture = format => { const id = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, id); gl.texStorage2D(gl.TEXTURE_2D, 1, format, WIDTH * 2, HEIGHT); gl.bindTexture(gl.TEXTURE_2D, null); return id; };
      this.color = texture(init.colorFormat); this.depth = init.depthFormat ? texture(init.depthFormat) : null;
      window.headset.gl = gl; window.headset.color = this.color;
      return { textureWidth: WIDTH * 2, textureHeight: HEIGHT, ignoreDepthValues: false, fixedFoveation: 0 };
    }
    getViewSubImage(layer, view) { return { viewport: eye(view), colorTexture: this.color, depthStencilTexture: this.depth }; }
  } : undefined;
  WebGL2RenderingContext.prototype.makeXRCompatible = async () => {};
  const xr = Object.assign(new EventTarget(), {
    isSessionSupported: async () => true,
    requestSession: async () => { window.headset.session = new Session(); return window.headset.session; },
  });
  Object.defineProperty(navigator, 'xr', { configurable: true, value: xr });
  window.headset = {
    /** Where the head looks, in radians: left and up are positive. */
    yaw: 0, pitch: 0,
    session: null,
    frames(count) { const from = this.session.frames; return new Promise(done => { const check = () => (this.session.ended || this.session.frames >= from + count ? done(this.session.frames) : setTimeout(check, 10)); check(); }); },
    hand(side) { return this.session.inputSources.find(item => item.handedness === side).gamepad; },
    /** Press and let go. */
    async tap(side, index) { const button = this.hand(side).buttons[index]; button.pressed = true; button.value = 1; await this.frames(2); button.pressed = false; button.value = 0; await this.frames(2); },
    /** The next frame, both eyes side by side (projection layer only). @type {((pixels: Uint8Array) => void)[]} */
    readers: [],
    pixels() { return new Promise(done => { this.readers.push(done); }); },
    read() {
      const { gl, color } = this, old = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), buffer = gl.createFramebuffer(), pixels = new Uint8Array(WIDTH * 2 * HEIGHT * 4);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, buffer); gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
      gl.readPixels(0, 0, WIDTH * 2, HEIGHT, gl.RGBA, gl.UNSIGNED_BYTE, pixels); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, old); gl.deleteFramebuffer(buffer);
      return pixels;
    },
    /** How much of the next frame is not black, 0..1. */
    async lit() {
      const pixels = await this.pixels();
      let count = 0; for (let i = 0; i < pixels.length; i += 4) if (pixels[i] + pixels[i + 1] + pixels[i + 2] > 24) count++;
      return count / (pixels.length / 4);
    },
  };
}
