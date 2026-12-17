/**
 * Modular HUD Overlays, Vector Classification Badges, Comic Piece Overlays,
 * and Unified 10-Theme Color Palettes for Chess Edit Studio.
 */

export const BOARD_THEMES = {
  neutral_slate: { light: '#DFE4EA', dark: '#7C8798', glow: '#00E5FF', frame: '#232934', bg: '#0E1218' },
  sage_green: { light: '#EEEED2', dark: '#769656', glow: '#A9E34B', frame: '#2B3322', bg: '#10150E' },
  crimson_rage: { light: '#F4C7C3', dark: '#9B2226', glow: '#FF3B30', frame: '#380D10', bg: '#160709' },
  cyber_cyan: { light: '#D6F5FA', dark: '#156A87', glow: '#00F0FF', frame: '#0A2533', bg: '#071018' },
  dark_spotlight: { light: '#656E80', dark: '#272D3B', glow: '#FFD43B', frame: '#11141B', bg: '#05070B' },
  golden_finale: { light: '#FFF2B2', dark: '#CC8A14', glow: '#FFE066', frame: '#3B2806', bg: '#161106' },
  emerald_space: { light: '#B8F2D0', dark: '#0B875B', glow: '#20C997', frame: '#072A1E', bg: '#03080B' },
  magenta_neon: { light: '#FBCFE0', dark: '#9D174D', glow: '#F472B6', frame: '#32081B', bg: '#0E040C' },
  classic_wood: { light: '#F0D9B5', dark: '#B58863', glow: '#FF922B', frame: '#3D2614', bg: '#120D0A' },
  space_charcoal: { light: '#687385', dark: '#262D3B', glow: '#38BDF8', frame: '#0F141D', bg: '#04060A' },
};

const BADGE_CONFIG = {
  brilliant: { bg: '#1B9AAA', ring: '#7BF1FF', text: '!!', fs: 28 },
  great: { bg: '#4E8DF5', ring: '#A8CCFF', text: '!', fs: 32 },
  best: { bg: '#68A829', ring: '#C4F08B', text: '★', fs: 28 },
  excellent: { bg: '#7CB342', ring: '#D0F0A8', text: '✓', fs: 28 },
  good: { bg: '#6B9955', ring: '#BDE0A8', text: '✓', fs: 26 },
  book: { bg: '#8D6E63', ring: '#D7CCC8', text: '📖', fs: 22 },
  inaccuracy: { bg: '#E6B422', ring: '#FFF099', text: '?!', fs: 26 },
  mistake: { bg: '#E67E22', ring: '#FFD099', text: '?', fs: 30 },
  miss: { bg: '#EB5A46', ring: '#FFB4A8', text: '✕', fs: 26 },
  blunder: { bg: '#CA2E2E', ring: '#FF9999', text: '??', fs: 26 },
  checkmate: { bg: '#B71C1C', ring: '#FFD43B', text: '#', fs: 32 },
  crown: { bg: '#D49A00', ring: '#FFF1A8', text: '♛', fs: 28 },
};

