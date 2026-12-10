import { VIRTUAL_HEIGHT, VIRTUAL_WIDTH } from '../core/constants';
import type { MapTheme, Obstacle } from '../core/types';
import {
  getAsphaltPattern,
  getGrassPattern,
  getPavingPattern,
  getPlazaTilePattern,
  getRoofTilePattern,
  getSidewalkPattern,
  getWoodPlankPattern,
} from './textures';

let cachedBgCanvas: HTMLCanvasElement | null = null;
let cachedBgKey = '';

function getOrBuildStaticGround(theme: MapTheme, arenaWidth: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const key = `${theme}:${arenaWidth}:v2`;
  if (cachedBgCanvas && cachedBgKey === key) {
    return cachedBgCanvas;
  }

  const off = cachedBgCanvas ?? document.createElement('canvas');
  off.width = arenaWidth;
  off.height = VIRTUAL_HEIGHT;
  const octx = off.getContext('2d');
  if (!octx) return null;

  if (theme === 'tunjungan') {
    drawTunjunganGround(octx, arenaWidth, 0, 0);
  } else if (theme === 'suramadu') {
    drawSuramaduGround(octx, arenaWidth, 0, 0);
  } else if (theme === 'perempatan') {
    drawPerempatanGround(octx, arenaWidth, 0, 0);
  } else {
    drawTambakGround(octx, arenaWidth, 0, 0);
  }

  cachedBgCanvas = off;
  cachedBgKey = key;
  return off;
}

export function drawTopDownMapGround(
  ctx: CanvasRenderingContext2D,
  theme: MapTheme,
  arenaWidth: number,
  cameraX: number,
  time: number
): void {
  const cached = getOrBuildStaticGround(theme, arenaWidth);
  if (cached) {
    const sx = Math.max(0, Math.min(arenaWidth - VIRTUAL_WIDTH, Math.round(cameraX)));
    ctx.drawImage(
      cached,
      sx,
      0,
      VIRTUAL_WIDTH,
      VIRTUAL_HEIGHT,
      sx,
      0,
      VIRTUAL_WIDTH,
      VIRTUAL_HEIGHT
    );

    // Lightweight animated water ripples / coastal sea breeze streaks
    if (theme === 'tambak') {
      const wave = Math.sin(time * 2.4) * 5;
      const pulseR = 14 + Math.sin(time * 3.0) * 3;
      ctx.save();
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.55)';
      ctx.lineWidth = 2;
      for (let seg = 0; seg < arenaWidth; seg += 960) {
        if (seg + 200 < cameraX || seg > cameraX + VIRTUAL_WIDTH) continue;
        ctx.beginPath();
        ctx.moveTo(seg + 48 + wave, 502);
        ctx.lineTo(seg + 94 + wave, 502);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(186, 230, 253, 0.28)';
        ctx.beginPath();
        ctx.ellipse(seg + 96, 506, pulseR, 5, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(224, 242, 254, 0.55)';
      }
      ctx.restore();
    } else if (theme === 'suramadu') {
      ctx.save();
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.24)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        const wx = cameraX + VIRTUAL_WIDTH - (((time * 340 + i * 210) % (VIRTUAL_WIDTH + 180)) - 90);
        const wy = 155 + i * 62;
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.lineTo(wx + 65, wy + 4);
        ctx.stroke();
      }
      ctx.restore();
    }
    return;
  }

  if (theme === 'tunjungan') {
    drawTunjunganGround(ctx, arenaWidth, cameraX, time);
    return;
  }
  if (theme === 'suramadu') {
    drawSuramaduGround(ctx, arenaWidth, cameraX, time);
    return;
  }
  if (theme === 'perempatan') {
    drawPerempatanGround(ctx, arenaWidth, cameraX, time);
    return;
  }
  drawTambakGround(ctx, arenaWidth, cameraX, time);
}

