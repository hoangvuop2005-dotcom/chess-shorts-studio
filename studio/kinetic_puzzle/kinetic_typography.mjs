/**
 * studio/kinetic_puzzle/kinetic_typography.mjs
 *
 * Photographic Editorial "Mistake" Text Match Cut & Hero SAN Typography for Hyper-Neon V4:
 *   - 16 distinct pre-rendered full-page publication cards (Book Serif, Web Article,
 *     Condensed News Headline, Academic Journal, Monograph) using real installed Linux fonts
 *   - Unified font family & natural kerning per card across pre + keyword + post
 *   - Pixel-locked focal center at (W * 0.516, H * 0.493) matching exact REF lock
 *   - Procedural crumpled paper texture with diagonal fold creases & fine fiber grain
 *   - Organic felt-tip yellow highlighter (#F7ED48) composited via multiply strictly behind keyword
 *   - True optical elliptical Depth-of-Field lens blur (sharp focal strip feathered into blurred page)
 *   - Clean luxury Hero SAN Slams (Rh6+!!, g6+, g8=Q#) preserving exact algebraic casing
 * Zero Math.random() calls — 100% deterministic across parallel Chromium workers.
 */
import { boardToScreen, hexToRgba } from './hyper_neon_vfx.mjs';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeExpoOut = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp(t, 0, 1)));

