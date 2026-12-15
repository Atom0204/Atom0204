import crypto from 'node:crypto';
import { buildSvg, escapeXml } from './font.mjs';
import { renderIconSvg } from './icons.mjs';
import { buildPixelNameGrid } from './pixelfont.mjs';
import { PORTRAIT_SHADES } from './portrait.mjs';

function shortHash(text) {
  return crypto.createHash('sha1').update(text).digest('hex').slice(0, 7);
}

function wrapText(text, maxChars, maxLines = 2) {
  const words = String(text || '').trim().split(/\s+/);
  const lines = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) {
        // Fill remaining words into last line and truncate cleanly if needed
        continue;
      }
    }
  }
  if (current) lines.push(current);

  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    if (last.length > maxChars - 1) {
      last = last.slice(0, maxChars - 1).trimEnd();
    }
    kept[maxLines - 1] = `${last}...`;
    return kept;
  }

  if (lines[maxLines - 1] && lines[maxLines - 1].length > maxChars) {
    lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, maxChars - 3).trimEnd()}...`;
  }
  return lines;
}

function formatShortDate(iso) {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00Z`);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

function cardFrame(width, height, t) {
  return `<rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="14" fill="${t.card}" stroke="${t.border}" stroke-width="2" />`;
}

function sampleBadge(x, y, t, isSample) {
  if (!isSample) return { svg: '', reg: '' };
  const label = 'Sample data';
  const w = 96;
  const h = 22;
  return {
    reg: label,
    svg: `
      <g class="fade-in">
        <rect x="${x - w}" y="${y}" width="${w}" height="${h}" rx="4" fill="${t.squares[0]}" stroke="${t.border}" stroke-width="1" />
        <text x="${x - w / 2}" y="${y + 15}" text-anchor="middle" font-size="11" font-weight="400" fill="${t.secondary}">${label}</text>
      </g>`
  };
}

function headerGridSquareColors(t, mode) {
  const empty = t.squares[0];
  const shades = PORTRAIT_SHADES[mode];
  return { empty, shades };
}

/**
 * 1. HEADER CARD (1280 x 420)
 */
export async function renderHeaderCard(config, portraitGrid, mode) {
  const width = 1280;
  const height = 420;
  const t = config.theme[mode];
  const { empty, shades } = headerGridSquareColors(t, mode);

  // Left: NxN portrait grid (64x64)
  const pSize = portraitGrid.length;
  const pX = 44;
  const pY = 40;
  const pArea = 338.5;
  const pGap = pSize > 48 ? 1.0 : 1.5;
  const pStep = (pArea + pGap) / pSize;
  const pCell = +(pStep - pGap).toFixed(2);
  const pRx = pSize > 48 ? 1.1 : 1.8;

  const portraitRects = [];
  for (let y = 0; y < pSize; y++) {
    for (let x = 0; x < pSize; x++) {
      const val = portraitGrid[y][x];
      const fill = val < 0 ? empty : shades[val];
      const wave = Math.min(39, Math.floor(((x + y) / ((pSize - 1) * 2)) * 40));
      const rx = (pX + x * pStep).toFixed(1);
      const ry = (pY + y * pStep).toFixed(1);
      const opAttr = val < 0 ? ' fill-opacity="0.55"' : '';
      portraitRects.push(`<rect class="ps w${wave}" x="${rx}" y="${ry}" width="${pCell}" height="${pCell}" rx="${pRx}" fill="${fill}"${opAttr} />`);
    }
  }

  // Right: 5x7 pixel font name on contribution grid
  const { mask, rows, cols } = buildPixelNameGrid(config.shortName, { minCols: 43, rows: 11 });
  const gX = 436;
  const gY = 58;
  const gCell = 15;
  const gGap = 3.5;
  const gStep = gCell + gGap;

  const bgFinish = empty;
  const nameFinish = mode === 'light' ? t.squares[4] : t.squares[4];
  const nameMid = t.squares[3];
  const sweepGlow = mode === 'light' ? '#A855F7' : '#E9D5FF';

  const randPalette = [t.squares[0], t.squares[1], t.squares[2], t.squares[3]];
  const nameGridRects = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const isName = mask[r][c];
      const rx = (gX + c * gStep).toFixed(1);
      const ry = (gY + r * gStep).toFixed(1);
      // Deterministic pseudo-random contribution shade 0..3
      const h = ((r * 73 + c * 179 + 31) * 2654435761) >>> 0;
      const tier = h % 10 < 4 ? 0 : h % 10 < 7 ? 1 : h % 10 < 9 ? 2 : 3;
      if (isName) {
        nameGridRects.push(`<rect class="ns nt${tier} c${c}" x="${rx}" y="${ry}" width="${gCell}" height="${gCell}" rx="3" fill="${nameFinish}" />`);
      } else {
        nameGridRects.push(`<rect class="bs bt${tier} c${c}" x="${rx}" y="${ry}" width="${gCell}" height="${gCell}" rx="3" fill="${bgFinish}" fill-opacity="0.55" />`);
      }
    }
  }

  const waveCss = Array.from({ length: 40 }, (_, i) => `.w${i} { animation-delay: ${(i * 0.036).toFixed(3)}s; }`).join('\n');
  const colCss = Array.from({ length: cols }, (_, c) => `.c${c} { animation-delay: ${(c * 0.028).toFixed(3)}s; }`).join('\n');

  const bgKeyframes = randPalette
    .map(
      (randCol, tier) => `
    @keyframes bgBuild${tier} {
      0% { opacity: 0; transform: scale(0.3); fill: ${randCol}; fill-opacity: 0.9; }
      4% { opacity: 1; transform: scale(1); fill: ${randCol}; fill-opacity: 0.95; }
      11% { opacity: 1; transform: scale(1); fill: ${randCol}; fill-opacity: 0.85; }
      18% { opacity: 1; transform: scale(1); fill: ${bgFinish}; fill-opacity: 0.55; }
      84% { opacity: 1; transform: scale(1); fill: ${bgFinish}; fill-opacity: 0.55; }
      91% { opacity: 0; transform: scale(0.35); fill: ${bgFinish}; fill-opacity: 0.55; }
      100% { opacity: 0; transform: scale(0.35); fill: ${randCol}; fill-opacity: 0.55; }
    }
    .bt${tier} { animation-name: bgBuild${tier}; }`
    )
    .join('\n');

  const nameKeyframes = randPalette
    .map(
      (randCol, tier) => `
    @keyframes nameBuild${tier} {
      0% { opacity: 0; transform: scale(0.3); fill: ${randCol}; }
      4% { opacity: 1; transform: scale(1); fill: ${randCol}; }
      10% { opacity: 1; transform: scale(1); fill: ${randCol}; }
      16% { opacity: 1; transform: scale(1.06); fill: ${nameMid}; }
      21% { opacity: 1; transform: scale(1.1); fill: ${sweepGlow}; }
      27% { opacity: 1; transform: scale(1); fill: ${nameFinish}; }
      84% { opacity: 1; transform: scale(1); fill: ${nameFinish}; }
      91% { opacity: 0; transform: scale(0.35); fill: ${nameFinish}; }
      100% { opacity: 0; transform: scale(0.35); fill: ${randCol}; }
    }
    .nt${tier} { animation-name: nameBuild${tier}; }`
    )
    .join('\n');

  const css = `
    .ps {
      transform-box: fill-box;
      transform-origin: center;
      opacity: 1;
      animation: popSquare 12s cubic-bezier(0.22, 1, 0.36, 1) infinite both;
    }
    .ns, .bs {
      transform-box: fill-box;
      transform-origin: center;
      opacity: 1;
      animation-duration: 12s;
      animation-timing-function: ease-in-out;
      animation-iteration-count: infinite;
      animation-fill-mode: both;
    }
    .meta-line {
      opacity: 1;
      animation: metaReveal 12s ease-out infinite both;
      animation-delay: 0.6s;
    }
    @keyframes popSquare {
      0% { opacity: 0; transform: scale(0.25); }
      4% { opacity: 1; transform: scale(1.08); }
      7% { opacity: 1; transform: scale(1); }
      84% { opacity: 1; transform: scale(1); }
      91% { opacity: 0; transform: scale(0.3); }
      100% { opacity: 0; transform: scale(0.3); }
    }
    @keyframes metaReveal {
      0% { opacity: 0; transform: translateY(8px); }
      8% { opacity: 1; transform: translateY(0); }
      84% { opacity: 1; transform: translateY(0); }
      91% { opacity: 0; transform: translateY(4px); }
      100% { opacity: 0; transform: translateY(4px); }
    }
    ${bgKeyframes}
    ${nameKeyframes}
    ${waveCss}
    ${colCss}
  `;

  const roleText = config.role;
  const roleFontSize = roleText.length > 62 ? 15 : 18;
  const locText = config.location;
  const userTag = `@${config.username}`;

  const body = `
  ${cardFrame(width, height, t)}
  <rect x="34" y="30" width="358.5" height="358.5" rx="10" fill="${t.card}" stroke="${t.border}" stroke-width="1.5" />
  <g>
    ${portraitRects.join('\n    ')}
  </g>
  <g>
    ${nameGridRects.join('\n    ')}
  </g>
  <g class="meta-line">
    <rect x="${gX}" y="286" width="10" height="10" rx="2" fill="${t.squares[3]}" />
    <text x="${gX + 22}" y="296" font-size="${roleFontSize}" font-weight="700" fill="${t.text}">${escapeXml(roleText)}</text>
    <rect x="${gX}" y="324" width="10" height="10" rx="2" fill="${t.squares[2]}" />
    <text x="${gX + 22}" y="334" font-size="15" font-weight="400" fill="${t.secondary}">${escapeXml(locText)}</text>
    <rect x="1084" y="317" width="144" height="28" rx="6" fill="${t.squares[0]}" stroke="${t.border}" stroke-width="1" />
    <text x="1156" y="336" text-anchor="middle" font-size="13" font-weight="700" fill="${t.text}">${escapeXml(userTag)}</text>
  </g>
  `;

  return buildSvg({
    width,
    height,
    title: `${config.shortName} - ${config.role}`,
    css,
    body,
    charsRegular: locText,
    charsBold: roleText + userTag
  });
}

