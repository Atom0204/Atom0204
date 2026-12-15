import * as simpleIcons from 'simple-icons';

const FALLBACK_LINE_ICONS = {
  linkedin: (color) => `
    <g fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <rect x="2.5" y="2.5" width="19" height="19" rx="3.5" />
      <line x1="7.5" y1="10.5" x2="7.5" y2="16.8" />
      <circle cx="7.5" cy="7.3" r="0.9" fill="${color}" stroke="none" />
      <path d="M11.5 16.8v-4.1c0-1.5 1-2.4 2.3-2.4 1.3 0 2.2.9 2.2 2.4v4.1" />
      <line x1="11.5" y1="10.5" x2="11.5" y2="16.8" />
    </g>`,
  email: (color) => `
    <g fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <rect x="2.5" y="4.5" width="19" height="15" rx="2.5" />
      <polyline points="3.5,6 12,13 20.5,6" />
    </g>`,
  code: (color) => `
    <g fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <polyline points="8.5,7 3.5,12 8.5,17" />
      <polyline points="15.5,7 20.5,12 15.5,17" />
      <line x1="13.5" y1="5.5" x2="10.5" y2="18.5" />
    </g>`
};

function findSimpleIcon(slug) {
  if (!slug) return null;
  const clean = String(slug).toLowerCase().replace(/[^a-z0-9]/g, '');
  const exportName = 'si' + clean.charAt(0).toUpperCase() + clean.slice(1);
  if (simpleIcons[exportName]) {
    return simpleIcons[exportName];
  }
  return null;
}

export function renderIconSvg(iconKey, { x = 0, y = 0, size = 24, color = '#1E0B0C' }) {
  const key = String(iconKey || '').toLowerCase();
  const si = findSimpleIcon(key);
  const scale = (size / 24).toFixed(4);
  if (si) {
    return `<g transform="translate(${x}, ${y}) scale(${scale})"><path d="${si.path}" fill="${color}" /></g>`;
  }
  const fallback = FALLBACK_LINE_ICONS[key] || FALLBACK_LINE_ICONS.code;
  return `<g transform="translate(${x}, ${y}) scale(${scale})">${fallback(color)}</g>`;
}
