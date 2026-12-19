#!/usr/bin/env node
/**
 * build_world.mjs — Compiles wcc2026_pilot_v2 into an Infinite-World Camera timeline
 * using real Natural Earth GeoJSON borders and exact edge-tts WordBoundary timestamps.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');

const scriptPath = path.join(__dirname, 'script.json');
const voPath = path.join(__dirname, 'audio', 'vo_durations.json');
const geoPath = path.join(REPO_ROOT, 'longform', 'assets', 'world.geojson');

const script = JSON.parse(fs.readFileSync(scriptPath, 'utf8'));
const voDoc = JSON.parse(fs.readFileSync(voPath, 'utf8'));
const worldGeo = JSON.parse(fs.readFileSync(geoPath, 'utf8'));

const beatMap = new Map(voDoc.beats.map((b) => [b.id, b]));
const B = (id) => {
  const b = beatMap.get(id);
  if (!b) throw new Error(`Missing beat ${id}`);
  return b;
};

// Exact WordBoundary lookup (falls back cleanly to proportional offset inside beat)
function W(beatId, wordSub, nth = 0, fallbackFrac = 0.5) {
  const b = B(beatId);
  const needle = String(wordSub).toLowerCase().replace(/[^a-z0-9]/g, '');
  let hits = 0;
  for (const w of (b.words || [])) {
    const clean = String(w.text).toLowerCase().replace(/[^a-z0-9]/g, '');
    if (clean === needle || (needle.length >= 4 && clean.includes(needle))) {
      if (hits === nth) return Number(w.t.toFixed(3));
      hits++;
    }
  }
  return Number((b.voStart + b.voDuration * fallbackFrac).toFixed(3));
}

// Build short word-synced caption phrases (max 6 words per line)
function buildCaptions(beats) {
  const out = [];
  for (const b of beats) {
    const ws = b.words || [];
    const CHUNK = 6;
    for (let i = 0; i < ws.length; i += CHUNK) {
      const grp = ws.slice(i, i + CHUNK);
      const tStart = grp[0].t;
      const nextGrp = ws[i + CHUNK];
      const tEnd = nextGrp ? nextGrp.t : Math.max(tStart + 0.4, b.voEnd + 0.15);
      out.push({
        tStart: Number(tStart.toFixed(3)),
        tEnd: Number(tEnd.toFixed(3)),
        text: grp.map((w) => w.text).join(' '),
        words: grp.map((w) => ({ t: Number(w.t.toFixed(3)), text: w.text })),
      });
    }
  }
  return out;
}

// Project Eurasia lon/lat -> world px inside map frame
// Equirectangular cosine-corrected centered on (lon=45, lat=38)
const LON_MIN = -12, LON_MAX = 112, LAT_MIN = 4, LAT_MAX = 64;
const MAP_SCALE = 38; // px per lon-degree approx -> width ~4000 px
const LON0 = 48, LAT0 = 38;
const COS_LAT0 = Math.cos((LAT0 * Math.PI) / 180);

function proj(lon, lat) {
  return [
    Number(((lon - LON0) * COS_LAT0 * MAP_SCALE).toFixed(1)),
    Number((-(lat - LAT0) * MAP_SCALE).toFixed(1)),
  ];
}

function projectRing(ring) {
  // Simplify lightly by skipping consecutive points closer than 2px in projected space
  const pts = [];
  let lx = null, ly = null;
  for (const [lon, lat] of ring) {
    const [x, y] = proj(lon, lat);
    if (lx === null || Math.hypot(x - lx, y - ly) >= 2.0) {
      pts.push([x, y]);
      lx = x; ly = y;
    }
  }
  return pts.length >= 3 ? pts : null;
}

function inEurasiaBounds(ring) {
  for (const [lon, lat] of ring) {
    if (lon >= LON_MIN && lon <= LON_MAX && lat >= LAT_MIN && lat <= LAT_MAX) return true;
  }
  return false;
}

const features = [];
for (const ft of worldGeo.features) {
  const geom = ft.geometry;
  if (!geom) continue;
  const polys = [];
  const rawPolys = geom.type === 'Polygon' ? [geom.coordinates] : (geom.type === 'MultiPolygon' ? geom.coordinates : []);
  for (const poly of rawPolys) {
    if (!poly.length || !inEurasiaBounds(poly[0])) continue;
    const rings = [];
    for (const r of poly) {
      const pr = projectRing(r);
      if (pr) rings.push(pr);
    }
    if (rings.length) polys.push(rings);
  }
  if (polys.length) {
    features.push({
      id: ft.id,
      name: ft.properties?.name || '',
      polys,
    });
  }
}

const [fx0, fy0] = proj(LON_MIN, LAT_MAX);
const [fx1, fy1] = proj(LON_MAX, LAT_MIN);

// Map city world coordinates (map itself anchored at world origin 0, 0)
const P_GENEVA = proj(6.14, 46.20);
const P_TASHKENT = proj(69.24, 41.30);
const P_CHENNAI = proj(80.27, 13.08);
const P_CYPRUS = proj(33.38, 35.19);
const P_MADRID = proj(-3.70, 40.42);

// Cluster anchor coordinates on the Documentary Wall (world px)
const CL_G12 = { x: -2750, y: -1180 };      // Game 12 print + Qe2+ stamp
const CL_WIN = { x: -1350, y: -1260 };      // Celebration print + 7.5-5.5 stat
const CL_MAP = { x: 0, y: 0 };              // Real Eurasia GeoJSON map centered at origin
const CL_STAT_IN = { x: P_CHENNAI[0] + 620, y: P_CHENNAI[1] + 60 };
const CL_STAT_UZ = { x: P_TASHKENT[0] + 560, y: P_TASHKENT[1] - 320 };
const CL_DECREE = { x: 2680, y: 180 };      // Sep 2026 Presidential Decree clipping
const CL_TEAM = { x: 2660, y: -860 };       // Abdusattorov pinned photo
const CL_BAN = { x: -2580, y: 580 };        // Shevchenko ban dossier + BANNED stamp

// Exact narrative & WordBoundary cues
const b1 = B('b01');
const b2 = B('b02');
const b3 = B('b03');
const b4 = B('b04');
const b5 = B('b05');
const b6 = B('b06');

const T_OPEN_END = Number((b1.voEnd + 0.1).toFixed(3));
const T_G12_STAMP = W('b02', 'thirty', 0, 0.52);
const T_G12_COLOR = W('b02', 'sacrifice', 0, 0.72);
const T_WIN_STAT = W('b03', 'seven', 0, 0.45);
const T_WIN_STAMP = W('b03', 'nineteenth', 0, 0.78);
const T_MAP_INDIA = W('b04', 'india', 0, 0.30);
const T_MAP_UZB = W('b04', 'uzbekistan', 0, 0.62);
const T_MAP_37M = W('b04', 'thirty', 0, 0.70);
const T_DEC_HL = W('b05', 'two', 0, 0.48);
const T_TEAM_IN = W('b05', 'golden', 0, 0.80);
const T_BAN_IN = Number((b6.voStart + 0.15).toFixed(3));
const T_BAN_STAMP = W('b06', 'banned', 0, 0.62);
const T_FULL_WALL = Number((b6.voEnd - 0.1).toFixed(3));
const TOTAL_DUR = voDoc.totalDurationSec;

// World items
const items = [
  // 1. Real Eurasia GeoJSON Map
  {
    type: 'geo_map',
    x: CL_MAP.x,
    y: CL_MAP.y,
    z: 1,
    tIn: 0,
    frame: { x: fx0 - 80, y: fy0 - 80, w: (fx1 - fx0) + 160, h: (fy1 - fy0) + 160 },
    features,
    regionFills: [
      { id: 'CHE', tIn: b1.voStart + 1.0, color: '#38BDF8', strokeColor: '#7DD3FC', alpha: 0.72, fadeDur: 0.5 },
      { id: 'IND', tIn: T_MAP_INDIA, color: '#D93829', strokeColor: '#FCA5A5', alpha: 0.62, fadeDur: 0.55 },
      { id: 'UZB', tIn: T_MAP_UZB, color: '#F2B705', strokeColor: '#FDE68A', alpha: 0.72, fadeDur: 0.55 },
      { id: 'ESP', tIn: T_BAN_IN + 0.4, color: '#DC2626', strokeColor: '#FCA5A5', alpha: 0.55, fadeDur: 0.5 },
    ],
    routes: [
      { from: P_GENEVA, to: P_CHENNAI, tStart: T_MAP_INDIA - 0.8, tEnd: T_MAP_INDIA + 0.35, color: '#EF4444', arcLift: 240 },
      { from: P_CHENNAI, to: P_TASHKENT, tStart: T_MAP_UZB - 0.7, tEnd: T_MAP_UZB + 0.3, color: '#F2B705', arcLift: 170 },
      { from: P_GENEVA, to: P_MADRID, tStart: T_BAN_IN - 0.2, tEnd: T_BAN_IN + 0.7, color: '#DC2626', arcLift: 120 },
    ],
    pins: [
      { x: P_GENEVA[0], y: P_GENEVA[1], label: 'GENEVA', subLabel: 'WCC 2026 STAGE', color: '#38BDF8', tIn: T_OPEN_END, labelLeft: true },
      { x: P_CHENNAI[0], y: P_CHENNAI[1], label: 'INDIA', subLabel: '1.4 BILLION', color: '#EF4444', tIn: T_MAP_INDIA, labelLeft: true, labelDy: 10 },
      { x: P_TASHKENT[0], y: P_TASHKENT[1], label: 'TASHKENT', subLabel: '37 MILLION', color: '#F2B705', tIn: T_MAP_UZB, labelDy: -78 },
      { x: P_MADRID[0], y: P_MADRID[1], label: 'SPAIN', subLabel: 'OCT 2024', color: '#DC2626', tIn: T_BAN_IN + 0.3, labelLeft: true, labelDy: -22 },
    ],
  },

  // 2. Game 12 Cluster (top-left of wall)
  {
    type: 'photo_print',
    x: CL_G12.x, y: CL_G12.y, w: 940, h: 610, rot: -2.4, z: 3,
    imageUrl: 'assets/fide_official/WCM-2026-D12-Sindarov.jpg',
    caption: 'GAME 12 • DEC 8, 2026',
    credit: 'Photo: FIDE Official',
    pinColor: '#F2B705',
    bw: true,
    tIn: b2.voStart - 0.15,
    tColor: T_G12_COLOR,
  },
  {
    type: 'stamp',
    x: CL_G12.x + 220, y: CL_G12.y + 155, rot: -9, z: 8,
    text: '33... Qe2+!!',
    color: '#F2B705',
    size: 86,
    tIn: T_G12_STAMP,
  },

  // 3. Crowning Cluster (top-center-left)
  {
    type: 'string_line',
    x1: CL_G12.x + 360, y1: CL_G12.y - 120,
    x2: CL_WIN.x - 360, y2: CL_WIN.y - 60,
    tStart: b3.voStart - 0.1, tEnd: b3.voStart + 0.7,
    color: '#F2B705', width: 5, z: 5,
  },
  {
    type: 'photo_print',
    x: CL_WIN.x, y: CL_WIN.y, w: 920, h: 600, rot: 1.8, z: 4,
    imageUrl: 'assets/fide_g13/WCM-2026-D13-Sindarov-Flag-Fans.jpg',
    caption: 'MATCH CLINCHED • DEC 10, 2026',
    credit: 'Photo: FIDE Official',
    pinColor: '#38BDF8',
    tIn: b3.voStart,
  },
  {
    type: 'big_stat',
    x: CL_WIN.x, y: CL_WIN.y + 520, z: 6,
    value: 7.5, decimals: 1, suffix: ' – 5.5',
    label: '19TH WORLD CHESS CHAMPION',
    color: '#F2B705', size: 122,
    plate: true, plateW: 680, plateH: 230,
    tIn: T_WIN_STAT, dur: 0.75,
  },
  {
    type: 'stamp',
    x: CL_WIN.x + 280, y: CL_WIN.y - 220, rot: 7, z: 9,
    text: 'CHAMPION',
    color: '#38BDF8',
    size: 72,
    tIn: T_WIN_STAMP,
  },

  // String from Crowning -> Geneva Map Pin
  {
    type: 'string_line',
    x1: CL_WIN.x + 250, y1: CL_WIN.y + 290,
    x2: P_GENEVA[0], y2: P_GENEVA[1],
    tStart: b4.voStart - 0.2, tEnd: b4.voStart + 0.65,
    color: '#38BDF8', width: 4.5, z: 5,
  },

  // 4. Big Stats directly beside real India & Uzbekistan map polygons
  {
    type: 'big_stat',
    x: CL_STAT_IN.x, y: CL_STAT_IN.y, z: 7,
    value: 1.4, decimals: 1, suffix: 'B',
    label: 'INDIA POPULATION',
    color: '#EF4444', size: 128,
    plate: true, plateW: 480, plateH: 220,
    tIn: T_MAP_INDIA, dur: 0.8,
  },
  {
    type: 'big_stat',
    x: CL_STAT_UZ.x, y: CL_STAT_UZ.y, z: 7,
    value: 37, decimals: 0, suffix: 'M',
    label: 'UZBEKISTAN (38× SMALLER)',
    labelSize: 23,
    color: '#F2B705', size: 120,
    plate: true, plateW: 600, plateH: 340,
    bars: [
      { label: 'INDIA', value: 1400, display: '1.4B', color: '#EF4444' },
      { label: 'UZBEKISTAN', value: 37, display: '37M', color: '#F2B705' },
    ],
    barW: 470,
    tIn: T_MAP_37M, dur: 0.85,
  },

  // 5. State Machine Cluster (right of map)
  {
    type: 'string_line',
    x1: P_TASHKENT[0], y1: P_TASHKENT[1],
    x2: CL_DECREE.x - 420, y2: CL_DECREE.y - 60,
    tStart: b5.voStart - 0.2, tEnd: b5.voStart + 0.55,
    color: '#F2B705', width: 5, z: 5,
  },
  {
    type: 'paper_clipping',
    x: CL_DECREE.x, y: CL_DECREE.y, w: 940, h: 540, rot: -1.6, z: 6,
    masthead: 'PRESIDENTIAL DECREE • TASHKENT',
    date: 'SEP 2026',
    headline: 'OLYMPIAD GOLD BONUS FIXED IN U.S. DOLLARS',
    headlineSize: 42,
    highlightText: '$200,000 CASH • HOUSE • SUV',
    highlightSize: 34,
    highlightColor: 'rgba(242, 183, 5, 0.82)',
    copyBars: 3,
    subNote: 'Source: Kursiv Media / ChessBase India (Sep 2026)',
    tIn: b5.voStart - 0.1,
    tHighlight: T_DEC_HL,
  },
  {
    type: 'string_line',
    x1: CL_DECREE.x + 80, y1: CL_DECREE.y - 260,
    x2: CL_TEAM.x - 40, y2: CL_TEAM.y + 320,
    tStart: T_TEAM_IN - 0.4, tEnd: T_TEAM_IN + 0.15,
    color: '#F2B705', width: 4.5, z: 5,
  },
  {
    type: 'photo_print',
    x: CL_TEAM.x, y: CL_TEAM.y, w: 600, h: 700, rot: 2.2, z: 6,
    imageUrl: 'assets/scc_2026/abdusattorov_hero.jpg',
    caption: 'ABDUSATTOROV • GOLDEN GEN',
    credit: 'FIDE / SCC',
    focusY: 0.14,
    pinColor: '#F2B705',
    tIn: T_TEAM_IN - 0.35,
  },

  // 6. Shevchenko Disciplinary Twist Cluster (left-bottom of map)
  {
    type: 'string_line',
    x1: P_MADRID[0], y1: P_MADRID[1],
    x2: CL_BAN.x + 420, y2: CL_BAN.y - 80,
    tStart: T_BAN_IN - 0.15, tEnd: T_BAN_IN + 0.65,
    color: '#DC2626', width: 5.5, z: 5,
  },
  {
    type: 'paper_clipping',
    x: CL_BAN.x, y: CL_BAN.y, w: 920, h: 520, rot: 1.5, z: 6,
    masthead: 'FIDE ETHICS & DISCIPLINARY RECORD',
    date: 'OCT 2024 – OCT 2026',
    headline: 'KIRILL SHEVCHENKO: PHONE FOUND IN STALL',
    headlineSize: 46,
    highlightText: 'CHIEF SECOND BEHIND THE CROWN',
    highlightSize: 31,
    highlightColor: 'rgba(239, 68, 68, 0.34)',
    copyBars: 3,
    subNote: 'Source: FIDE EDC Ruling (Active ban ended Oct 18, 2026)',
    tIn: T_BAN_IN,
    tHighlight: W('b06', 'strategist', 0, 0.38),
  },
  {
    type: 'stamp',
    x: CL_BAN.x + 170, y: CL_BAN.y + 115, rot: -11, z: 10,
    text: 'BANNED',
    color: '#EF4444',
    size: 112,
    tIn: T_BAN_STAMP,
  },
];

// Full-bleed cinematic opening (zero watermarks!)
const overlays = [
  {
    type: 'full_bleed_opening',
    imageUrl: 'assets/fide_g13/WCM-2026-D13-Sindarov-Gukesh-01.jpg',
    tStart: 0,
    tEnd: T_OPEN_END,
    focusY: 0.28,
    lines: [
      { text: 'GENEVA • DEC 2026', tIn: W('b01', 'geneva', 0, 0.05), y: 290, size: 42, font: '800 34px JetBrainsMono, monospace', color: '#F2B705' },
      { text: '21ST BIRTHDAY.', tIn: W('b01', 'twenty', 0, 0.28), y: 460, size: 122, color: '#F8FAFC' },
      { text: '1.4 BILLION WATCHING.', tIn: W('b01', 'billion', 0, 0.78), y: 615, size: 102, color: '#EF4444' },
    ],
  },
];

// Continuous dynamic camera path (20+ keyframes, ~2.2-3s cadence, gliding along strings & routes!)
const cameraShots = [
  { t: 0, x: P_GENEVA[0], y: P_GENEVA[1], zoom: 0.9, rot: 0 },
  { t: T_OPEN_END + 0.1, x: CL_G12.x, y: CL_G12.y, zoom: 1.05, rot: -1.4 },
  { t: b2.voStart + 2.8, x: CL_G12.x + 80, y: CL_G12.y + 40, zoom: 1.24, rot: -0.6 },
  { t: T_G12_STAMP + 0.6, x: CL_G12.x + 150, y: CL_G12.y + 90, zoom: 1.18, rot: 0.4 },
  { t: T_G12_COLOR + 1.4, x: CL_G12.x + 40, y: CL_G12.y, zoom: 1.04, rot: -0.8 },
  { t: b3.voStart + 0.8, x: (CL_G12.x + CL_WIN.x) * 0.5, y: CL_WIN.y, zoom: 0.72, rot: 0 },
  { t: b3.voStart + 2.6, x: CL_WIN.x, y: CL_WIN.y + 40, zoom: 1.08, rot: 1.0 },
  { t: T_WIN_STAT + 1.0, x: CL_WIN.x, y: CL_WIN.y + 220, zoom: 0.96, rot: 0.2 },
  { t: T_WIN_STAMP + 0.9, x: CL_WIN.x + 80, y: CL_WIN.y + 60, zoom: 0.88, rot: 0 },
  // Glide onto real Eurasia GeoJSON map
  { t: b4.voStart + 0.6, x: 180, y: -40, zoom: 0.46, rot: 0 },
  { t: T_MAP_INDIA + 0.8, x: P_CHENNAI[0] + 240, y: P_CHENNAI[1] - 40, zoom: 0.88, rot: 0.5 },
  { t: T_MAP_UZB + 0.8, x: P_TASHKENT[0] + 240, y: P_TASHKENT[1] - 120, zoom: 0.86, rot: -0.5 },
  { t: b4.voEnd + 0.1, x: P_TASHKENT[0] + 300, y: P_TASHKENT[1] - 80, zoom: 0.74, rot: 0 },
  // Whip along amber string to Presidential Decree clipping
  { t: b5.voStart + 1.2, x: CL_DECREE.x, y: CL_DECREE.y, zoom: 1.18, rot: -0.9 },
  { t: T_DEC_HL + 1.1, x: CL_DECREE.x, y: CL_DECREE.y + 40, zoom: 1.28, rot: -0.2 },
  { t: T_TEAM_IN + 0.9, x: CL_TEAM.x - 40, y: CL_TEAM.y + 80, zoom: 1.06, rot: 1.1 },
  // Whip across map to Spain/Shevchenko disciplinary dossier
  { t: T_BAN_IN + 0.7, x: P_MADRID[0] - 180, y: P_MADRID[1] + 60, zoom: 0.62, rot: 0 },
  { t: T_BAN_IN + 2.5, x: CL_BAN.x, y: CL_BAN.y, zoom: 1.14, rot: 0.8 },
  { t: T_BAN_STAMP + 0.6, x: CL_BAN.x + 80, y: CL_BAN.y + 40, zoom: 1.24, rot: -0.4 },
  // Epic full-wall pull-back revealing the entire connected documentary board!
  { t: T_FULL_WALL, x: 40, y: -220, zoom: 0.25, rot: 0 },
  { t: TOTAL_DUR, x: 40, y: -220, zoom: 0.24, rot: 0 },
].sort((a, b) => a.t - b.t);

// Sound design events synced directly to visual hits
const sfxEvents = [
  { sfx: 'sub_hit', t: 0.12, gain: 0.36 },
  { sfx: 'whoosh', t: T_OPEN_END - 0.15, gain: 0.26 },
  { sfx: 'stamp', t: T_G12_STAMP, gain: 0.42 },
  { sfx: 'whoosh', t: b3.voStart - 0.1, gain: 0.24 },
  { sfx: 'chime', t: T_WIN_STAT, gain: 0.22 },
  { sfx: 'stamp', t: T_WIN_STAMP, gain: 0.36 },
  { sfx: 'paper_flip', t: b4.voStart, gain: 0.22 },
  { sfx: 'sub_hit', t: T_MAP_INDIA, gain: 0.28 },
  { sfx: 'sub_hit', t: T_MAP_UZB, gain: 0.30 },
  { sfx: 'whoosh', t: b5.voStart - 0.05, gain: 0.26 },
  { sfx: 'paper_flip', t: T_DEC_HL, gain: 0.22 },
  { sfx: 'riser', t: Math.max(0, T_BAN_STAMP - 0.85), gain: 0.24 },
  { sfx: 'stamp', t: T_BAN_STAMP, gain: 0.48 },
  { sfx: 'sub_hit', t: T_FULL_WALL - 0.6, gain: 0.32 },
];

// Preview contact-sheet timestamps (12 dramatic key moments)
const previewTimes = [
  Number((b1.voStart + 1.5).toFixed(2)),
  Number((b1.voEnd - 1.2).toFixed(2)),
  Number((b2.voStart + 2.0).toFixed(2)),
  Number((T_G12_STAMP + 0.35).toFixed(2)),
  Number((T_WIN_STAMP + 0.45).toFixed(2)),
  Number((b4.voStart + 1.2).toFixed(2)),
  Number((T_MAP_INDIA + 0.7).toFixed(2)),
  Number((T_MAP_37M + 0.9).toFixed(2)),
  Number((T_DEC_HL + 0.85).toFixed(2)),
  Number((T_TEAM_IN + 0.8).toFixed(2)),
  Number((T_BAN_STAMP + 0.35).toFixed(2)),
  Number((TOTAL_DUR - 0.8).toFixed(2)),
];

const timeline = {
  meta: {
    ...script.meta,
    engine: 'world_v2',
    duration: TOTAL_DUR,
    totalFrames: Math.ceil(TOTAL_DUR * (script.meta.fps || 30)),
  },
  // audio_master.py compatibility
  scenes: voDoc.beats.map((b) => ({
    id: b.id,
    tStart: b.tStart,
    tEnd: b.tEnd,
    voStart: b.voStart,
    voEnd: b.voEnd,
    voMp3: b.mp3,
  })),
  items,
  overlays,
  cameraShots,
  captions: buildCaptions(voDoc.beats),
  sfxEvents,
  previewTimes,
};

const outTl = path.join(__dirname, 'world_timeline.json');
fs.writeFileSync(outTl, JSON.stringify(timeline), 'utf8');

const chapTxt = [
  '00:00 The Night in Geneva',
  `${fmtT(b4.tStart)} The Map Paradox`,
  `${fmtT(b5.tStart)} The State Machine`,
  `${fmtT(b6.tStart)} Shadow Behind the Throne`,
].join('\n') + '\n';
fs.writeFileSync(path.join(__dirname, 'chapters.txt'), chapTxt, 'utf8');

function fmtT(s) {
  const sec = Math.max(0, Math.floor(s));
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

console.log(`[build_world] Built ${outTl}`);
console.log(`  Duration=${TOTAL_DUR.toFixed(2)}s (${timeline.meta.totalFrames} frames) | Features=${features.length} | Items=${items.length} | Shots=${cameraShots.length} | Captions=${timeline.captions.length}`);
console.log(`  Word cues: Qe2+=${T_G12_STAMP}s | 7.5-5.5=${T_WIN_STAT}s | India=${T_MAP_INDIA}s | Uzb=${T_MAP_UZB}s | DecreeHL=${T_DEC_HL}s | BANNED=${T_BAN_STAMP}s`);