/**
 * 2. ABOUT CARD (1280 x 300) - git log --graph
 */
export async function renderAboutCard(config, mode) {
  const width = 1280;
  const height = 300;
  const t = config.theme[mode];
  const commits = config.about.slice(0, 4);

  const startY = 96;
  const rowGap = 48;
  const lineX = 56;
  const lineStartY = startY;
  const lineEndY = startY + (commits.length - 1) * rowGap;
  const lineLen = lineEndY - lineStartY;

  let regularChars = 'git log --graph --oneline';
  let boldChars = 'ABOUT';
  const rowsSvg = [];

  commits.forEach((c, i) => {
    const cy = startY + i * rowGap;
    const hash = shortHash(`${c.message}|${c.date}`);
    const refText = c.ref ? ` (${c.ref})` : '';
    const msg = c.message;
    const date = c.date;

    regularChars += hash + msg + date;
    boldChars += refText + hash;

    const refBadgeW = c.ref ? refText.length * 8.4 + 14 : 0;
    const msgX = 166 + (c.ref ? refBadgeW + 10 : 0);

    rowsSvg.push(`
    <g class="commit-row r${i}">
      <rect x="${lineX - 6}" y="${cy - 6}" width="12" height="12" rx="3" fill="${i === 0 ? t.squares[4] : t.squares[3]}" stroke="${t.card}" stroke-width="2" />
      <text x="86" y="${cy + 5}" font-size="14" font-weight="700" fill="${t.squares[3]}">${escapeXml(hash)}</text>
      ${
        c.ref
          ? `<rect x="160" y="${cy - 12}" width="${refBadgeW}" height="22" rx="4" fill="${t.squares[0]}" stroke="${t.squares[3]}" stroke-width="1" />
             <text x="${160 + refBadgeW / 2}" y="${cy + 4}" text-anchor="middle" font-size="12" font-weight="700" fill="${t.squares[4]}">${escapeXml(refText.trim())}</text>`
          : ''
      }
      <text x="${msgX}" y="${cy + 5}" font-size="15" font-weight="400" fill="${t.text}">${escapeXml(msg)}</text>
      <text x="1236" y="${cy + 5}" text-anchor="end" font-size="13" font-weight="400" fill="${t.secondary}">${escapeXml(date)}</text>
    </g>`);
  });

  const css = `
    .branch-line {
      stroke-dasharray: ${lineLen};
      stroke-dashoffset: 0;
      animation: drawBranch 12s ease-in-out infinite both;
    }
    .commit-row {
      opacity: 1;
      transform-box: fill-box;
      transform-origin: left center;
      animation: rowPop 12s cubic-bezier(0.22, 1, 0.36, 1) infinite both;
    }
    .r0 { animation-delay: 0.05s; }
    .r1 { animation-delay: 0.55s; }
    .r2 { animation-delay: 1.05s; }
    .r3 { animation-delay: 1.55s; }
    @keyframes drawBranch {
      0% { stroke-dashoffset: ${lineLen}; opacity: 0; }
      2% { stroke-dashoffset: ${lineLen}; opacity: 1; }
      18% { stroke-dashoffset: 0; opacity: 1; }
      85% { stroke-dashoffset: 0; opacity: 1; }
      92% { stroke-dashoffset: 0; opacity: 0; }
      100% { stroke-dashoffset: ${lineLen}; opacity: 0; }
    }
    @keyframes rowPop {
      0% { opacity: 0; transform: translateX(-10px); }
      4% { opacity: 1; transform: translateX(0); }
      84% { opacity: 1; transform: translateX(0); }
      91% { opacity: 0; transform: translateX(6px); }
      100% { opacity: 0; transform: translateX(-10px); }
    }
  `;

  const body = `
  ${cardFrame(width, height, t)}
  <rect x="36" y="28" width="12" height="12" rx="2.5" fill="${t.squares[3]}" />
  <rect x="54" y="28" width="12" height="12" rx="2.5" fill="${t.squares[2]}" />
  <rect x="72" y="28" width="12" height="12" rx="2.5" fill="${t.squares[1]}" />
  <text x="100" y="39" font-size="13" font-weight="700" fill="${t.secondary}">ABOUT</text>
  <text x="160" y="39" font-size="13" font-weight="400" fill="${t.secondary}">git log --graph --oneline</text>
  <line x1="36" y1="58" x2="1244" y2="58" stroke="${t.border}" stroke-width="1" />
  <line class="branch-line" x1="${lineX}" y1="${lineStartY}" x2="${lineX}" y2="${lineEndY}" stroke="${t.squares[2]}" stroke-width="3" stroke-linecap="round" />
  ${rowsSvg.join('\n  ')}
  `;

  return buildSvg({
    width,
    height,
    title: 'About - git log graph',
    css,
    body,
    charsRegular: regularChars,
    charsBold: boldChars
  });
}