function drawLotusPond(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  ctx.save();
  // Soft muddy bank rim
  ctx.fillStyle = 'rgba(68, 52, 34, 0.45)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 2, 96, 46, -0.08, 0, Math.PI * 2);
  ctx.fill();

  // Deep radial pond water gradient
  const waterGrad = ctx.createRadialGradient(cx - 14, cy - 8, 12, cx, cy, 88);
  waterGrad.addColorStop(0, '#38bdf8');
  waterGrad.addColorStop(0.55, '#0284c7');
  waterGrad.addColorStop(1, '#1e3a8a');
  ctx.fillStyle = waterGrad;
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 86, 40, -0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Inner shoreline highlight
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 78, 34, -0.08, 0, Math.PI * 2);
  ctx.stroke();

  // Embankment river stones around pond edge
  const stones = [
    [-78, -14, 11],
    [-62, -28, 9],
    [66, -24, 10],
    [82, 4, 12],
    [-70, 24, 10],
  ];
  for (const [sx, sy, sr] of stones) {
    ctx.fillStyle = '#94a3b8';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(cx + sx, cy + sy, sr, sr * 0.65, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.ellipse(cx + sx - 2, cy + sy - 2, sr * 0.45, sr * 0.25, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Green notched lily pads (daun teratai)
  const pads = [
    [-28, -8, 13, 0.4],
    [24, 10, 11, 2.2],
    [-4, 16, 9, -0.8],
  ];
  for (const [lx, ly, lr, rot] of pads) {
    ctx.fillStyle = '#15803d';
    ctx.strokeStyle = '#052e16';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + lx, cy + ly);
    ctx.arc(cx + lx, cy + ly, lr, rot + 0.35, rot + Math.PI * 2 - 0.15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Pink blooming lotus flower
  ctx.fillStyle = '#f472b6';
  ctx.beginPath();
  ctx.arc(cx - 28, cy - 10, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(cx - 28, cy - 10, 1.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawTambakGround(
  ctx: CanvasRenderingContext2D,
  arenaWidth: number,
  _cameraX: number,
  _time: number
): void {
  // 1. Seamless lush tropical grass texture (zero harsh chessboard squares!)
  ctx.fillStyle = getGrassPattern(ctx);
  ctx.fillRect(0, 0, arenaWidth, VIRTUAL_HEIGHT);

  // Subtle top-down ambient garden vignette bands
  ctx.fillStyle = 'rgba(20, 83, 45, 0.10)';
  ctx.fillRect(0, 120, arenaWidth, 16);
  ctx.fillRect(0, VIRTUAL_HEIGHT - 16, arenaWidth, 16);

  // 2. Kenjeran Lotus Ponds along bottom edge
  for (let seg = 0; seg < arenaWidth; seg += 960) {
    drawLotusPond(ctx, seg + 84, 504);
  }

  // 3. Textured Interlocking Paving Road + Central Stone Courtyard Plaza
  drawPavingRoad(ctx, 0, 276, arenaWidth, 134);

  const plazaPat = getPlazaTilePattern(ctx);
  for (let seg = 0; seg < arenaWidth; seg += 960) {
    drawPavingRoad(ctx, seg + 396, 120, 168, VIRTUAL_HEIGHT - 120);

    ctx.save();
    // Soft curb drop shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.beginPath();
    ctx.roundRect(seg + 348, 239, 266, 198, 28);
    ctx.fill();

    // Stone plaza floor
    ctx.fillStyle = plazaPat;
    ctx.strokeStyle = '#786145';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.roundRect(seg + 350, 236, 260, 194, 26);
    ctx.fill();
    ctx.stroke();

    // Inner beveled stone border & ornamental circle
    ctx.strokeStyle = 'rgba(255, 248, 230, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(seg + 356, 242, 248, 182, 22);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(120, 97, 72, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(seg + 480, 333, 66, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 4. Warm Earth Ambient Shadow + 3/4 Kampung Houses + Ornate Gapura
  ctx.fillStyle = 'rgba(15, 23, 42, 0.26)';
  ctx.fillRect(0, 114, arenaWidth, 22);

  for (let seg = 0; seg < arenaWidth; seg += 960) {
    drawTopDownHouse(ctx, seg + 18, 6, 178, 114, '#f5e6ca', '#b45309', '#78350f');
    drawTopDownHouse(ctx, seg + 212, 12, 164, 108, '#e2e8f0', '#9a3412', '#6c240c');
    drawKampungGate(
      ctx,
      seg + 396,
      16,
      168,
      100,
      seg >= 1920 ? 'KENJERAN • SBY' : 'GANG TAMBAK • SBY'
    );
    drawTopDownHouse(ctx, seg + 584, 10, 172, 110, '#fef3c7', '#b91c1c', '#7f1d1d');
    drawTopDownHouse(ctx, seg + 772, 6, 170, 114, '#dbeafe', '#9a3412', '#6c240c');
  }
}

function drawTunjunganGround(
  ctx: CanvasRenderingContext2D,
  arenaWidth: number,
  _cameraX: number,
  _time: number
): void {
  // 1. Textured Colonial Terrazzo Sidewalk
  ctx.fillStyle = getSidewalkPattern(ctx, false);
  ctx.fillRect(0, 0, arenaWidth, VIRTUAL_HEIGHT);

  // 2. Textured Speckled Asphalt Road (Jalan Tunjungan)
  ctx.fillStyle = getAsphaltPattern(ctx, false);
  ctx.fillRect(0, 175, arenaWidth, 315);

  // Subtle tire-wear tracks & warm golden dusk sheen
  ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
  ctx.fillRect(0, 222, arenaWidth, 34);
  ctx.fillRect(0, 412, arenaWidth, 34);

  const duskSheen = ctx.createLinearGradient(0, 175, 0, 490);
  duskSheen.addColorStop(0, 'rgba(251, 146, 60, 0.16)');
  duskSheen.addColorStop(0.5, 'rgba(251, 146, 60, 0.04)');
  duskSheen.addColorStop(1, 'rgba(30, 41, 59, 0.18)');
  ctx.fillStyle = duskSheen;
  ctx.fillRect(0, 175, arenaWidth, 315);

  // Beveled stone curbs & gutter grates
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(0, 165, arenaWidth, 14);
  ctx.fillRect(0, 486, arenaWidth, 14);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(0, 165, arenaWidth, 3);
  ctx.fillRect(0, 486, arenaWidth, 3);

  ctx.strokeStyle = '#090c14';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, 179);
  ctx.lineTo(arenaWidth, 179);
  ctx.moveTo(0, 486);
  ctx.lineTo(arenaWidth, 486);
  ctx.stroke();

  // Gutter drainage grates every 320px
  for (let gx = 80; gx < arenaWidth; gx += 320) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(gx, 181, 28, 10);
    ctx.fillRect(gx, 474, 28, 10);
    ctx.fillStyle = '#64748b';
    for (let s = 3; s < 26; s += 5) {
      ctx.fillRect(gx + s, 182, 2, 8);
      ctx.fillRect(gx + s, 475, 2, 8);
    }
  }

  // Dashed yellow Tunjungan road divider
  ctx.fillStyle = '#facc15';
  for (let x = 0; x < arenaWidth; x += 90) {
    ctx.fillRect(x + 12, 328, 48, 8);
  }

  // Crosswalk stripes + Warm Streetlamp Light Pools
  ctx.fillStyle = 'rgba(248, 250, 252, 0.78)';
  for (let seg = 0; seg < arenaWidth; seg += 960) {
    for (let y = 195; y < 465; y += 34) {
      ctx.fillRect(seg + 420, y, 56, 18);
    }
  }
  for (let lx = 140; lx < arenaWidth; lx += 320) {
    const grad = ctx.createRadialGradient(lx, 175, 4, lx, 175, 86);
    grad.addColorStop(0, 'rgba(253, 224, 71, 0.30)');
    grad.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(lx, 175, 86, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. North Heritage Colonial Buildings
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.fillRect(0, 114, arenaWidth, 22);

  const signs = ['TOKO TUNJUNGAN', 'GEDUNG SIOLA', 'WARKOP HERITAGE', 'BIOSKOP KUNO'];
  for (let x = 0; x < arenaWidth; x += 240) {
    const idx = Math.floor(x / 240) % signs.length;
    drawHeritageBuilding(ctx, x + 8, 4, 224, 116, signs[idx], idx % 2 === 0 ? '#fef3c7' : '#f1f5f9');
  }
}

function drawSuramaduGround(
  ctx: CanvasRenderingContext2D,
  arenaWidth: number,
  _cameraX: number,
  _time: number
): void {
  // 1. Deep Night Madura Strait Water Gradient
  const seaGrad = ctx.createLinearGradient(0, 0, 0, VIRTUAL_HEIGHT);
  seaGrad.addColorStop(0, '#020617');
  seaGrad.addColorStop(0.25, '#0f172a');
  seaGrad.addColorStop(1, '#082f49');
  ctx.fillStyle = seaGrad;
  ctx.fillRect(0, 0, arenaWidth, VIRTUAL_HEIGHT);

  // Distant Surabaya/Madura skyline lights
  for (let x = 0; x < arenaWidth; x += 70) {
    ctx.fillStyle = '#fde047';
    ctx.fillRect(x + 18, 22 + (x % 24), 4, 4);
    ctx.fillStyle = x % 140 === 0 ? '#38bdf8' : '#fb923c';
    ctx.fillRect(x + 44, 34 + (x % 18), 3, 3);
  }

  // 2. Dark Speckled Highway Asphalt Deck (y: 112..512)
  ctx.fillStyle = getAsphaltPattern(ctx, true);
  ctx.fillRect(0, 112, arenaWidth, 404);

  // Subtle steel bridge expansion joints every 240px
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 3;
  for (let jx = 240; jx < arenaWidth; jx += 240) {
    ctx.beginPath();
    ctx.moveTo(jx, 116);
    ctx.lineTo(jx, 510);
    ctx.stroke();
  }

  // Beveled Steel Guardrails
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 102, arenaWidth, 16);
  ctx.fillRect(0, 508, arenaWidth, 16);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(0, 102, arenaWidth, 3);
  ctx.fillRect(0, 508, arenaWidth, 3);

  // Glowing cyan/amber bridge lamps along top rail
  for (let x = 0; x < arenaWidth; x += 120) {
    const glow = ctx.createRadialGradient(x + 60, 112, 2, x + 60, 112, 26);
    glow.addColorStop(0, 'rgba(56, 189, 248, 0.45)');
    glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x + 60, 112, 26, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.arc(x + 60, 112, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Double yellow highway centerline + dashed white dividers + glowing cat's-eye studs
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 308, arenaWidth, 5);
  ctx.fillRect(0, 318, arenaWidth, 5);

  for (let x = 0; x < arenaWidth; x += 100) {
    ctx.fillStyle = 'rgba(248, 250, 252, 0.65)';
    ctx.fillRect(x + 14, 210, 44, 5);
    ctx.fillRect(x + 14, 412, 44, 5);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(x + 74, 211, 6, 3.5);
    ctx.fillRect(x + 74, 413, 6, 3.5);
  }

  // 3. Suramadu Cable-Stayed Pylon Towers & Cables
  for (let px = 480; px < arenaWidth; px += 960) {
    ctx.save();
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
    ctx.lineWidth = 2;
    for (let c = 1; c <= 5; c++) {
      ctx.beginPath();
      ctx.moveTo(px, 12);
      ctx.lineTo(px - c * 68, 112);
      ctx.moveTo(px, 12);
      ctx.lineTo(px + c * 68, 112);
      ctx.stroke();
    }

    ctx.fillStyle = '#cbd5e1';
    ctx.strokeStyle = '#090c14';
    ctx.lineWidth = 3;
    ctx.fillRect(px - 18, 0, 36, 114);
    ctx.strokeRect(px - 18, 0, 36, 114);

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(px - 14, 0, 6, 112);

    ctx.fillStyle = '#ef4444';
    ctx.fillRect(px - 16, 46, 32, 10);
    ctx.restore();
  }
}

function drawPerempatanGround(
  ctx: CanvasRenderingContext2D,
  arenaWidth: number,
  _cameraX: number,
  _time: number
): void {
  const midX = arenaWidth * 0.5;
  const off = midX - 480;

  // 1. Textured Dark Asphalt Base
  ctx.fillStyle = getAsphaltPattern(ctx, true);
  ctx.fillRect(0, 0, arenaWidth, VIRTUAL_HEIGHT);

  // 2. Textured Cool Concrete Sidewalk Corner Blocks
  const coolWalk = getSidewalkPattern(ctx, true);
  ctx.fillStyle = coolWalk;
  ctx.fillRect(0, 0, 360 + off, 210);
  ctx.fillRect(596 + off, 0, arenaWidth - (596 + off), 210);
  ctx.fillRect(0, 404, 360 + off, VIRTUAL_HEIGHT - 404);
  ctx.fillRect(596 + off, 404, arenaWidth - (596 + off), VIRTUAL_HEIGHT - 404);

  // Beveled Stone Curbs facing all 4 streets
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(352 + off, 0, 10, 210);
  ctx.fillRect(0, 202, 360 + off, 10);
  ctx.fillRect(596 + off, 0, 10, 210);
  ctx.fillRect(596 + off, 202, arenaWidth - (596 + off), 10);
  ctx.fillRect(352 + off, 404, 10, VIRTUAL_HEIGHT - 404);
  ctx.fillRect(0, 404, 360 + off, 10);
  ctx.fillRect(596 + off, 404, 10, VIRTUAL_HEIGHT - 404);
  ctx.fillRect(596 + off, 404, arenaWidth - (596 + off), 10);

  // 3. The 4 Intersecting Roads (Dark speckled tarmac + warm corner lamp glow)
  ctx.fillStyle = getAsphaltPattern(ctx, true);
  ctx.fillRect(0, 212, arenaWidth, 192);
  ctx.fillRect(362 + off, 0, 234, VIRTUAL_HEIGHT);

  for (const [lx, ly] of [
    [352 + off, 205],
    [604 + off, 205],
    [352 + off, 412],
    [604 + off, 412],
  ]) {
    const lamp = ctx.createRadialGradient(lx, ly, 4, lx, ly, 72);
    lamp.addColorStop(0, 'rgba(250, 204, 21, 0.24)');
    lamp.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = lamp;
    ctx.beginPath();
    ctx.arc(lx, ly, 72, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Central Courtyard Stone Plaza
  ctx.save();
  ctx.fillStyle = 'rgba(9, 12, 20, 0.3)';
  ctx.beginPath();
  ctx.roundRect(336 + off, 198, 288, 228, 30);
  ctx.fill();

  ctx.fillStyle = getPlazaTilePattern(ctx);
  ctx.strokeStyle = '#8b7355';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(338 + off, 194, 284, 228, 30);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 248, 232, 0.42)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(344 + off, 200, 272, 216, 25);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(139, 115, 85, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(midX, 308, 105, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // 5. Yellow Road Markings & White Zebra Crosswalks
  ctx.fillStyle = '#facc15';
  for (let x = 0; x < 320 + off; x += 48) ctx.fillRect(x, 305, 28, 6);
  for (let x = 640 + off; x < arenaWidth; x += 48) ctx.fillRect(x, 305, 28, 6);
  for (let y = 0; y < 180; y += 42) ctx.fillRect(midX - 3, y, 6, 24);
  for (let y = 430; y < VIRTUAL_HEIGHT; y += 42) ctx.fillRect(midX - 3, y, 6, 24);

  ctx.fillStyle = 'rgba(248, 250, 252, 0.8)';
  for (let x = 376 + off; x < 580 + off; x += 22) {
    ctx.fillRect(x, 184, 14, 8);
    ctx.fillRect(x, 424, 14, 8);
  }
  for (let y = 226; y < 390; y += 22) {
    ctx.fillRect(324 + off, y, 8, 14);
    ctx.fillRect(626 + off, y, 8, 14);
  }

  // 6. North Buildings & Joyoboyo Gapura
  drawHeritageBuilding(ctx, 16, 6, 150, 110, 'TERMINAL JOYOBOYO', '#fef3c7');
  drawHeritageBuilding(ctx, 180 + Math.round(off * 0.45), 6, 150, 110, 'WARKOP SIMPANG', '#f1f5f9');
  drawHeritageBuilding(ctx, 620 + Math.round(off * 1.1), 6, 150, 110, 'DEPOT BEGAL', '#fed7aa');
  drawHeritageBuilding(ctx, arenaWidth - 175, 6, 150, 110, 'BENGKEL SUROBOYO', '#e2e8f0');

  drawKampungGate(ctx, 396 + off, 16, 168, 96, 'SIMPANG 4 • JOYOBOYO');
}

function drawHeritageBuilding(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  sign: string,
  wallColor: string
): void {
  ctx.save();
  ctx.strokeStyle = '#090c14';
  ctx.lineWidth = 3;

  // Textured genteng roof terrace + overhanging eave
  ctx.fillStyle = getRoofTilePattern(ctx, '#9a3412', '#6c240c');
  ctx.fillRect(x, y, w, 40);
  ctx.strokeRect(x, y, w, 40);
  ctx.fillStyle = '#c2410c';
  ctx.fillRect(x, y + 36, w, 5);

  // Cream colonial facade + lower stone dado strip
  ctx.fillStyle = wallColor;
  ctx.fillRect(x + 4, y + 40, w - 8, h - 40);
  ctx.strokeRect(x + 4, y + 40, w - 8, h - 40);

  // Under-eave shadow cast onto facade
  ctx.fillStyle = 'rgba(15, 23, 42, 0.2)';
  ctx.fillRect(x + 5, y + 41, w - 10, 6);

  // Lower stone plinth
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(x + 5, y + h - 12, w - 10, 11);

  // Corner Art-Deco pilasters
  ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.fillRect(x + 6, y + 41, 8, h - 52);
  ctx.fillRect(x + w - 14, y + 41, 8, h - 52);

  // Gold-framed shop sign
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(x + 22, y + 46, w - 44, 19);
  ctx.strokeStyle = '#ca8a04';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 22, y + 46, w - 44, 19);
  ctx.fillStyle = '#fde047';
  ctx.font = '900 10px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(sign, x + w * 0.5, y + 59);

  ctx.strokeStyle = '#090c14';
  ctx.lineWidth = 2.5;

  // Glowing shopfront windows with diagonal glass reflection
  for (const wx of [x + 20, x + w - 50]) {
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(wx, y + 74, 30, 32);
    ctx.strokeRect(wx, y + 74, 30, 32);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(wx + 3, y + 77, 11, 26);
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(wx + 15, y + 74);
    ctx.lineTo(wx + 15, y + 106);
    ctx.moveTo(wx, y + 90);
    ctx.lineTo(wx + 30, y + 90);
    ctx.stroke();
    ctx.strokeStyle = '#090c14';
    ctx.lineWidth = 2.5;
  }

  // Paneled double teakwood door
  ctx.fillStyle = '#78350f';
  ctx.fillRect(x + w * 0.5 - 16, y + 74, 32, 42);
  ctx.strokeRect(x + w * 0.5 - 16, y + 74, 32, 42);
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(x + w * 0.5 - 3, y + 96, 1.8, 0, Math.PI * 2);
  ctx.arc(x + w * 0.5 + 3, y + 96, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPavingRoad(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  ctx.save();
  // Outer bevel stone curb
  ctx.fillStyle = '#7c6548';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#e7d8c1';
  ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
  // Textured interlocking paving bricks inside
  ctx.fillStyle = getPavingPattern(ctx);
  ctx.fillRect(x + 4, y + 4, w - 8, h - 8);
  ctx.restore();
}

function drawTopDownHouse(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  wallColor: string,
  roofColor: string,
  roofShade: string
): void {
  ctx.save();
  ctx.strokeStyle = '#090c14';
  ctx.lineWidth = 3;

  const roofH = h * 0.6;
  // Wall plaster + brick lower dado
  ctx.fillStyle = wallColor;
  ctx.fillRect(x + 6, y + roofH - 4, w - 12, h - roofH + 4);
  ctx.strokeRect(x + 6, y + roofH - 4, w - 12, h - roofH + 4);

  // Lower weathered skirting + eaves shadow
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(x + 7, y + h - 8, w - 14, 7);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
  ctx.fillRect(x + 7, y + roofH - 2, w - 14, 7);

  // Teakwood door + doorstep + brass knob
  ctx.fillStyle = '#78350f';
  ctx.fillRect(x + w * 0.5 - 14, y + h - 32, 28, 32);
  ctx.strokeRect(x + w * 0.5 - 14, y + h - 32, 28, 32);
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(x + w * 0.5 + 8, y + h - 16, 2, 0, Math.PI * 2);
  ctx.fill();

  // Warm lit windows with shutters & muntin bars
  for (const wx of [x + 18, x + w - 40]) {
    ctx.fillStyle = '#15803d'; // Green wooden shutters
    ctx.fillRect(wx - 4, y + h - 28, 4, 18);
    ctx.fillRect(wx + 22, y + h - 28, 4, 18);

    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(wx, y + h - 28, 22, 18);
    ctx.strokeRect(wx, y + h - 28, 22, 18);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(wx + 2, y + h - 26, 9, 14);
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(wx + 11, y + h - 28);
    ctx.lineTo(wx + 11, y + h - 10);
    ctx.moveTo(wx, y + h - 19);
    ctx.lineTo(wx + 22, y + h - 19);
    ctx.stroke();
    ctx.strokeStyle = '#090c14';
    ctx.lineWidth = 3;
  }

  // Terracotta tiled Genteng roof
  ctx.fillStyle = getRoofTilePattern(ctx, roofColor, roofShade);
  ctx.beginPath();
  ctx.moveTo(x + 14, y);
  ctx.lineTo(x + w - 14, y);
  ctx.lineTo(x + w, y + roofH);
  ctx.lineTo(x, y + roofH);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Top terracotta ridge cap (wuwungan)
  ctx.fillStyle = roofShade;
  ctx.fillRect(x + 14, y + 6, w - 28, 7);
  ctx.strokeRect(x + 14, y + 6, w - 28, 7);
  ctx.restore();
}

function drawKampungGate(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string
): void {
  ctx.save();
  ctx.strokeStyle = '#090c14';
  ctx.lineWidth = 3;

  // Merah-putih Suroboyo gapura pillars with stepped bases
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(x + 4, y + 26, 22, h - 26);
  ctx.strokeRect(x + 4, y + 26, 22, h - 26);
  ctx.fillRect(x + w - 26, y + 26, 22, h - 26);
  ctx.strokeRect(x + w - 26, y + 26, 22, h - 26);

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(x + 4, y + 54, 22, 18);
  ctx.fillRect(x + w - 26, y + 54, 22, 18);

  // Golden ornament finials atop pillars
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(x + 15, y + 6, 6, 0, Math.PI * 2);
  ctx.arc(x + w - 15, y + 6, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Overhead arched Merah-Putih signage beam
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.roundRect(x - 2, y + 8, w + 4, 30, 8);
  ctx.fill();
  ctx.stroke();

  // Hanging festive pennant flags under arch
  const penColors = ['#ef4444', '#f8fafc', '#facc15', '#38bdf8'];
  for (let px = x + 32; px < x + w - 34; px += 14) {
    ctx.fillStyle = penColors[Math.floor(px / 14) % penColors.length];
    ctx.beginPath();
    ctx.moveTo(px, y + 38);
    ctx.lineTo(px + 10, y + 38);
    ctx.lineTo(px + 5, y + 46);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = '#fef08a';
  ctx.font = '900 11px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, x + w * 0.5, y + 27);
  ctx.restore();
}

export function drawTopDownObstacle(ctx: CanvasRenderingContext2D, obs: Obstacle): void {
  ctx.save();
  ctx.strokeStyle = '#090c14';
  ctx.lineWidth = 3;

  // Dual-layer soft ground shadow
  ctx.fillStyle = 'rgba(9, 12, 20, 0.16)';
  ctx.beginPath();
  ctx.ellipse(obs.x + obs.w * 0.5, obs.y + obs.h + 3, obs.w * 0.62, obs.h * 0.36, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(9, 12, 20, 0.28)';
  ctx.beginPath();
  ctx.ellipse(obs.x + obs.w * 0.5, obs.y + obs.h + 2, obs.w * 0.5, obs.h * 0.26, 0, 0, Math.PI * 2);
  ctx.fill();

  if (obs.kind === 'pos_ronda') {
    // 1. Woven Bamboo Gedek Lower Wall + Wood Deck
    ctx.fillStyle = getWoodPlankPattern(ctx);
    ctx.fillRect(obs.x, obs.y + 8, obs.w, obs.h - 8);
    ctx.strokeRect(obs.x, obs.y + 8, obs.w, obs.h - 8);

    // Woven bamboo crosshatch texture
    ctx.strokeStyle = 'rgba(69, 26, 3, 0.4)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let wx = obs.x + 12; wx < obs.x + obs.w - 8; wx += 12) {
      ctx.moveTo(wx, obs.y + 10);
      ctx.lineTo(wx - 8, obs.y + obs.h - 2);
      ctx.moveTo(wx - 8, obs.y + 10);
      ctx.lineTo(wx, obs.y + obs.h - 2);
    }
    ctx.stroke();

    // Countertop wooden shelf + tiny coffee mug
    ctx.strokeStyle = '#090c14';
    ctx.lineWidth = 2.6;
    ctx.fillStyle = '#b45309';
    ctx.fillRect(obs.x + 10, obs.y + 4, obs.w - 20, 7);
    ctx.strokeRect(obs.x + 10, obs.y + 4, obs.w - 20, 7);

    // Mini ceramic coffee cup on counter
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(obs.x + obs.w * 0.5 + 14, obs.y - 2, 7, 6);
    ctx.strokeRect(obs.x + obs.w * 0.5 + 14, obs.y - 2, 7, 6);

    // 2. Timber Corner Posts
    ctx.fillStyle = '#78350f';
    ctx.fillRect(obs.x + 4, obs.y - 26, 8, 38);
    ctx.strokeRect(obs.x + 4, obs.y - 26, 8, 38);
    ctx.fillRect(obs.x + obs.w - 12, obs.y - 26, 8, 38);
    ctx.strokeRect(obs.x + obs.w - 12, obs.y - 26, 8, 38);

    // 3. Kentongan slit-drum + Warm Hanging Bulb Halo
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    ctx.roundRect(obs.x + 15, obs.y - 16, 7, 18, 3);
    ctx.fill();
    ctx.stroke();

    const lampGrad = ctx.createRadialGradient(
      obs.x + obs.w * 0.5,
      obs.y - 10,
      2,
      obs.x + obs.w * 0.5,
      obs.y - 10,
      28
    );
    lampGrad.addColorStop(0, 'rgba(254, 240, 138, 0.55)');
    lampGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = lampGrad;
    ctx.beginPath();
    ctx.arc(obs.x + obs.w * 0.5, obs.y - 10, 28, 0, Math.PI * 2);
    ctx.fill();

    // 4. Scalloped Genteng Pyramid Roof
    ctx.fillStyle = getRoofTilePattern(ctx, '#b91c1c', '#7f1d1d');
    ctx.beginPath();
    ctx.moveTo(obs.x - 10, obs.y - 18);
    ctx.lineTo(obs.x + obs.w * 0.5, obs.y - 54);
    ctx.lineTo(obs.x + obs.w + 10, obs.y - 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Signboard
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(obs.x + 14, obs.y - 26, obs.w - 28, 15);
    ctx.strokeRect(obs.x + 14, obs.y - 26, obs.w - 28, 15);
    ctx.fillStyle = '#090c14';
    ctx.font = '900 9px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(obs.label ?? 'POS RONDA', obs.x + obs.w * 0.5, obs.y - 15);
  } else if (obs.kind === 'tree') {
    const cx = obs.x + obs.w * 0.5;
    const by = obs.y + obs.h;
    // Bark-textured tapered trunk with root flare
    ctx.fillStyle = '#78350f';
    ctx.beginPath();
    ctx.moveTo(cx - 11, by);
    ctx.lineTo(cx - 7, by - 28);
    ctx.lineTo(cx + 7, by - 28);
    ctx.lineTo(cx + 11, by);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx - 2, by - 4);
    ctx.lineTo(cx - 2, by - 22);
    ctx.moveTo(cx + 3, by - 8);
    ctx.lineTo(cx + 2, by - 24);
    ctx.stroke();

    // 4-layer lush foliage canopy
    ctx.strokeStyle = '#090c14';
    ctx.lineWidth = 2.8;
    ctx.fillStyle = '#14532d';
    ctx.beginPath();
    ctx.arc(cx - 16, by - 35, 22, 0, Math.PI * 2);
    ctx.arc(cx + 16, by - 35, 22, 0, Math.PI * 2);
    ctx.arc(cx, by - 50, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#15803d';
    ctx.beginPath();
    ctx.arc(cx - 12, by - 39, 17, 0, Math.PI * 2);
    ctx.arc(cx + 12, by - 39, 17, 0, Math.PI * 2);
    ctx.arc(cx, by - 52, 21, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(cx - 6, by - 54, 15, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#86efac';
    ctx.beginPath();
    ctx.arc(cx - 10, by - 59, 6.5, 0, Math.PI * 2);
    ctx.fill();

    // Glossy ripe Surabaya mangoes!
    for (const [mx, my] of [
      [cx - 14, by - 34],
      [cx + 12, by - 42],
    ]) {
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(mx, my, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(mx - 2, my - 2, 1.5, 1.5);
    }
  } else if (obs.kind === 'gerobak') {
    // Wood-grained Gerobak Tahu Tek with spoked wheel & striped canopy
    ctx.fillStyle = getWoodPlankPattern(ctx);
    ctx.fillRect(obs.x, obs.y - 20, obs.w, obs.h + 14);
    ctx.strokeRect(obs.x, obs.y - 20, obs.w, obs.h + 14);

    // Reflective glass food showcase
    ctx.fillStyle = '#bae6fd';
    ctx.fillRect(obs.x + 6, obs.y - 16, obs.w - 12, 14);
    ctx.strokeRect(obs.x + 6, obs.y - 16, obs.w - 12, 14);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.beginPath();
    ctx.moveTo(obs.x + 10, obs.y - 15);
    ctx.lineTo(obs.x + 18, obs.y - 15);
    ctx.lineTo(obs.x + 12, obs.y - 3);
    ctx.lineTo(obs.x + 6, obs.y - 3);
    ctx.fill();

    // Striped blue/white awning roof
    ctx.fillStyle = '#0369a1';
    ctx.fillRect(obs.x - 4, obs.y - 34, obs.w + 8, 14);
    ctx.fillStyle = '#38bdf8';
    for (let sx = obs.x; sx < obs.x + obs.w; sx += 14) {
      ctx.fillRect(sx, obs.y - 34, 7, 14);
    }
    ctx.strokeRect(obs.x - 4, obs.y - 34, obs.w + 8, 14);

    // Spoked wooden wheel on right side
    const wx = obs.x + obs.w - 8;
    const wy = obs.y + obs.h - 2;
    ctx.fillStyle = '#78350f';
    ctx.beginPath();
    ctx.arc(wx, wy, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(wx, wy, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fef08a';
    ctx.font = '900 9px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(obs.label ?? 'TAHU TEK', obs.x + obs.w * 0.5, obs.y + 8);
  } else if (obs.kind === 'barrier') {
    // Beveled Suramadu Jersey Barrier with reflective hazard bands
    ctx.fillStyle = '#ea580c';
    ctx.beginPath();
    ctx.roundRect(obs.x, obs.y - 10, obs.w, obs.h + 10, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fb923c';
    ctx.fillRect(obs.x + 2, obs.y - 8, obs.w - 4, 4);

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(obs.x + 12, obs.y - 7, 14, obs.h + 5);
    ctx.fillRect(obs.x + 38, obs.y - 7, 14, obs.h + 5);
  }

  ctx.restore();
}
