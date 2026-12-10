import {
  DASH_COOLDOWN,
  DASH_DURATION,
  DASH_SPEED,
  DOUBLE_JUMP_VZ,
  JUMP_VZ,
  MELEE_COOLDOWN,
  MELEE_DURATION,
  MOVE_ACCEL,
  MOVE_SPEED,
  PLAYER_PALETTES,
  PLAYER_RADIUS,
  PROJ_COOLDOWN,
  PROJ_DAMAGE,
  PROJ_LIFETIME,
  PROJ_MAX_PIERCE,
  PROJ_RADIUS,
  PROJ_SPEED,
  ULT_MAX,
} from '../core/constants';
import { getHeroDef } from '../core/heroes';
import { registerUltActivationForCombo } from '../core/comboUlt';
import { stepTopDownPhysics } from '../core/physics';
import type { GameState, HeroId, PlayerInput, PlayerState } from '../core/types';

export function createPlayer(
  id: string,
  x: number,
  y: number,
  paletteIndex = 0,
  customName?: string,
  heroId?: HeroId
): PlayerState {
  const pal = PLAYER_PALETTES[paletteIndex % PLAYER_PALETTES.length];
  const resolvedHeroId: HeroId = heroId || pal.heroId || 'bima';
  const hDef = getHeroDef(resolvedHeroId);
  const resolvedPalette = heroId ? hDef.paletteIndex : paletteIndex % PLAYER_PALETTES.length;
  const defaultName = pal.name.split(' (')[0];
  return {
    id,
    name: (customName && customName.trim().slice(0, 14)) || (heroId ? hDef.name : defaultName),
    paletteIndex: resolvedPalette,
    heroId: resolvedHeroId,
    slashStyle: (heroId ? hDef.slashStyle : pal.slashStyle) || hDef.slashStyle || 'sarung_whip',
    sarungStyle: (heroId ? hDef.sarungStyle : pal.sarungStyle) || hDef.sarungStyle || 'gulung_tempur',
    slashElement: 'none',
    slashElementLevel: 1,
    unlockedElements: {},
    x,
    y,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    radius: PLAYER_RADIUS,
    dirX: 1,
    dirY: 0,
    jumpsRemaining: hDef.maxJumps ?? 2,

    hp: hDef.maxHp ?? 100,
    maxHp: hDef.maxHp ?? 100,
    ult: 0,
    maxUlt: ULT_MAX,
    ultType: hDef.ultType ?? 'gasing',
    coins: 60,
    reviveTickets: 0,
    knockedDown: false,
    invulnTimer: 0,
    hitFlashTimer: 0,

    dmgMult: hDef.dmgMult ?? 1,
    cdMult: hDef.cdMult ?? 1,
    speedMult: 1,
    ultGainMult: 1,
    coinMult: 1,
    pendingBuffChoices: [],
    buffCount: 0,

    dashTimer: 0,
    dashCooldown: 0,
    dashDirX: 1,
    dashDirY: 0,

    meleeTimer: 0,
    meleeCooldown: 0,
    meleeSwingId: 0,
    meleeComboStep: 0,
    meleeAngle: 0,

    projCooldown: 0,

    ultActiveTimer: 0,
    ultTickTimer: 0,

    scaleX: 1,
    scaleY: 1,
    animTime: 0,
    afterimages: [],
    basicUpgradeLv: 0,
    pecutUpgradeLv: 0,
    ultUpgradeLv: 0,
    passiveTimer: 0,
    passiveBuffTimer: 0,
    passiveHitCounter: 0,
  };
}