/**
 * 3. STACK CARD (1280 x 368) - 8 square tiles per row, flipping in one by one
 */
export async function renderStackCard(config, mode) {
  const width = 1280;
  const height = 368;
  const t = config.theme[mode];
  const tools = config.stack.slice(0, 16);

  const cols = 8;
  const tile = 120;
  const gap = 34;
  const startX = 41; // 41 + 8*120 + 7*34 + 41 = 1280
  const startY = 84;
  const rowGap = 24;

  let regularChars = `${tools.length} tools`;
  let boldChars = 'TECH STACK';
  const tilesSvg = [];
  const delayCss = [];

  tools.forEach((tool, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const x = startX + c * (tile + gap);
    const y = startY + r * (tile + rowGap);
    regularChars += tool.name;

    const iconColor = mode === 'light' ? t.text : t.text;
    const accentDot = t.squares[3];
    const iconMarkup = renderIconSvg(tool.icon, {
      x: x + (tile - 38) / 2,
      y: y + 24,
      size: 38,
      color: iconColor
    });

    delayCss.push(`.st${idx} { animation-delay: ${(idx * 0.11).toFixed(2)}s; }`);
    tilesSvg.push(`
    <g class="stack-tile st${idx}">
      <rect x="${x}" y="${y}" width="${tile}" height="${tile}" rx="10" fill="${t.squares[0]}" stroke="${t.border}" stroke-width="1.5" />
      <rect x="${x + 10}" y="${y + 10}" width="6" height="6" rx="1.5" fill="${accentDot}" />
      ${iconMarkup}
      <text x="${x + tile / 2}" y="${y + 96}" text-anchor="middle" font-size="13" font-weight="400" fill="${t.text}">${escapeXml(tool.name)}</text>
    </g>`);
  });

  const css = `
    .stack-tile {
      opacity: 1;
      transform-box: fill-box;
      transform-origin: center;
      animation: flipTile 12s cubic-bezier(0.22, 1, 0.36, 1) infinite both;
    }
    @keyframes flipTile {
      0% { opacity: 0; transform: scaleX(0.05) scaleY(0.92); }
      4% { opacity: 1; transform: scaleX(1.04) scaleY(1); }
      7% { opacity: 1; transform: scaleX(1) scaleY(1); }
      84% { opacity: 1; transform: scaleX(1) scaleY(1); }
      91% { opacity: 0; transform: scaleX(0.1) scaleY(0.92); }
      100% { opacity: 0; transform: scaleX(0.05) scaleY(0.92); }
    }
    ${delayCss.join('\n    ')}
  `;

  const body = `
  ${cardFrame(width, height, t)}
  <rect x="41" y="28" width="12" height="12" rx="2.5" fill="${t.squares[4]}" />
  <rect x="59" y="28" width="12" height="12" rx="2.5" fill="${t.squares[3]}" />
  <rect x="77" y="28" width="12" height="12" rx="2.5" fill="${t.squares[2]}" />
  <text x="104" y="39" font-size="14" font-weight="700" fill="${t.text}">TECH STACK</text>
  <text x="1239" y="39" text-anchor="end" font-size="13" font-weight="400" fill="${t.secondary}">${tools.length} tools</text>
  <line x1="41" y1="58" x2="1239" y2="58" stroke="${t.border}" stroke-width="1" />
  ${tilesSvg.join('\n  ')}
  `;

  return buildSvg({
    width,
    height,
    title: 'Tech Stack',
    css,
    body,
    charsRegular: regularChars,
    charsBold: boldChars
  });
}

/**
 * 4. STATS CARD (630 x 340) - Towers of stacked square blocks on log scale
 */
