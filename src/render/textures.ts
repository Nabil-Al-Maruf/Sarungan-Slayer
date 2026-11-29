/**
 * Seamless Procedural Surface Textures for Canvas 2D
 * Baked once per pattern on offscreen canvases (zero per-frame allocations)
 * with graceful color fallbacks in headless/mock environments.
 */

const patternCache = new Map<string, CanvasPattern>();

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildPattern(
  ctx: CanvasRenderingContext2D,
  key: string,
  w: number,
  h: number,
  fallback: string,
  drawFn: (tctx: CanvasRenderingContext2D, w: number, h: number) => void
): CanvasPattern | string {
  const cached = patternCache.get(key);
  if (cached) return cached;
  if (typeof document === 'undefined' || typeof ctx.createPattern !== 'function') {
    return fallback;
  }
  try {
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const tctx = off.getContext('2d');
    if (!tctx) return fallback;
    drawFn(tctx, w, h);
    const pat = ctx.createPattern(off, 'repeat');
    if (!pat) return fallback;
    patternCache.set(key, pat);
    return pat;
  } catch {
    return fallback;
  }
}

export function clearTextureCache(): void {
  patternCache.clear();
}

export function getGrassPattern(ctx: CanvasRenderingContext2D): CanvasPattern | string {
  return buildPattern(ctx, 'grass_v2', 96, 96, '#4d8f3a', (tctx, w, h) => {
    const rand = mulberry32(104729);
    tctx.fillStyle = '#4e913b';
    tctx.fillRect(0, 0, w, h);

    // Soft organic moss & sunlit patches (wrapped around edges for seamless tiling)
    for (let i = 0; i < 18; i++) {
      const px = rand() * w;
      const py = rand() * h;
      const rx = 8 + rand() * 14;
      const ry = 6 + rand() * 10;
      tctx.fillStyle = i % 2 === 0 ? 'rgba(63, 125, 45, 0.45)' : 'rgba(116, 179, 76, 0.36)';
      for (const ox of [-w, 0, w]) {
        for (const oy of [-h, 0, h]) {
          tctx.beginPath();
          tctx.ellipse(px + ox, py + oy, rx, ry, 0, 0, Math.PI * 2);
          tctx.fill();
        }
      }
    }

    // Crisp little grass blade tufts
    tctx.lineWidth = 1.4;
    tctx.lineCap = 'round';
    for (let i = 0; i < 42; i++) {
      const gx = rand() * w;
      const gy = rand() * h;
      const dark = i % 3 === 0;
      tctx.strokeStyle = dark ? '#356b27' : i % 3 === 1 ? '#6cb34d' : '#85cb5d';
      tctx.beginPath();
      tctx.moveTo(gx, gy);
      tctx.lineTo(gx - 2, gy - 4 - rand() * 2);
      tctx.moveTo(gx + 2, gy);
      tctx.lineTo(gx + 4, gy - 3 - rand() * 3);
      tctx.stroke();
    }

    // Tiny clover & wild daisy accents
    for (let i = 0; i < 7; i++) {
      const fx = 6 + rand() * (w - 12);
      const fy = 6 + rand() * (h - 12);
      tctx.fillStyle = i % 3 === 0 ? '#fef08a' : i % 3 === 1 ? '#bbf7d0' : '#f8fafc';
      tctx.beginPath();
      tctx.arc(fx, fy, i % 3 === 0 ? 1.6 : 1.2, 0, Math.PI * 2);
      tctx.fill();
    }
  });
}

