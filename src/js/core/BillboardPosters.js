/** The posters on the mine's billboards, drawn on a canvas so they need no image files.
 * Everyone advertised here is invented. Flat shapes, few colours and tired paper: print from
 * a company that stopped replacing its posters long before it stopped digging. */

/** @typedef {import('./levels/document/Billboard.js').PosterId} PosterId */
/** @typedef {CanvasRenderingContext2D} Ink */

export const POSTER_SIZE = Object.freeze([1024, 512]);
const HEADING = "'Black Ops One', Impact, 'Arial Narrow', sans-serif", BODY = "Rajdhani, Bahnschrift, 'Arial Narrow', sans-serif";
const CHARCOAL = '#0d0f12', AMBER = '#f59e0b', CREAM = '#e9dcbc', RED = '#a5301f', TEAL = '#1c5a5e', NAVY = '#1d2f49';

/** One line of type, squeezed to fit: a fallback font may be wider.
 * @param {Ink} c @param {string} text @param {number} x @param {number} y @param {number} size @param {string} color
 * @param {{ width?: number, body?: boolean, align?: CanvasTextAlign }} [options] */
function type(c, text, x, y, size, color, { width = 940, body = false, align = 'left' } = {}) {
  c.font = body ? `700 ${size}px ${BODY}` : `400 ${size}px ${HEADING}`; c.textAlign = align; c.textBaseline = 'alphabetic'; c.fillStyle = color;
  c.fillText(text, x, y, width);
}
/** @param {Ink} c @param {string} color */
const fill = (c, color) => { c.fillStyle = color; c.fillRect(0, 0, 1024, 512); };
/** @param {Ink} c @param {string} color @param {readonly (readonly [number, number])[]} points */
function shape(c, color, points) { c.fillStyle = color; c.beginPath(); points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); }
/** @param {Ink} c @param {string} color @param {number} x @param {number} y @param {number} radius @param {number} [from] @param {number} [to] */
function disc(c, color, x, y, radius, from = 0, to = Math.PI * 2) { c.fillStyle = color; c.beginPath(); c.arc(x, y, radius, from, to); c.closePath(); c.fill(); }
/** @param {Ink} c @param {string} color @param {number} x @param {number} y @param {number} width @param {number} height @param {number} radius */
function slab(c, color, x, y, width, height, radius) { c.fillStyle = color; c.beginPath(); c.roundRect(x, y, width, height, radius); c.fill(); }
/** @param {Ink} c @param {number} y @param {number} height @param {string} light @param {string} dark */
function stripes(c, y, height, light, dark) {
  c.save(); c.beginPath(); c.rect(0, y, 1024, height); c.clip(); c.fillStyle = light; c.fillRect(0, y, 1024, height);
  for (let x = -height; x < 1024 + height; x += 80) shape(c, dark, [[x, y + height], [x + 40, y + height], [x + 40 + height, y], [x + height, y]]);
  c.restore();
}

