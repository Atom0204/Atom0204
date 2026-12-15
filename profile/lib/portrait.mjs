import path from 'node:path';
import sharp from 'sharp';

export const PORTRAIT_SIZE = 64;

/**
 * 7 accent shades for light and dark mode.
 * Index 0 = brightest highlight (skin highlight)
 * Index 6 = deepest shadow / hair / glasses frames
 * Flipped relative to background intensity so the portrait reads naturally as a face in both themes.
 */
export const PORTRAIT_SHADES = {
  light: ['#F2EBFC', '#DCCAF7', '#BF9DF2', '#9F6EEB', '#7C3AED', '#561DB3', '#2B0B5E'],
  dark: ['#EFE2FF', '#D0A8FE', '#B276FA', '#934DF0', '#712CCF', '#4D1999', '#290C54']
};

/**
 * Extracts a 64x64 grid from the avatar photo cropped to the face.
 * Returns a 64x64 matrix of integers:
 * -1 = plain background (empty square)
 * 0..6 = 7 accent tone levels (0 = brightest highlight, 6 = darkest shadow)
 */
export async function buildPortraitGrid(avatarConfig, rootDir) {
  const imgPath = path.resolve(rootDir, avatarConfig.path);
  let pipeline = sharp(imgPath);
  const meta = await pipeline.metadata();

  if (avatarConfig.crop) {
    const { left, top, width, height } = avatarConfig.crop;
    const safeLeft = Math.max(0, Math.min(left, (meta.width || width) - width));
    const safeTop = Math.max(0, Math.min(top, (meta.height || height) - height));
    pipeline = pipeline.extract({
      left: safeLeft,
      top: safeTop,
      width: Math.min(width, meta.width || width),
      height: Math.min(height, meta.height || height)
    });
  } else {
    const side = Math.min(meta.width || 400, meta.height || 400);
    pipeline = pipeline.extract({
      left: Math.floor(((meta.width || side) - side) / 2),
      top: Math.floor(((meta.height || side) - side) * 0.2),
      width: side,
      height: side
    });
  }

  const size = PORTRAIT_SIZE;
  const { data } = await pipeline
    .resize(size * 2, size * 2, { fit: 'cover', kernel: 'lanczos3' })
    .sharpen({ sigma: 1.05, m1: 1.1, m2: 2.0 })
    .resize(size, size, { fit: 'cover', kernel: 'lanczos3' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const lum = Array.from({ length: size }, () => Array(size).fill(0));
  const sat = Array.from({ length: size }, () => Array(size).fill(0));
  const rgb = Array.from({ length: size }, () => Array(size).fill([0, 0, 0]));

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 3;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      rgb[y][x] = [r, g, b];
      lum[y][x] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      sat[y][x] = maxC > 0 ? (maxC - minC) / maxC : 0;
    }
  }

  const cx = (size - 1) * 0.5;
  const cy = size * 0.47;
  const rx = size * 0.285;
  const ry = size * 0.345;

  const isBg = Array.from({ length: size }, () => Array(size).fill(false));
  const visited = Array.from({ length: size }, () => Array(size).fill(false));
  const queue = [];

  const inCoreSilhouette = (x, y) => {
    const dx = (x - cx) / rx;
    const dy = (y - cy) / ry;
    if (dx * dx + dy * dy <= 1.0) return true;
    const shoulderY = size * 0.75;
    if (y >= shoulderY && Math.abs(x - cx) <= size * 0.16 + (y - shoulderY) * 1.45) {
      return true;
    }
    return false;
  };

  const isLikelyBackgroundPixel = (x, y) => {
    if (inCoreSilhouette(x, y)) return false;
    const [r, , b] = rgb[y][x];
    if (lum[y][x] < 0.23 && sat[y][x] < 0.35) return false;
    if (y >= size * 0.77 && lum[y][x] > 0.68 && Math.abs(x - cx) <= size * 0.38) return false;
    const isBlueish = b > r + 10;
    return lum[y][x] > 0.25 || sat[y][x] > 0.28 || isBlueish;
  };

  for (let x = 0; x < size; x++) {
    queue.push([x, 0]);
  }
  const sideMaxY = Math.floor(size * 0.82);
  for (let y = 0; y < sideMaxY; y++) {
    queue.push([0, y], [size - 1, y]);
  }

  while (queue.length > 0) {
    const [x, y] = queue.shift();
    if (x < 0 || x >= size || y < 0 || y >= size) continue;
    if (visited[y][x]) continue;
    visited[y][x] = true;
    if (!isLikelyBackgroundPixel(x, y)) continue;
    isBg[y][x] = true;
    queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }

  // Keep only the main connected foreground component (head + shoulders)
  const keep = Array.from({ length: size }, () => Array(size).fill(false));
  const seedX = Math.round(cx);
  const seedY = Math.round(cy);
  if (!isBg[seedY][seedX]) {
    const compQ = [[seedX, seedY]];
    keep[seedY][seedX] = true;
    while (compQ.length > 0) {
      const [x, y] = compQ.shift();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && nx < size && ny >= 0 && ny < size && !isBg[ny][nx] && !keep[ny][nx]) {
          keep[ny][nx] = true;
          compQ.push([nx, ny]);
        }
      }
    }
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (!keep[y][x]) isBg[y][x] = true;
      }
    }
  }

  // Use inner-face luminance percentiles so collar highlights don't flatten facial features
  const faceLums = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (isBg[y][x]) continue;
      const dx = (x - cx) / (rx * 0.9);
      const dy = (y - cy) / (ry * 0.9);
      if (dx * dx + dy * dy <= 1.0) {
        faceLums.push(lum[y][x]);
      }
    }
  }
  faceLums.sort((a, b) => a - b);
  const lowP = faceLums[Math.floor(faceLums.length * 0.04)] ?? 0.08;
  const highP = faceLums[Math.floor(faceLums.length * 0.96)] ?? 0.82;
  const span = Math.max(0.15, highP - lowP);

  const grid = Array.from({ length: size }, () => Array(size).fill(-1));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (isBg[y][x]) {
        grid[y][x] = -1;
        continue;
      }
      const norm = Math.max(0, Math.min(1, (lum[y][x] - lowP) / span));
      const curved = Math.pow(norm, 0.92);
      const shade = Math.min(6, Math.max(0, Math.floor((1 - curved) * 6.999)));
      grid[y][x] = shade;
    }
  }

  return grid;
}