export function getBadgeSvg(type = 'brilliant', size = 64) {
  const cfg = BADGE_CONFIG[type] || BADGE_CONFIG.brilliant;
  if (type === 'padlock') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
      <circle cx="32" cy="32" r="29" fill="#FF7A00" stroke="#FFE0A3" stroke-width="4"/>
      <path d="M22 29v-6a10 10 0 0 1 20 0v6" fill="none" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round"/>
      <rect x="18" y="29" width="28" height="20" rx="4" fill="#FFFFFF"/>
      <circle cx="32" cy="39" r="3.5" fill="#FF7A00"/>
    </svg>`;
  }
  if (type === 'hanging_q') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
      <path d="M22 22c0-7 5-11 11-11 7 0 12 4 12 11 0 5-3 8-8 10-3 2-3 4-3 7" fill="none" stroke="#111111" stroke-width="11" stroke-linecap="round"/>
      <path d="M22 22c0-7 5-11 11-11 7 0 12 4 12 11 0 5-3 8-8 10-3 2-3 4-3 7" fill="none" stroke="#FFFFFF" stroke-width="6" stroke-linecap="round"/>
      <circle cx="34" cy="50" r="6" fill="#111111"/>
      <circle cx="34" cy="50" r="3.5" fill="#FFFFFF"/>
    </svg>`;
  }
  if (type === 'white_flag') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
      <rect x="14" y="10" width="5" height="46" rx="2" fill="#D9D9D9" stroke="#111" stroke-width="2"/>
      <path d="M19 12 C28 9, 36 16, 48 13 L46 31 C36 34, 28 27, 19 30 Z" fill="#FFFFFF" stroke="#111111" stroke-width="3"/>
    </svg>`;
  }
  return `<svg width="${size}" height="${size}" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
    <circle cx="32" cy="32" r="28" fill="${cfg.bg}" stroke="${cfg.ring}" stroke-width="4.5"/>
    <text x="32" y="34" text-anchor="middle" dominant-baseline="central" fill="#FFFFFF" font-family="Anton, Oswald, sans-serif" font-weight="900" font-size="${cfg.fs}" letter-spacing="-1">${cfg.text}</text>
  </svg>`;
}

export function getComicPieceOverlaySvg(emotion = 'dizzy', size = 84) {
  if (emotion === 'dizzy') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 96 64" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="48" cy="22" rx="34" ry="11" fill="none" stroke="#FFD43B" stroke-width="3.5" stroke-dasharray="10 6"/>
      <polygon points="16,14 19,20 25,20 20,24 22,30 16,26 10,30 12,24 7,20 13,20" fill="#FFD43B" stroke="#111" stroke-width="1.5"/>
      <polygon points="80,14 83,20 89,20 84,24 86,30 80,26 74,30 76,24 71,20 77,20" fill="#00F0FF" stroke="#111" stroke-width="1.5"/>
      <rect x="27" y="40" width="42" height="14" rx="5" transform="rotate(-10 48 47)" fill="#F8F9FA" stroke="#111" stroke-width="2.5"/>
      <line x1="42" y1="43" x2="46" y2="52" stroke="#D9534F" stroke-width="2.5"/>
      <line x1="50" y1="42" x2="54" y2="51" stroke="#D9534F" stroke-width="2.5"/>
    </svg>`;
  }
  if (emotion === 'sweat') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
      <path d="M46 12 C52 24, 54 32, 46 36 C38 32, 40 24, 46 12 Z" fill="#4DD0FF" stroke="#111" stroke-width="2.5"/>
      <circle cx="44" cy="27" r="2.2" fill="#FFFFFF"/>
    </svg>`;
  }
  if (emotion === 'crown') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 72 48" xmlns="http://www.w3.org/2000/svg">
      <path d="M10 38 L6 12 L24 24 L36 6 L48 24 L66 12 L62 38 Z" fill="#FFD43B" stroke="#111" stroke-width="3" stroke-linejoin="round"/>
      <circle cx="36" cy="7" r="4" fill="#FFF"/>
    </svg>`;
  }
  return '';
}

/**
 * Archetype A HUD 1: 5-Pawn Target Hunt + Red X eliminations + Timer ring.
 */