/** @type {Readonly<Record<PosterId, (c: Ink) => void>>} */
const ART = {
  consortium(c) {
    fill(c, '#17191d');
    for (const [radius, color] of /** @type {const} */ ([[330, '#5a3310'], [270, '#8a4e10'], [208, '#c47a0c'], [142, AMBER]])) disc(c, color, 740, 400, radius, Math.PI, 0);
    shape(c, CHARCOAL, [[430, 512], [430, 400], [560, 330], [650, 372], [740, 268], [838, 366], [920, 322], [1024, 392], [1024, 512]]);
    shape(c, '#0d0f12', [[718, 290], [762, 290], [752, 120], [740, 84], [728, 120]]); shape(c, AMBER, [[733, 512], [747, 512], [747, 312], [733, 312]]);
    type(c, 'ASTERION', 52, 132, 96, CREAM, { width: 560 }); type(c, 'CONSORTIUM', 54, 182, 42, AMBER, { width: 420 });
    type(c, 'WE DIG', 52, 330, 92, CREAM, { width: 400 }); type(c, 'DEEPER.', 52, 416, 92, CREAM, { width: 400 });
    type(c, 'You are welcome.', 56, 470, 36, '#c9b88f', { body: true });
  },
  safety(c) {
    fill(c, '#d8a11a'); stripes(c, 0, 58, '#d8a11a', CHARCOAL); stripes(c, 454, 58, '#d8a11a', CHARCOAL);
    slab(c, CHARCOAL, 52, 108, 330, 236, 16); type(c, '412', 217, 292, 176, AMBER, { align: 'center', width: 300 });
    type(c, 'DAYS WITHOUT', 420, 190, 82, CHARCOAL, { width: 560 }); type(c, 'A REPORT', 420, 278, 82, CHARCOAL, { width: 560 });
    type(c, 'Safety is our first concern.', 422, 338, 44, CHARCOAL, { body: true, width: 560 });
    type(c, 'The incident report form has been discontinued.', 54, 412, 38, '#4a3506', { body: true, width: 916 });
  },
  air(c) {
    fill(c, TEAL); disc(c, '#2b7d7c', 800, 256, 300); disc(c, '#3fa39a', 800, 256, 210);
    slab(c, CREAM, 730, 130, 140, 300, 60); slab(c, RED, 730, 250, 140, 90, 0); slab(c, '#22292c', 772, 84, 56, 52, 8); slab(c, '#22292c', 742, 72, 116, 24, 8);
    type(c, 'AIR+', 800, 314, 56, CREAM, { align: 'center', width: 120 });
    for (const [x, y, r] of /** @type {const} */ ([[640, 150, 22], [668, 96, 14], [610, 236, 13], [948, 176, 20], [972, 112, 12], [940, 372, 15]])) disc(c, '#bfe5d6', x, y, r);
    type(c, 'BREATHE LIKE', 50, 164, 74, CREAM, { width: 540 }); type(c, 'MANAGEMENT', 50, 250, 84, '#f7c65b', { width: 540 });
    type(c, 'Air Plus. Now with more oxygen.', 54, 322, 42, CREAM, { body: true, width: 520 });
    type(c, 'Standard air remains available on most levels.', 54, 456, 30, '#a9d3c7', { body: true, width: 560 });
  },
  overtime(c) {
    fill(c, RED); shape(c, '#86210f', [[560, 0], [1024, 0], [1024, 512], [420, 512]]);
    disc(c, CHARCOAL, 800, 256, 196); disc(c, CREAM, 800, 256, 172);
    for (let hour = 0; hour < 14; hour++) { c.save(); c.translate(800, 256); c.rotate(hour * Math.PI / 7); slab(c, CHARCOAL, -6, -160, 12, hour % 7 ? 24 : 42, 2); c.restore(); }
    c.save(); c.translate(800, 256); c.rotate(-0.55); slab(c, CHARCOAL, -9, -112, 18, 130, 6); c.rotate(2.1); slab(c, RED, -6, -144, 12, 164, 6); c.restore(); disc(c, CHARCOAL, 800, 256, 18);
    type(c, 'TIRED?', 50, 166, 118, CREAM, { width: 500 }); type(c, 'TRY OVERTIME', 52, 262, 66, '#f7c65b', { width: 480 });
    type(c, 'The 14-hour clock.', 54, 342, 44, CREAM, { body: true, width: 480 }); type(c, 'Same day. More of it.', 54, 392, 44, CREAM, { body: true, width: 480 });
    type(c, 'ASTERION CONSORTIUM', 54, 466, 26, '#e7a891', { width: 400 });
  },
  store(c) {
    fill(c, CREAM); c.fillStyle = '#d9c391'; for (let x = 0; x < 1024; x += 128) c.fillRect(x, 0, 64, 512);
    slab(c, RED, 0, 330, 1024, 182, 0);
    for (const [x, color, word] of /** @type {const} */ ([[620, TEAL, 'BEANS'], [752, NAVY, 'MORE'], [884, '#8a4e10', 'BEANS']])) {
      slab(c, '#8d8f8c', x - 58, 118, 116, 214, 10); slab(c, color, x - 58, 146, 116, 158, 0); type(c, word, x, 238, 36, CREAM, { align: 'center', width: 104 });
    }
    type(c, 'COMPANY', 48, 154, 104, NAVY, { width: 500 }); type(c, 'STORE', 48, 262, 118, RED, { width: 470 });
    type(c, 'Your wages, back where they belong.', 50, 406, 54, CREAM, { body: true, width: 924 });
    type(c, 'Open all shifts. We have your account number.', 52, 464, 34, '#f0c0a8', { body: true, width: 924 });
  },
  housing(c) {
    fill(c, NAVY); disc(c, CREAM, 910, 98, 46); disc(c, NAVY, 890, 84, 42);
    for (let row = 0; row < 3; row++) {
      const y = 146 + row * 106; slab(c, '#8d8f8c', 590, y + 52, 384, 14, 4);
      slab(c, ['#c47a0c', RED, '#2b7d7c'][row], 676, y + 14, 288, 40, 12); disc(c, CREAM, 640, y + 28, 25); slab(c, '#cfd3cf', 604, y + 40, 74, 14, 6);
    }
    slab(c, '#8d8f8c', 582, 116, 14, 350, 4); slab(c, '#8d8f8c', 968, 116, 14, 350, 4);
    type(c, 'BUNK', 50, 158, 122, CREAM, { width: 470 }); type(c, 'LIVING', 50, 270, 122, AMBER, { width: 470 });
    type(c, 'One bed. Three shifts.', 54, 348, 46, CREAM, { body: true, width: 480 }); type(c, 'Always warm.', 54, 398, 46, CREAM, { body: true, width: 480 });
    type(c, 'Rent is deducted for your comfort.', 54, 464, 30, '#93a7c4', { body: true, width: 480 });
  },
  coffee(c) {
    fill(c, '#23150f'); disc(c, '#4a2a18', 760, 290, 230); disc(c, '#7d4722', 760, 290, 178);
    slab(c, CREAM, 660, 236, 186, 160, 26); c.strokeStyle = CREAM; c.lineWidth = 22; c.beginPath(); c.arc(852, 300, 42, -Math.PI / 2, Math.PI / 2); c.stroke();
    slab(c, '#120a07', 672, 236, 162, 26, 12); slab(c, '#c9b88f', 624, 404, 270, 18, 9);
    c.strokeStyle = '#d8c7a4'; c.lineWidth = 10; c.lineCap = 'round';
    for (const x of [708, 754, 800]) { c.beginPath(); c.moveTo(x, 212); c.bezierCurveTo(x - 30, 180, x + 30, 150, x, 112); c.stroke(); }
    type(c, 'BLACK SEAM', 48, 172, 92, CREAM, { width: 540 }); type(c, 'COFFEE', 50, 258, 78, AMBER, { width: 400 });
    type(c, 'Almost certainly a drink.', 54, 342, 46, CREAM, { body: true, width: 520 }); type(c, 'Fresh from level nine.', 54, 456, 34, '#b78c62', { body: true, width: 520 });
  },
  security(c) {
    fill(c, '#111821'); for (let ring = 6; ring > 0; ring--) disc(c, ring % 2 ? '#111821' : '#1d2c3a', 770, 256, ring * 62);
    shape(c, '#64748b', [[590, 256], [670, 160], [770, 128], [870, 160], [950, 256], [870, 352], [770, 384], [670, 352]]);
    disc(c, CHARCOAL, 770, 256, 92); disc(c, '#ff5d55', 770, 256, 46); disc(c, '#ffd3cf', 754, 240, 13);
    type(c, 'YOU ARE', 50, 150, 88, CREAM, { width: 470 }); type(c, 'AN ASSET', 50, 242, 88, '#22d3ee', { width: 470 });
    type(c, 'Stay where we can see you.', 54, 322, 44, CREAM, { body: true, width: 480 });
    type(c, 'ASTERION ASSET PROTECTION', 54, 460, 30, '#8fa3bb', { width: 460 });
  },
  silence(c) {
    fill(c, '#9fae9a'); slab(c, '#7f907d', 0, 0, 1024, 72, 0); slab(c, '#22312c', 612, 118, 340, 214, 40); shape(c, '#22312c', [[680, 320], [760, 320], [668, 404]]);
    slab(c, RED, 646, 196, 272, 58, 8); type(c, 'FORM 77-C', 782, 239, 42, CREAM, { align: 'center', width: 250 });
    type(c, 'A NOTE TO ALL STAFF', 58, 50, 34, '#22312c', { width: 500 });
    type(c, 'QUIET,', 48, 198, 112, '#22312c', { width: 500 }); type(c, 'PLEASE.', 48, 300, 112, '#22312c', { width: 500 });
    type(c, 'Noises below level nine are not noises.', 52, 422, 46, '#22312c', { body: true, width: 920 }); type(c, 'Please stop writing them down.', 52, 466, 36, '#3e5148', { body: true, width: 920 });
  },
  kestrel(c) {
    fill(c, CHARCOAL); shape(c, '#1a2029', [[600, 0], [1024, 0], [1024, 512], [430, 512]]);
    shape(c, AMBER, [[620, 352], [960, 128], [800, 384], [760, 330]]); shape(c, '#b36f06', [[620, 352], [960, 128], [742, 312]]); shape(c, '#64748b', [[742, 312], [760, 330], [752, 420], [716, 340]]);
    c.fillStyle = '#334155'; for (const [x, y, w] of /** @type {const} */ ([[520, 420, 150], [560, 446, 110], [610, 394, 70]])) c.fillRect(x, y, w, 8);
    type(c, 'KESTREL', 48, 160, 112, AMBER, { width: 520 }); type(c, 'SALVAGE', 48, 254, 104, CREAM, { width: 470 });
    type(c, 'You lose it. We find it.', 52, 336, 48, CREAM, { body: true, width: 500 }); type(c, 'Small crew. Honest rates. Own coffee.', 52, 462, 34, '#94a3b8', { body: true, width: 520 });
  },
  vacant(c) {
    fill(c, '#cfc4a4'); c.fillStyle = '#bdb08c'; for (let y = 0; y < 512; y += 64) c.fillRect(0, y, 1024, 3);
    for (const [x, y, w, h, color] of /** @type {const} */ ([[0, 0, 170, 96, TEAL], [860, 0, 164, 150, RED], [0, 400, 120, 112, NAVY], [930, 330, 94, 182, '#c47a0c']])) shape(c, color, [[x, y], [x + w, y], [x + w * 0.86, y + h * 0.55], [x + w, y + h], [x + w * 0.4, y + h * 0.88], [x, y + h]]);
    c.save(); c.translate(512, 236); c.rotate(-0.035); slab(c, CHARCOAL, -378, -134, 756, 226, 10); type(c, 'YOUR AD', 0, -28, 112, AMBER, { align: 'center', width: 700 }); type(c, 'HERE', 0, 70, 96, CREAM, { align: 'center', width: 400 }); c.restore();
    type(c, 'A captive audience. They cannot leave.', 512, 404, 48, CHARCOAL, { body: true, align: 'center', width: 760 });
    type(c, 'Enquire at Asterion Revenue, level nought', 512, 456, 32, '#5a5138', { body: true, align: 'center', width: 760 });
  },
  insurance(c) {
    fill(c, '#2b3a55'); disc(c, '#3b4f73', 790, 270, 214); shape(c, CREAM, [[790, 96], [930, 142], [920, 300], [790, 420], [660, 300], [650, 142]]); shape(c, '#2b3a55', [[790, 124], [904, 160], [896, 290], [790, 388], [684, 290], [676, 160]]);
    c.strokeStyle = AMBER; c.lineWidth = 16; c.lineCap = 'round'; c.beginPath(); c.moveTo(696, 262); c.lineTo(752, 262); c.lineTo(774, 206); c.lineTo(806, 318); c.lineTo(826, 262); c.lineTo(884, 262); c.stroke();
    type(c, 'LIFE COVER', 50, 158, 90, CREAM, { width: 560 }); type(c, 'FOR LIFE', 50, 244, 84, AMBER, { width: 420 });
    type(c, 'Cover ends when you do.', 54, 326, 48, CREAM, { body: true, width: 540 }); type(c, 'Beneficiary: Asterion Consortium', 54, 458, 32, '#a9b9d6', { body: true, width: 540 });
  },
  foreman(c) {
    fill(c, '#12302f'); for (let i = 0; i < 9; i++) slab(c, '#1b4443', 600, 34 + i * 52, 424, 22, 0);
    slab(c, CHARCOAL, 660, 96, 270, 250, 24); slab(c, '#22d3ee', 684, 120, 222, 150, 10); disc(c, CHARCOAL, 748, 184, 16); disc(c, CHARCOAL, 842, 184, 16);
    c.strokeStyle = CHARCOAL; c.lineWidth = 10; c.lineCap = 'round'; c.beginPath(); c.arc(795, 200, 40, 0.35, Math.PI - 0.35); c.stroke();
    for (const x of [704, 744, 784]) disc(c, x === 704 ? '#ff5d55' : '#64748b', x, 310, 11); slab(c, '#64748b', 740, 346, 110, 56, 0); slab(c, '#64748b', 690, 398, 210, 22, 8);
    type(c, 'FOREMAN', 48, 158, 104, CREAM, { width: 530 }); type(c, 'KNOWS BEST', 50, 244, 74, '#22d3ee', { width: 510 });
    type(c, 'No sleep. No lunch. No opinions.', 54, 326, 44, CREAM, { body: true, width: 520 }); type(c, 'Automation is only here to help.', 54, 458, 32, '#8fc3bd', { body: true, width: 520 });
  },
  ration(c) {
    fill(c, '#b8542a'); disc(c, '#cf6a35', 770, 270, 230); shape(c, '#8c8a78', [[600, 250], [850, 196], [950, 246], [700, 306]]); shape(c, '#74725f', [[600, 250], [700, 306], [700, 404], [600, 346]]); shape(c, '#5f5d4c', [[700, 306], [950, 246], [950, 342], [700, 404]]);
    for (const [x, y] of /** @type {const} */ ([[720, 246], [780, 236], [846, 232], [760, 268], [826, 256]])) disc(c, '#5f5d4c', x, y, 6);
    type(c, 'NUTRITION', 48, 152, 90, CREAM, { width: 540 }); type(c, 'BLOCK', 48, 252, 106, '#23150f', { width: 420 });
    type(c, 'Now in a second shape.', 54, 332, 48, CREAM, { body: true, width: 520 }); type(c, 'Flavour is a matter for your supervisor.', 54, 458, 32, '#f3c7a4', { body: true, width: 530 });
  },
  employee(c) {
    fill(c, '#5d1f2b'); slab(c, '#c79a3a', 640, 60, 310, 392, 8); slab(c, '#20262e', 664, 84, 262, 290, 0);
    slab(c, '#8d97a3', 724, 170, 142, 124, 22); slab(c, '#ff5d55', 748, 212, 94, 24, 12); slab(c, '#64748b', 788, 126, 14, 46, 4); disc(c, AMBER, 795, 120, 13); slab(c, '#64748b', 690, 312, 210, 62, 18);
    slab(c, CREAM, 680, 392, 230, 40, 4); type(c, 'UNIT 7', 795, 424, 32, '#5d1f2b', { align: 'center', width: 200 });
    type(c, 'EMPLOYEE', 48, 150, 92, CREAM, { width: 550 }); type(c, 'OF THE MONTH', 50, 226, 62, '#e8bd5c', { width: 540 });
    type(c, 'Its ninth in a row.', 54, 312, 48, CREAM, { body: true, width: 540 }); type(c, 'Human entries close when humans do.', 54, 458, 32, '#d9a2a8', { body: true, width: 550 });
  },
  credit(c) {
    fill(c, '#1f4a33'); for (let i = 5; i >= 0; i--) { c.save(); c.translate(800, 390 - i * 46); c.scale(1, 0.32); disc(c, '#8a5d12', 0, 26, 128); disc(c, i % 2 ? AMBER : '#e0ac3c', 0, 0, 128); c.restore(); }
    type(c, 'OWE MORE,', 48, 152, 92, CREAM, { width: 540 }); type(c, 'WORRY LESS', 48, 244, 84, '#e0ac3c', { width: 540 });
    type(c, 'Asterion Credit. Approved already.', 54, 326, 46, CREAM, { body: true, width: 550 }); type(c, 'Debts pass to next of kin at no extra charge.', 54, 458, 32, '#a4cdb0', { body: true, width: 560 });
  },
  letters(c) {
    fill(c, '#7c8fa3'); disc(c, '#93a6b9', 770, 262, 226); shape(c, CREAM, [[610, 170], [930, 150], [944, 366], [624, 388]]); shape(c, '#cdbf9a', [[610, 170], [930, 150], [786, 292]]);
    disc(c, RED, 788, 288, 40); c.save(); c.translate(780, 338); c.rotate(-0.12); slab(c, CHARCOAL, -150, -24, 300, 50, 0); type(c, 'READ AND APPROVED', 0, 12, 28, CREAM, { align: 'center', width: 280 }); c.restore();
    type(c, 'WRITE HOME', 48, 158, 90, CHARCOAL, { width: 540 }); type(c, 'We love', 52, 250, 60, NAVY, { body: true, width: 520 }); type(c, 'reading them.', 52, 308, 60, NAVY, { body: true, width: 520 });
    type(c, 'Allow nine weeks for corrections.', 54, 458, 34, '#23303d', { body: true, width: 540 });
  },
  boots(c) {
    fill(c, '#c98a1b'); shape(c, '#b1750f', [[0, 512], [1024, 300], [1024, 512]]);
    shape(c, '#2a1d14', [[690, 96], [838, 96], [846, 286], [950, 326], [968, 396], [690, 396]]); slab(c, '#0f0b08', 676, 392, 304, 34, 6); for (let x = 684; x < 970; x += 38) c.fillRect(x, 424, 22, 16); slab(c, '#8d8f8c', 890, 344, 74, 40, 12);
    c.strokeStyle = CREAM; c.lineWidth = 8; c.lineCap = 'round'; for (let y = 140; y < 300; y += 40) { c.beginPath(); c.moveTo(770, y); c.lineTo(838, y + 14); c.stroke(); }
    type(c, 'DEEP BOOTS', 48, 160, 92, CHARCOAL, { width: 580 }); type(c, 'WALK IT OFF', 50, 244, 68, '#6d1f12', { width: 540 });
    type(c, 'Outlasts nine owners in ten.', 54, 326, 48, CHARCOAL, { body: true, width: 560 }); type(c, 'Second-hand pairs at the Company Store', 54, 458, 32, '#4d3407', { body: true, width: 560 });
  },
  surface(c) {
    fill(c, '#e08a3c'); disc(c, '#f6cf73', 770, 300, 130); for (let i = 0; i < 9; i++) { c.save(); c.translate(770, 300); c.rotate(Math.PI + i * Math.PI / 8); slab(c, '#f6cf73', 156, -9, 74, 18, 9); c.restore(); }
    shape(c, '#2b7d7c', [[480, 512], [480, 400], [640, 340], [800, 392], [1024, 318], [1024, 512]]); shape(c, '#1c5a5e', [[360, 512], [620, 420], [1024, 462], [1024, 512]]);
    type(c, 'SEE THE', 48, 140, 82, CREAM, { width: 440 }); type(c, 'SURFACE', 48, 240, 108, '#5d1f2b', { width: 540 });
    type(c, 'Win a day out! Drawn every decade.', 54, 316, 42, '#23150f', { body: true, width: 480 }); type(c, 'Prize excludes return.', 54, 466, 34, CREAM, { body: true, width: 460 });
  },
  meetings(c) {
    fill(c, '#d5d2c6'); slab(c, RED, 0, 0, 1024, 26, 0); slab(c, RED, 0, 486, 1024, 26, 0);
    for (const [x, color] of /** @type {const} */ ([[680, CHARCOAL], [796, CHARCOAL], [912, RED]])) { disc(c, color, x, 180, 42); slab(c, color, x - 46, 232, 92, 170, 34); }
    c.strokeStyle = '#d5d2c6'; c.lineWidth = 16; c.beginPath(); c.moveTo(872, 190); c.lineTo(952, 380); c.moveTo(952, 190); c.lineTo(872, 380); c.stroke();
    type(c, 'TWO IS', 48, 156, 100, CHARCOAL, { width: 520 }); type(c, 'COMPANY', 48, 252, 100, RED, { width: 520 });
    type(c, 'Three is a permit offence.', 54, 330, 48, CHARCOAL, { body: true, width: 520 }); type(c, 'Together, separately. Asterion Staff Relations', 54, 450, 32, '#5c5a50', { body: true, width: 540 });
  },
};