export function updatePlayer(
  state: GameState,
  player: PlayerState,
  input: PlayerInput,
  dt: number
): void {
  const palette = PLAYER_PALETTES[player.paletteIndex % PLAYER_PALETTES.length];

  if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - dt);
  if (player.hitFlashTimer > 0) player.hitFlashTimer = Math.max(0, player.hitFlashTimer - dt);
  if ((player.lifestealCooldown ?? 0) > 0) player.lifestealCooldown = Math.max(0, (player.lifestealCooldown ?? 0) - dt);
  if ((player.stunVisualTimer ?? 0) > 0) {
    player.stunVisualTimer = Math.max(0, (player.stunVisualTimer ?? 0) - dt);
    if (player.stunVisualTimer === 0) player.stunKind = undefined;
  }
  if (player.dashCooldown > 0) player.dashCooldown = Math.max(0, player.dashCooldown - dt);
  if (player.meleeTimer > 0) player.meleeTimer = Math.max(0, player.meleeTimer - dt);
  if (player.meleeCooldown > 0) player.meleeCooldown = Math.max(0, player.meleeCooldown - dt);
  if (player.projCooldown > 0) player.projCooldown = Math.max(0, player.projCooldown - dt);
  if ((player.comboResetTimer ?? 0) > 0) {
    player.comboResetTimer = Math.max(0, (player.comboResetTimer ?? 0) - dt);
    if (player.comboResetTimer === 0) player.meleeComboStep = 0;
  }
  if ((player.passiveBuffTimer ?? 0) > 0) {
    player.passiveBuffTimer = Math.max(0, (player.passiveBuffTimer ?? 0) - dt);
  }

  // Hero Passive: Gus Dimas — Aura Karomah (auto-heal self + allies every 5s)
  if (player.heroId === 'gus_dimas' && !player.knockedDown && player.hp > 0) {
    player.passiveTimer = (player.passiveTimer ?? 0) + dt;
    if (player.passiveTimer >= 5.0) {
      player.passiveTimer = 0;
      for (const ally of state.players) {
        if (ally.knockedDown || ally.hp <= 0 || ally.hp >= ally.maxHp) continue;
        if (ally.id === player.id || Math.hypot(ally.x - player.x, ally.y - player.y) <= 220) {
          ally.hp = Math.min(ally.maxHp, ally.hp + 4);
        }
      }
    }
  }

  const hDefPlayer = getHeroDef(player.heroId);
  const singleJumpOnly = state.mode === 'story' || state.mode === 'survival';
  if (player.z === 0) {
    player.jumpsRemaining = singleJumpOnly ? 1 : (hDefPlayer.maxJumps ?? 2) + (player.bonusJumps || 0);
  }

  // Support both 360° analog thumbstick vector and 8-way digital keys
  let ix =
    typeof input.moveX === 'number' && Math.abs(input.moveX) > 0.05
      ? input.moveX
      : (input.right ? 1 : 0) - (input.left ? 1 : 0);
  let iy =
    typeof input.moveY === 'number' && Math.abs(input.moveY) > 0.05
      ? input.moveY
      : (input.down ? 1 : 0) - (input.up ? 1 : 0);

  const len = Math.hypot(ix, iy);
  if (len > 0) {
    const clampedLen = Math.min(1, len);
    ix = (ix / len) * clampedLen;
    iy = (iy / len) * clampedLen;
    if (player.dashTimer <= 0) {
      player.dirX = ix / clampedLen;
      player.dirY = iy / clampedLen;
    }
  }

  // Ultimate Activation (Gasing, Petir, Mercon, Naga, Gempa, Selendang — or Co-op Synchronized Combo Ult!)
  if (input.ultPressed && player.ult >= player.maxUlt && player.ultActiveTimer <= 0) {
    player.ult = 0;
    const comboTriggered = registerUltActivationForCombo(state, player);
    if (comboTriggered) {
      player.ultActiveTimer = 0.5;
      player.invulnTimer = Math.max(player.invulnTimer, comboTriggered.totalDuration + 0.3);
      return;
    }
    const uType = player.ultType ?? 'gasing';

    if (uType === 'petir') {
      player.ultActiveTimer = 0.55;
      player.invulnTimer = Math.max(player.invulnTimer, 1.4);
      player.scaleX = 1.35;
      player.scaleY = 0.7;
      player.vz = 95;
      state.soundQueue.push('ult_start');
      state.shakeTimer = Math.max(state.shakeTimer, 0.7);
      state.shakeIntensity = Math.max(state.shakeIntensity, 14);
      state.floatingTexts.push({
        x: player.x,
        y: player.y - player.z - 65,
        vy: -55,
        text: '⚡ PETIR HALILINTAR KENJERAN! ⚡',
        color: '#38bdf8',
        scale: 1.4,
        life: 1.5,
        maxLife: 1.5,
      });

      // Strike all visible enemies with balanced high-voltage lightning + Assassin Execute (+40% vs <50% HP)
      const ultScale = (player.ultDmgMult || 1) * (1 + (player.ultUpgradeLv || 0) * 0.2);
      const activeEnemies = state.enemies.filter((e) => e.hp > 0);
      for (const e of activeEnemies) {
        const isExecute = e.hp < e.maxHp * 0.5;
        const base = e.isBoss ? 225 : 175;
        const dmg = Math.round(base * (isExecute ? 1.4 : 1.0) * player.dmgMult * ultScale);
        e.hp = Math.max(0, e.hp - dmg);
        e.hitFlashTimer = 0.3;
        e.stunTimer = Math.max(e.stunTimer, 1.8); // Balanced 1.8s Electric Stun
        e.stunKind = 'electric';
        e.vz = 150;

        state.floatingTexts.push({
          x: e.x,
          y: e.y - e.z - 45,
          vy: -60,
          text: isExecute ? `⚡ EKSEKUSI -${dmg}!` : `⚡ -${dmg} (STUN!)`,
          color: isExecute ? '#fde047' : '#38bdf8',
          scale: isExecute ? 1.25 : 1.15,
          life: 1.1,
          maxLife: 1.1,
        });

        // Vertical lightning strike particles falling from sky
        for (let k = 0; k < 10; k++) {
          state.particles.push({
            x: e.x + (Math.random() - 0.5) * 24,
            y: e.y + (Math.random() - 0.5) * 18,
            z: k * 35,
            vx: (Math.random() - 0.5) * 45,
            vy: (Math.random() - 0.5) * 45,
            vz: -30,
            size: 4 + Math.random() * 3,
            color: k % 2 === 0 ? '#38bdf8' : '#fef08a',
            alpha: 1,
            life: 0.4,
            maxLife: 0.4,
            gravity: 0,
          });
        }

        // Chain Lightning: Jump to nearest second enemy within 140px!
        const chainTarget = activeEnemies.find(
          (other) => other !== e && other.hp > 0 && Math.hypot(other.x - e.x, other.y - e.y) <= 140
        );
        if (chainTarget) {
          const chainDmg = Math.round(85 * player.dmgMult * ultScale);
          chainTarget.hp = Math.max(0, chainTarget.hp - chainDmg);
          chainTarget.hitFlashTimer = 0.25;
          chainTarget.stunTimer = Math.max(chainTarget.stunTimer, 1.6);
          chainTarget.stunKind = 'electric';
          // Sparks connecting the two enemies
          for (let s = 0; s < 5; s++) {
            const ratio = s / 5;
            state.particles.push({
              x: e.x + (chainTarget.x - e.x) * ratio,
              y: e.y + (chainTarget.y - e.y) * ratio,
              z: 18,
              vx: (Math.random() - 0.5) * 30,
              vy: (Math.random() - 0.5) * 30,
              vz: 10,
              size: 4,
              color: '#38bdf8',
              alpha: 1,
              life: 0.3,
              maxLife: 0.3,
              gravity: 0,
            });
          }
        }

        if (e.hp <= 0) {
          state.soundQueue.push('ko');
          if (state.mode === 'survival') {
            const reward = Math.round(35 * (player.coinMult ?? 1));
            player.coins += reward;
            state.floatingTexts.push({
              x: player.x,
              y: player.y - 70,
              vy: -40,
              text: `+${reward} Receh ⚡`,
              color: '#facc15',
              scale: 1,
              life: 0.9,
              maxLife: 0.9,
            });
          }
        }
      }
    } else if (uType === 'mercon') {
      player.ultActiveTimer = 0.5;
      player.invulnTimer = Math.max(player.invulnTimer, 0.8);
      player.scaleX = 1.38;
      player.scaleY = 0.68;
      // Cannon recoil knockback on player!
      player.vx -= player.dirX * 150;
      player.vy -= player.dirY * 150;
      state.soundQueue.push('tower_shoot');
      state.shakeTimer = Math.max(state.shakeTimer, 0.55);
      state.shakeIntensity = Math.max(state.shakeIntensity, 11);
      state.floatingTexts.push({
        x: player.x,
        y: player.y - player.z - 65,
        vy: -55,
        text: '💥 MERIAM BAMBU KARBIT BAZOOKA! 💥',
        color: '#f97316',
        scale: 1.35,
        life: 1.4,
        maxLife: 1.4,
      });

      const baseAngle = Math.atan2(player.dirY, player.dirX);
      const ultScale = (player.ultDmgMult || 1) * (1 + (player.ultUpgradeLv || 0) * 0.2);
      const angles = [baseAngle - 0.22, baseAngle, baseAngle + 0.22];
      for (const ang of angles) {
        state.projectiles.push({
          id: state.nextEntityId++,
          ownerId: player.id,
          kind: 'mercon',
          x: player.x + Math.cos(ang) * 26,
          y: player.y + Math.sin(ang) * 20,
          vx: Math.cos(ang) * (PROJ_SPEED * 1.35),
          vy: Math.sin(ang) * (PROJ_SPEED * 1.35),
          angle: ang,
          radius: 24,
          damage: Math.round(145 * player.dmgMult * ultScale),
          pierceLeft: 1, // Explodes on hit or end of life
          hitIds: [],
          life: 0.65,
          maxLife: 0.65,
          color: '#f97316',
        });
      }
    } else if (uType === 'naga') {
      player.ultActiveTimer = 1.6;
      player.invulnTimer = Math.max(player.invulnTimer, 1.8);
      player.scaleX = 1.35;
      player.scaleY = 0.72;
      state.soundQueue.push('ult_start');
      state.shakeTimer = Math.max(state.shakeTimer, 0.5);
      state.shakeIntensity = Math.max(state.shakeIntensity, 10);
      state.floatingTexts.push({
        x: player.x,
        y: player.y - player.z - 65,
        vy: -55,
        text: '🐉 NAGA BARONG API SUROBOYO! 🐉',
        color: '#ef4444',
        scale: 1.4,
        life: 1.5,
        maxLife: 1.5,
      });

      // Gus Dimas Karomah Healing Bonus (+25% Max HP to self & nearby co-op allies!)
      for (const ally of state.players) {
        if (ally.hp <= 0 || ally.knockedDown) continue;
        if (ally.id === player.id || Math.hypot(ally.x - player.x, ally.y - player.y) <= 260) {
          const healAmt = Math.round(ally.maxHp * 0.25);
          ally.hp = Math.min(ally.maxHp, ally.hp + healAmt);
          state.floatingTexts.push({
            x: ally.x,
            y: ally.y - ally.z - 44,
            vy: -45,
            text: `✨ +${healAmt} HP KAROMAH!`,
            color: '#34d399',
            scale: 1.05,
            life: 1.1,
            maxLife: 1.1,
          });
        }
      }

      const nagaAngle = Math.atan2(player.dirY, player.dirX);
      const ultScale = (player.ultDmgMult || 1) * (1 + (player.ultUpgradeLv || 0) * 0.2);
      state.projectiles.push({
        id: state.nextEntityId++,
        ownerId: player.id,
        kind: 'naga',
        x: player.x + Math.cos(nagaAngle) * 36,
        y: player.y + Math.sin(nagaAngle) * 36,
        vx: Math.cos(nagaAngle) * (PROJ_SPEED * 1.05),
        vy: Math.sin(nagaAngle) * (PROJ_SPEED * 1.05),
        angle: nagaAngle,
        trailTimer: 0.01,
        radius: 52,
        damage: Math.round(190 * player.dmgMult * ultScale),
        pierceLeft: 999,
        hitIds: [],
        life: 1.2,
        maxLife: 1.2,
        color: '#10b981',
      });
    } else if (uType === 'gempa') {
      // Bang Bambang: Hantam Gletser Es (Glacier Slam Ring + Deep Freeze Stun & Armor Shatter)
      player.ultActiveTimer = 0.65;
      player.invulnTimer = Math.max(player.invulnTimer, 1.3);
      player.vz = 240;
      player.scaleX = 1.45;
      player.scaleY = 0.65;
      state.soundQueue.push('slash_es');
      state.soundQueue.push('ult_start');
      state.shakeTimer = Math.max(state.shakeTimer, 0.55);
      state.shakeIntensity = Math.max(state.shakeIntensity, 12);
      state.floatingTexts.push({
        x: player.x,
        y: player.y - player.z - 65,
        vy: -55,
        text: '❄️ HANTAM GLETSER ES! ❄️',
        color: '#67e8f9',
        scale: 1.35,
        life: 1.4,
        maxLife: 1.4,
      });

      const ultScale = (player.ultDmgMult || 1) * (1 + (player.ultUpgradeLv || 0) * 0.2);
      const quakeRadius = 215;
      for (const e of state.enemies) {
        if (e.hp <= 0) continue;
        const dist = Math.hypot(e.x - player.x, e.y - player.y);
        if (dist <= quakeRadius) {
          // Shield & Tank Breaker (+50% damage vs Bosses, Shields, Gendruwo, Buto Ijo)
          const isArmored =
            e.isBoss ||
            e.kind === 'perisai_kardus' ||
            e.kind === 'zombie_gendruwo' ||
            e.kind === 'zombie_buto_ijo';
          const base = e.isBoss ? 200 : 175;
          const dmg = Math.round(base * (isArmored ? 1.5 : 1.0) * player.dmgMult * ultScale);
          e.hp = Math.max(0, e.hp - dmg);
          e.hitFlashTimer = 0.32;
          e.stunTimer = Math.max(e.stunTimer, 2.0);
          e.stunKind = 'freeze';
          const ang = Math.atan2(e.y - player.y, e.x - player.x);
          e.vx += Math.cos(ang) * 440;
          e.vy += Math.sin(ang) * 320;
          e.vz = 250;
          state.floatingTexts.push({
            x: e.x,
            y: e.y - e.z - 42,
            vy: -55,
            text: isArmored ? `❄️ PECAH BEKU -${dmg}!` : `❄️ BEKU -${dmg}!`,
            color: isArmored ? '#38bdf8' : '#a5f3fc',
            scale: isArmored ? 1.2 : 1.1,
            life: 1.0,
            maxLife: 1.0,
          });
        }
      }
      for (let i = 0; i < 24; i++) {
        const ang = (Math.PI * 2 * i) / 24;
        state.particles.push({
          x: player.x + Math.cos(ang) * 20,
          y: player.y + Math.sin(ang) * 14,
          z: 8,
          vx: Math.cos(ang) * 290,
          vy: Math.sin(ang) * 190,
          vz: 110 + Math.random() * 80,
          size: 7 + Math.random() * 5,
          alpha: 1,
          gravity: 420,
          life: 0.55,
          maxLife: 0.55,
          color: i % 2 === 0 ? '#67e8f9' : '#e0f2fe',
        });
      }
    } else if (uType === 'selendang') {
      // Mbak Sri: Badai Daun Sutra (High-Speed 360° Razor Leaf-Silk Cyclone)
      player.ultActiveTimer = 2.4;
      player.ultTickTimer = 0;
      player.invulnTimer = Math.max(player.invulnTimer, 2.5);
      player.scaleX = 1.32;
      player.scaleY = 0.78;
      state.soundQueue.push('slash_daun');
      state.soundQueue.push('ult_start');
      state.shakeTimer = Math.max(state.shakeTimer, 0.25);
      state.shakeIntensity = Math.max(state.shakeIntensity, 6);
      state.floatingTexts.push({
        x: player.x,
        y: player.y - player.z - 60,
        vy: -48,
        text: '🍃 BADAI DAUN SUTRA! 🍃',
        color: '#4ade80',
        scale: 1.3,
        life: 1.3,
        maxLife: 1.3,
      });
      for (let i = 0; i < 18; i++) {
        const ang = (Math.PI * 2 * i) / 18;
        state.particles.push({
          x: player.x,
          y: player.y,
          z: 14,
          vx: Math.cos(ang) * 240,
          vy: Math.sin(ang) * 170,
          vz: 90,
          size: 6,
          alpha: 1,
          gravity: 0,
          life: 0.5,
          maxLife: 0.5,
          color: i % 2 === 0 ? '#4ade80' : '#f472b6',
        });
      }
    } else {
      // Default / Gasing (Cak Bima): Badai Gasing Sarung
      const gasingDur = 2.6;
      player.ultActiveTimer = gasingDur;
      player.ultTickTimer = 0;
      player.invulnTimer = Math.max(player.invulnTimer, gasingDur + 0.15);
      player.scaleX = 1.28;
      player.scaleY = 0.78;
      state.soundQueue.push('ult_start');
      state.shakeTimer = Math.max(state.shakeTimer, 0.28);
      state.shakeIntensity = Math.max(state.shakeIntensity, 7);
      state.floatingTexts.push({
        x: player.x,
        y: player.y - player.z - 56,
        vy: -45,
        text: 'BADAI SARUNG GASING! 🌀',
        color: '#fde047',
        scale: 1.25,
        life: 1.2,
        maxLife: 1.2,
      });
    }
  }

  // 8-Way / 360° Dash Activation
  if (input.dashPressed && player.dashCooldown <= 0 && player.dashTimer <= 0) {
    player.dashDirX = len > 0 ? player.dirX : player.dirX;
    player.dashDirY = len > 0 ? player.dirY : player.dirY;
    player.dashTimer = DASH_DURATION;
    const sriDashMult = player.heroId === 'mbak_sri' ? 0.75 : 1.0;
    player.dashCooldown = DASH_COOLDOWN * player.cdMult * sriDashMult;
    player.invulnTimer = Math.max(player.invulnTimer, DASH_DURATION + 0.08);
    player.scaleX = 1.3;
    player.scaleY = 0.76;
    state.soundQueue.push('dash');

    if (player.heroId === 'mbak_sri') {
      player.passiveBuffTimer = 2.0; // Empowered next strike (+25% reach, +20% dmg)
    } else if (player.heroId === 'mat_clurit') {
      // Mat Clurit Passive: Dash electric zap nearby foes
      for (const e of state.enemies) {
        if (e.hp <= 0) continue;
        if (Math.hypot(e.x - player.x, e.y - player.y) <= 95 + e.radius) {
          e.hp = Math.max(0, e.hp - Math.round(18 * player.dmgMult));
          e.stunTimer = Math.max(e.stunTimer, 0.45);
          if (e.stunKind !== 'freeze') e.stunKind = 'electric';
          e.hitFlashTimer = 0.14;
        }
      }
    }
  }

  // Ground X/Y velocity (Hero-scaled speed & dash feel + run dust)
  if (player.dashTimer > 0) {
    player.dashTimer = Math.max(0, player.dashTimer - dt);
    const heroDash = hDefPlayer.dashSpeed ? (hDefPlayer.dashSpeed / 530) * DASH_SPEED : DASH_SPEED;
    player.vx = player.dashDirX * heroDash;
    player.vy = player.dashDirY * heroDash;

    if (Math.floor(state.time * 60) % 2 === 0) {
      player.afterimages.push({
        x: player.x,
        y: player.y,
        z: player.z,
        alpha: 0.58,
        color: palette.sarung,
      });
    }
  } else {
    const ultSpeedMult = player.ultActiveTimer > 0 ? 1.15 : 1;
    const bimaSpdBonus = player.heroId === 'bima' && (player.passiveBuffTimer || 0) > 0 ? 1.15 : 1;
    const heroSpeedScale = (hDefPlayer.moveSpeed || 215) / 215;
    const effSpeed = MOVE_SPEED * heroSpeedScale * player.speedMult * ultSpeedMult * bimaSpdBonus;
    const targetVx = ix * effSpeed;
    const targetVy = iy * effSpeed;

    const dvx = targetVx - player.vx;
    const dvy = targetVy - player.vy;
    const step = MOVE_ACCEL * dt;
    const dist = Math.hypot(dvx, dvy);
    if (dist <= step) {
      player.vx = targetVx;
      player.vy = targetVy;
    } else {
      player.vx += (dvx / dist) * step;
      player.vy += (dvy / dist) * step;
    }

    // Subtle ground run dust puff
    if (player.z === 0 && Math.hypot(player.vx, player.vy) > 150 && Math.random() < dt * 7) {
      spawnDust(state, player.x - player.dirX * 10, player.y, 1);
    }
  }

  // Z-Axis Hop (Single Jump in Story & Survival, Multi-Jump in Sandbox)
  if (input.jumpPressed && player.jumpsRemaining > 0 && (!singleJumpOnly || player.z === 0)) {
    const isFirst = player.z === 0;
    player.vz = isFirst ? JUMP_VZ : DOUBLE_JUMP_VZ;
    player.jumpsRemaining = singleJumpOnly ? 0 : Math.max(0, player.jumpsRemaining - 1);
    player.scaleX = 0.78;
    player.scaleY = 1.26;
    state.soundQueue.push(isFirst ? 'jump' : 'double_jump');
    spawnDust(state, player.x, player.y, 6);
  }

  // Melee — Kibas Sarung (3-Hit Rhythm + Forward Micro-Lunge)
  if (input.meleePressed && player.meleeCooldown <= 0 && player.ultActiveTimer <= 0) {
    player.meleeTimer = MELEE_DURATION;
    player.meleeCooldown = MELEE_COOLDOWN * player.cdMult;
    player.meleeSwingId++;
    player.meleeComboStep = (player.meleeComboStep + 1) % 3;
    player.comboResetTimer = 0.85;
    const isFinisher = player.meleeComboStep === 2;
    player.meleeAngle = Math.atan2(player.dirY, player.dirX);
    player.scaleX = isFinisher ? 1.3 : 1.22;
    player.scaleY = isFinisher ? 0.78 : 0.84;
    if (player.dashTimer <= 0) {
      player.vx += player.dirX * (isFinisher ? 110 : 75);
      player.vy += player.dirY * (isFinisher ? 110 : 75);
    }

    const hDef = getHeroDef(player.heroId);
    const slashStyle = player.slashStyle || hDef.slashStyle || 'sarung_whip';
    const slashElem = player.slashElement || 'none';
    const slashElemLv = player.slashElementLevel || 1;

    // Trigger hero & elemental procedural sound
    if (slashElem === 'petir') {
      state.soundQueue.push('slash_petir');
    } else if (slashElem === 'api') {
      state.soundQueue.push('slash_api');
    } else if (slashElem === 'badai') {
      state.soundQueue.push('slash_badai');
    } else if (slashElem === 'suci') {
      state.soundQueue.push('slash_suci');
    } else if (slashElem === 'es') {
      state.soundQueue.push('slash_es');
    } else if (slashElem === 'daun') {
      state.soundQueue.push('slash_daun');
    } else if (player.heroId === 'mat_clurit') {
      state.soundQueue.push('slash_clurit');
    } else if (player.heroId === 'bambang') {
      state.soundQueue.push('slash_tinju');
    } else {
      state.soundQueue.push('kibas');
    }

    state.slashes.push({
      x: player.x + player.dirX * 28,
      y: player.y - player.z - 18 + player.dirY * 22,
      angle: player.meleeAngle,
      color: hDef.slashColor || palette.sarung,
      stripeColor: palette.sarungStripe,
      life: 0.18,
      maxLife: 0.18,
      comboStep: player.meleeComboStep,
      heroId: player.heroId,
      slashStyle,
      element: slashElem,
      elementLevel: slashElemLv,
      ownerId: player.id,
    });

    // Spawn elemental attack particles
    if (slashElem === 'petir') {
      for (let p = 0; p < 4 * slashElemLv; p++) {
        state.particles.push({
          x: player.x + player.dirX * 30 + (Math.random() - 0.5) * 20,
          y: player.y - player.z - 18 + (Math.random() - 0.5) * 20,
          z: 14,
          vx: player.dirX * 180 + (Math.random() - 0.5) * 160,
          vy: player.dirY * 180 + (Math.random() - 0.5) * 160,
          vz: (Math.random() - 0.5) * 80,
          size: 2.5 + Math.random() * 2,
          color: Math.random() < 0.6 ? '#38bdf8' : '#facc15',
          alpha: 1,
          life: 0.14 + Math.random() * 0.1,
          maxLife: 0.24,
          gravity: 0,
        });
      }
    } else if (slashElem === 'api') {
      for (let p = 0; p < 5 * slashElemLv; p++) {
        state.particles.push({
          x: player.x + player.dirX * 28 + (Math.random() - 0.5) * 18,
          y: player.y - player.z - 18 + (Math.random() - 0.5) * 18,
          z: 12,
          vx: player.dirX * 120 + (Math.random() - 0.5) * 100,
          vy: player.dirY * 120 + (Math.random() - 0.5) * 100,
          vz: 60 + Math.random() * 80,
          size: 3 + Math.random() * 3,
          color: Math.random() < 0.5 ? '#f97316' : '#ef4444',
          alpha: 1,
          life: 0.2 + Math.random() * 0.15,
          maxLife: 0.35,
          gravity: -60,
        });
      }
    } else if (slashElem === 'badai') {
      for (let p = 0; p < 4 * slashElemLv; p++) {
        state.particles.push({
          x: player.x + player.dirX * 34 + (Math.random() - 0.5) * 20,
          y: player.y - player.z - 18 + (Math.random() - 0.5) * 20,
          z: 10,
          vx: player.dirX * 200 + (Math.random() - 0.5) * 140,
          vy: player.dirY * 200 + (Math.random() - 0.5) * 140,
          vz: (Math.random() - 0.5) * 60,
          size: 2 + Math.random() * 2.5,
          color: '#e0f2fe',
          alpha: 0.8,
          life: 0.18 + Math.random() * 0.1,
          maxLife: 0.28,
          gravity: 0,
        });
      }
    } else if (slashElem === 'suci') {
      for (let p = 0; p < 4 * slashElemLv; p++) {
        state.particles.push({
          x: player.x + player.dirX * 26 + (Math.random() - 0.5) * 16,
          y: player.y - player.z - 18 + (Math.random() - 0.5) * 16,
          z: 12,
          vx: (Math.random() - 0.5) * 60,
          vy: (Math.random() - 0.5) * 60 - 40,
          vz: 40 + Math.random() * 60,
          size: 2.5 + Math.random() * 2,
          color: Math.random() < 0.5 ? '#fde047' : '#ffffff',
          alpha: 1,
          life: 0.22 + Math.random() * 0.15,
          maxLife: 0.37,
          gravity: -40,
        });
      }
    } else if (slashElem === 'es') {
      for (let p = 0; p < 5 * slashElemLv; p++) {
        state.particles.push({
          x: player.x + player.dirX * 28 + (Math.random() - 0.5) * 20,
          y: player.y - player.z - 18 + (Math.random() - 0.5) * 20,
          z: 12,
          vx: player.dirX * 150 + (Math.random() - 0.5) * 130,
          vy: player.dirY * 150 + (Math.random() - 0.5) * 130,
          vz: 40 + Math.random() * 60,
          size: 3 + Math.random() * 2.5,
          color: Math.random() < 0.6 ? '#67e8f9' : '#e0f2fe',
          alpha: 0.95,
          life: 0.2 + Math.random() * 0.14,
          maxLife: 0.34,
          gravity: 120,
        });
      }
    } else if (slashElem === 'daun') {
      for (let p = 0; p < 5 * slashElemLv; p++) {
        state.particles.push({
          x: player.x + player.dirX * 30 + (Math.random() - 0.5) * 20,
          y: player.y - player.z - 18 + (Math.random() - 0.5) * 20,
          z: 14,
          vx: player.dirX * 170 + (Math.random() - 0.5) * 140,
          vy: player.dirY * 170 + (Math.random() - 0.5) * 140,
          vz: 50 + Math.random() * 70,
          size: 3 + Math.random() * 2,
          color: Math.random() < 0.65 ? '#4ade80' : '#f472b6',
          alpha: 0.95,
          life: 0.24 + Math.random() * 0.14,
          maxLife: 0.38,
          gravity: -20,
        });
      }
    }
  }

  // Secondary — 6 Distinct Hero Ranged Attacks (Pecut & Jurus Jarak Jauh)
  if (input.projPressed && player.projCooldown <= 0 && player.ultActiveTimer <= 0) {
    const hDef = hDefPlayer;
    const pecutLv = player.pecutUpgradeLv || 0;
    player.projCooldown = PROJ_COOLDOWN * player.cdMult * (1 - pecutLv * 0.05);
    player.scaleX = 1.26;
    player.scaleY = 0.8;
    state.soundQueue.push('pecut');

    const angle = Math.atan2(player.dirY, player.dirX);
    const baseDmg = PROJ_DAMAGE * player.dmgMult * (player.projDmgMult || 1) * (1 + pecutLv * 0.18);
    const sx = player.x + player.dirX * 22;
    const sy = player.y + player.dirY * 18;

    if (hDef.id === 'mat_clurit') {
      // Mat Clurit: Boomerang Celurit (tebas & berbalik arah kembali ke pemain)
      state.projectiles.push({
        id: state.nextEntityId++,
        ownerId: player.id,
        kind: 'clurit',
        x: sx,
        y: sy,
        vx: player.dirX * 630,
        vy: player.dirY * 630,
        angle,
        spin: 0,
        returnPhase: false,
        radius: 21,
        damage: Math.round(baseDmg * 0.95),
        pierceLeft: 6,
        hitIds: [],
        life: 1.15,
        maxLife: 1.15,
        color: '#38bdf8',
      });
    } else if (hDef.id === 'bambang') {
      // Bang Bambang: Bakiak Kayu Penghancur Perisai (high damage + stun)
      state.projectiles.push({
        id: state.nextEntityId++,
        ownerId: player.id,
        kind: 'bakiak',
        x: sx,
        y: sy,
        vx: player.dirX * 500,
        vy: player.dirY * 500,
        angle,
        spin: 0,
        radius: 24,
        damage: Math.round(baseDmg * 1.55),
        pierceLeft: 3,
        hitIds: [],
        life: 1.1,
        maxLife: 1.1,
        color: '#f59e0b',
      });
    } else if (hDef.id === 'gus_dimas') {
      // Gus Dimas: 3-Arah Kipas Angin Tasbih (menembus + heal +3 HP tiap kena!)
      for (const offset of [-0.18, 0, 0.18]) {
        const a = angle + offset;
        state.projectiles.push({
          id: state.nextEntityId++,
          ownerId: player.id,
          kind: 'tasbih',
          x: player.x + Math.cos(a) * 22,
          y: player.y + Math.sin(a) * 18,
          vx: Math.cos(a) * 560,
          vy: Math.sin(a) * 560,
          angle: a,
          spin: 0,
          radius: 17,
          damage: Math.round(baseDmg * 0.82),
          pierceLeft: 3,
          hitIds: [],
          life: 1.15,
          maxLife: 1.15,
          color: '#34d399',
        });
      }
    } else if (hDef.id === 'pak_rt') {
      // Pak RT Karbit: Mercon Banting Cluster (meledak AoE luas saat kena/ujung jarak)
      state.projectiles.push({
        id: state.nextEntityId++,
        ownerId: player.id,
        kind: 'mercon_bomb',
        x: sx,
        y: sy,
        vx: player.dirX * 510,
        vy: player.dirY * 510,
        angle,
        spin: 0,
        radius: 19,
        damage: Math.round(baseDmg * 1.25),
        pierceLeft: 1,
        hitIds: [],
        life: 0.95,
        maxLife: 0.95,
        color: '#f97316',
      });
    } else if (hDef.id === 'mbak_sri') {
      // Mbak Sri: Piring Terbang Chakram (memantul otomatis ke musuh terdekat!)
      state.projectiles.push({
        id: state.nextEntityId++,
        ownerId: player.id,
        kind: 'piring',
        x: sx,
        y: sy,
        vx: player.dirX * 670,
        vy: player.dirY * 670,
        angle,
        spin: 0,
        bouncesLeft: 4,
        radius: 19,
        damage: Math.round(baseDmg * 1.05),
        pierceLeft: 5,
        hitIds: [],
        life: 1.3,
        maxLife: 1.3,
        color: '#f472b6',
      });
    } else {
      // Cak Bima: Pecut Kilat Kembar (gelombang sabit lebar + susulan kilat!)
      state.projectiles.push({
        id: state.nextEntityId++,
        ownerId: player.id,
        kind: 'slash',
        x: sx,
        y: sy,
        vx: player.dirX * (PROJ_SPEED + 60),
        vy: player.dirY * (PROJ_SPEED + 60),
        angle,
        radius: PROJ_RADIUS + 5,
        damage: Math.round(baseDmg * 1.25),
        pierceLeft: PROJ_MAX_PIERCE + 1,
        hitIds: [],
        life: PROJ_LIFETIME,
        maxLife: PROJ_LIFETIME,
        color: palette.sarungStripe,
      });
      state.projectiles.push({
        id: state.nextEntityId++,
        ownerId: player.id,
        kind: 'slash',
        x: sx - player.dirX * 14,
        y: sy - player.dirY * 12,
        vx: player.dirX * (PROJ_SPEED - 50),
        vy: player.dirY * (PROJ_SPEED - 50),
        angle,
        radius: 16,
        damage: Math.round(baseDmg * 0.7),
        pierceLeft: PROJ_MAX_PIERCE,
        hitIds: [],
        life: PROJ_LIFETIME * 0.9,
        maxLife: PROJ_LIFETIME * 0.9,
        color: '#ffffff',
      });
    }

    for (let i = 0; i < 8; i++) {
      state.particles.push({
        x: player.x + player.dirX * 18,
        y: player.y + player.dirY * 14,
        z: 18 + (Math.random() - 0.5) * 10,
        vx: player.dirX * (120 + Math.random() * 140) + (Math.random() - 0.5) * 60,
        vy: player.dirY * (120 + Math.random() * 140) + (Math.random() - 0.5) * 60,
        vz: (Math.random() - 0.5) * 40,
        size: 3.5 + Math.random() * 3,
        color: hDef.slashColor || '#e0f2fe',
        alpha: 0.9,
        life: 0.24,
        maxLife: 0.24,
        gravity: 0,
      });
    }
  }

  // Physics step
  const phys = stepTopDownPhysics(player, dt, state.obstacles, state.activeMinX, state.activeMaxX);
  if (phys.landed) {
    player.jumpsRemaining = singleJumpOnly ? 1 : (hDefPlayer.maxJumps ?? 2) + (player.bonusJumps || 0);
  }
  if (phys.landed && phys.impactVz > 160) {
    player.scaleX = 1.24;
    player.scaleY = 0.78;
    spawnDust(state, player.x, player.y, 5);
  }

  player.scaleX += (1 - player.scaleX) * Math.min(1, dt * 15);
  player.scaleY += (1 - player.scaleY) * Math.min(1, dt * 15);

  const speed = Math.hypot(player.vx, player.vy);
  if (player.ultActiveTimer > 0) {
    player.animTime += dt * 24;
  } else if (speed > 20 && player.z === 0) {
    player.animTime += dt * 13;
  } else {
    player.animTime += dt * 3;
  }

  for (let i = player.afterimages.length - 1; i >= 0; i--) {
    player.afterimages[i].alpha -= dt * 3.4;
    if (player.afterimages[i].alpha <= 0) {
      player.afterimages.splice(i, 1);
    }
  }
}