export function renderTargetHuntHud(hud) {
  const total = hud.totalTargets ?? 5;
  const eliminated = hud.eliminated ?? 0;
  const timerProgress = Math.max(0, Math.min(1, hud.timerProgress ?? 0.65));
  const label = hud.label ?? 'TARGET HUNT';
  const r = 24;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - timerProgress);

  let iconsHtml = '';
  for (let i = 0; i < total; i++) {
    const dead = i < eliminated;
    const isSlashing = hud.slashIndex === i;
    iconsHtml += `
      <div class="hunt-slot ${dead ? 'dead' : ''} ${isSlashing ? 'slashing' : ''}" style="position:relative;width:68px;height:68px;display:flex;align-items:center;justify-content:center;">
        <img src="../../assets/pieces/bP.svg" style="width:58px;height:58px;filter:${dead ? 'grayscale(1) opacity(0.35)' : 'drop-shadow(0 3px 6px rgba(0,0,0,0.7))'};"/>
        ${dead ? `<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#FF2A2A;font-family:Anton,sans-serif;font-size:60px;font-weight:900;text-shadow:0 0 8px #000,0 0 14px #FF2A2A;line-height:1;">✕</div>` : ''}
      </div>
    `;
  }

  return `
    <div style="display:flex;align-items:center;gap:16px;background:rgba(8,12,20,0.92);border:2.5px solid rgba(255,255,255,0.28);border-radius:22px;padding:16px 28px;box-shadow:0 12px 34px rgba(0,0,0,0.7);">
      <div style="font-family:Oswald,sans-serif;font-weight:800;font-size:28px;letter-spacing:1.8px;color:#00F0FF;text-transform:uppercase;margin-right:4px;">${label}</div>
      <div style="display:flex;align-items:center;gap:8px;">${iconsHtml}</div>
      <div style="position:relative;width:68px;height:68px;margin-left:8px;display:flex;align-items:center;justify-content:center;">
        <svg width="68" height="68" viewBox="0 0 58 58" style="transform:rotate(-90deg);">
          <circle cx="29" cy="29" r="${r}" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="5.5"/>
          <circle cx="29" cy="29" r="${r}" fill="none" stroke="${timerProgress < 0.25 ? '#FF3B30' : '#00F0FF'}" stroke-width="5.5" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}" stroke-linecap="round"/>
        </svg>
        <span style="position:absolute;font-family:JetBrainsMono,monospace;font-weight:900;font-size:22px;color:#FFFFFF;">${total - eliminated}</span>
      </div>
    </div>
  `;
}

/**
 * Archetype A HUD 2: Boss Fight HP Bar (Black King + 6 Red Segmented Bars).
 */
export function renderBossHpHud(hud) {
  const maxHp = hud.maxHp ?? 6;
  const hp = Math.max(0, Math.min(maxHp, hud.hp ?? 3));
  const title = hud.title ?? 'BOSS: BLACK KING';

  let segs = '';
  for (let i = 0; i < maxHp; i++) {
    const filled = i < hp;
    segs += `<div style="flex:1;height:26px;border-radius:6px;background:${filled ? 'linear-gradient(180deg,#FF5252 0%,#B71C1C 100%)' : 'rgba(255,255,255,0.12)'};border:1.5px solid ${filled ? '#FFB4B4' : 'rgba(255,255,255,0.22)'};box-shadow:${filled ? '0 0 14px rgba(255,40,40,0.65)' : 'none'};"></div>`;
  }

  return `
    <div style="display:flex;align-items:center;gap:18px;background:linear-gradient(90deg,rgba(45,8,12,0.94),rgba(16,18,26,0.94));border:3px solid #FF3B30;border-radius:22px;padding:16px 28px;min-width:680px;box-shadow:0 12px 40px rgba(255,40,40,0.4);">
      <div style="width:76px;height:76px;border-radius:16px;background:rgba(255,59,48,0.2);border:2.5px solid #FF6B6B;display:flex;align-items:center;justify-content:center;">
        <img src="../../assets/pieces/bK.svg" style="width:62px;height:62px;filter:drop-shadow(0 0 8px #FF3B30);"/>
      </div>
      <div style="flex:1;display:flex;flex-direction:column;gap:10px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span style="font-family:Anton,sans-serif;font-size:32px;letter-spacing:1.4px;color:#FFE3E3;">${title}</span>
          <span style="font-family:JetBrainsMono,monospace;font-weight:900;font-size:26px;color:#FF8787;">${hp}/${maxHp} HP</span>
        </div>
        <div style="display:flex;gap:8px;">${segs}</div>
      </div>
    </div>
  `;
}

/**
 * Archetype C HUD: Escalating CHECK xN / COMBO xN + Material Diff Pill.
 */
export function renderComboHud(hud) {
  const combo = hud.combo ?? 0;
  const label = hud.label ?? (hud.isCheckStreak ? 'CHECK' : 'COMBO');
  const mat = hud.materialText ?? null;
  const isGold = combo >= 8;
  const accent = isGold ? '#FFD43B' : '#00F0FF';

  return `
    <div style="display:flex;flex-direction:column;align-items:center;gap:10px;">
      <div style="display:inline-flex;align-items:baseline;gap:14px;background:rgba(8,12,20,0.9);border:3.5px solid ${accent};border-radius:20px;padding:12px 34px;box-shadow:0 0 32px ${accent}66, 0 12px 26px rgba(0,0,0,0.65);">
        <span style="font-family:Anton,sans-serif;font-size:56px;letter-spacing:2px;color:#FFFFFF;text-shadow:0 4px 12px rgba(0,0,0,0.9);">${label}</span>
        <span style="font-family:Anton,sans-serif;font-size:66px;color:${accent};text-shadow:0 0 22px ${accent};">x${combo}</span>
      </div>
      ${mat ? `<div style="font-family:JetBrainsMono,monospace;font-weight:900;font-size:28px;color:${mat.startsWith('+') ? '#69DB7C' : '#FF8787'};background:rgba(0,0,0,0.88);padding:7px 20px;border-radius:12px;border:2px solid rgba(255,255,255,0.28);">MATERIAL ${mat}</div>` : ''}
    </div>
  `;
}

/**
 * Archetype C Organic Mid-Video LIKE / SUBSCRIBE Pill (~27s).
 */
export function renderOrganicCta(cta) {
  const text = cta.text ?? 'ENJOYING THIS COMBO? LIKE & SUBSCRIBE';
  return `
    <div style="display:inline-flex;align-items:center;gap:16px;background:rgba(12,17,26,0.94);border:2.5px solid #00F0FF;border-radius:999px;padding:14px 32px;box-shadow:0 10px 30px rgba(0,240,255,0.36);">
      <span style="display:inline-flex;align-items:center;justify-content:center;width:38px;height:38px;border-radius:50%;background:#FF2E4C;color:#FFF;font-family:Anton,sans-serif;font-size:22px;">▶</span>
      <span style="font-family:Oswald,sans-serif;font-weight:800;font-size:28px;letter-spacing:1.5px;color:#FFFFFF;">${text}</span>
    </div>
  `;
}