export async function renderStatsCard(config, githubPayload, mode) {
  const width = 630;
  const height = 340;
  const t = config.theme[mode];
  const { isSample, data } = githubPayload;
  const s = data.stats;

  const metrics = [
    { label: 'Commits', value: s.commits ?? 0 },
    { label: 'PRs', value: s.prs ?? 0 },
    { label: 'Issues', value: s.issues ?? 0 },
    { label: 'Stars', value: s.stars ?? 0 },
    { label: 'Repos', value: s.repos ?? 0 }
  ];

  const maxBlocks = 9;
  const scaleRef = Math.max(100, ...metrics.map((m) => m.value));
  const blockSize = 16;
  const blockGap = 4;
  const colPitch = 104;
  const baseX = 74;
  const baseY = 276;

  let regularChars = '';
  let boldChars = 'GITHUB STATS';
  const badge = sampleBadge(598, 22, t, isSample);
  regularChars += badge.reg;

  const towersSvg = [];
  const blockDelays = [];
  let delayIdx = 0;

  metrics.forEach((m, colIdx) => {
    const cx = baseX + colIdx * colPitch + 18;
    const filled =
      m.value <= 0
        ? 0
        : Math.max(1, Math.min(maxBlocks, Math.round((Math.log10(m.value + 1) / Math.log10(scaleRef + 1)) * maxBlocks)));

    regularChars += m.label;
    boldChars += String(m.value);

    // Draw ghost outline slots + filled 2-wide square block tower
    const blocks = [];
    for (let lvl = 0; lvl < maxBlocks; lvl++) {
      const by = baseY - (lvl + 1) * (blockSize + blockGap);
      const bx1 = cx - blockSize - 2;
      const bx2 = cx + 2;

      if (lvl < filled) {
        const shadeIdx = Math.min(4, 1 + Math.floor((lvl / Math.max(1, maxBlocks - 1)) * 3.99));
        const fill = t.squares[shadeIdx];
        const d1 = (colIdx * 0.14 + lvl * 0.08).toFixed(2);
        const cls = `blk b${delayIdx++}`;
        blockDelays.push(`.${cls.split(' ')[1]} { animation-delay: ${d1}s; }`);
        blocks.push(`<rect class="${cls}" x="${bx1}" y="${by}" width="${blockSize}" height="${blockSize}" rx="3" fill="${fill}" />`);
        blocks.push(`<rect class="${cls}" x="${bx2}" y="${by}" width="${blockSize}" height="${blockSize}" rx="3" fill="${fill}" />`);
      } else {
        blocks.push(`<rect x="${bx1}" y="${by}" width="${blockSize}" height="${blockSize}" rx="3" fill="${t.squares[0]}" fill-opacity="0.35" />`);
        blocks.push(`<rect x="${bx2}" y="${by}" width="${blockSize}" height="${blockSize}" rx="3" fill="${t.squares[0]}" fill-opacity="0.35" />`);
      }
    }

    const topY = baseY - filled * (blockSize + blockGap) - 10;
    const numCls = `num-pop np${colIdx}`;
    blockDelays.push(`.np${colIdx} { animation-delay: ${(colIdx * 0.14 + Math.max(1, filled) * 0.08 + 0.05).toFixed(2)}s; }`);

    towersSvg.push(`
    <g>
      ${blocks.join('\n      ')}
      <text class="${numCls}" x="${cx}" y="${topY}" text-anchor="middle" font-size="16" font-weight="700" fill="${t.text}">${escapeXml(m.value)}</text>
      <text x="${cx}" y="304" text-anchor="middle" font-size="13" font-weight="400" fill="${t.secondary}">${escapeXml(m.label)}</text>
    </g>`);
  });

  const css = `
    .blk {
      opacity: 1;
      transform-box: fill-box;
      transform-origin: center;
      animation: dropBlock 12s cubic-bezier(0.22, 1, 0.36, 1) infinite both;
    }
    .num-pop {
      opacity: 1;
      transform-box: fill-box;
      transform-origin: center;
      animation: popNum 12s ease-out infinite both;
    }
    .fade-in {
      opacity: 1;
    }
    @keyframes dropBlock {
      0% { opacity: 0; transform: translateY(-28px) scale(0.75); }
      4% { opacity: 1; transform: translateY(2px) scale(1); }
      6% { opacity: 1; transform: translateY(0) scale(1); }
      84% { opacity: 1; transform: translateY(0) scale(1); }
      91% { opacity: 0; transform: translateY(8px) scale(0.7); }
      100% { opacity: 0; transform: translateY(-28px) scale(0.75); }
    }
    @keyframes popNum {
      0% { opacity: 0; transform: translateY(-8px); }
      5% { opacity: 1; transform: translateY(0); }
      84% { opacity: 1; transform: translateY(0); }
      91% { opacity: 0; transform: translateY(-4px); }
      100% { opacity: 0; transform: translateY(-8px); }
    }
    ${blockDelays.join('\n    ')}
  `;

  const body = `
  ${cardFrame(width, height, t)}
  <rect x="32" y="26" width="12" height="12" rx="2.5" fill="${t.squares[3]}" />
  <rect x="50" y="26" width="12" height="12" rx="2.5" fill="${t.squares[2]}" />
  <text x="74" y="37" font-size="14" font-weight="700" fill="${t.text}">GITHUB STATS</text>
  ${badge.svg}
  <line x1="32" y1="54" x2="598" y2="54" stroke="${t.border}" stroke-width="1" />
  <line x1="48" y1="${baseY + 2}" x2="582" y2="${baseY + 2}" stroke="${t.border}" stroke-width="1.5" />
  ${towersSvg.join('\n  ')}
  `;

  return buildSvg({
    width,
    height,
    title: 'GitHub Stats',
    css,
    body,
    charsRegular: regularChars,
    charsBold: boldChars
  });
}

function allocateHundredSquares(languages) {
  const clean = (languages || []).filter((l) => l.size > 0);
  if (clean.length === 0) {
    return [{ name: 'Code', percentage: 100, squares: 100 }];
  }
  const top = clean.slice(0, 4);
  const rest = clean.slice(4);
  const items = top.map((l) => ({ name: l.name, size: l.size }));
  if (rest.length > 0) {
    items.push({ name: 'Other', size: rest.reduce((sum, r) => sum + r.size, 0) });
  }
  const total = items.reduce((sum, i) => sum + i.size, 0);
  const raw = items.map((i) => ({
    ...i,
    exact: (i.size / total) * 100,
    floor: Math.floor((i.size / total) * 100)
  }));
  let remainder = 100 - raw.reduce((s, r) => s + r.floor, 0);
  const byFrac = [...raw].sort((a, b) => (b.exact - b.floor) - (a.exact - a.floor));
  for (let i = 0; i < remainder; i++) {
    byFrac[i % byFrac.length].floor += 1;
  }
  return raw.map((r) => ({
    name: r.name,
    percentage: Math.round(r.exact * 10) / 10,
    squares: r.floor
  }));
}

/**
 * 5. LANGUAGES CARD (630 x 340) - 10x10 grid where each square is 1%, with legend
 */
