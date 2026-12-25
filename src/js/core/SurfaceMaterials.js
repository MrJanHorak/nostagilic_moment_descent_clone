import * as THREE from 'three';
import surfacePixels, { PAINT_SIZE, TEXTURE_SIZE, TILE_METRES, paintPixels } from './SurfaceTextures.js';
import { UV_METRES } from './PaintedWalls.js';
import { findPattern } from './levels/document/CustomPattern.js';

/** @typedef {import('./SurfaceTextures.js').Finish} Finish */
/** How each finish takes light: roughness, metalness, and depth of its bumps in metres.
 * Rock covers most of a mine and has its relief painted in, so it skips the costly bumps.
 * @type {Record<Finish, [number, number, number]>} */
const LOOK = { rock: [0.95, 0.04, 0], panels: [0.66, 0.34, 0.06], grid: [0.8, 0.22, 0.05], hazard: [0.75, 0.15, 0.03], lava: [0.75, 0.1, 0], water: [0.12, 0.1, 0] };

/** Molten rock and water move inside their texture, not just along with it.
 * @type {Record<'lava' | 'water', string>} */
const FLOW = {
  lava: `vec2 flowUv = vMapUv + 0.012 * vec2(sin(vMapUv.y * 11.0 + flowTime * 0.5), cos(vMapUv.x * 9.0 + flowTime * 0.42));
    float flowGlow = 0.88 + 0.3 * sin(vMapUv.x * 7.0 + flowTime * 0.6) * sin(vMapUv.y * 8.0 - flowTime * 0.5);
    vec4 flowColor = texture2D(map, flowUv);`,
  water: `vec2 flowUv = vMapUv + 0.014 * vec2(sin(vMapUv.y * 17.0 + flowTime * 1.3), cos(vMapUv.x * 15.0 + flowTime * 1.1));
    float flowGlow = 1.0;
    vec4 flowColor = 0.55 * (texture2D(map, flowUv) + texture2D(map, vec2(0.37, 0.61) - flowUv.yx * 0.77 + flowTime * 0.006));`,
};

/** @param {THREE.MeshStandardMaterial} material @param {'lava' | 'water'} kind */
function flowing(material, kind) {
  const time = { value: 0 }; material.userData.flowTime = time;
  material.onBeforeCompile = shader => {
    shader.uniforms.flowTime = time;
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float flowTime;')
      .replace('#include <map_fragment>', `${FLOW[kind]}\ndiffuseColor *= flowColor;`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= flowColor.rgb * flowGlow;');
  };
  material.customProgramCacheKey = () => `flow-${kind}`;
}

/** Repeating textures made in code; no remote images or asynchronous asset loads.
 * Each world's texture is disposed by its first owning material. Faces without a
 * pattern are bare rock.
 * @param {readonly import('../levelDocument.js').PatternDocument[]} [patterns] the level's own drawn patterns
 * @returns {(definition: import('../levelDocument.js').SolidDefinition) => THREE.MeshStandardMaterial} */
export default function surfaceMaterials(patterns = []) {
  /** @type {Map<string, { map: THREE.DataTexture, bump: THREE.DataTexture | null }>} */ const textures = new Map();
  /** @type {Map<string, { map: THREE.DataTexture, glow: THREE.DataTexture | null }>} */ const painted = new Map();
  /** A wall in one of the level's own patterns: worn paint on the wall's colour, and any glowing cells.
   * @param {import('../levelDocument.js').PatternDocument} pattern @param {number} color */
  const paint = (pattern, color) => {
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, metalness: 0.15 }), key = `${pattern.id}/${color}`;
    let owned = painted.get(key);
    if (!owned) {
      const pixels = paintPixels(pattern, color);
      const texture = (/** @type {Uint8Array} */ data) => {
        const result = new THREE.DataTexture(data, PAINT_SIZE, PAINT_SIZE); result.wrapS = result.wrapT = THREE.RepeatWrapping; result.colorSpace = THREE.SRGBColorSpace; result.anisotropy = 4;
        result.magFilter = THREE.LinearFilter; result.minFilter = THREE.LinearMipmapLinearFilter; result.generateMipmaps = true;
        result.repeat.setScalar(UV_METRES / pattern.size); result.needsUpdate = true;
        material.addEventListener('dispose', () => result.dispose()); return result;
      };
      owned = { map: texture(pixels.color), glow: pixels.glow ? texture(pixels.glow) : null }; painted.set(key, owned);
    }
    material.map = owned.map;
    if (owned.glow) { material.emissive.setHex(0xffffff); material.emissiveMap = owned.glow; material.emissiveIntensity = 0.9; }
    return material;
  };
  return definition => {
    const drawn = findPattern(patterns, definition.pattern); if (drawn) return paint(drawn, definition.color);
    const finish = /** @type {Finish} */ (!definition.pattern || definition.pattern === 'plain' || definition.pattern.startsWith('@') ? 'rock' : definition.pattern), [roughness, metalness, depth] = LOOK[finish];
    const material = new THREE.MeshStandardMaterial({ color: definition.color, roughness, metalness });
    let owned = textures.get(finish);
    if (!owned) {
      const pixels = surfacePixels(finish);
      const texture = (/** @type {Uint8Array} */ data, /** @type {boolean} */ isColor) => {
        const result = new THREE.DataTexture(data, TEXTURE_SIZE, TEXTURE_SIZE); result.wrapS = result.wrapT = THREE.RepeatWrapping;
        if (isColor) { result.colorSpace = THREE.SRGBColorSpace; if (finish === 'grid') result.anisotropy = 4; } // Floors are seen at a slant.
        result.magFilter = THREE.LinearFilter; result.minFilter = THREE.LinearMipmapLinearFilter; result.generateMipmaps = true;
        result.repeat.setScalar(UV_METRES / TILE_METRES); result.needsUpdate = true;
        material.addEventListener('dispose', () => result.dispose());
        return result;
      };
      owned = { map: texture(pixels.color, true), bump: depth && pixels.height ? texture(pixels.height, false) : null };
      textures.set(finish, owned);
    }
    material.map = owned.map;
    if (owned.bump) { material.bumpMap = owned.bump; material.bumpScale = depth; }
    if (finish === 'lava' || finish === 'water') {
      // Color is still authorable; emission gives the molten cracks their own
      // light without adding per-face point lights or a second render pass.
      material.emissive.setHex(finish === 'lava' ? 0xffffff : 0x4fc3e0);
      material.emissiveIntensity = finish === 'lava' ? 1.2 : 0.3;
      material.emissiveMap = owned.map; flowing(material, finish);
    }
    return material;
  };
}