/** Years underground: faded ink, scratches, rust running from the bolts and a dirty edge.
 * @param {Ink} c @param {string} seed */
function wear(c, seed) {
  let state = 7; for (const letter of seed) state = Math.imul(state ^ letter.charCodeAt(0), 0x01000193) >>> 0;
  const random = () => { state = Math.imul(state ^ state >>> 15, 0x2c1b3c6d) + 0x6d2b79f5 >>> 0; return (state ^ state >>> 13) >>> 0 ? ((state ^ state >>> 13) >>> 0) / 4294967296 : 0; };
  const [width, height] = POSTER_SIZE;
  c.fillStyle = 'rgba(0, 0, 0, 0.1)'; for (let y = 0; y < height; y += 4) c.fillRect(0, y, width, 1.5);
  for (let i = 0; i < 26; i++) { // Stains and bleached patches.
    const x = random() * width, y = random() * height, radius = 30 + random() * 120, blot = c.createRadialGradient(x, y, 0, x, y, radius), dark = random() < 0.7;
    blot.addColorStop(0, dark ? `rgba(24, 16, 8, ${0.08 + random() * 0.16})` : `rgba(235, 220, 190, ${0.04 + random() * 0.07})`); blot.addColorStop(1, 'rgba(24, 16, 8, 0)');
    c.fillStyle = blot; c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  for (let i = 0; i < 90; i++) { // Flaked paint, mostly near the edges.
    const edge = random() < 0.6, x = random() * width, y = edge ? (random() < 0.5 ? random() * 46 : height - random() * 46) : random() * height, size = 2 + random() * (edge ? 12 : 5);
    c.fillStyle = random() < 0.5 ? 'rgba(74, 52, 36, 0.75)' : 'rgba(30, 28, 27, 0.7)'; c.beginPath();
    for (let corner = 0; corner < 6; corner++) c.lineTo(x + Math.cos(corner) * size * (0.35 + random()), y + Math.sin(corner) * size * (0.2 + random() * 0.7));
    c.closePath(); c.fill();
  }
  c.lineCap = 'round';
  for (let i = 0; i < 22; i++) { const x = random() * width, y = random() * height; c.strokeStyle = `rgba(20, 16, 12, ${0.15 + random() * 0.3})`; c.lineWidth = 0.8 + random() * 1.6; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (random() - 0.5) * 160, y + (random() - 0.3) * 90); c.stroke(); }
  for (const [x, y] of [[26, 26], [width - 26, 26], [26, height - 26], [width - 26, height - 26], [width / 2, 26]]) {
    const length = 60 + random() * 150, run = c.createLinearGradient(0, y, 0, y + length); run.addColorStop(0, 'rgba(122, 58, 22, 0.75)'); run.addColorStop(1, 'rgba(122, 58, 22, 0)');
    c.fillStyle = run; c.fillRect(x - 5 - random() * 4, y, 9 + random() * 7, length); disc(c, '#3a3430', x, y, 11); disc(c, '#7b6a5c', x - 2, y - 2, 6);
  }
  const shade = c.createRadialGradient(width / 2, height / 2, height * 0.45, width / 2, height / 2, width * 0.6); shade.addColorStop(0, 'rgba(0, 0, 0, 0)'); shade.addColorStop(1, 'rgba(0, 0, 0, 0.5)');
  c.fillStyle = shade; c.fillRect(0, 0, width, height);
}

/** Pictures already drawn, and whether the game's own type was there to draw them with. @type {Map<PosterId, { canvas: HTMLCanvasElement, typed: boolean }>} */
const drawn = new Map();

/** One poster, drawn once and kept: the designer rebuilds its view after every edit. Copy it, do not
 * draw on it. Null where there is no canvas, as on the game server. @param {PosterId} poster */
export function posterCanvas(poster) {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const typed = !!document.fonts?.check?.("20px 'Black Ops One'") && document.fonts.check('700 20px Rajdhani'), known = drawn.get(poster);
  if (known && (known.typed || !typed)) return known.canvas;
  const canvas = document.createElement('canvas'); [canvas.width, canvas.height] = POSTER_SIZE;
  const c = canvas.getContext?.('2d'); if (!c) return null;
  ART[poster](c); wear(c, poster); drawn.set(poster, { canvas, typed });
  return canvas;
}
