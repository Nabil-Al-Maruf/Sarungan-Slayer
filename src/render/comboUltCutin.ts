import { PLAYER_PALETTES, VIRTUAL_HEIGHT, VIRTUAL_WIDTH } from '../core/constants';
import { getHeroDef } from '../core/heroes';
import type { ComboUltState, GameState, PlayerState, SlashElement } from '../core/types';
import { createPlayer } from '../entities/player';
import { drawPlayer } from './characterRig';

const ELEM_COLOR: Record<SlashElement, string> = {
  none: '#94a3b8',
  badai: '#38bdf8',
  petir: '#facc15',
  es: '#67e8f9',
  suci: '#fde047',
  api: '#f97316',
  daun: '#4ade80',
};

const ELEM_ICON: Record<SlashElement, string> = {
  none: '🧣',
  badai: '🌀',
  petir: '⚡',
  es: '❄️',
  suci: '✨',
  api: '🔥',
  daun: '🍃',
};

// Reusable dummy player pool for zero-GC cut-in portrait rendering
const portraitCache: Record<string, PlayerState> = {};

function getPortraitPlayer(
  heroId: ComboUltState['participants'][number]['heroId'],
  paletteIndex: number,
  name: string,
  element: SlashElement,
  time: number
): PlayerState {
  const key = `${heroId}:${paletteIndex}:${element}`;
  let p = portraitCache[key];
  if (!p) {
    p = createPlayer(`cutin_${key}`, 0, 0, paletteIndex, name, heroId);
    portraitCache[key] = p;
  }
  p.slashElement = element;
  p.slashElementLevel = 3;
  p.dirX = 1;
  p.dirY = 0;
  p.animTime = time * 11;
  p.meleeTimer = 0.14;
  p.ultActiveTimer = 0.6;
  p.scaleX = 1.08;
  p.scaleY = 0.96;
  return p;
}

/**
 * Draws a unique elemental background motif inside each Hero's diagonal Wuthering Waves panel!
 */