export async function renderLanguagesCard(config, githubPayload, mode) {
  const width = 630;
  const height = 340;
  const t = config.theme[mode];
  const { isSample, data } = githubPayload;

  const allocated = allocateHundredSquares(data.languages);
  const palette = [t.squares[4], t.squares[3], t.squares[2], t.squares[1], t.secondary];

  // Expand into 100 cells
  const cells = [];
  allocated.forEach((lang, idx) => {
    const color = palette[idx % palette.length];
    for (let k = 0; k < lang.squares; k++) {
      cells.push({ color, langIdx: idx });
    }
  });
  while (cells.length < 100) {
    cells.push({ color: t.squares[0], langIdx: 4 });
  }

  const gridX = 40;
  const gridY = 82;
  const sq = 18;
  const gap = 4;
  const step = sq + gap;

  const gridRects = [];
  const delayCss = [];
  for (let i = 0; i < 100; i++) {
    const r = Math.floor(i / 10);
    const c = i % 10;
    const x = gridX + c * step;
    const y = gridY + r * step;
    // Group delays into 50 steps (2 squares per step) for crisp CSS
    const stepIdx = Math.floor(i / 2);
    if (i % 2 === 0) {
      delayCss.push(`.lq${stepIdx} { animation-delay: ${(stepIdx * 0.042).toFixed(3)}s; }`);
    }
    gridRects.push(
      `<rect class="lang-sq lq${stepIdx}" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="3.5" fill="${cells[i].color}" />`
    );
  }

  let regularChars = '1 square = 1%';
  let boldChars = 'LANGUAGES';
  const badge = sampleBadge(598, 22, t, isSample);
  regularChars += badge.reg;

  const legendX = 304;
  const legendY = 96;
  const legendSvg = allocated.map((lang, idx) => {
    const ly = legendY + idx * 42;
    const color = palette[idx % palette.length];
    const pctStr = `${lang.squares}%`;
    regularChars += lang.name;
    boldChars += pctStr;
    return `
    <g class="leg-item lg${idx}">
      <rect x="${legendX}" y="${ly}" width="16" height="16" rx="3.5" fill="${color}" />
      <text x="${legendX + 28}" y="${ly + 13}" font-size="14" font-weight="400" fill="${t.text}">${escapeXml(lang.name)}</text>
      <text x="588" y="${ly + 13}" text-anchor="end" font-size="14" font-weight="700" fill="${t.text}">${escapeXml(pctStr)}</text>
      <line x1="${legendX}" y1="${ly + 26}" x2="588" y2="${ly + 26}" stroke="${t.border}" stroke-width="1" stroke-opacity="0.65" />
    </g>`;
  });

  const legDelayCss = allocated.map((_, idx) => `.lg${idx} { animation-delay: ${(0.25 + idx * 0.22).toFixed(2)}s; }`);

  const css = `
    .lang-sq {
      opacity: 1;
      transform-box: fill-box;
      transform-origin: center;
      animation: fillCell 12s cubic-bezier(0.22, 1, 0.36, 1) infinite both;
    }
    .leg-item {
      opacity: 1;
      animation: legFade 12s ease-out infinite both;
    }
    @keyframes fillCell {
      0% { opacity: 0.12; transform: scale(0.35); }
      4% { opacity: 1; transform: scale(1.06); }
      7% { opacity: 1; transform: scale(1); }
      84% { opacity: 1; transform: scale(1); }
      91% { opacity: 0.12; transform: scale(0.4); }
      100% { opacity: 0.12; transform: scale(0.35); }
    }
    @keyframes legFade {
      0% { opacity: 0; transform: translateX(8px); }
      5% { opacity: 1; transform: translateX(0); }
      84% { opacity: 1; transform: translateX(0); }
      91% { opacity: 0; transform: translateX(4px); }
      100% { opacity: 0; transform: translateX(8px); }
    }
    ${delayCss.join('\n    ')}
    ${legDelayCss.join('\n    ')}
  `;

  const body = `
  ${cardFrame(width, height, t)}
  <rect x="32" y="26" width="12" height="12" rx="2.5" fill="${t.squares[4]}" />
  <rect x="50" y="26" width="12" height="12" rx="2.5" fill="${t.squares[2]}" />
  <text x="74" y="37" font-size="14" font-weight="700" fill="${t.text}">LANGUAGES</text>
  ${badge.svg}
  <line x1="32" y1="54" x2="598" y2="54" stroke="${t.border}" stroke-width="1" />
  ${gridRects.join('\n  ')}
  <text x="${gridX}" y="314" font-size="11" font-weight="400" fill="${t.secondary}">1 square = 1%</text>
  ${legendSvg.join('\n  ')}
  `;

  return buildSvg({
    width,
    height,
    title: 'Languages',
    css,
    body,
    charsRegular: regularChars,
    charsBold: boldChars
  });
}

function levelToShadeIndex(level, count) {
  if (count <= 0 || level === 'NONE') return 0;
  if (level === 'FIRST_QUARTILE') return 1;
  if (level === 'SECOND_QUARTILE') return 2;
  if (level === 'THIRD_QUARTILE') return 3;
  if (level === 'FOURTH_QUARTILE') return 4;
  return count > 6 ? 4 : count > 3 ? 3 : count > 1 ? 2 : 1;
}

/**
 * 6. STREAK CARD (1280 x 264) - Full year graph, longest streak lighting up day by day + summary stats
 */