export function damagePlayer(
  state: GameState,
  player: PlayerState,
  amount: number,
  kbX: number,
  kbY: number
): void {
  if (player.invulnTimer > 0 || player.ultActiveTimer > 0) return;

  const heroDr = player.heroId === 'bambang' ? 0.2 : 0;
  const totalReduction = Math.min(0.7, (player.armorReduction || 0) + heroDr);
  const mitigated = Math.max(1, Math.round(amount * (1 - totalReduction)));
  player.hp = Math.max(0, player.hp - mitigated);
  player.invulnTimer = 0.85;
  player.hitFlashTimer = 0.16;

  // Bang Bambang Passive: Counter freeze-stun attackers nearby
  if (player.heroId === 'bambang') {
    for (const e of state.enemies) {
      if (e.hp <= 0) continue;
      if (Math.hypot(e.x - player.x, e.y - player.y) <= 85 + e.radius) {
        e.stunTimer = Math.max(e.stunTimer, 0.7);
        e.stunKind = 'freeze';
      }
    }
  }
  player.vx = kbX * 240;
  player.vy = kbY * 240;
  player.vz = 170;
  player.scaleX = 1.25;
  player.scaleY = 0.75;

  state.soundQueue.push('player_hurt');
  state.shakeTimer = Math.max(state.shakeTimer, 0.14);
  state.shakeIntensity = Math.max(state.shakeIntensity, 5);

  state.floatingTexts.push({
    x: player.x,
    y: player.y - player.z - 46,
    vy: -55,
    text: `-${mitigated} ADUH!`,
    color: '#f87171',
    scale: 1,
    life: 0.75,
    maxLife: 0.75,
  });

  if (player.hp <= 0) {
    if (state.mode === 'sandbox') {
      player.hp = player.maxHp;
      state.floatingTexts.push({
        x: player.x,
        y: player.y - 66,
        vy: -45,
        text: 'TANGI MANEH REK!',
        color: '#38bdf8',
        scale: 1.1,
        life: 1.1,
        maxLife: 1.1,
      });
    } else if (state.mode === 'survival' && player.reviveTickets > 0) {
      player.reviveTickets--;
      player.hp = player.maxHp;
      player.invulnTimer = 2.0;
      state.soundQueue.push('pickup_kopi');
      state.floatingTexts.push({
        x: player.x,
        y: player.y - 66,
        vy: -45,
        text: 'TIKET REVIVE AKTIF!',
        color: '#4ade80',
        scale: 1.15,
        life: 1.3,
        maxLife: 1.3,
      });
    } else if (state.mode === 'survival') {
      player.knockedDown = true;
      const anyAlive = state.players.some((p) => !p.knockedDown);
      if (!anyAlive) {
        state.status = 'gameover';
        state.shakeTimer = 0;
        state.shakeIntensity = 0;
        state.hitstopTimer = 0;
        state.soundQueue.push('ko');
      }
    } else {
      state.status = 'gameover';
      state.shakeTimer = 0;
      state.shakeIntensity = 0;
      state.hitstopTimer = 0;
      state.soundQueue.push('ko');
    }
  }
}

function spawnDust(state: GameState, x: number, y: number, count: number): void {
  for (let i = 0; i < count; i++) {
    state.particles.push({
      x: x + (Math.random() - 0.5) * 16,
      y: y + (Math.random() - 0.5) * 8,
      z: 2,
      vx: (Math.random() - 0.5) * 90,
      vy: (Math.random() - 0.5) * 50,
      vz: 25 + Math.random() * 55,
      size: 3 + Math.random() * 3.5,
      color: '#e2e8f0',
      alpha: 0.75,
      life: 0.28 + Math.random() * 0.12,
      maxLife: 0.4,
      gravity: 160,
    });
  }
}
