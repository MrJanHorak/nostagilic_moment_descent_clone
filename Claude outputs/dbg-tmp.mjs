import MatchRoom from './src/js/net/MatchRoom.js';
const m = new MatchRoom({ code: 'TEST', seed: 1, random: () => 0.5 });
const lvl = m.game.levelManager.currentLevel;
console.log(lvl.id, lvl.powerupSpawns.filter(s=>s.powerupType==='pulseAmmo').map(s=>s.position.toArray().map(n=>+n.toFixed(1))));
m.dispose();