export function getPavingPattern(ctx: CanvasRenderingContext2D): CanvasPattern | string {
  return buildPattern(ctx, 'paving_v2', 64, 64, '#c9b392', (tctx, w, h) => {
    const rand = mulberry32(22911);
    tctx.fillStyle = '#9c8364'; // Mortar grout base
    tctx.fillRect(0, 0, w, h);

    const rows = 4;
    const cols = 4;
    const bw = w / cols;
    const bh = h / rows;
    const tones = ['#cfb999', '#c6af8e', '#d6c2a5', '#bea584'];

    for (let r = 0; r < rows; r++) {
      const offset = r % 2 === 1 ? bw * 0.5 : 0;
      for (let c = -1; c <= cols; c++) {
        const bx = c * bw + offset;
        const by = r * bh;
        tctx.fillStyle = tones[(r * 3 + c + 10) % tones.length];
        tctx.beginPath();
        tctx.roundRect(bx + 1, by + 1, bw - 2, bh - 2, 2);
        tctx.fill();

        // Top sunlit bevel
        tctx.fillStyle = 'rgba(255, 248, 232, 0.25)';
        tctx.fillRect(bx + 2, by + 1.5, bw - 4, 2);

        // Micro pebble speckles
        if (rand() > 0.35) {
          tctx.fillStyle = 'rgba(92, 72, 50, 0.22)';
          tctx.fillRect(bx + 4 + rand() * (bw - 9), by + 5 + rand() * (bh - 9), 2, 1.5);
        }
      }
    }
  });
}

export function getPlazaTilePattern(ctx: CanvasRenderingContext2D): CanvasPattern | string {
  return buildPattern(ctx, 'plaza_v2', 64, 64, '#d8c6a8', (tctx, w, h) => {
    const rand = mulberry32(33941);
    tctx.fillStyle = '#b49c7a';
    tctx.fillRect(0, 0, w, h);

    const tile = 32;
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 2; c++) {
        const tx = c * tile;
        const ty = r * tile;
        tctx.fillStyle = (r + c) % 2 === 0 ? '#dccbb0' : '#d2be9e';
        tctx.fillRect(tx + 1, ty + 1, tile - 2, tile - 2);

        // Soft top-left highlight & bottom-right bevel
        tctx.fillStyle = 'rgba(255, 252, 242, 0.35)';
        tctx.fillRect(tx + 1, ty + 1, tile - 2, 2);
        tctx.fillRect(tx + 1, ty + 1, 2, tile - 2);
        tctx.fillStyle = 'rgba(104, 82, 58, 0.22)';
        tctx.fillRect(tx + 1, ty + tile - 3, tile - 2, 2);

        // Travertine flecks
        for (let k = 0; k < 4; k++) {
          tctx.fillStyle = 'rgba(120, 97, 72, 0.16)';
          tctx.fillRect(tx + 4 + rand() * (tile - 10), ty + 4 + rand() * (tile - 10), 3, 1.5);
        }
      }
    }
  });
}

export function getAsphaltPattern(ctx: CanvasRenderingContext2D, dark = false): CanvasPattern | string {
  const key = dark ? 'asphalt_dark_v2' : 'asphalt_day_v2';
  const base = dark ? '#1b2536' : '#3a4759';
  return buildPattern(ctx, key, 64, 64, base, (tctx, w, h) => {
    const rand = mulberry32(dark ? 99401 : 44819);
    tctx.fillStyle = base;
    tctx.fillRect(0, 0, w, h);

    // Subtle brushed tarmac grain
    for (let i = 0; i < 120; i++) {
      const ax = rand() * w;
      const ay = rand() * h;
      const bright = rand() > 0.55;
      tctx.fillStyle = bright
        ? dark
          ? 'rgba(148, 163, 184, 0.10)'
          : 'rgba(226, 232, 240, 0.09)'
        : 'rgba(9, 12, 20, 0.22)';
      tctx.fillRect(ax, ay, 1.6, 1.6);
    }

    // Fine hairline aggregate streak
    tctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
    tctx.lineWidth = 1;
    tctx.beginPath();
    tctx.moveTo(8, 22);
    tctx.lineTo(24, 24);
    tctx.moveTo(38, 48);
    tctx.lineTo(54, 46);
    tctx.stroke();
  });
}