function drawPanelElementMotif(
  ctx: CanvasRenderingContext2D,
  elem: SlashElement,
  cx: number,
  cy: number,
  panelW: number,
  bandH: number,
  time: number
): void {
  ctx.save();
  if (elem === 'petir') {
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.8)';
    ctx.lineWidth = 2.8;
    for (let b = 0; b < 3; b++) {
      ctx.beginPath();
      let lx = cx - panelW * 0.35 + b * (panelW * 0.32);
      let ly = cy - bandH * 0.45;
      ctx.moveTo(lx, ly);
      for (let s = 1; s <= 5; s++) {
        lx += Math.sin(time * 28 + b * 4 + s * 3) * 18;
        ly += bandH * 0.18;
        ctx.lineTo(lx, ly);
      }
      ctx.stroke();
    }
  } else if (elem === 'es') {
    ctx.strokeStyle = 'rgba(165, 243, 252, 0.72)';
    ctx.lineWidth = 2.2;
    for (let k = 0; k < 4; k++) {
      const a = time * 1.4 + (k * Math.PI) / 2;
      const rx = cx + Math.cos(a) * (panelW * 0.25);
      const ry = cy + Math.sin(a) * (bandH * 0.22);
      ctx.beginPath();
      for (let h = 0; h <= 6; h++) {
        const ha = (h * Math.PI) / 3 + time * 2;
        const px = rx + Math.cos(ha) * 17;
        const py = ry + Math.sin(ha) * 17;
        if (h === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  } else if (elem === 'api') {
    for (let f = 0; f < 11; f++) {
      const phase = (time * 2.5 + f * 0.17) % 1;
      const fx = cx + Math.sin(f * 2.1 + time * 6) * (panelW * 0.34);
      const fy = cy + bandH * 0.45 - phase * bandH * 0.9;
      ctx.fillStyle = f % 2 === 0 ? 'rgba(249, 115, 22, 0.65)' : 'rgba(254, 240, 138, 0.75)';
      ctx.beginPath();
      ctx.arc(fx, fy, (1 - phase) * 11 + 2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (elem === 'suci') {
    ctx.save();
    ctx.translate(cx, cy - 12);
    ctx.rotate(time * 1.8);
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.56)';
    ctx.lineWidth = 2.4;
    for (let r = 0; r < 8; r++) {
      const a = (r * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 20, Math.sin(a) * 20);
      ctx.lineTo(Math.cos(a) * (panelW * 0.66), Math.sin(a) * (panelW * 0.66));
      ctx.stroke();
    }
    ctx.restore();
  } else if (elem === 'daun') {
    for (let l = 0; l < 9; l++) {
      const a = time * 3.5 + (l * Math.PI * 2) / 9;
      const lx = cx + Math.cos(a) * (panelW * 0.32);
      const ly = cy + Math.sin(a * 1.3) * (bandH * 0.28);
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(a + 0.8);
      ctx.fillStyle = l % 3 === 0 ? 'rgba(244, 114, 182, 0.78)' : 'rgba(74, 222, 128, 0.78)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 11, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
    ctx.lineWidth = 2.6;
    for (let w = 0; w < 4; w++) {
      ctx.beginPath();
      ctx.ellipse(cx, cy - 42 + w * 32, panelW * 0.38, 15, -0.25, time * 5 + w, time * 5 + w + Math.PI * 1.25);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawFourPointFlare(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  color: string
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -ry);
  ctx.lineTo(rx * 0.14, -ry * 0.14);
  ctx.lineTo(rx, 0);
  ctx.lineTo(rx * 0.14, ry * 0.14);
  ctx.lineTo(0, ry);
  ctx.lineTo(-rx * 0.14, ry * 0.14);
  ctx.lineTo(-rx, 0);
  ctx.lineTo(-rx * 0.14, -ry * 0.14);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawDragonHead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  scale: number,
  colorBody: string,
  colorHorn: string
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);

  // Glowing snout & dragon crest
  ctx.fillStyle = colorBody;
  ctx.strokeStyle = '#090c14';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(0, 0, 22, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Golden sweeping dragon horns
  ctx.fillStyle = colorHorn;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-4, s * 11);
    ctx.lineTo(-22, s * 24);
    ctx.lineTo(-10, s * 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Blazing glowing eyes & fangs
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(8, -6, 3.8, 0, Math.PI * 2);
  ctx.arc(8, 6, 3.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.moveTo(18, -5);
  ctx.lineTo(25, 0);
  ctx.lineTo(18, 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Phase 1: Anime-Cinematic Wuthering Waves Diagonal Cut-In Scene!
 * Features slam camera shake, staggered elastic hero strips, central Resonance Core,
 * energy conduits, twin crossing lens-flare slashes, and radial iris burst.
 */
export function drawComboUltCutIn(ctx: CanvasRenderingContext2D, state: GameState): void {
  const cu = state.comboUlt;
  if (!cu || cu.elapsed >= cu.cutinDuration) return;

  const t = cu.elapsed / cu.cutinDuration; // 0..1
  const easeOut = 1 - Math.pow(1 - Math.min(1, t * 2.8), 3);
  const fadeOut = t > 0.87 ? 1 - (t - 0.87) / 0.13 : 1;

  // Slam impact micro-shake during panel entry
  const slamShake = t < 0.28 ? (1 - t / 0.28) * 7 : 0;
  const shakeX = Math.sin(cu.elapsed * 95) * slamShake;
  const shakeY = Math.cos(cu.elapsed * 83) * slamShake * 0.7;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, fadeOut));
  ctx.translate(shakeX, shakeY);

  // 1. Deep Cosmic Backdrop
  const bgGrad = ctx.createLinearGradient(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
  bgGrad.addColorStop(0, 'rgba(3, 6, 16, 0.96)');
  bgGrad.addColorStop(0.5, 'rgba(12, 18, 42, 0.94)');
  bgGrad.addColorStop(1, 'rgba(3, 6, 16, 0.98)');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(-16, -16, VIRTUAL_WIDTH + 32, VIRTUAL_HEIGHT + 32);

  // 2. High-Speed Diagonal Anime Speedlines & Radial Burst Rays
  ctx.save();
  ctx.globalAlpha = 0.34 * fadeOut;
  for (let i = 0; i < 32; i++) {
    const sy = ((i * 30 + cu.elapsed * 1120) % (VIRTUAL_HEIGHT + 180)) - 90;
    ctx.strokeStyle = i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? cu.primaryColor : cu.secondaryColor;
    ctx.lineWidth = i % 4 === 0 ? 4 : 1.6;
    ctx.beginPath();
    ctx.moveTo(-70, sy + 70);
    ctx.lineTo(VIRTUAL_WIDTH + 70, sy - 70);
    ctx.stroke();
  }
  ctx.restore();

  // 3. Staggered Elastic Slanted Character Cut-In Panels (2, 3, 4, or 5 strips)
  const count = cu.participants.length;
  const bandTop = 72;
  const bandBottom = VIRTUAL_HEIGHT - 110;
  const bandH = bandBottom - bandTop;
  const skew = 54;
  const totalSpan = VIRTUAL_WIDTH - 40;
  const gap = 10;
  const panelW = (totalSpan - gap * (count - 1)) / count;
  const panelCenters: Array<{ x: number; y: number; color: string }> = [];

  for (let i = 0; i < count; i++) {
    const part = cu.participants[i];
    const elemCol = ELEM_COLOR[part.element] || cu.primaryColor;
    const pal = PLAYER_PALETTES[part.paletteIndex % PLAYER_PALETTES.length];
    const hDef = getHeroDef(part.heroId);

    const localT = Math.max(0, Math.min(1, (t - i * 0.045) * 3.1));
    // Elastic overshoot curve: slams past target slightly then snaps cleanly
    const panelEase = localT === 0 ? 0 : 1 - Math.pow(1 - localT, 3) * Math.cos(localT * Math.PI * 0.85);
    const slideDir = i % 2 === 0 ? -1 : 1;
    const slideOffset = (1 - panelEase) * 260 * slideDir;

    const x0 = 20 + i * (panelW + gap);
    const x1 = x0 + panelW;
    const y0 = bandTop + slideOffset;
    const y1 = bandBottom + slideOffset;
    const cx = (x0 + x1) * 0.5;
    const cy = y0 + bandH * 0.56;
    panelCenters.push({ x: cx, y: cy - 18, color: elemCol });

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x0 + skew * 0.5, y0);
    ctx.lineTo(x1 + skew * 0.5, y0);
    ctx.lineTo(x1 - skew * 0.5, y1);
    ctx.lineTo(x0 - skew * 0.5, y1);
    ctx.closePath();

    const pGrad = ctx.createLinearGradient(x0, y0, x1, y1);
    pGrad.addColorStop(0, '#090f24');
    pGrad.addColorStop(0.5, `${elemCol}58`);
    pGrad.addColorStop(1, '#020617');
    ctx.fillStyle = pGrad;
    ctx.fill();

    ctx.save();
    ctx.clip();

    const radGlow = ctx.createRadialGradient(cx, cy - 18, 10, cx, cy - 18, panelW * 0.95);
    radGlow.addColorStop(0, `${elemCol}aa`);
    radGlow.addColorStop(0.55, `${elemCol}33`);
    radGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = radGlow;
    ctx.fillRect(x0 - skew, y0, panelW + skew * 2, bandH);

    // Unique per-element animated motif behind Hero
    drawPanelElementMotif(ctx, part.element, cx, cy - 10, panelW, bandH, state.time + cu.elapsed);

    // Dynamic zoom-in Hero character portrait with white rim aura
    const zoomPulse = 1 + Math.min(0.18, t * 0.2);
    const portraitScale = (count <= 2 ? 2.75 : count <= 3 ? 2.38 : count <= 4 ? 2.06 : 1.8) * zoomPulse;
    const dummy = getPortraitPlayer(part.heroId, part.paletteIndex, part.name, part.element, state.time + cu.elapsed);
    ctx.save();
    ctx.translate(cx, cy + 44);
    ctx.scale(portraitScale, portraitScale);
    drawPlayer(ctx, dummy, state.time + cu.elapsed, false, true);
    ctx.restore();

    // Comic diagonal sheen inside panel
    const sheenX = x0 + ((t * 1.8 + i * 0.22) % 1.4) * panelW;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.beginPath();
    ctx.moveTo(sheenX, y0);
    ctx.lineTo(sheenX + 26, y0);
    ctx.lineTo(sheenX - 30, y1);
    ctx.lineTo(sheenX - 56, y1);
    ctx.closePath();
    ctx.fill();

    // Top Elemental Emblem inside panel
    ctx.fillStyle = 'rgba(2, 6, 23, 0.86)';
    ctx.fillRect(x0 - skew * 0.5, y0, panelW + skew, 34);
    ctx.font = `900 ${count >= 5 ? 11 : 13}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = elemCol;
    ctx.fillText(
      `${ELEM_ICON[part.element]} ${hDef.name.toUpperCase()}`,
      cx + skew * 0.25,
      y0 + 22
    );

    // Bottom Player Name strip
    ctx.fillStyle = 'rgba(2, 6, 23, 0.88)';
    ctx.fillRect(x0 - skew * 0.5, y1 - 30, panelW + skew, 30);
    ctx.font = `800 ${count >= 5 ? 10 : 12}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = pal.accent;
    ctx.fillText(part.name.toUpperCase(), cx - skew * 0.2, y1 - 10);

    ctx.restore();

    // Double Neon Border (Colored glow + crisp white inner rim)
    ctx.strokeStyle = elemCol;
    ctx.lineWidth = 4.5;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }

  // 4. Central Spinning Resonance Core + Energy Conduits linking each Hero
  if (t > 0.16 && t < 0.9) {
    const coreP = Math.min(1, (t - 0.16) / 0.5);
    const coreX = VIRTUAL_WIDTH * 0.5;
    const coreY = VIRTUAL_HEIGHT * 0.44;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const pc of panelCenters) {
      ctx.strokeStyle = `${pc.color}99`;
      ctx.lineWidth = 3.5 * coreP;
      ctx.beginPath();
      ctx.moveTo(pc.x, pc.y);
      ctx.lineTo(coreX, coreY);
      ctx.stroke();
    }

    ctx.translate(coreX, coreY);
    ctx.rotate(cu.elapsed * 5);
    ctx.strokeStyle = cu.primaryColor;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, 38 * coreP, 0, Math.PI * 2);
    ctx.stroke();

    ctx.rotate(-cu.elapsed * 9);
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2.4;
    ctx.strokeRect(-22 * coreP, -22 * coreP, 44 * coreP, 44 * coreP);

    drawFourPointFlare(ctx, 0, 0, 56 * coreP, 56 * coreP, 'rgba(255, 255, 255, 0.92)');
    ctx.restore();
  }

  // 5. Twin Crossing Katana/Sarung Lens-Flare Slashes
  if (t > 0.14 && t < 0.82) {
    const slashP = (t - 0.14) / 0.68;
    const sx = -140 + slashP * (VIRTUAL_WIDTH + 280);
    const intensity = Math.max(0.15, 1 - Math.abs(slashP - 0.5) * 1.4);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8 * intensity;
    ctx.beginPath();
    ctx.moveTo(sx - 300, VIRTUAL_HEIGHT * 0.66);
    ctx.lineTo(sx + 300, VIRTUAL_HEIGHT * 0.30);
    ctx.stroke();

    const sx2 = VIRTUAL_WIDTH + 140 - slashP * (VIRTUAL_WIDTH + 280);
    ctx.strokeStyle = cu.primaryColor;
    ctx.lineWidth = 5 * intensity;
    ctx.beginPath();
    ctx.moveTo(sx2 - 260, VIRTUAL_HEIGHT * 0.32);
    ctx.lineTo(sx2 + 260, VIRTUAL_HEIGHT * 0.64);
    ctx.stroke();

    const flareGrad = ctx.createRadialGradient(sx, VIRTUAL_HEIGHT * 0.48, 4, sx, VIRTUAL_HEIGHT * 0.48, 105);
    flareGrad.addColorStop(0, 'rgba(255,255,255,0.98)');
    flareGrad.addColorStop(0.38, `${cu.primaryColor}aa`);
    flareGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = flareGrad;
    ctx.beginPath();
    ctx.arc(sx, VIRTUAL_HEIGHT * 0.48, 105, 0, Math.PI * 2);
    ctx.fill();
    drawFourPointFlare(ctx, sx, VIRTUAL_HEIGHT * 0.48, 68 * intensity, 22 * intensity, '#ffffff');
    ctx.restore();
  }

  // 6. Top Resonance Tier Pill
  ctx.save();
  const bannerScale = 0.84 + easeOut * 0.16;
  ctx.translate(VIRTUAL_WIDTH * 0.5, 40);
  ctx.scale(bannerScale, bannerScale);
  ctx.fillStyle = 'rgba(2, 6, 23, 0.94)';
  ctx.strokeStyle = cu.primaryColor;
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.roundRect(-205, -20, 410, 38, 19);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.font = '900 17px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#fef08a';
  ctx.fillText(cu.tierLabel, 0, 6);
  ctx.restore();

  // 7. Bottom Dramatic Letterbox & Metallic Title Plate
  ctx.save();
  ctx.fillStyle = 'rgba(2, 6, 23, 0.96)';
  ctx.fillRect(-16, VIRTUAL_HEIGHT - 102, VIRTUAL_WIDTH + 32, 118);

  const lineGrad = ctx.createLinearGradient(0, 0, VIRTUAL_WIDTH, 0);
  lineGrad.addColorStop(0, 'rgba(255,255,255,0)');
  lineGrad.addColorStop(0.25, cu.primaryColor);
  lineGrad.addColorStop(0.5, '#ffffff');
  lineGrad.addColorStop(0.75, cu.secondaryColor);
  lineGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = lineGrad;
  ctx.fillRect(0, VIRTUAL_HEIGHT - 103, VIRTUAL_WIDTH, 3.5);

  ctx.textAlign = 'center';
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#020617';
  ctx.font = '900 32px "Segoe UI", system-ui, sans-serif';
  ctx.strokeText(cu.title, VIRTUAL_WIDTH * 0.5, VIRTUAL_HEIGHT - 54);

  const titleGrad = ctx.createLinearGradient(0, VIRTUAL_HEIGHT - 82, 0, VIRTUAL_HEIGHT - 48);
  titleGrad.addColorStop(0, '#ffffff');
  titleGrad.addColorStop(0.55, '#fef08a');
  titleGrad.addColorStop(1, cu.primaryColor);
  ctx.fillStyle = titleGrad;
  ctx.fillText(cu.title, VIRTUAL_WIDTH * 0.5, VIRTUAL_HEIGHT - 54);

  ctx.font = '800 14px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = cu.primaryColor;
  ctx.fillText(cu.subtitle, VIRTUAL_WIDTH * 0.5, VIRTUAL_HEIGHT - 22);
  ctx.restore();

  // 8. Opening Flash & Closing White-Gold Iris Flash Transition into Arena Finisher
  if (t < 0.14) {
    ctx.fillStyle = `rgba(255, 255, 255, ${(1 - t / 0.14) * 0.78})`;
    ctx.fillRect(-16, -16, VIRTUAL_WIDTH + 32, VIRTUAL_HEIGHT + 32);
  } else if (t > 0.84) {
    const outP = (t - 0.84) / 0.16;
    const irisGrad = ctx.createRadialGradient(
      VIRTUAL_WIDTH * 0.5,
      VIRTUAL_HEIGHT * 0.5,
      10,
      VIRTUAL_WIDTH * 0.5,
      VIRTUAL_HEIGHT * 0.5,
      580 * outP
    );
    irisGrad.addColorStop(0, `rgba(255, 255, 255, ${0.9 * outP})`);
    irisGrad.addColorStop(0.6, `${cu.primaryColor}88`);
    irisGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = irisGrad;
    ctx.fillRect(-16, -16, VIRTUAL_WIDTH + 32, VIRTUAL_HEIGHT + 32);
  }

  ctx.restore();
}

/**
 * Phase 2: Upgraded Elemental & Tier Arena Finisher Spectacles!
 * Darkens backdrop for dramatic contrast, projects additive multi-layered VFX,
 * forked lightning, dragon heads, crystal spires, helical fire ribbons, and glass shards.
 */
export function drawComboUltArenaFinisher(ctx: CanvasRenderingContext2D, state: GameState): void {
  const cu = state.comboUlt;
  if (!cu || cu.elapsed < cu.cutinDuration) return;

  const finDur = Math.max(0.1, cu.totalDuration - cu.cutinDuration);
  const p = Math.max(0, Math.min(1, (cu.elapsed - cu.cutinDuration) / finDur));
  const fade = 1 - p;
  const cx = VIRTUAL_WIDTH * 0.5;
  const cy = VIRTUAL_HEIGHT * 0.52;
  const colors = cu.participants.map((part) => ELEM_COLOR[part.element] || cu.primaryColor);

  ctx.save();

  // Dramatic cosmic dimming backdrop so elemental colors pop vividly!
  ctx.fillStyle = `rgba(2, 6, 23, ${0.46 * fade})`;
  ctx.fillRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);

  // Expanding Resonance Ground Sigil Ring + Starburst Flash on detonation
  if (p < 0.2) {
    const detP = 1 - p / 0.2;
    ctx.fillStyle = `rgba(255, 255, 255, ${detP * 0.78})`;
    ctx.fillRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
  }

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = fade * 0.85;
  ctx.strokeStyle = cu.primaryColor;
  ctx.lineWidth = 4 * fade;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 48 + p * 430, 26 + p * 235, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  if (cu.visualPattern === 'storm_lightning') {
    // === 1. STORM LIGHTNING: 9 Sky-to-Ground Thunderbolts + Forked Branches + Vortex ===
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = fade;
    for (let i = 0; i < 9; i++) {
      const bx = 70 + i * 102 + Math.sin(p * 30 + i * 2) * 18;
      ctx.strokeStyle = i % 2 === 0 ? '#facc15' : '#38bdf8';
      ctx.lineWidth = (9 - (i % 2) * 2) * fade;
      ctx.beginPath();
      ctx.moveTo(bx, 0);
      let prevX = bx;
      let prevY = 0;
      for (let seg = 1; seg <= 6; seg++) {
        const nx = bx + Math.sin(seg * 13 + i * 5 + p * 42) * 30;
        const ny = seg * 88;
        ctx.lineTo(nx, ny);
        if (seg === 3 || seg === 4) {
          // Forked secondary branch
          ctx.moveTo(prevX, prevY);
          ctx.lineTo(prevX + (i % 2 === 0 ? 48 : -48), prevY + 46);
          ctx.moveTo(nx, ny);
        }
        prevX = nx;
        prevY = ny;
      }
      ctx.stroke();

      // White-hot inner core
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.4 * fade;
      ctx.stroke();
    }
    for (let r = 0; r < 3; r++) {
      ctx.strokeStyle = r % 2 === 0 ? '#38bdf8' : '#fef08a';
      ctx.lineWidth = 7 * fade;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 65 + p * (290 + r * 95), 36 + p * (155 + r * 45), 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  } else if (cu.visualPattern === 'frost_shatter') {
    // === 2. FROST SHATTER: 12 Faceted Glacier Spires + 16 Radial Ice Diamonds ===
    ctx.globalAlpha = fade;
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI * 2) / 12;
      const dist = 55 + p * 270;
      const sx = cx + Math.cos(a) * dist;
      const sy = cy + Math.sin(a) * (dist * 0.62);
      const spikeH = (86 + (i % 3) * 26) * Math.sin(Math.min(1, p * 1.45) * Math.PI * 0.72);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(103, 232, 249, 0.85)' : 'rgba(224, 242, 254, 0.9)';
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-16, 6);
      ctx.lineTo(0, -spikeH);
      ctx.lineTo(16, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner crystal bevel specular highlight
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.moveTo(-6, 4);
      ctx.lineTo(0, -spikeH + 6);
      ctx.lineTo(2, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    // 16 Flying diamond ice shards bursting outward
    for (let s = 0; s < 16; s++) {
      const sa = (s * Math.PI * 2) / 16 + p * 1.4;
      const sd = 40 + p * 420;
      drawFourPointFlare(
        ctx,
        cx + Math.cos(sa) * sd,
        cy + Math.sin(sa) * (sd * 0.65),
        14 * fade,
        7 * fade,
        '#e0f2fe'
      );
    }
    ctx.strokeStyle = '#a5f3fc';
    ctx.lineWidth = 10 * fade;
    ctx.beginPath();
    ctx.arc(cx, cy, 45 + p * 400, 0, Math.PI * 2);
    ctx.stroke();
  } else if (cu.visualPattern === 'inferno_vortex') {
    // === 3. INFERNO VORTEX / THERMAL SHOCK: Helical Fire Ribbons + Dual Core Beams ===
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = fade;
    for (let tier = 0; tier < 6; tier++) {
      const ty = cy + 135 - tier * 54;
      const tr = 88 + tier * 40 + p * 150;
      ctx.strokeStyle = tier % 2 === 0 ? '#f97316' : '#fef08a';
      ctx.lineWidth = (15 - tier * 1.5) * fade;
      ctx.beginPath();
      ctx.ellipse(cx, ty, tr, tr * 0.34, 0, p * 11 + tier, p * 11 + tier + Math.PI * 1.55);
      ctx.stroke();
    }
    for (let i = 0; i < 2; i++) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(i === 0 ? -0.32 : 0.32);
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(-VIRTUAL_WIDTH, -(24 * fade), VIRTUAL_WIDTH * 2, 48 * fade);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-VIRTUAL_WIDTH, -(7 * fade), VIRTUAL_WIDTH * 2, 14 * fade);
      ctx.restore();
    }
    ctx.restore();
  } else if (cu.visualPattern === 'sacred_dragon') {
    // === 4. SACRED DRAGON: Rotating Octagonal Mandala + Twin Articulated Dragon Heads ===
    ctx.globalAlpha = fade;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(p * 1.8);
    const mRad = 96 + p * 235;
    for (let sq = 0; sq < 2; sq++) {
      ctx.save();
      ctx.rotate((sq * Math.PI) / 4);
      ctx.strokeStyle = sq === 0 ? '#fde047' : '#34d399';
      ctx.lineWidth = 7.5 * fade;
      ctx.strokeRect(-mRad * 0.65, -mRad * 0.65, mRad * 1.3, mRad * 1.3);
      ctx.restore();
    }
    for (let d = 0; d < 2; d++) {
      const bodyCol = d === 0 ? '#facc15' : colors[1] || '#38bdf8';
      ctx.strokeStyle = bodyCol;
      ctx.lineWidth = 13 * fade;
      ctx.lineCap = 'round';
      ctx.beginPath();
      let headX = 0;
      let headY = 0;
      let prevX = 0;
      let prevY = 0;
      for (let s = 0; s <= 18; s++) {
        const ang = d * Math.PI + p * 8 + (s / 18) * Math.PI * 1.85;
        const r = 55 + s * 14 + p * 95;
        const rx = Math.cos(ang) * r;
        const ry = Math.sin(ang) * r * 0.64;
        if (s === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
        prevX = headX;
        prevY = headY;
        headX = rx;
        headY = ry;
      }
      ctx.stroke();
      const headAng = Math.atan2(headY - prevY, headX - prevX);
      drawDragonHead(ctx, headX, headY, headAng, Math.max(0.5, fade * 1.05), bodyCol, '#fde047');
    }
    ctx.restore();
  } else if (cu.visualPattern === 'emerald_cyclone') {
    // === 5. EMERALD CYCLONE: Flowing Silk Ribbons + 24 Swirling Razor Leaves ===
    ctx.globalAlpha = fade;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let s = 0; s < 3; s++) {
      ctx.strokeStyle = s === 0 ? '#f472b6' : s === 1 ? '#4ade80' : '#38bdf8';
      ctx.lineWidth = 10 * fade;
      ctx.beginPath();
      ctx.ellipse(
        cx,
        cy,
        75 + p * (280 + s * 65),
        40 + p * (160 + s * 35),
        s * 0.45,
        p * 8 + s,
        p * 8 + s + Math.PI * 1.4
      );
      ctx.stroke();
    }
    ctx.restore();
    for (let l = 0; l < 24; l++) {
      const ang = (l * Math.PI * 2) / 24 + p * 7.5;
      const dist = 40 + p * (355 + (l % 3) * 55);
      const lx = cx + Math.cos(ang) * dist;
      const ly = cy + Math.sin(ang) * (dist * 0.64);
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(ang + 0.6);
      ctx.fillStyle = l % 3 === 0 ? '#f472b6' : l % 2 === 0 ? '#4ade80' : '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(-15, 0);
      ctx.quadraticCurveTo(0, -8.5, 17, 0);
      ctx.quadraticCurveTo(0, 8.5, -15, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  } else if (cu.visualPattern === 'trinity_prism') {
    // === 6. 3x TRIO: Rotating 3-Beam Trinity Prism Triangle + Blinding Center Star ===
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = fade;
    ctx.translate(cx, cy);
    ctx.rotate(p * 1.6);
    const rad = 72 + p * 270;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 9 * fade;
    ctx.beginPath();
    for (let i = 0; i <= 3; i++) {
      const a = (i * Math.PI * 2) / 3 - Math.PI * 0.5;
      const vx = Math.cos(a) * rad;
      const vy = Math.sin(a) * rad * 0.72;
      if (i === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.stroke();

    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3 - Math.PI * 0.5;
      ctx.strokeStyle = colors[i % colors.length];
      ctx.lineWidth = 22 * fade;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 540, Math.sin(a) * 360);
      ctx.lineTo(0, 0);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5 * fade;
      ctx.stroke();
    }
    drawFourPointFlare(ctx, 0, 0, 120 * fade, 120 * fade, '#ffffff');
    ctx.restore();
  } else if (cu.visualPattern === 'quartet_cross') {
    // === 7. 4x QUARTET: 4-Corner Diagonal Cross-Slash X-Nova + White Core ===
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = fade;
    const corners = [
      [0, 0],
      [VIRTUAL_WIDTH, 0],
      [VIRTUAL_WIDTH, VIRTUAL_HEIGHT],
      [0, VIRTUAL_HEIGHT],
    ];
    for (let i = 0; i < 4; i++) {
      ctx.strokeStyle = colors[i % colors.length];
      ctx.lineWidth = 26 * fade;
      ctx.beginPath();
      ctx.moveTo(corners[i][0], corners[i][1]);
      ctx.lineTo(cx, cy);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 6 * fade;
      ctx.stroke();
    }
    drawFourPointFlare(ctx, cx, cy, 145 * fade, 145 * fade, '#fef08a');
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 12 * fade;
    ctx.beginPath();
    ctx.arc(cx, cy, 50 + p * 450, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else {
    // === 8. 5x PENTA ULTIMATE: Pentagram + 5 Pillars + Dimensional Flying Glass Shards ===
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = fade;
    ctx.translate(cx, cy);
    ctx.rotate(p * 0.9);
    const rad = 96 + p * 285;

    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 8.5 * fade;
    ctx.beginPath();
    for (let i = 0; i <= 5; i++) {
      const idx = (i * 2) % 5;
      const a = (idx * Math.PI * 2) / 5 - Math.PI * 0.5;
      const vx = Math.cos(a) * rad;
      const vy = Math.sin(a) * rad * 0.76;
      if (i === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.stroke();

    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5 - Math.PI * 0.5;
      ctx.strokeStyle = colors[i % colors.length];
      ctx.lineWidth = 20 * fade;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 620, Math.sin(a) * 440);
      ctx.stroke();

      ctx.lineWidth = 5.5 * fade;
      ctx.beginPath();
      ctx.arc(0, 0, 35 + p * (195 + i * 64), 0, Math.PI * 2);
      ctx.stroke();
    }

    // Dimensional Glass-Shatter Fracture Lines + 18 Floating Polygonal Shards
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.lineWidth = 3 * fade;
    for (let k = 0; k < 10; k++) {
      const a = (k * Math.PI * 2) / 10 + 0.14;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a + 0.08) * 195, Math.sin(a + 0.08) * 135);
      ctx.lineTo(Math.cos(a - 0.06) * 490, Math.sin(a - 0.06) * 330);
      ctx.stroke();
    }
    for (let sh = 0; sh < 18; sh++) {
      const sa = (sh * Math.PI * 2) / 18 + 0.2;
      const sd = 45 + p * (360 + (sh % 4) * 55);
      const sx = Math.cos(sa) * sd;
      const sy = Math.sin(sa) * sd * 0.72;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(sa + p * 6);
      ctx.fillStyle = sh % 2 === 0 ? 'rgba(255, 255, 255, 0.7)' : `${colors[sh % colors.length]}aa`;
      ctx.beginPath();
      ctx.moveTo(-12, -6);
      ctx.lineTo(14, 0);
      ctx.lineTo(2, 11);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    drawFourPointFlare(ctx, 0, 0, 140 * fade, 140 * fade, '#ffffff');
    ctx.restore();
  }

  ctx.restore();
}
