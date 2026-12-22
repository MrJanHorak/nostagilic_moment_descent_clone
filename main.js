// Page entry point: index.html -> main.js -> src/js/main.js
import Game from './src/js/main.js';
import LoadingScreen, { loadFonts } from './src/js/ui/LoadingScreen.js';
import { warmSurfaces } from './src/js/core/SurfaceTextures.js';

const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));

document.addEventListener('DOMContentLoaded', async () => {
  const loading = new LoadingScreen();
  try {
    loading.step(0.35, 'Reading the charts');
    await loadFonts();
    loading.step(0.6, 'Warming up the reactor');
    await new Game().init();
    warmSurfaces();
    loading.step(0.9, 'Clearing the launch tunnel');
    await nextFrame(); await nextFrame(); // The first frames compile the graphics.
    await loading.finish();
  } catch (error) {
    console.error('Game initialization failed:', error);
    loading.fail();
  }
});

export default Game;