export async function renderStreakCard(config, githubPayload, mode) {
  const width = 1280;
  const height = 264;
  const t = config.theme[mode];
  const { isSample, data } = githubPayload;
  const weeks = (data.calendar?.weeks || []).slice(-53);
  const streaks = githubPayload.streaks;

  const gridX = 40;
  const gridY = 92;
  const sq = 13;
  const gap = 3;
  const step = sq + gap; // 53 * 16 - 3 = 845

  const streakOrderMap = new Map();
  if (streaks.longest.dates.size > 0) {
    const ordered = Array.from(streaks.longest.dates).sort();
    ordered.forEach((dateStr, idx) => streakOrderMap.set(dateStr, idx));
  }

  const graphRects = [];
  const monthLabels = [];
  let lastMonth = -1;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const colDelayCss = [];
  const streakStepCss = [];
  const streakLen = Math.max(1, streaks.longest.dates.size);
  const streakPeakFill = mode === 'light' ? t.squares[3] : t.squares[4];
  const streakRing = mode === 'light' ? t.squares[4] : '#FFFFFF';

  weeks.forEach((week, wIdx) => {
    colDelayCss.push(`.wk${wIdx} { animation-delay: ${(wIdx * 0.024).toFixed(3)}s; }`);
    const days = week.contributionDays || [];
    if (days[0]?.date) {
      const m = new Date(`${days[0].date}T00:00:00Z`).getUTCMonth();
      if (m !== lastMonth && wIdx < weeks.length - 1) {
        monthLabels.push({ x: gridX + wIdx * step, label: months[m] });
        lastMonth = m;
      }
    }
    days.forEach((day) => {
      const d = day.weekday ?? new Date(`${day.date}T00:00:00Z`).getUTCDay();
      const x = gridX + wIdx * step;
      const y = gridY + d * step;
      const shadeIdx = levelToShadeIndex(day.contributionLevel, day.contributionCount);
      const baseFill = t.squares[shadeIdx];

      if (streakOrderMap.has(day.date)) {
        const sIdx = streakOrderMap.get(day.date);
        const sDelay = (1.5 + (sIdx / streakLen) * 1.35).toFixed(3);
        streakStepCss.push(`.sd${sIdx} { animation-delay: ${sDelay}s; }`);
        graphRects.push(
          `<rect class="streak-sq sd${sIdx}" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.5" fill="${streakPeakFill}" stroke="${streakRing}" stroke-width="1.2" />`
        );
      } else {
        graphRects.push(
          `<rect class="cal-sq wk${wIdx}" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.5" fill="${baseFill}" />`
        );
      }
    });
  });

  const badge = sampleBadge(1240, 22, t, isSample);
  const totalRange =
    streaks.rangeStart && streaks.rangeEnd
      ? `${formatShortDate(streaks.rangeStart)} - ${formatShortDate(streaks.rangeEnd)}`
      : 'Past year';
  const currentRange =
    streaks.current.count > 0
      ? `${formatShortDate(streaks.current.start)} - ${formatShortDate(streaks.current.end)}`
      : 'No active streak';
  const longestRange =
    streaks.longest.count > 0
      ? `${formatShortDate(streaks.longest.start)} - ${formatShortDate(streaks.longest.end)}`
      : 'No streak recorded';

  const statBoxes = [
    {
      title: 'Total Contributions',
      value: `${streaks.totalContributions}`,
      sub: totalRange,
      accent: t.squares[2]
    },
    {
      title: 'Current Streak',
      value: `${streaks.current.count} days`,
      sub: currentRange,
      accent: t.squares[3]
    },
    {
      title: 'Longest Streak',
      value: `${streaks.longest.count} days`,
      sub: longestRange,
      accent: t.squares[4]
    }
  ];

  let regularChars = 'CONTRIBUTION STREAK' + monthLabels.map((m) => m.label).join('') + badge.reg;
  let boldChars = 'CONTRIBUTION STREAK';

  const statsSvg = statBoxes.map((box, idx) => {
    const bx = 918;
    const by = 74 + idx * 56;
    regularChars += box.title + box.sub;
    boldChars += box.value;
    return `
    <g class="stat-card sc${idx}">
      <rect x="${bx}" y="${by}" width="322" height="46" rx="8" fill="${t.squares[0]}" stroke="${idx === 2 ? t.squares[3] : t.border}" stroke-width="${idx === 2 ? 1.5 : 1}" />
      <rect x="${bx + 12}" y="${by + 16}" width="12" height="12" rx="2.5" fill="${box.accent}" />
      <text x="${bx + 34}" y="${by + 20}" font-size="11" font-weight="400" fill="${t.secondary}">${escapeXml(box.title)}</text>
      <text x="${bx + 34}" y="${by + 36}" font-size="11" font-weight="400" fill="${t.secondary}">${escapeXml(box.sub)}</text>
      <text x="${bx + 308}" y="${by + 29}" text-anchor="end" font-size="15" font-weight="700" fill="${t.text}">${escapeXml(box.value)}</text>
    </g>`;
  });

  const css = `
    .cal-sq {
      opacity: 1;
      transform-box: fill-box;
      transform-origin: center;
      animation: calPop 12s ease-out infinite both;
    }
    .streak-sq {
      opacity: 1;
      transform-box: fill-box;
      transform-origin: center;
      animation: streakGlow 12s cubic-bezier(0.22, 1, 0.36, 1) infinite both;
    }
    .stat-card {
      opacity: 1;
      animation: cardFade 12s ease-out infinite both;
    }
    .sc0 { animation-delay: 0.3s; }
    .sc1 { animation-delay: 0.6s; }
    .sc2 { animation-delay: 1.5s; }
    @keyframes calPop {
      0% { opacity: 0; transform: scale(0.35); }
      4% { opacity: 1; transform: scale(1); }
      84% { opacity: 1; transform: scale(1); }
      91% { opacity: 0; transform: scale(0.35); }
      100% { opacity: 0; transform: scale(0.35); }
    }
    @keyframes streakGlow {
      0% { opacity: 0; transform: scale(0.4); fill: ${t.squares[2]}; stroke-opacity: 0; }
      3% { opacity: 1; transform: scale(1.28); fill: ${streakPeakFill}; stroke-opacity: 1; }
      7% { opacity: 1; transform: scale(1); fill: ${streakPeakFill}; stroke-opacity: 0.9; }
      84% { opacity: 1; transform: scale(1); fill: ${streakPeakFill}; stroke-opacity: 0.9; }
      91% { opacity: 0; transform: scale(0.4); stroke-opacity: 0; }
      100% { opacity: 0; transform: scale(0.4); stroke-opacity: 0; }
    }
    @keyframes cardFade {
      0% { opacity: 0; transform: translateX(8px); }
      5% { opacity: 1; transform: translateX(0); }
      84% { opacity: 1; transform: translateX(0); }
      91% { opacity: 0; transform: translateX(4px); }
      100% { opacity: 0; transform: translateX(8px); }
    }
    ${colDelayCss.join('\n    ')}
    ${streakStepCss.join('\n    ')}
  `;

  const monthSvg = monthLabels.map(
    (m) => `<text x="${m.x}" y="82" font-size="11" font-weight="400" fill="${t.secondary}">${escapeXml(m.label)}</text>`
  );

  const body = `
  ${cardFrame(width, height, t)}
  <rect x="40" y="26" width="12" height="12" rx="2.5" fill="${t.squares[4]}" />
  <rect x="58" y="26" width="12" height="12" rx="2.5" fill="${t.squares[3]}" />
  <rect x="76" y="26" width="12" height="12" rx="2.5" fill="${t.squares[1]}" />
  <text x="102" y="37" font-size="14" font-weight="700" fill="${t.text}">CONTRIBUTION STREAK</text>
  ${badge.svg}
  <line x1="40" y1="54" x2="1240" y2="54" stroke="${t.border}" stroke-width="1" />
  ${monthSvg.join('\n  ')}
  ${graphRects.join('\n  ')}
  ${statsSvg.join('\n  ')}
  `;

  return buildSvg({
    width,
    height,
    title: 'Contribution Streak',
    css,
    body,
    charsRegular: regularChars,
    charsBold: boldChars
  });
}