export function getSidewalkPattern(ctx: CanvasRenderingContext2D, cool = false): CanvasPattern | string {
  const key = cool ? 'sidewalk_cool_v2' : 'sidewalk_warm_v2';
  const base = cool ? '#5b6b80' : '#cfc0ab';
  return buildPattern(ctx, key, 48, 48, base, (tctx, w, h) => {
    const rand = mulberry32(cool ? 7731 : 8821);
    tctx.fillStyle = cool ? '#3f4d5e' : '#a89780';
    tctx.fillRect(0, 0, w, h);

    const tile = 24;
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 2; c++) {
        const tx = c * tile;
        const ty = r * tile;
        tctx.fillStyle = cool
          ? (r + c) % 2 === 0
            ? '#5c6b7e'
            : '#526174'
          : (r + c) % 2 === 0
            ? '#d8cab6'
            : '#cbbaa4';
        tctx.fillRect(tx + 1, ty + 1, tile - 2, tile - 2);
        tctx.fillStyle = cool ? 'rgba(226, 232, 240, 0.12)' : 'rgba(255, 250, 240, 0.26)';
        tctx.fillRect(tx + 1, ty + 1, tile - 2, 1.5);

        for (let s = 0; s < 3; s++) {
          tctx.fillStyle = cool ? 'rgba(15, 23, 42, 0.22)' : 'rgba(120, 97, 72, 0.18)';
          tctx.fillRect(tx + 3 + rand() * (tile - 7), ty + 3 + rand() * (tile - 7), 1.5, 1.5);
        }
      }
    }
  });
}

export function getRoofTilePattern(
  ctx: CanvasRenderingContext2D,
  baseColor: string,
  shadeColor: string
): CanvasPattern | string {
  const safeKey = `roof_${baseColor}_${shadeColor}`;
  return buildPattern(ctx, safeKey, 32, 24, baseColor, (tctx, w, h) => {
    tctx.fillStyle = baseColor;
    tctx.fillRect(0, 0, w, h);

    const rows = 2;
    const cols = 2;
    const tw = w / cols;
    const th = h / rows;

    for (let r = 0; r < rows; r++) {
      const off = r % 2 === 1 ? tw * 0.5 : 0;
      for (let c = -1; c <= cols; c++) {
        const x = c * tw + off;
        const y = r * th;

        // Shadow underside of clay tile scallop
        tctx.fillStyle = shadeColor;
        tctx.beginPath();
        tctx.arc(x + tw * 0.5, y + th * 0.85, tw * 0.48, 0, Math.PI);
        tctx.fill();

        // Sunlit top ridge curve
        tctx.strokeStyle = 'rgba(254, 243, 199, 0.24)';
        tctx.lineWidth = 1.4;
        tctx.beginPath();
        tctx.moveTo(x + 2, y + 2.5);
        tctx.lineTo(x + tw - 2, y + 2.5);
        tctx.stroke();

        // Vertical tile seam
        tctx.strokeStyle = 'rgba(9, 12, 20, 0.26)';
        tctx.lineWidth = 1;
        tctx.beginPath();
        tctx.moveTo(x, y);
        tctx.lineTo(x, y + th);
        tctx.stroke();
      }
    }
  });
}

export function getWoodPlankPattern(ctx: CanvasRenderingContext2D): CanvasPattern | string {
  return buildPattern(ctx, 'wood_v2', 48, 48, '#a16207', (tctx, w, h) => {
    const rand = mulberry32(55123);
    tctx.fillStyle = '#92581c';
    tctx.fillRect(0, 0, w, h);

    const plankH = 12;
    for (let r = 0; r < 4; r++) {
      const py = r * plankH;
      tctx.fillStyle = r % 2 === 0 ? '#a86724' : '#9b5e1f';
      tctx.fillRect(0, py + 1, w, plankH - 1.5);
      tctx.fillStyle = 'rgba(254, 240, 138, 0.14)';
      tctx.fillRect(0, py + 1, w, 1.5);

      tctx.strokeStyle = 'rgba(69, 26, 3, 0.32)';
      tctx.lineWidth = 1;
      tctx.beginPath();
      const gx = rand() * 14;
      tctx.moveTo(gx, py + 6);
      tctx.quadraticCurveTo(gx + 14, py + 4, gx + 28, py + 7);
      tctx.stroke();
    }
  });
}