function seededRandom(seed) {
  let s = (Math.floor(Math.abs(seed) * 9973) + 1337) % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

// 16 distinct authentic publication layouts matching REF's rapid editorial Text Match Cut
const PUBLICATION_CARDS = [
  {
    layout: 'book',
    fontFam: '"Liberation Serif", Georgia, serif',
    weight: '700',
    condX: 0.90,
    tiltDeg: -0.7,
    paperHex: '#F6F5F0',
    topLines: ['Psychology of Decision Making', 'how confidence bends judgment'],
    pre: 'Show ',
    post: ' that ruins',
    botLines: ['negatively impact evaluation', 'under acute time pressure', 'and ruin otherwise won lines'],
  },
  {
    layout: 'web',
    fontFam: '"LocalInter", "Liberation Sans", sans-serif',
    weight: '700',
    condX: 0.96,
    tiltDeg: 0.5,
    paperHex: '#F8F7F2',
    crumb: 'Home  /  Tactics  /  Mind',
    divider: true,
    topLines: ['Why Good Players Miss Simple Wins'],
    pre: 'Common ',
    post: ' in Science',
    botLines: ['to Avoid Them in Practice', 'explores the frequent traps', 'that hide behind routine checks'],
  },
  {
    layout: 'news',
    fontFam: '"LocalOswald", "Liberation Sans", sans-serif',
    weight: '700',
    condX: 0.95,
    tiltDeg: -1.1,
    paperHex: '#F4F3EE',
    topLines: ['TOURNAMENT REVIEW', 'Here / Home / Commentary'],
    pre: 'Historical ',
    post: ' that changed',
    botLines: ['explores a significant turning point', 'in the final endgame calculation', 'when one forcing move stayed hidden'],
  },
  {
    layout: 'journal',
    fontFam: '"Bitstream Charter", "DejaVu Serif", serif',
    weight: '700',
    condX: 0.92,
    tiltDeg: 0.9,
    paperHex: '#F5F4EE',
    crumb: 'ARCHIVE  /  VOL. 14  /  STRATEGY',
    divider: true,
    topLines: ['Throughout history, players repeat'],
    pre: 'notable ',
    post: ' that changed',
    botLines: ['these patterns provide insight', 'into king safety and foresight', 'before irreversible misjudgments'],
  },
  {
    layout: 'monograph',
    fontFam: '"DejaVu Serif", Georgia, serif',
    weight: '700',
    condX: 0.88,
    tiltDeg: -0.4,
    paperHex: '#F7F6F0',
    topLines: ['ENDGAME MANUAL', 'Chapter 6: Pawn Races'],
    pre: 'Spot the ',
    post: ' across',
    botLines: ['critical conversion moments', 'where intuition favors haste', 'over quiet self-block tactics'],
  },
  {
    layout: 'web',
    fontFam: '"Liberation Sans", sans-serif',
    weight: '700',
    condX: 0.94,
    tiltDeg: 1.2,
    paperHex: '#F8F7F2',
    crumb: 'Games  /  History  /  Chess',
    divider: true,
    topLines: ['Review of Practical Oversights'],
    pre: 'Finding the ',
    post: ' in History',
    botLines: ['the common tactical blindspot', 'and how defenders punish it', 'one tempo before promotion'],
  },
  {
    layout: 'book',
    fontFam: '"FreeSerif", "Liberation Serif", serif',
    weight: '700',
    condX: 0.92,
    tiltDeg: -0.9,
    paperHex: '#F6F5F0',
    topLines: ['on hasty intuition and impulse', 'even among grandmasters'],
    pre: 'Common ',
    post: ' in endgames',
    botLines: ['can lead to immediate reversal', 'and decisive rating loss', 'when every check looks forcing'],
  },
  {
    layout: 'news',
    fontFam: '"LocalOswald", "Liberation Sans", sans-serif',
    weight: '600',
    condX: 1.00,
    tiltDeg: 0.4,
    paperHex: '#F8F7F2',
    topLines: ['EDITORIAL ANALYSIS', 'Guide / Notes / Errors'],
    pre: 'The Fatal ',
    post: ' in Time',
    botLines: ['why reflex checks fail', 'against quiet deflection motifs', 'and how to verify forced mates'],
  },
  {
    layout: 'journal',
    fontFam: '"Liberation Serif", Georgia, serif',
    weight: '700',
    condX: 0.87,
    tiltDeg: 0.8,
    paperHex: '#F4F3EE',
    crumb: 'Study  /  Reports  /  Index',
    divider: true,
    topLines: ['Cognitive Bias on the 64 Squares'],
    pre: 'one ',
    post: ' alters all',
    botLines: ['explores the frequent illusion', 'of winning pawn promotions', 'while missing mating nets'],
  },
  {
    layout: 'monograph',
    fontFam: '"Bitstream Charter", "DejaVu Serif", serif',
    weight: '700',
    condX: 0.95,
    tiltDeg: -1.3,
    paperHex: '#F7F6F0',
    topLines: ['SELECTED ANNOTATIONS', 'Moscow & Vienna Editions'],
    pre: 'a rare ',
    post: ' that still',
    botLines: ['teaches calculation discipline', 'stop after the first check', 'and look for the quiet sacrifice'],
  },
  {
    layout: 'web',
    fontFam: '"LocalInter", "Liberation Sans", sans-serif',
    weight: '600',
    condX: 0.98,
    tiltDeg: -0.5,
    paperHex: '#F5F4EE',
    crumb: 'Blog  /  Lessons  /  Tactics',
    divider: true,
    topLines: ['How to Stop Playing Hope Chess'],
    pre: 'One ',
    post: ' You Missed',
    botLines: ['to Avoid It in Your Games', 'check candidate replies twice', 'before committing your pawn'],
  },
  {
    layout: 'book',
    fontFam: '"DejaVu Serif", serif',
    weight: '700',
    condX: 0.86,
    tiltDeg: 1.0,
    paperHex: '#F6F5F0',
    topLines: ['Classical Endings Re-examined', 'Part III: Clearance Themes'],
    pre: 'this ',
    post: ' costs the',
    botLines: ['entire advantage in one ply', 'turning forced mate around', 'into an unstoppable counter-race'],
  },
  {
    layout: 'news',
    fontFam: '"Liberation Sans", sans-serif',
    weight: '700',
    condX: 0.91,
    tiltDeg: -0.8,
    paperHex: '#F4F3EE',
    topLines: ['POST-MORTEM DISPATCH', 'Events / Round 9 / Analysis'],
    pre: 'Classic ',
    post: ' in Chess',
    botLines: ['examines the exact position', 'where automatic checks lose', 'to an astonishing rook sacrifice'],
  },
  {
    layout: 'journal',
    fontFam: '"FreeSerif", Georgia, serif',
    weight: '700',
    condX: 0.94,
    tiltDeg: 0.6,
    paperHex: '#F8F7F2',
    crumb: 'Review  /  Endgame  /  Archive',
    divider: true,
    topLines: ['Notes on Tunnel Vision Errors'],
    pre: 'every ',
    post: ' leaves clues',
    botLines: ['hidden beneath loud threats', 'a trapped enemy king signals', 'clearance or self-block mate'],
  },
  {
    layout: 'monograph',
    fontFam: '"LocalInter", "Liberation Sans", sans-serif',
    weight: '700',
    condX: 0.92,
    tiltDeg: -0.6,
    paperHex: '#F5F4EE',
    topLines: ['TACTICAL PATTERNS COMPENDIUM', 'Section 12: Self-Block'],
    pre: 'Fatal ',
    post: ' under pressure',
    botLines: ['clock pressure reveal why', 'sacrificing on the check square', 'forces total king entrapment'],
  },
  {
    layout: 'book',
    fontFam: '"Liberation Serif", Georgia, serif',
    weight: '700',
    condX: 0.96,
    tiltDeg: 0.3,
    paperHex: '#F7F6F0',
    topLines: ['On Precision in Winning Lines', 'Lessons from Master Practice'],
    pre: 'Avoid the ',
    post: ' — look',
    botLines: ['deeper at the final rank', 'find the forcing sacrifice', 'and close the game cleanly'],
  },
];

let deckCache = null;

/**
 * Synthesizes authentic crumpled newsprint paper texture with diagonal fold creases & fiber speckles.
 */
function drawCrumpledPaper(pCtx, W, H, paperHex, seed) {
  const rnd = seededRandom(seed);
  pCtx.save();
  pCtx.globalCompositeOperation = 'source-over';
  pCtx.globalAlpha = 1;
  pCtx.fillStyle = paperHex;
  pCtx.fillRect(0, 0, W, H);

  // 6 deterministic diagonal crease-fold shading gradients (highlight edge beside soft crease shadow)
  const folds = 5 + Math.floor(rnd() * 3);
  for (let i = 0; i < folds; i++) {
    const ang = (rnd() - 0.5) * Math.PI * 0.9;
    const fx = W * (0.12 + rnd() * 0.76);
    const fy = H * (0.10 + rnd() * 0.80);
    const span = W * (0.16 + rnd() * 0.24);
    const dx = Math.cos(ang) * span;
    const dy = Math.sin(ang) * span;
    const g = pCtx.createLinearGradient(fx - dx, fy - dy, fx + dx, fy + dy);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.45, 'rgba(95,88,78,0.08)');
    g.addColorStop(0.50, 'rgba(95,88,78,0.11)');
    g.addColorStop(0.54, 'rgba(255,255,255,0.22)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    pCtx.fillStyle = g;
    pCtx.fillRect(0, 0, W, H);
  }

  // Broad subtle paper undulation waves
  for (let j = 0; j < 3; j++) {
    const gx = W * rnd();
    const gy = H * rnd();
    const rad = W * (0.28 + rnd() * 0.30);
    const rg = pCtx.createRadialGradient(gx, gy, 10, gx, gy, rad);
    if (j % 2 === 0) {
      rg.addColorStop(0, 'rgba(255,255,255,0.18)');
      rg.addColorStop(1, 'rgba(255,255,255,0)');
    } else {
      rg.addColorStop(0, 'rgba(110,102,90,0.06)');
      rg.addColorStop(1, 'rgba(110,102,90,0)');
    }
    pCtx.fillStyle = rg;
    pCtx.fillRect(0, 0, W, H);
  }

  // Fine horizontal paper tooth
  pCtx.fillStyle = 'rgba(60, 54, 46, 0.018)';
  for (let gy = 0; gy < H; gy += 3) {
    if (rnd() > 0.45) pCtx.fillRect(0, gy, W, 1);
  }

  // Subtle fiber speckles
  for (let s = 0; s < 260; s++) {
    const sx = rnd() * W;
    const sy = rnd() * H;
    const sw = 1 + rnd() * 2.2;
    const sh = 0.8 + rnd() * 1.4;
    pCtx.fillStyle = s % 3 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(72,64,54,0.022)';
    pCtx.fillRect(sx, sy, sw, sh);
  }
  pCtx.restore();
}

/**
 * Helper to draw the organic chisel-tip canary highlighter polygon (#FFF24D) + felt-tip ink caps.
 */
function drawHighlighterShape(ctx, hlX0, hlX1, hlY0, hlY1, slantTop, slantBot, rotRad, useMultiply) {
  ctx.save();
  ctx.globalCompositeOperation = useMultiply ? 'multiply' : 'source-over';
  ctx.rotate(rotRad);
  ctx.fillStyle = '#FFF24D';
  ctx.beginPath();
  ctx.moveTo(hlX0 + 5, hlY0 + slantTop * 0.5);
  ctx.lineTo(hlX1, hlY0 - slantTop * 0.5);
  ctx.lineTo(hlX1 - 5, hlY1 + slantBot * 0.5);
  ctx.lineTo(hlX0, hlY1 - slantBot * 0.5);
  ctx.closePath();
  ctx.fill();

  ctx.globalAlpha = 0.46;
  ctx.fillStyle = '#FFEC26';
  ctx.fillRect(hlX0 + 3, hlY0 + (hlY1 - hlY0) * 0.14, (hlX1 - hlX0) - 6, (hlY1 - hlY0) * 0.68);

  ctx.globalAlpha = 0.28;
  ctx.fillStyle = '#EBD41C';
  ctx.fillRect(hlX0 + 2, hlY0 + 2, 9, (hlY1 - hlY0) - 4);
  ctx.fillRect(hlX1 - 11, hlY0 + 2, 9, (hlY1 - hlY0) - 4);
  ctx.restore();
}

/**
 * Pre-renders & caches all 16 full-page photographic publication cards with SwiftShader-proof
 * multi-pass optical macro blur + tight elliptical DoF mask + transparent canary popCv overlay.
 */
export function initKineticMistakeCache(W, H, keyword = 'Mistake') {
  if (deckCache && deckCache.W === W && deckCache.H === H && deckCache.keyword === keyword) {
    return deckCache;
  }

  const sharpCv = document.createElement('canvas');
  sharpCv.width = W;
  sharpCv.height = H;
  const sCtx = sharpCv.getContext('2d');

  const tinyCv = document.createElement('canvas');
  tinyCv.width = Math.max(32, Math.round(W / 7));
  tinyCv.height = Math.max(32, Math.round(H / 7));
  const tCtx = tinyCv.getContext('2d');

  const tiny2Cv = document.createElement('canvas');
  tiny2Cv.width = Math.max(24, Math.round(W / 11));
  tiny2Cv.height = Math.max(24, Math.round(H / 11));
  const t2Ctx = tiny2Cv.getContext('2d');

  const blurCv = document.createElement('canvas');
  blurCv.width = W;
  blurCv.height = H;
  const bCtx = blurCv.getContext('2d');

  const maskCv = document.createElement('canvas');
  maskCv.width = W;
  maskCv.height = H;
  const mCtx = maskCv.getContext('2d');

  const cx = W * 0.516;
  const cy = H * 0.575;
  const targetKwW = Math.min(W, H) * 0.365;
  const cards = [];

  for (let i = 0; i < PUBLICATION_CARDS.length; i++) {
    const card = PUBLICATION_CARDS[i];
    const rnd = seededRandom(503 + i * 71);
    const outCv = document.createElement('canvas');
    outCv.width = W;
    outCv.height = H;
    const oCtx = outCv.getContext('2d');

    const popCv = document.createElement('canvas');
    popCv.width = W;
    popCv.height = H;
    const pCtx = popCv.getContext('2d');

    // 1. Render crisp full publication page onto sharpCv
    drawCrumpledPaper(sCtx, W, H, card.paperHex, 211 + i * 47);

    // Measure keyword in card's SINGLE unified font family and scale to exact pixel-locked width
    const probeSize = 100;
    sCtx.font = `${card.weight} ${probeSize}px ${card.fontFam}`;
    const probeW = Math.max(10, sCtx.measureText(keyword).width);
    const fontSize = Math.round(clamp((targetKwW / (probeW * card.condX)) * probeSize, 62, 144));
    const focalFont = `${card.weight} ${fontSize}px ${card.fontFam}`;
    const lineH = fontSize * (card.layout === 'news' ? 1.15 : 1.24);
    const cardRotRad = (card.tiltDeg * Math.PI) / 180;
    const hlRotRad = ((i % 5) - 2) * 0.005;

    sCtx.save();
    sCtx.translate(cx, cy);
    sCtx.rotate(cardRotRad);
    sCtx.scale(card.condX, 1.0);

    // Optional top breadcrumb & hairline rule (web/journal layouts)
    const invCond = 1 / card.condX;
    if (card.crumb) {
      const crumbY = -lineH * (card.topLines.length + 0.92);
      sCtx.font = `600 ${Math.round(fontSize * 0.38)}px ${card.fontFam}`;
      sCtx.fillStyle = 'rgba(46, 44, 40, 0.50)';
      sCtx.textAlign = 'center';
      sCtx.textBaseline = 'middle';
      sCtx.fillText(card.crumb, 0, crumbY);
      if (card.divider) {
        sCtx.strokeStyle = 'rgba(38, 36, 32, 0.22)';
        sCtx.lineWidth = 2;
        sCtx.beginPath();
        sCtx.moveTo(-W * 0.42 * invCond, crumbY + fontSize * 0.44);
        sCtx.lineTo(W * 0.42 * invCond, crumbY + fontSize * 0.44);
        sCtx.stroke();
      }
    }

    // Softened top & bottom editorial lines (0.52..0.68 alpha so multiply keeps board luminous)
    sCtx.textAlign = 'center';
    sCtx.textBaseline = 'middle';
    const topCount = card.topLines.length;
    for (let li = 0; li < topCount; li++) {
      const txt = card.topLines[li];
      const ly = -(topCount - li) * lineH;
      const isKicker = card.layout === 'news' && li === 0;
      const lSz = Math.round(fontSize * (isKicker ? 0.56 : 0.80));
      const lWt = isKicker ? '800' : (li === topCount - 1 ? card.weight : '600');
      const lAlpha = isKicker ? 0.42 : (li === topCount - 1 ? 0.52 : 0.40);
      sCtx.font = `${lWt} ${lSz}px ${card.fontFam}`;
      sCtx.fillStyle = `rgba(34, 33, 30, ${lAlpha})`;
      sCtx.fillText(txt, (rnd() - 0.5) * 18, ly);
    }

    for (let li = 0; li < card.botLines.length; li++) {
      const txt = card.botLines[li];
      const ly = (li + 1) * lineH;
      const lSz = Math.round(fontSize * (li === 0 ? 0.82 : (li === 1 ? 0.76 : 0.72)));
      const lAlpha = li === 0 ? 0.50 : (li === 1 ? 0.42 : 0.36);
      sCtx.font = `${li === 0 ? card.weight : '600'} ${lSz}px ${card.fontFam}`;
      sCtx.fillStyle = `rgba(34, 33, 30, ${lAlpha})`;
      sCtx.fillText(txt, (rnd() - 0.5) * 26, ly);
    }

    // Measure unified focal line (ZERO extra gap between pre, keyword, post!)
    sCtx.font = focalFont;
    const kwW = sCtx.measureText(keyword).width;
    const padL = 12 + rnd() * 5;
    const padR = 12 + rnd() * 4;
    const hlX0 = -kwW * 0.5 - padL;
    const hlX1 = kwW * 0.5 + padR;
    const hlY0 = -fontSize * 0.48;
    const hlY1 = fontSize * 0.50;
    const slantTop = (rnd() - 0.5) * 6;
    const slantBot = (rnd() - 0.5) * 6;

    // Vivid canary highlighter (#FFF24D) via multiply strictly behind keyword
    drawHighlighterShape(sCtx, hlX0, hlX1, hlY0, hlY1, slantTop, slantBot, hlRotRad, true);

    // Crisp focal line: pre + keyword + post in exact same font & baseline (natural kerning!)
    sCtx.font = focalFont;
    sCtx.textBaseline = 'middle';
    sCtx.fillStyle = '#141414';
    sCtx.textAlign = 'center';
    sCtx.fillText(keyword, 0, 1);

    sCtx.fillStyle = 'rgba(30, 29, 27, 0.80)';
    sCtx.textAlign = 'right';
    sCtx.fillText(card.pre, -kwW * 0.5, 1);
    sCtx.textAlign = 'left';
    sCtx.fillText(card.post, kwW * 0.5, 1);
    sCtx.restore();

    // 1b. Render transparent focal popCv (ONLY organic #FFF24D highlighter + crisp #141414 keyword!)
    pCtx.save();
    pCtx.translate(cx, cy);
    pCtx.rotate(cardRotRad);
    pCtx.scale(card.condX, 1.0);
    drawHighlighterShape(pCtx, hlX0, hlX1, hlY0, hlY1, slantTop, slantBot, hlRotRad, false);
    pCtx.font = focalFont;
    pCtx.textBaseline = 'middle';
    pCtx.textAlign = 'center';
    pCtx.fillStyle = '#141414';
    pCtx.fillText(keyword, 0, 1);
    pCtx.restore();

    // 2. SwiftShader-proof multi-pass optical macro blur (W/7 + W/11, ZERO sharpCv bleed!)
    tCtx.clearRect(0, 0, tinyCv.width, tinyCv.height);
    tCtx.imageSmoothingEnabled = true;
    tCtx.imageSmoothingQuality = 'high';
    tCtx.drawImage(sharpCv, 0, 0, tinyCv.width, tinyCv.height);

    t2Ctx.clearRect(0, 0, tiny2Cv.width, tiny2Cv.height);
    t2Ctx.imageSmoothingEnabled = true;
    t2Ctx.imageSmoothingQuality = 'high';
    t2Ctx.drawImage(tinyCv, 0, 0, tiny2Cv.width, tiny2Cv.height);

    bCtx.clearRect(0, 0, W, H);
    bCtx.imageSmoothingEnabled = true;
    bCtx.imageSmoothingQuality = 'high';
    bCtx.drawImage(tinyCv, 0, 0, W, H);
    bCtx.save();
    bCtx.globalAlpha = 0.52;
    bCtx.drawImage(tiny2Cv, 0, 0, W, H);
    bCtx.restore();

    // 3. Tight elliptical feathered sharp focal mask centered on "Mistake" (scale 1.0 x 0.25)
    mCtx.save();
    mCtx.globalCompositeOperation = 'source-over';
    mCtx.clearRect(0, 0, W, H);
    mCtx.drawImage(sharpCv, 0, 0);
    mCtx.globalCompositeOperation = 'destination-in';
    mCtx.translate(cx, cy);
    mCtx.scale(1.0, 0.25);
    const rx = W * 0.41;
    const mg = mCtx.createRadialGradient(0, 0, rx * 0.16, 0, 0, rx);
    mg.addColorStop(0, 'rgba(255,255,255,1)');
    mg.addColorStop(0.55, 'rgba(255,255,255,1)');
    mg.addColorStop(1, 'rgba(255,255,255,0)');
    mCtx.fillStyle = mg;
    mCtx.fillRect(-W, -H * 3, W * 2, H * 6);
    mCtx.restore();

    // 4. Composite creamy macro-blurred page + tight feathered focal band + warm editorial corner vignette
    oCtx.drawImage(blurCv, 0, 0);
    oCtx.drawImage(maskCv, 0, 0);
    const vig = oCtx.createRadialGradient(cx, cy, Math.min(W, H) * 0.28, W * 0.5, H * 0.5, Math.hypot(W, H) * 0.62);
    vig.addColorStop(0, 'rgba(255,255,255,0)');
    vig.addColorStop(1, 'rgba(195,188,175,0.24)');
    oCtx.fillStyle = vig;
    oCtx.fillRect(0, 0, W, H);

    cards.push({ outCv, popCv });
  }

  deckCache = { W, H, keyword, cards };
  return deckCache;
}

/**
 * Photographic editorial Text Match Cut composite:
 *   - outCv blended via `multiply` (0.76 * env) -> seamless frameless crumpled paper + creamy bokeh DoF
 *   - transparent popCv blended via `source-over` (0.26 * env) -> luminous canary #FFF24D & crisp ink!
 */
export function drawKineticMistake(ctx, W, H, t, fFloat, montageEv) {
  if (!montageEv) return;
  const keyword = montageEv.keyword || 'Mistake';
  const deck = initKineticMistakeCache(W, H, keyword);
  const fi = Math.floor(fFloat);
  let cutIdx = 0;

  if (Array.isArray(montageEv.cutFrames) && montageEv.cutFrames.length > 0) {
    for (let i = 0; i < montageEv.cutFrames.length; i++) {
      if (fi >= montageEv.cutFrames[i]) cutIdx = i;
    }
  } else {
    const step = montageEv.cutDur || 0.0714;
    cutIdx = Math.floor((t - montageEv.tStart) / step);
  }

  const fadeIn = clamp((t - montageEv.tStart) / (montageEv.fadeInSec ?? 0.07), 0, 1);
  const fadeOut = clamp((montageEv.tEnd - t) / (montageEv.fadeOutSec ?? 0.09), 0, 1);
  const env = fadeIn * fadeOut;
  if (env <= 0.01) return;

  const span = Math.max(0.5, montageEv.tEnd - montageEv.tStart);
  const pushZoom = lerp(0.995, 1.022, clamp((t - montageEv.tStart) / span, 0, 1));
  const cardSnap = 1 + ((cutIdx % 3) - 1) * 0.014;
  const card = deck.cards[cutIdx % deck.cards.length];
  const cx = W * 0.516;
  const cy = H * 0.575;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(pushZoom * cardSnap, pushZoom * cardSnap);

  ctx.globalCompositeOperation = 'multiply';
  ctx.globalAlpha = 0.76 * env;
  ctx.drawImage(card.outCv, -cx, -cy, W, H);

  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 0.26 * env;
  ctx.drawImage(card.popCv, -cx, -cy, W, H);
  ctx.restore();
}

let _heroTextCv = null;
let _heroTextCtx = null;

/**
 * Clean luxury Hero SAN Slams (Rh6+!!, g6+, g8=Q#):
 *   - Phase A: Kinetic Scale-Track Reveal (1.24->1.00, baseline glide +16->0, tracking +14->0)
 *              ZERO torn split-slice halves! 100% readable from frame 0.
 *   - Phase B: 2 soft hollow neon echoes on beat pulses + metallic specular sweep isolated on
 *              a transparent offscreen canvas so source-atop never paints over the chessboard.
 *   - Phase C: Graceful 44-particle dissolve exit in final 0.24s
 * Exact chess algebraic casing preserved!
 */
export function drawHeroSanSlams(ctx, W, H, t, hn) {
  if (!hn || !Array.isArray(hn.heroTitles)) return;
  const isVert = H > W;
  const anchorY = isVert ? Math.round(H * 0.77) : Math.round(H * 0.885);

  for (const ht of hn.heroTitles) {
    if (t < ht.tStart || t > ht.tEnd) continue;
    const age = t - ht.tStart;
    const rem = ht.tEnd - t;
    const color = ht.color || '#00F5FF';
    const color2 = ht.color2 || '#FFFFFF';
    const san = ht.san || ''; // Exact algebraic casing!
    const sub = (ht.subtitle || '').toUpperCase();

    const sanSize = Math.round(Math.min(W, H) * (isVert ? 0.104 : 0.088));
    const subSize = Math.round(Math.min(W, H) * 0.028);

    // Phase C: Graceful 44-particle dissolve exit (final 0.24s)
    if (rem <= 0.24) {
      const ep = clamp(1 - rem / 0.24, 0, 1);
      const rnd = seededRandom((ht.seed || 31) + 99);
      const fadeTxt = Math.max(0, 1 - ep * 2.1);

      if (fadeTxt > 0.02) {
        ctx.save();
        ctx.globalAlpha = fadeTxt;
        ctx.font = `400 ${sanSize}px "LocalAnton", "LocalOswald", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#FFFFFF';
        ctx.shadowColor = color;
        ctx.shadowBlur = 16;
        ctx.fillText(san, W * 0.5 + ep * 26, anchorY);
        ctx.restore();
      }

      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = 8;
      for (let i = 0; i < 44; i++) {
        const px0 = W * 0.5 + (rnd() - 0.5) * W * 0.40;
        const py0 = anchorY + (rnd() - 0.5) * sanSize * 0.88;
        const vx = (60 + rnd() * 280) * (rnd() > 0.2 ? 1 : -0.6);
        const vy = (rnd() - 0.5) * 140;
        const px = px0 + vx * ep;
        const py = py0 + vy * ep;
        const r = (2.2 + rnd() * 3.8) * (1 - ep * 0.72);
        ctx.globalAlpha = Math.pow(1 - ep, 1.35) * 0.90;
        ctx.fillStyle = i % 3 === 0 ? '#FFFFFF' : (i % 2 === 0 ? color : color2);
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      continue;
    }

    // Beat pulse elasticity on pulseBeats
    let pulse = 0;
    for (const bt of (ht.pulseBeats || [])) {
      const dt = t - bt;
      if (dt >= 0 && dt < 0.24) pulse = Math.max(pulse, Math.exp(-dt * 12));
    }

    // Phase A: Kinetic Scale-Track Reveal (100% readable unbroken letters from frame 0!)
    const enterP = clamp(age / 0.22, 0, 1);
    const enterEase = easeExpoOut(enterP);
    const popScale = age < 0.22 ? lerp(1.24, 1.0, enterEase) : (1.0 + pulse * 0.065);
    const glideY = (1 - enterEase) * 16;
    const trackPx = (1 - enterEase) * 14;

    const chars = [...san];
    ctx.save();
    ctx.translate(W * 0.5, anchorY + glideY);
    ctx.scale(popScale, popScale);
    ctx.font = `400 ${sanSize}px "LocalAnton", "LocalOswald", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    const charWidths = chars.map((ch) => ctx.measureText(ch).width);
    const totalW = charWidths.reduce((a, b) => a + b, 0) + Math.max(0, chars.length - 1) * trackPx;

    // Soft radial dark halo behind text for effortless contrast
    const bgGrad = ctx.createRadialGradient(0, 4, totalW * 0.08, 0, 4, totalW * 0.72 + 72);
    bgGrad.addColorStop(0, 'rgba(6, 10, 22, 0.74)');
    bgGrad.addColorStop(1, 'rgba(6, 10, 22, 0)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(-totalW * 0.8 - 80, -sanSize * 0.78, totalW * 1.6 + 160, sanSize * 1.72);

    const drawTrackedText = (targetCtx, fn) => {
      let x = -totalW * 0.5;
      for (let i = 0; i < chars.length; i++) {
        fn(targetCtx, chars[i], x);
        x += charWidths[i] + trackPx;
      }
    };

    // Phase B: 2 subtle concentric hollow neon outline echoes on entry & beat pulses
    const echoSpread = 5 + (1 - enterEase) * 18 + pulse * 14;
    for (let e = 2; e >= 1; e--) {
      ctx.save();
      ctx.globalAlpha = (0.16 + pulse * 0.22) * (1 - e * 0.25);
      ctx.strokeStyle = e === 2 ? color2 : color;
      ctx.lineWidth = e === 1 ? 2.8 : 1.8;
      ctx.lineJoin = 'round';
      drawTrackedText(ctx, (tc, ch, x) => tc.strokeText(ch, x + e * echoSpread * 0.36, e * echoSpread * 0.14));
      ctx.restore();
    }

    // Isolate primary stroke + gradient fill + diagonal sheen sweep on transparent cached offscreen canvas
    const cvH = Math.ceil(sanSize * 2.2) + 84;
    if (!_heroTextCv || _heroTextCv.width !== W || _heroTextCv.height !== cvH) {
      _heroTextCv = document.createElement('canvas');
      _heroTextCv.width = W;
      _heroTextCv.height = cvH;
      _heroTextCtx = _heroTextCv.getContext('2d');
    }
    const hc = _heroTextCtx;
    hc.save();
    hc.setTransform(1, 0, 0, 1, 0, 0);
    hc.globalCompositeOperation = 'source-over';
    hc.clearRect(0, 0, W, cvH);
    hc.translate(W * 0.5, cvH * 0.5);
    hc.font = `400 ${sanSize}px "LocalAnton", "LocalOswald", sans-serif`;
    hc.textBaseline = 'middle';
    hc.textAlign = 'left';

    hc.lineWidth = 10;
    hc.strokeStyle = 'rgba(6, 10, 22, 0.90)';
    hc.lineJoin = 'round';
    drawTrackedText(hc, (tc, ch, x) => tc.strokeText(ch, x, 0));

    hc.shadowColor = color;
    hc.shadowBlur = 18 + pulse * 8;
    const fillG = hc.createLinearGradient(0, -sanSize * 0.45, 0, sanSize * 0.48);
    fillG.addColorStop(0, '#FFFFFF');
    fillG.addColorStop(0.64, '#FFFFFF');
    fillG.addColorStop(1, color);
    hc.fillStyle = fillG;
    drawTrackedText(hc, (tc, ch, x) => tc.fillText(ch, x, 0));
    hc.shadowBlur = 0;

    // Sweeping metallic specular sheen strictly clipped to letter silhouettes via source-atop!
    if (age >= 0.18) {
      const sheenCycle = ((age - 0.18) % 1.15) / 1.15;
      const sx = lerp(-totalW * 0.72, totalW * 0.72, sheenCycle);
      hc.save();
      hc.globalCompositeOperation = 'source-atop';
      hc.translate(sx, 0);
      hc.rotate(-0.30);
      const sg = hc.createLinearGradient(-20, 0, 20, 0);
      sg.addColorStop(0, 'rgba(255,255,255,0)');
      sg.addColorStop(0.5, 'rgba(255,255,255,0.62)');
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      hc.fillStyle = sg;
      hc.fillRect(-24, -sanSize * 0.7, 48, sanSize * 1.4);
      hc.restore();
    }
    hc.globalCompositeOperation = 'source-over';
    hc.restore();

    ctx.drawImage(_heroTextCv, -W * 0.5, -cvH * 0.5);

    // Wide-tracked uppercase subtitle underneath exact-case SAN
    if (sub) {
      const subP = clamp((age - 0.06) / 0.20, 0, 1);
      const subEase = easeExpoOut(subP);
      const subTrack = lerp(14, 7, subEase);
      ctx.save();
      ctx.globalAlpha = subEase;
      ctx.font = `700 ${subSize}px "LocalOswald", "LocalInter", sans-serif`;
      const sChars = [...sub];
      const sWidths = sChars.map((ch) => ctx.measureText(ch).width);
      const sTotal = sWidths.reduce((a, b) => a + b, 0) + Math.max(0, sChars.length - 1) * subTrack;
      let sx = -sTotal * 0.5;
      const sy = sanSize * 0.60;
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 10;
      ctx.textAlign = 'left';
      for (let i = 0; i < sChars.length; i++) {
        ctx.fillText(sChars[i], sx, sy);
        sx += sWidths[i] + subTrack;
      }
      ctx.restore();
    }
    ctx.restore();
  }
}

/**
 * Momentum-linked micro-SAN callout (kept clean and returns immediately when microSans is empty).
 */
export function drawMomentumMicroSan(ctx, W, H, t, xform, sqToBoardXY, TILE, hn) {
  if (!hn || !Array.isArray(hn.microSans) || hn.microSans.length === 0) return;

  for (const ms of hn.microSans) {
    const dt = t - ms.t;
    const total = ms.dur || 0.72;
    if (dt < 0 || dt > total) continue;

    let slide = 1;
    let alpha = 1;
    if (dt < 0.14) {
      slide = easeExpoOut(dt / 0.14);
      alpha = slide;
    } else if (dt > total - 0.15) {
      const rem = (total - dt) / 0.15;
      slide = rem;
      alpha = rem;
    }

    const bp = sqToBoardXY(ms.sq);
    const sp = boardToScreen(bp.cx, bp.cy, xform, TILE);
    const placeAbove = sp.y > H * (H > W ? 0.56 : 0.62);
    const pushY = placeAbove ? -TILE * 0.56 : TILE * 0.56;
    const pushX = ms.side === 'left' ? -TILE * 0.42 : TILE * 0.42;
    const tx = clamp(sp.x + pushX * clamp(xform.scale * 0.72, 0.80, 1.15), 94, W - 94);
    const ty = clamp(sp.y + pushY * clamp(xform.scale * 0.74, 0.82, 1.15), 96, H - (H > W ? 360 : 96));

    const label = ms.san || '';
    const color = ms.color || '#00F5FF';
    ctx.save();
    ctx.font = '700 24px "LocalMono", "LocalInter", monospace';
    const tw = ctx.measureText(label).width;
    const pw = tw + 30;
    const ph = 38;
    const px = tx - pw * 0.5;
    const py = ty - ph * 0.5;

    ctx.beginPath();
    ctx.rect(px - 6, py - 4, pw + 12, ph + 8);
    ctx.clip();

    ctx.globalAlpha = alpha;
    ctx.translate(0, (1 - slide) * ph);

    ctx.fillStyle = 'rgba(7, 12, 26, 0.88)';
    ctx.strokeStyle = hexToRgba(color, 0.78);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(px, py, pw, ph, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.fillRect(px + 4, py + 7, 4, ph - 14);

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, px + pw * 0.5 + 3, py + ph * 0.5 + 1);
    ctx.restore();
  }
}