/**
 * 7a. PROJECTS HEADING CARD (1280 x 72)
 */
export async function renderProjectsHeadingCard(config, mode) {
  const width = 1280;
  const height = 72;
  const t = config.theme[mode];
  const boldText = 'SELECTED PROJECTS';
  const regText = `${config.projects.length} repositories`;

  const squares = [0, 1, 2, 3].map((i) => {
    return `<rect class="ph-sq p${i}" x="${40 + i * 18}" y="30" width="12" height="12" rx="2.5" fill="${t.squares[4 - i]}" />`;
  });

  const css = `
    .ph-sq {
      opacity: 1;
      transform-box: fill-box;
      transform-origin: center;
      animation: sqWave 11s ease-in-out infinite both;
    }
    .p0 { animation-delay: 0.00s; }
    .p1 { animation-delay: 0.12s; }
    .p2 { animation-delay: 0.24s; }
    .p3 { animation-delay: 0.36s; }
    @keyframes sqWave {
      0% { opacity: 0; transform: scale(0.3); }
      5% { opacity: 1; transform: scale(1.1); }
      9% { opacity: 1; transform: scale(1); }
      85% { opacity: 1; transform: scale(1); }
      92% { opacity: 0; transform: scale(0.3); }
      100% { opacity: 0; transform: scale(0.3); }
    }
  `;

  const body = `
  ${cardFrame(width, height, t)}
  ${squares.join('\n  ')}
  <text x="122" y="41" font-size="15" font-weight="700" fill="${t.text}">${boldText}</text>
  <text x="1240" y="41" text-anchor="end" font-size="13" font-weight="400" fill="${t.secondary}">${escapeXml(regText)}</text>
  `;

  return buildSvg({
    width,
    height,
    title: 'Selected Projects',
    css,
    body,
    charsRegular: regText,
    charsBold: boldText
  });
}

/**
 * 7b. PROJECT CARD (630 x 210)
 */
export async function renderProjectCard(config, project, index, mode) {
  const width = 630;
  const height = 210;
  const t = config.theme[mode];
  const lines = wrapText(project.description, 56, 2);
  const tags = (project.tags || []).slice(0, 3);

  let regularChars = project.language + lines.join('') + tags.join('') + '↗';
  let boldChars = project.name;

  // Draw tag pills from right to left
  let tagCursorX = 598;
  const tagsSvg = [];
  for (let i = tags.length - 1; i >= 0; i--) {
    const tag = tags[i];
    const pw = tag.length * 7.6 + 18;
    tagCursorX -= pw;
    tagsSvg.unshift(`
    <g class="pj-el pj-tag">
      <rect x="${tagCursorX}" y="156" width="${pw}" height="24" rx="5" fill="${t.squares[0]}" stroke="${t.border}" stroke-width="1" />
      <text x="${tagCursorX + pw / 2}" y="172" text-anchor="middle" font-size="11.5" font-weight="400" fill="${t.secondary}">${escapeXml(tag)}</text>
    </g>`);
    tagCursorX -= 8;
  }

  // Mini 2x2 square repo badge
  const miniSquares = [
    [32, 30, t.squares[4], 0],
    [42, 30, t.squares[2], 1],
    [32, 40, t.squares[2], 2],
    [42, 40, t.squares[3], 3]
  ]
    .map(
      ([sx, sy, fill, k]) =>
        `<rect class="pj-sq psq${k}" x="${sx}" y="${sy}" width="8" height="8" rx="1.8" fill="${fill}" />`
    )
    .join('\n  ');

  const baseDelay = index * 0.16;
  const css = `
    .pj-sq {
      opacity: 1;
      transform-box: fill-box;
      transform-origin: center;
      animation: pjPop 12s cubic-bezier(0.22, 1, 0.36, 1) infinite both;
    }
    .pj-el {
      opacity: 1;
      animation: pjFade 12s ease-out infinite both;
    }
    .psq0 { animation-delay: ${(baseDelay + 0.0).toFixed(2)}s; }
    .psq1 { animation-delay: ${(baseDelay + 0.08).toFixed(2)}s; }
    .psq2 { animation-delay: ${(baseDelay + 0.16).toFixed(2)}s; }
    .psq3 { animation-delay: ${(baseDelay + 0.24).toFixed(2)}s; }
    .pj-title { animation-delay: ${(baseDelay + 0.12).toFixed(2)}s; }
    .pj-desc { animation-delay: ${(baseDelay + 0.28).toFixed(2)}s; }
    .pj-lang { animation-delay: ${(baseDelay + 0.42).toFixed(2)}s; }
    .pj-tag { animation-delay: ${(baseDelay + 0.52).toFixed(2)}s; }
    @keyframes pjPop {
      0% { opacity: 0; transform: scale(0.2); }
      4% { opacity: 1; transform: scale(1.12); }
      7% { opacity: 1; transform: scale(1); }
      84% { opacity: 1; transform: scale(1); }
      91% { opacity: 0; transform: scale(0.3); }
      100% { opacity: 0; transform: scale(0.2); }
    }
    @keyframes pjFade {
      0% { opacity: 0; transform: translateY(6px); }
      5% { opacity: 1; transform: translateY(0); }
      84% { opacity: 1; transform: translateY(0); }
      91% { opacity: 0; transform: translateY(-4px); }
      100% { opacity: 0; transform: translateY(6px); }
    }
  `;

  const descSvg = lines.map(
    (line, li) =>
      `<text x="32" y="${92 + li * 23}" font-size="14" font-weight="400" fill="${t.secondary}">${escapeXml(line)}</text>`
  );

  const body = `
  ${cardFrame(width, height, t)}
  ${miniSquares}
  <text class="pj-el pj-title" x="62" y="45" font-size="18" font-weight="700" fill="${t.text}">${escapeXml(project.name)}</text>
  <text class="pj-el pj-title" x="596" y="45" text-anchor="end" font-size="16" font-weight="400" fill="${t.squares[3]}">↗</text>
  <line x1="32" y1="62" x2="598" y2="62" stroke="${t.border}" stroke-width="1" />
  <g class="pj-el pj-desc">
    ${descSvg.join('\n    ')}
  </g>
  <g class="pj-el pj-lang">
    <rect x="32" y="162" width="12" height="12" rx="2.5" fill="${t.squares[3]}" />
    <text x="52" y="173" font-size="13" font-weight="400" fill="${t.text}">${escapeXml(project.language)}</text>
  </g>
  ${tagsSvg.join('\n  ')}
  `;

  return buildSvg({
    width,
    height,
    title: `${project.name} - ${project.description}`,
    css,
    body,
    charsRegular: regularChars,
    charsBold: boldChars
  });
}

