import path from 'node:path';
import sharp from 'sharp';

/**
 * 7 accent shades for light and dark mode.
 * Index 0 = brightest highlight (skin highlight)
 * Index 6 = deepest shadow / hair / glasses frames
 * Flipped relative to background intensity so the portrait reads naturally as a face in both themes.
 */
export const PORTRAIT_SHADES = {
  light: ['#FBE5DF', '#F7C6BF', '#F3A198', '#EC6E66', '#E1141A', '#B50E14', '#6E070A'],
  dark: ['#FF8C8F', '#FF5A5E', '#EE343A', '#E1141A', '#B21319', '#7B0E13', '#42080B']
};

/**
 * Extracts a 40x40 grid from the avatar photo cropped to the face.
 * Returns a 40x40 matrix of integers:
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

  const size = 40;
  const { data } = await pipeline
    .resize(size, size, { fit: 'cover', kernel: 'lanczos3' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Compute RGB, luminance, and saturation per cell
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

  // Segment background via border flood-fill outside a central head/collar silhouette
  const isBg = Array.from({ length: size }, () => Array(size).fill(false));
  const visited = Array.from({ length: size }, () => Array(size).fill(false));
  const queue = [];

  const inCoreSilhouette = (x, y) => {
    const dx = (x - 19.5) / 10.2;
    const dy = (y - 18.2) / 13.5;
    if (dx * dx + dy * dy <= 1.0) return true;
    // Neck and collar / shoulders at bottom
    if (y >= 30 && Math.abs(x - 19.5) <= 6.5 + (y - 30) * 1.45) return true;
    return false;
  };

  const isLikelyBackgroundPixel = (x, y) => {
    if (inCoreSilhouette(x, y)) return false;
    const [r, g, b] = rgb[y][x];
    // Dark hair pixels stay foreground even near ellipse edge
    if (lum[y][x] < 0.23 && sat[y][x] < 0.35) return false;
    // White shearling collar at bottom stays foreground
    if (y >= 31 && lum[y][x] > 0.68 && Math.abs(x - 19.5) <= 15) return false;
    // Bluish sky / colorful bokeh / bright midtone margin
    const isBlueish = b > r + 10;
    return lum[y][x] > 0.25 || sat[y][x] > 0.28 || isBlueish;
  };

  for (let x = 0; x < size; x++) {
    queue.push([x, 0]);
  }
  for (let y = 0; y < 33; y++) {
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

  // Remove isolated single-pixel background specks outside the inner face ellipse
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (isBg[y][x] || inCoreSilhouette(x, y)) continue;
      let fgNeighbors = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && nx < size && ny >= 0 && ny < size && !isBg[ny][nx]) {
          fgNeighbors++;
        }
      }
      if (fgNeighbors <= 1) {
        isBg[y][x] = true;
      }
    }
  }

  // Compute percentile bounds over foreground pixels for crisp contrast
  const fgLums = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!isBg[y][x]) fgLums.push(lum[y][x]);
    }
  }
  fgLums.sort((a, b) => a - b);
  const lowP = fgLums[Math.floor(fgLums.length * 0.06)] ?? 0.08;
  const highP = fgLums[Math.floor(fgLums.length * 0.94)] ?? 0.85;
  const span = Math.max(0.15, highP - lowP);

  const grid = Array.from({ length: size }, () => Array(size).fill(-1));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (isBg[y][x]) {
        grid[y][x] = -1;
        continue;
      }
      const norm = Math.max(0, Math.min(1, (lum[y][x] - lowP) / span));
      // 0 = brightest highlight, 6 = darkest shadow
      const shade = Math.min(6, Math.max(0, Math.floor((1 - norm) * 6.999)));
      grid[y][x] = shade;
    }
  }

  return grid;
}
