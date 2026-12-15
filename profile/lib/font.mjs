import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import subsetFont from 'subset-font';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FONTS_DIR = path.resolve(__dirname, '../fonts');

const fontBuffers = {
  400: fs.readFileSync(path.join(FONTS_DIR, 'JetBrainsMono-Regular.ttf')),
  700: fs.readFileSync(path.join(FONTS_DIR, 'JetBrainsMono-Bold.ttf'))
};

const subsetCache = new Map();

export function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function uniqueChars(text) {
  const set = new Set([' ']);
  for (const ch of String(text ?? '')) {
    set.add(ch);
  }
  return Array.from(set).sort().join('');
}

export async function subsetFontBase64(weight, text) {
  const chars = uniqueChars(text);
  const key = `${weight}:${chars}`;
  if (subsetCache.has(key)) {
    return subsetCache.get(key);
  }
  const buf = fontBuffers[weight];
  if (!buf) {
    throw new Error(`Unsupported font weight: ${weight}`);
  }
  const woff2 = await subsetFont(buf, chars, { targetFormat: 'woff2' });
  const b64 = Buffer.from(woff2).toString('base64');
  subsetCache.set(key, b64);
  return b64;
}

export async function buildSvg({
  width,
  height,
  title,
  css = '',
  body = '',
  charsRegular = '',
  charsBold = ''
}) {
  const fontFaces = [];
  if (charsRegular && charsRegular.trim().length > 0) {
    const b64 = await subsetFontBase64(400, charsRegular);
    fontFaces.push(`
      @font-face {
        font-family: 'JetBrains Mono';
        font-style: normal;
        font-weight: 400;
        src: url('data:font/woff2;base64,${b64}') format('woff2');
      }`);
  }
  if (charsBold && charsBold.trim().length > 0) {
    const b64 = await subsetFontBase64(700, charsBold);
    fontFaces.push(`
      @font-face {
        font-family: 'JetBrains Mono';
        font-style: normal;
        font-weight: 700;
        src: url('data:font/woff2;base64,${b64}') format('woff2');
      }`);
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escapeXml(title)}">
  <title>${escapeXml(title)}</title>
  <style><![CDATA[${fontFaces.join('\n')}
    text {
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
      }
    }
${css}
  ]]></style>
${body}
</svg>
`;
}