/**
 * 8. LINK BUTTON CARD (300 x 88)
 */
export async function renderLinkCard(config, link, index, mode) {
  const width = 300;
  const height = 88;
  const t = config.theme[mode];

  const delay = (index * 0.16).toFixed(2);
  const iconSvg = renderIconSvg(link.icon, {
    x: 28,
    y: 28,
    size: 28,
    color: t.squares[4]
  });

  const css = `
    .lk-tile {
      opacity: 1;
      transform-box: fill-box;
      transform-origin: center;
      animation: lkPop 11.5s cubic-bezier(0.22, 1, 0.36, 1) infinite both;
      animation-delay: ${delay}s;
    }
    .lk-txt {
      opacity: 1;
      animation: lkFade 11.5s ease-out infinite both;
      animation-delay: ${(index * 0.16 + 0.12).toFixed(2)}s;
    }
    @keyframes lkPop {
      0% { opacity: 0; transform: scale(0.35); }
      4% { opacity: 1; transform: scale(1.06); }
      7% { opacity: 1; transform: scale(1); }
      84% { opacity: 1; transform: scale(1); }
      91% { opacity: 0; transform: scale(0.35); }
      100% { opacity: 0; transform: scale(0.35); }
    }
    @keyframes lkFade {
      0% { opacity: 0; transform: translateX(-6px); }
      5% { opacity: 1; transform: translateX(0); }
      84% { opacity: 1; transform: translateX(0); }
      91% { opacity: 0; transform: translateX(4px); }
      100% { opacity: 0; transform: translateX(-6px); }
    }
  `;

  const body = `
  ${cardFrame(width, height, t)}
  <g class="lk-tile">
    <rect x="18" y="18" width="48" height="48" rx="9" fill="${t.squares[0]}" stroke="${t.border}" stroke-width="1.5" />
    ${iconSvg}
  </g>
  <g class="lk-txt">
    <text x="80" y="40" font-size="15" font-weight="700" fill="${t.text}">${escapeXml(link.label)}</text>
    <text x="80" y="61" font-size="12" font-weight="400" fill="${t.secondary}">${escapeXml(link.handle)}</text>
  </g>
  `;

  return buildSvg({
    width,
    height,
    title: `${link.label} (${link.handle})`,
    css,
    body,
    charsRegular: link.handle,
    charsBold: link.label
  });
}

/**
 * 9. FOOTER CARD (1280 x 104) - "git push origin main", bar of squares filling up, "Everything up-to-date"
 */
export async function renderFooterCard(config, mode) {
  const width = 1280;
  const height = 104;
  const t = config.theme[mode];

  const cmdText = '$ git push origin main';
  const doneText = 'Everything up-to-date';
  const numSquares = 35;
  const sq = 14;
  const gap = 5;
  const startX = 324;
  const sqY = 45;

  const barRects = [];
  const delayCss = [];
  for (let i = 0; i < numSquares; i++) {
    const x = startX + i * (sq + gap);
    const ratio = i / (numSquares - 1);
    const shadeIdx = ratio < 0.25 ? 1 : ratio < 0.55 ? 2 : ratio < 0.85 ? 3 : 4;
    const fill = t.squares[shadeIdx];
    delayCss.push(`.fb${i} { animation-delay: ${(0.25 + i * 0.045).toFixed(3)}s; }`);
    barRects.push(
      `<rect x="${x}" y="${sqY}" width="${sq}" height="${sq}" rx="3" fill="${t.squares[0]}" fill-opacity="0.45" />`
    );
    barRects.push(
      `<rect class="ft-sq fb${i}" x="${x}" y="${sqY}" width="${sq}" height="${sq}" rx="3" fill="${fill}" />`
    );
  }

  const css = `
    .ft-cmd {
      opacity: 1;
      animation: ftFade 12s ease-out infinite both;
    }
    .ft-sq {
      opacity: 1;
      transform-box: fill-box;
      transform-origin: center;
      animation: ftPop 12s cubic-bezier(0.22, 1, 0.36, 1) infinite both;
    }
    .ft-done {
      opacity: 1;
      animation: ftDone 12s ease-out infinite both;
      animation-delay: 1.85s;
    }
    @keyframes ftFade {
      0% { opacity: 0; transform: translateX(-8px); }
      4% { opacity: 1; transform: translateX(0); }
      84% { opacity: 1; transform: translateX(0); }
      91% { opacity: 0; transform: translateX(4px); }
      100% { opacity: 0; transform: translateX(-8px); }
    }
    @keyframes ftPop {
      0% { opacity: 0; transform: scale(0.25); }
      3% { opacity: 1; transform: scale(1.12); }
      6% { opacity: 1; transform: scale(1); }
      84% { opacity: 1; transform: scale(1); }
      91% { opacity: 0; transform: scale(0.25); }
      100% { opacity: 0; transform: scale(0.25); }
    }
    @keyframes ftDone {
      0% { opacity: 0; transform: translateX(8px); }
      5% { opacity: 1; transform: translateX(0); }
      84% { opacity: 1; transform: translateX(0); }
      91% { opacity: 0; transform: translateX(-4px); }
      100% { opacity: 0; transform: translateX(8px); }
    }
    ${delayCss.join('\n    ')}
  `;

  const body = `
  ${cardFrame(width, height, t)}
  <g class="ft-cmd">
    <rect x="40" y="45" width="12" height="12" rx="2.5" fill="${t.squares[3]}" />
    <text x="64" y="56" font-size="15" font-weight="700" fill="${t.text}">${escapeXml(cmdText)}</text>
  </g>
  ${barRects.join('\n  ')}
  <g class="ft-done">
    <rect x="1024" y="38" width="216" height="28" rx="6" fill="${t.squares[0]}" stroke="${t.squares[3]}" stroke-width="1" />
    <text x="1132" y="57" text-anchor="middle" font-size="13" font-weight="700" fill="${t.squares[4]}">${escapeXml(doneText)}</text>
  </g>
  `;

  return buildSvg({
    width,
    height,
    title: 'git push origin main - Everything up-to-date',
    css,
    body,
    charsRegular: '',
    charsBold: cmdText + doneText
  });
}
