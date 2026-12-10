import { HERO_DEFS, HERO_LIST, getHeroDef } from '../src/core/heroes';
import { MAX_FPS, PLAYER_PALETTES, shouldRenderFrame } from '../src/core/constants';
import type { GameState, HeroId, PlayerInput, SlashElement } from '../src/core/types';
import { createSandboxState, cyclePlayerSlashElement, stepSandbox, upgradePlayerSlashLevel } from '../src/modes/sandbox';
import { createStoryState } from '../src/modes/story';
import {
  BASIC_UPGRADE_COST,
  PECUT_UPGRADE_COST,
  ULTI_UPGRADE_COST,
  buyShopItem,
  createSurvivalState,
  expandSurvivalArena,
  getPlayerCountDifficulty,
  stepSurvival,
} from '../src/modes/survival';
import { resolveCombat, hitEnemy } from '../src/entities/combat';
import { createPlayer, damagePlayer, updatePlayer } from '../src/entities/player';
import { spawnEnemy } from '../src/entities/enemyFactory';
import {
  ZOMBIE_MATCHUPS,
  getHeroZombieMatchups,
} from '../src/core/zombieMatchups';
import {
  registerUltActivationForCombo,
  resolveComboUltSpec,
  stepComboUlt,
} from '../src/core/comboUlt';
import { packGameSnapshot } from '../src/net/protocol';
import { decodeBluetoothSignal, encodeBluetoothSignal, normalizeDevicePeerSlug } from '../src/net/localPeer';
import { drawComboUltArenaFinisher, drawComboUltCutIn } from '../src/render/comboUltCutin';
import * as fs from 'fs';
import * as path from 'path';

let passed = 0;
let failed = 0;

function assert(cond: boolean, desc: string) {
  if (cond) {
    console.log(`[PASS] ${desc}`);
    passed++;
  } else {
    console.error(`[FAIL] ${desc}`);
    failed++;
  }
}

function createBlankInput(): PlayerInput {
  return {
    up: false,
    down: false,
    left: false,
    right: false,
    jumpPressed: false,
    dashPressed: false,
    meleePressed: false,
    projPressed: false,
    ultPressed: false,
    shopPressed: false,
  };
}

console.log('=== TEST 1: Unique Hero Slash Styles & Sarung Silhouettes Definition ===');
{
  const expectedStyles: Record<HeroId, { slash: string; sarung: string; elem: string }> = {
    bima: { slash: 'sarung_whip', sarung: 'gulung_tempur', elem: 'badai' },
    mat_clurit: { slash: 'clurit_crescent', sarung: 'sarung_celana', elem: 'petir' },
    bambang: { slash: 'tinju_shockwave', sarung: 'lipit_jawara', elem: 'es' },
    gus_dimas: { slash: 'bambu_radiant', sarung: 'jubah_wali', elem: 'suci' },
    pak_rt: { slash: 'mercon_burst', sarung: 'lipit_dinas', elem: 'api' },
    mbak_sri: { slash: 'selendang_cyclone', sarung: 'lilit_kebaya', elem: 'daun' },
  };

  for (const [id, exp] of Object.entries(expectedStyles) as [HeroId, { slash: string; sarung: string; elem: string }][]) {
    const def = getHeroDef(id);
    assert(def.slashStyle === exp.slash, `${id} has unique slash style: ${def.slashStyle}`);
    assert(def.sarungStyle === exp.sarung, `${id} has distinct sarung silhouette: ${def.sarungStyle}`);
    assert(def.defaultElement === exp.elem, `${id} has default elemental affinity: ${def.defaultElement}`);
    assert(typeof def.slashStyleName === 'string' && def.slashStyleName.length > 0, `${id} has descriptive slashStyleName`);
    assert(typeof def.sarungSilhouetteName === 'string' && def.sarungSilhouetteName.length > 0, `${id} has descriptive sarungSilhouetteName`);
  }
}

console.log('\n=== TEST 2: Player Palettes Distinct Sarung & Slash Assignments ===');
{
  assert(PLAYER_PALETTES.length >= 6, `At least 6 player palettes configured (${PLAYER_PALETTES.length})`);
  for (const pal of PLAYER_PALETTES) {
    assert(typeof pal.sarungStyle === 'string', `${pal.name} specifies sarungStyle: ${pal.sarungStyle}`);
    assert(typeof pal.slashStyle === 'string', `${pal.name} specifies slashStyle: ${pal.slashStyle}`);
  }
}

console.log('\n=== TEST 3: Hero Slash Spawning in Sandbox Dojo ===');
{
  const heroes: HeroId[] = ['bima', 'mat_clurit', 'bambang', 'gus_dimas', 'pak_rt', 'mbak_sri'];
  for (const heroId of heroes) {
    const state = createSandboxState(0, 'Tester', heroId);
    const p = state.players[0];
    assert(p.heroId === heroId, `Dojo player heroId matches ${heroId}`);
    assert(p.slashStyle === HERO_DEFS[heroId].slashStyle, `Dojo player slashStyle matches hero ${heroId}`);
    assert(p.sarungStyle === HERO_DEFS[heroId].sarungStyle, `Dojo player sarungStyle matches hero ${heroId}`);

    // Trigger melee swing
    const inp = createBlankInput();
    inp.meleePressed = true;
    updatePlayer(state, p, inp, 0.0167);

    assert(state.slashes.length === 1, `Melee spawn created 1 slash for ${heroId}`);
    const slash = state.slashes[0];
    assert(slash.slashStyle === HERO_DEFS[heroId].slashStyle, `Slash effect contains hero slashStyle: ${slash.slashStyle}`);
    assert(slash.heroId === heroId, `Slash effect links to heroId: ${slash.heroId}`);

    // Cleanup slashes for next iteration
    state.slashes.length = 0;
  }
}

console.log('\n=== TEST 4: Element Cycling in Sandbox Mode ===');
{
  const state = createSandboxState(0, 'Tester', 'bima');
  const p = state.players[0];
  assert(p.slashElement === 'none', 'Player starts with none in sandbox');

  const step1 = cyclePlayerSlashElement(p);
  assert(step1.element === 'petir', `Cycle 1 gives petir (got ${step1.element})`);
  const step2 = cyclePlayerSlashElement(p);
  assert(step2.element === 'api', `Cycle 2 gives api (got ${step2.element})`);
  const step3 = cyclePlayerSlashElement(p);
  assert(step3.element === 'badai', `Cycle 3 gives badai (got ${step3.element})`);
  const step4 = cyclePlayerSlashElement(p);
  assert(step4.element === 'suci', `Cycle 4 gives suci (got ${step4.element})`);
  const step5 = cyclePlayerSlashElement(p);
  assert(step5.element === 'es', `Cycle 5 gives es (got ${step5.element})`);
  const step6 = cyclePlayerSlashElement(p);
  assert(step6.element === 'daun', `Cycle 6 gives daun (got ${step6.element})`);
  const step7 = cyclePlayerSlashElement(p);
  assert(step7.element === 'none', `Cycle 7 wraps back to none (got ${step7.element})`);
}

console.log('\n=== TEST 5: Survival Warung Elemental Upgrade Purchases (Locked to Hero Element) ===');
{
  // Cak Bima's signature element is 'badai'
  const state = createSurvivalState(0, undefined, 'Survivor', 'bima');
  const p = state.players[0];
  p.coins = 500;

  // Reject buying another hero's element
  const wrongElem = buyShopItem(state, p, 'elem_petir');
  assert(!wrongElem.ok, `Rejected elem_petir for Cak Bima (locked to badai): ${wrongElem.message}`);

  // Buy Badai Lv.1
  const buy1 = buyShopItem(state, p, 'elem_badai');
  assert(buy1.ok, `Buy elem_badai Lv.1 succeeded: ${buy1.message}`);
  assert(p.slashElement === 'badai', `Player active element is badai`);
  assert(p.slashElementLevel === 1, `Player active element level is 1`);
  assert(p.coins === 500 - 75, `Coins deducted correctly for Lv.1 (coins = ${p.coins})`);

  // Upgrade Badai to Lv.2
  const buy2 = buyShopItem(state, p, 'elem_badai');
  assert(buy2.ok, `Upgrade elem_badai Lv.2 succeeded: ${buy2.message}`);
  assert(p.slashElementLevel === 2, `Player active element level is now 2`);
  assert(p.coins === 500 - 75 - 150, `Coins deducted correctly for Lv.2 (coins = ${p.coins})`);

  // Upgrade Badai to Lv.3 (Max)
  const buy3 = buyShopItem(state, p, 'elem_badai');
  assert(buy3.ok, `Upgrade elem_badai Lv.3 succeeded: ${buy3.message}`);
  assert(p.slashElementLevel === 3, `Player active element level is now 3`);

  // Cannot upgrade beyond Lv.3
  const buy4 = buyShopItem(state, p, 'elem_badai');
  assert(!buy4.ok, `Cannot upgrade past Lv.3 (correctly rejected)`);

  // Cannot switch to Api when playing Bima
  p.coins = 200;
  const buyApi = buyShopItem(state, p, 'elem_api');
  assert(!buyApi.ok, `Cannot switch to elem_api when hero is Bima (correctly rejected)`);
  assert(p.slashElement === 'badai', `Active element remains badai`);
}

console.log('\n=== TEST 6: Elemental Combat Effects in Combat Engine ===');
{
  // 6A: Badai Reach Extension
  const state = createSandboxState(0, 'Tester', 'bima');
  const p = state.players[0];
  p.x = 200;
  p.y = 300;
  p.dirX = 1;
  p.dirY = 0;
  p.meleeAngle = 0;

  // Place enemy outside normal MELEE_REACH (74) but within Badai Reach (74 + 36 = 110)
  // Distance = 295 - 200 = 95 > 74 + 16 (target radius) = 90
  const enemy = spawnEnemy(state, 'dummy', 298, 300);
  enemy.hp = 100;
  enemy.lastHitSwingId = -1;

  // Without element: normal attack misses
  p.slashElement = 'none';
  p.meleeTimer = 0.15;
  p.meleeSwingId = 1;
  resolveCombat(state, 0.0167);
  assert(enemy.hp === 100, `Normal reach does not hit target at distance 98px (hp stayed 100)`);

  // With Badai Lv.2: extra reach (18 * 2 = 36px) connects!
  p.slashElement = 'badai';
  p.slashElementLevel = 2;
  p.meleeTimer = 0.15;
  p.meleeSwingId = 2;
  resolveCombat(state, 0.0167);
  assert(enemy.hp < 100, `Badai Lv.2 successfully hit target with extended range! (hp: ${enemy.hp})`);

  // 6B: Petir Stun & Bonus Damage
  const enemy2 = spawnEnemy(state, 'dummy', 240, 300);
  enemy2.hp = 100;
  enemy2.stunTimer = 0;
  p.slashElement = 'petir';
  p.slashElementLevel = 2;
  p.meleeTimer = 0.15;
  p.meleeSwingId = 3;
  resolveCombat(state, 0.0167);
  assert(enemy2.stunTimer > 0, `Petir applied electric stun (${enemy2.stunTimer.toFixed(2)}s)`);

  // 6C: Suci HP Leech & Extra Ult Gain
  p.hp = 50;
  p.ult = 0;
  p.slashElement = 'suci';
  p.slashElementLevel = 2;
  p.meleeTimer = 0.15;
  p.meleeSwingId = 4;
  enemy2.lastHitSwingId = -1;
  resolveCombat(state, 0.0167);
  assert(p.hp > 50, `Suci restored player HP on hit (hp = ${p.hp})`);
  assert(p.ult > 12, `Suci generated bonus ultimate charge (ult = ${p.ult})`);

  // 6D: Es Freeze Stun & Bonus Damage
  const enemy3 = spawnEnemy(state, 'dummy', 240, 300);
  enemy3.hp = 100;
  enemy3.stunTimer = 0;
  p.slashElement = 'es';
  p.slashElementLevel = 2;
  p.meleeTimer = 0.15;
  p.meleeSwingId = 5;
  resolveCombat(state, 0.0167);
  assert(enemy3.stunTimer > 0, `Es applied frost freeze stun (${enemy3.stunTimer.toFixed(2)}s)`);

  // 6E: Daun Upward Juggle Lift & Bonus Damage
  const enemy4 = spawnEnemy(state, 'dummy', 240, 300);
  enemy4.hp = 100;
  enemy4.vz = 0;
  p.slashElement = 'daun';
  p.slashElementLevel = 2;
  p.meleeTimer = 0.15;
  p.meleeSwingId = 6;
  resolveCombat(state, 0.0167);
  assert(enemy4.vz >= 150, `Daun lifted enemy upward (vz = ${enemy4.vz})`);
}

console.log('\n=== TEST 7: Survival Hero Slash, Sarung & Default Elements ===');
{
  // Verify all 6 heroes have 6 completely unique elements
  const uniqueElems = new Set(Object.values(HERO_DEFS).map((h) => h.defaultElement));
  assert(uniqueElems.size === 6, `All 6 heroes have 6 unique default elements (got ${uniqueElems.size})`);

  const state = createSurvivalState(0, [
    { id: 'p1', name: 'Sakera', paletteIndex: 1, heroId: 'mat_clurit' },
    { id: 'p2', name: 'Preman', paletteIndex: 2, heroId: 'bambang' },
  ]);
  const p1 = state.players[0];
  const p2 = state.players[1];

  assert(p1.slashStyle === 'clurit_crescent', 'P1 has clurit_crescent slash style');
  assert(p1.sarungStyle === 'sarung_celana', 'P1 has sarung_celana silhouette');
  assert(getHeroDef(p1.heroId).defaultElement === 'petir', 'Mat Clurit signature element is Petir');

  assert(p2.slashStyle === 'tinju_shockwave', 'P2 has tinju_shockwave slash style');
  assert(p2.sarungStyle === 'lipit_jawara', 'P2 has lipit_jawara silhouette');
  assert(getHeroDef(p2.heroId).defaultElement === 'es', 'Bang Bambang signature element is Es');

  p1.coins = 200;
  buyShopItem(state, p1, 'elem_petir');
  const inp1 = createBlankInput();
  inp1.meleePressed = true;
  stepSurvival(state, { p1: inp1, p2: createBlankInput() }, 0.0167);

  assert(state.slashes.length === 1, 'Survival melee spawned slash');
  const survSlash = state.slashes[0];
  assert(survSlash.slashStyle === 'clurit_crescent', `Survival slash has hero style: ${survSlash.slashStyle}`);
  assert(survSlash.element === 'petir', `Survival slash has elemental aura: ${survSlash.element}`);
}

console.log('\n=== TEST 8: HTML DOM Elements for Slash & Sarung Features ===');
{
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');

  assert(html.includes('id="hud-element-pill"'), 'HUD element pill exists in HTML');
  assert(html.includes('id="hud-element-icon"'), 'HUD element icon exists in HTML');
  assert(html.includes('id="hud-element-name"'), 'HUD element name exists in HTML');

  assert(html.includes('data-item="elem_petir"'), 'Warung shop has Petir element upgrade button');
  assert(html.includes('data-item="elem_api"'), 'Warung shop has Api element upgrade button');
  assert(html.includes('data-item="elem_badai"'), 'Warung shop has Badai element upgrade button');
  assert(html.includes('data-item="elem_suci"'), 'Warung shop has Suci element upgrade button');

  assert(html.includes('id="hero-spec-slash"'), 'Hero Spec preview displays Gaya Slash');
  assert(html.includes('id="hero-spec-sarung"'), 'Hero Spec preview displays Bentuk Sarung');
  assert(html.includes('data-elem="petir"'), 'Sandbox skills bar has Petir button');
  assert(html.includes('id="btn-sandbox-elem-lvl"'), 'Sandbox skills bar has element level button');
  assert(html.includes('data-sandbox-hero="mat_clurit"'), 'Sandbox skills bar has hero switcher button');
  assert(html.includes('id="settings-hero-picker"'), 'Settings view has Hero picker');
}

console.log('\n=== TEST 9: Palette Fallback to Distinct Hero & Sarung Style ===');
{
  // When heroId is omitted, each skin palette must fall back to its unique hero archetype and distinct sarung
  const p0 = createPlayer('p0', 0, 0, 0);
  assert(p0.heroId === 'bima', 'Palette 0 resolves to hero bima');
  assert(p0.sarungStyle === 'gulung_tempur', 'Palette 0 resolves to gulung_tempur');
  assert(p0.slashStyle === 'sarung_whip', 'Palette 0 resolves to sarung_whip');

  const p1 = createPlayer('p1', 0, 0, 1);
  assert(p1.heroId === 'mat_clurit', 'Palette 1 resolves to hero mat_clurit');
  assert(p1.sarungStyle === 'sarung_celana', 'Palette 1 resolves to sarung_celana');
  assert(p1.slashStyle === 'clurit_crescent', 'Palette 1 resolves to clurit_crescent');

  const p2 = createPlayer('p2', 0, 0, 2);
  assert(p2.heroId === 'bambang', 'Palette 2 resolves to hero bambang');
  assert(p2.sarungStyle === 'lipit_jawara', 'Palette 2 resolves to lipit_jawara');
  assert(p2.slashStyle === 'tinju_shockwave', 'Palette 2 resolves to tinju_shockwave');

  const p3 = createPlayer('p3', 0, 0, 3);
  assert(p3.heroId === 'gus_dimas', 'Palette 3 resolves to hero gus_dimas');
  assert(p3.sarungStyle === 'jubah_wali', 'Palette 3 resolves to jubah_wali');
  assert(p3.slashStyle === 'bambu_radiant', 'Palette 3 resolves to bambu_radiant');
  assert(p3.ultType === 'naga', 'Gus Dimas has unique ultType naga');

  const p4 = createPlayer('p4', 0, 0, 4);
  assert(p4.heroId === 'pak_rt', 'Palette 4 resolves to hero pak_rt');
  assert(p4.sarungStyle === 'lipit_dinas', 'Palette 4 resolves to lipit_dinas');
  assert(p4.slashStyle === 'mercon_burst', 'Palette 4 resolves to mercon_burst');
  assert(p4.ultType === 'mercon', 'Pak RT has unique ultType mercon');

  const p5 = createPlayer('p5', 0, 0, 5);
  assert(p5.heroId === 'mbak_sri', 'Palette 5 resolves to hero mbak_sri');
  assert(p5.sarungStyle === 'lilit_kebaya', 'Palette 5 resolves to lilit_kebaya');
  assert(p5.slashStyle === 'selendang_cyclone', 'Palette 5 resolves to selendang_cyclone');
  assert(p5.ultType === 'selendang', 'Mbak Sri has unique ultType selendang');

  assert(p0.ultType === 'gasing', 'Cak Bima has unique ultType gasing');
  assert(p1.ultType === 'petir', 'Mat Clurit has unique ultType petir');
  assert(p2.ultType === 'gempa', 'Bang Bambang has unique ultType gempa');
}

console.log('\n=== TEST 10: Upgrade Player Slash Level in Dojo ===');
{
  const state = createSandboxState(0, 'Tester', 'bima');
  const p = state.players[0];
  p.slashElement = 'petir';
  p.slashElementLevel = 1;

  const lv2 = upgradePlayerSlashLevel(p);
  assert(lv2 === 2, 'Upgrade from Lv.1 gives Lv.2');
  assert(p.slashElementLevel === 2, 'Player slashElementLevel is 2');

  const lv3 = upgradePlayerSlashLevel(p);
  assert(lv3 === 3, 'Upgrade from Lv.2 gives Lv.3');
  assert(p.slashElementLevel === 3, 'Player slashElementLevel is 3');

  const lv1Again = upgradePlayerSlashLevel(p);
  assert(lv1Again === 1, 'Upgrade from Lv.3 wraps back to Lv.1');
  assert(p.slashElementLevel === 1, 'Player slashElementLevel is 1');
}

console.log('\n=== TEST 11: Elemental Swing & Hit Particles + Badai Knockback ===');
{
  const state = createSurvivalState(0, undefined, 'Bima', 'bima');
  const p1 = state.players[0];
  const enemy = spawnEnemy(state, 'zombie_warga', p1.x + 36, p1.y);
  p1.slashElement = 'badai';
  p1.slashElementLevel = 2;

  const inp1 = createBlankInput();
  inp1.meleePressed = true;
  stepSurvival(state, inp1, 0.0167);

  assert(state.particles.length > 0, `Elemental melee spawned particles (${state.particles.length} particles)`);
  assert(enemy.vx > 130, `Badai Lv.2 amplified knockback push (vx = ${enemy.vx} > 130)`);
}

console.log('\n=== TEST 12: Network Snapshot Protocol Serializes Elements ===');
{
  const state = createSandboxState(0, 'Tester', 'mat_clurit');
  const p = state.players[0];
  p.slashElement = 'petir';
  p.slashElementLevel = 2;

  const snap = packGameSnapshot(state, 1);
  assert(snap.players.length === 1, 'Snapshot packed 1 player');
  const sp = snap.players[0];
  assert(sp.elem === 'petir', `Snapshot packed elem: ${sp.elem}`);
  assert(sp.elemLv === 2, `Snapshot packed elemLv: ${sp.elemLv}`);
}

console.log('\n=== TEST 13: Play View Hero Selector Strip in HTML ===');
{
  const html = fs.readFileSync(path.resolve(__dirname, '../index.html'), 'utf-8');
  assert(html.includes('id="play-hero-picker"'), 'Play mode view contains #play-hero-picker');
  assert(html.includes('id="play-hero-active-badge"'), 'Play mode view contains #play-hero-active-badge');
  assert(html.includes('data-hero="bima"'), 'Hero picker contains Cak Bima');
  assert(html.includes('data-hero="mat_clurit"'), 'Hero picker contains Mat Clurit');
  assert(html.includes('data-hero="bambang"'), 'Hero picker contains Bang Bambang');
  assert(html.includes('data-hero="gus_dimas"'), 'Hero picker contains Gus Dimas');
  assert(html.includes('data-hero="pak_rt"'), 'Hero picker contains Pak RT');
  assert(html.includes('data-hero="mbak_sri"'), 'Hero picker contains Mbak Sri');
  assert(html.includes('id="dex-strong-zombies"'), 'Info Hero contains #dex-strong-zombies');
  assert(html.includes('id="dex-weak-zombies"'), 'Info Hero contains #dex-weak-zombies');
}

console.log('\n=== TEST 14: Zombie vs 6-Hero Strengths & Weaknesses ===');
{
  const entries = Object.values(ZOMBIE_MATCHUPS).filter(Boolean);
  assert(entries.length === 9, `All 9 zombie types have matchups defined (got ${entries.length})`);

  for (const m of entries) {
    assert(m!.weakAgainst !== m!.strongAgainst, `${m!.zombieKind} has distinct weak & strong hero`);
  }

  // Every single one of the 6 heroes has at least 1 zombie it counters AND 1 zombie that counters it
  for (const heroId of HERO_LIST.map((h) => h.id)) {
    const hm = getHeroZombieMatchups(heroId);
    assert(hm.strongVsZombies.length >= 1, `${heroId} counters at least 1 zombie (${hm.strongVsZombies.length})`);
    assert(hm.weakVsZombies.length >= 1, `${heroId} is countered by at least 1 zombie (${hm.weakVsZombies.length})`);
  }

  // Combat damage stays clean numeric (no LEMAH/KEBAL pop-up spam)
  const st = createSurvivalState(0, undefined, 'Tester', 'gus_dimas');
  const gus = st.players[0];
  const pocong1 = spawnEnemy(st, 'zombie_pocong', 300, 300);
  pocong1.hp = 200;
  hitEnemy(st, pocong1, gus, 20, 0, 0, 0, false);
  assert(200 - pocong1.hp === 20, `Combat hit deals clean numeric damage (20)`);
  assert(
    !st.floatingTexts.some((ft) => ft.text.includes('LEMAH') || ft.text.includes('KEBAL')),
    'No LEMAH/KEBAL pop-up spam during combat attacks'
  );
}

console.log('\n=== TEST 15: Mabar Co-op Synchronized Combo Ultimate (2x..6x + Hero Combos) ===');
{
  // 15A: Solo player pressing Ult does NOT trigger Combo Ultimate
  const soloState = createSurvivalState(0, undefined, 'Solo', 'bima');
  soloState.players[0].ult = 100;
  const soloRes = registerUltActivationForCombo(soloState, soloState.players[0]);
  assert(soloRes === null && !soloState.comboUlt, 'Solo player Ult does NOT trigger Co-op Combo Ult');

  // 15B: 2 Players pressing Ult simultaneously trigger unique Duo Combo based on Hero pair!
  const coop2 = createSurvivalState(0, [
    { id: 'p1', name: 'Bima', paletteIndex: 0, heroId: 'bima' },
    { id: 'p2', name: 'Sakera', paletteIndex: 1, heroId: 'mat_clurit' },
  ]);
  coop2.players[0].ult = 100;
  coop2.players[1].ult = 100;
  const inpUlt = createBlankInput();
  inpUlt.ultPressed = true;
  stepSurvival(coop2, { p1: inpUlt, p2: inpUlt }, 0.0167);
  assert(!!coop2.comboUlt, '2 players pressing Ult together triggered Combo Ultimate');
  assert(coop2.comboUlt?.tier === 2, `Combo Ult tier is 2 (got ${coop2.comboUlt?.tier})`);
  assert(
    coop2.comboUlt?.title === 'TOPAN HALILINTAR SURAMADU',
    `Bima+MatClurit duo title is TOPAN HALILINTAR SURAMADU (got ${coop2.comboUlt?.title})`
  );
  assert(
    coop2.comboUlt?.visualPattern === 'storm_lightning',
    `Bima+MatClurit duo uses storm_lightning visual pattern (got ${coop2.comboUlt?.visualPattern})`
  );

  // Different 2-Hero pair gives a completely different combo name, colors & visual pattern!
  const pairIceFire = resolveComboUltSpec([
    { playerId: 'a', name: 'Bambang', heroId: 'bambang', paletteIndex: 2, element: 'es' },
    { playerId: 'b', name: 'PakRT', heroId: 'pak_rt', paletteIndex: 4, element: 'api' },
  ]);
  assert(
    pairIceFire.title === 'THERMAL SHOCK MERIAM ES' && pairIceFire.visualPattern === 'inferno_vortex',
    `Bambang+PakRT duo uses inferno_vortex (${pairIceFire.title})`
  );
  const pairIceWind = resolveComboUltSpec([
    { playerId: 'a', name: 'Bambang', heroId: 'bambang', paletteIndex: 2, element: 'es' },
    { playerId: 'b', name: 'Bima', heroId: 'bima', paletteIndex: 0, element: 'badai' },
  ]);
  assert(pairIceWind.visualPattern === 'frost_shatter', 'Bambang+Bima uses frost_shatter pattern');
  const pairSacredFire = resolveComboUltSpec([
    { playerId: 'a', name: 'Gus', heroId: 'gus_dimas', paletteIndex: 3, element: 'suci' },
    { playerId: 'b', name: 'PakRT', heroId: 'pak_rt', paletteIndex: 4, element: 'api' },
  ]);
  assert(pairSacredFire.visualPattern === 'sacred_dragon', 'GusDimas+PakRT uses sacred_dragon pattern');
  const pairLeafWind = resolveComboUltSpec([
    { playerId: 'a', name: 'Sri', heroId: 'mbak_sri', paletteIndex: 5, element: 'daun' },
    { playerId: 'b', name: 'Bima', heroId: 'bima', paletteIndex: 0, element: 'badai' },
  ]);
  assert(pairLeafWind.visualPattern === 'emerald_cyclone', 'MbakSri+Bima uses emerald_cyclone pattern');

  // 15C: 3, 4, 5 players produce distinct tiers & distinct arena visual patterns (Co-op max 5 players!)
  const all5 = HERO_LIST.slice(0, 5).map((h, idx) => ({
    playerId: `p${idx + 1}`,
    name: h.name,
    heroId: h.id,
    paletteIndex: h.paletteIndex,
    element: h.defaultElement,
  }));
  const t3 = resolveComboUltSpec(all5.slice(0, 3));
  const t4 = resolveComboUltSpec(all5.slice(0, 4));
  const t5 = resolveComboUltSpec(all5.slice(0, 5));
  assert(t3.tier === 3 && t3.visualPattern === 'trinity_prism', '3 players -> trinity_prism');
  assert(t4.tier === 4 && t4.visualPattern === 'quartet_cross', '4 players -> quartet_cross');
  assert(t5.tier === 5 && t5.visualPattern === 'penta_shatter', '5 players -> penta_shatter');
  assert(
    t5.title === 'KEBANGKITAN 5 PENDEKAR SUROBOYO',
    `5-hero Penta Ultimate title matches (${t5.title})`
  );

  // 15D: Cut-in freeze pauses world, then detonates AoE damage & clears cleanly
  const targetEnemy = spawnEnemy(coop2, 'zombie_gendruwo', 480, 300);
  targetEnemy.hp = 500;
  const frozen = stepComboUlt(coop2, 0.2);
  assert(frozen === true, 'stepComboUlt returns true during Wuthering Waves cut-in freeze');
  assert(targetEnemy.hp === 500, 'Enemy HP untouched until cut-in completes');

  // Advance past cut-in duration -> impact detonates!
  stepComboUlt(coop2, 1.0);
  assert(targetEnemy.hp < 500, `Combo Ult impact damaged enemy (hp = ${targetEnemy.hp})`);
  assert(coop2.comboUlt?.impactApplied === true, 'Combo Ult marked impactApplied = true');

  // Network snapshot serializes comboUlt!
  const snapWithCombo = packGameSnapshot(coop2, 2);
  assert(!!snapWithCombo.comboUlt, 'CompactGameSnapshot serializes active comboUlt');

  // Advance past totalDuration -> cleans up state.comboUlt
  stepComboUlt(coop2, 1.5);
  assert(coop2.comboUlt === undefined, 'Combo Ult cleanly clears after finisher completes');
}

console.log('\n=== TEST 16: Survival Wave 100 Cap & Anti-Boredom Wave Events ===');
{
  const survModule = await import('../src/modes/survival');
  assert(survModule.MAX_SURVIVAL_WAVE === 100, `MAX_SURVIVAL_WAVE is 100 (got ${survModule.MAX_SURVIVAL_WAVE})`);

  assert(survModule.pickWaveEventForWave(4) === 'rush_hour', 'Wave 4 triggers rush_hour');
  assert(survModule.pickWaveEventForWave(5) === 'boss_invasion', 'Wave 5 triggers boss_invasion');
  assert(survModule.pickWaveEventForWave(6) === 'hyper_ult', 'Wave 6 triggers hyper_ult');
  assert(survModule.pickWaveEventForWave(7) === 'kuntilanak_night', 'Wave 7 triggers kuntilanak_night');
  assert(survModule.pickWaveEventForWave(8) === 'golden_kendi_rain', 'Wave 8 triggers golden_kendi_rain');
  assert(survModule.pickWaveEventForWave(9) === 'petir_badai', 'Wave 9 triggers petir_badai');
  assert(survModule.pickWaveEventForWave(100) === 'final_boss', 'Wave 100 triggers final_boss');

  // Theme rotation continues past Wave 31
  assert(survModule.getThemeForWave(35).theme === 'perempatan', 'Wave 35 is perempatan');
  assert(survModule.getThemeForWave(45).theme === 'tambak', 'Wave 45 rotates back to tambak');
  assert(survModule.getThemeForWave(55).theme === 'tunjungan', 'Wave 55 rotates to tunjungan');

  // Clearing Wave 100 transitions status to victory
  const s100 = survModule.createSurvivalState(0, undefined, 'Tester', 'bima');
  s100.survival!.wave = 100;
  s100.survival!.phase = 'wave';
  s100.survival!.zombiesRemainingToSpawn = 0;
  s100.enemies.length = 0;
  survModule.stepSurvival(s100, {
    up: false,
    down: false,
    left: false,
    right: false,
    jumpPressed: false,
    dashPressed: false,
    meleePressed: false,
    projPressed: false,
    ultPressed: false,
    shopPressed: false,
  }, 0.016);
  assert(s100.status === 'victory', `Clearing Wave 100 sets status to victory (got ${s100.status})`);
}

console.log('\n=== TEST 17: Hero Balance & Mat Clurit Glass-Cannon Assassin HP ===');
{
  const clurit = HERO_LIST.find((h) => h.id === 'mat_clurit')!;
  const bambang = HERO_LIST.find((h) => h.id === 'bambang')!;
  assert(clurit.maxHp === 72, `Mat Clurit HP nerfed drastically to 72 for Assassin role (got ${clurit.maxHp})`);
  assert(clurit.dmgMult >= 1.1, `Mat Clurit retains high Assassin damage (${clurit.dmgMult})`);
  assert(clurit.maxHp < bambang.maxHp, 'Assassin has significantly less HP than Juggernaut');

  // High-difficulty zombie scaling check: Wave 30 zombie hits harder than Wave 1 zombie
  const survMod = await import('../src/modes/survival');
  const s1 = survMod.createSurvivalState(0, undefined, 'P1', 'bima');
  s1.survival!.wave = 30;
  const z30 = spawnEnemy(s1, 'zombie_warga', 400, 300);
  const p1 = s1.players[0];
  p1.x = 400;
  p1.y = 300;
  p1.invulnTimer = 0;
  const hpBefore = p1.hp;
  z30.attackCooldown = 0;
  const { updateEnemies } = await import('../src/entities/enemyFactory');
  updateEnemies(s1, 0.016);
  const dmgTaken = hpBefore - p1.hp;
  assert(dmgTaken > 12, `Wave 30 zombie deals scaled High-Difficulty damage (>12, got ${dmgTaken})`);

  // 16 Buff variety check
  assert(Object.keys(survMod.BUFF_DEFS).length === 16, `16 varied player buffs defined (got ${Object.keys(survMod.BUFF_DEFS).length})`);
  const bPlayer = s1.players[0];
  bPlayer.pendingBuffChoices = [];
  survMod.applyPlayerBuff(s1, bPlayer, 'lifesteal');
  survMod.applyPlayerBuff(s1, bPlayer, 'armor_shell');
  survMod.applyPlayerBuff(s1, bPlayer, 'air_master');
  assert(bPlayer.lifestealOnHit === 2, 'lifesteal buff grants +2 HP on hit');
  assert(bPlayer.armorReduction === 0.15, 'armor_shell buff grants 15% damage reduction');
  assert(bPlayer.speedMult > 1 && bPlayer.cdMult < 1, 'air_master buff boosts speed and cooldown agility');
}

console.log('\n=== TEST 18: Single-Jump Story/Survival & 6 Unique Hero Projectiles ===');
{
  // 18A: Story & Survival enforce single jump (no double_jump mid-air!)
  const storyState = createStoryState(1, 0, 'StoryJump', 'bima');
  const sp = storyState.players[0];
  const jumpInput = createBlankInput();
  jumpInput.jumpPressed = true;
  updatePlayer(storyState, sp, jumpInput, 0.016);
  assert(sp.z > 0 && sp.jumpsRemaining === 0, 'Story ground jump succeeds & consumes single jump');
  const vzAfter1 = sp.vz;
  storyState.soundQueue.length = 0;
  updatePlayer(storyState, sp, jumpInput, 0.016);
  assert(
    !storyState.soundQueue.includes('double_jump') && sp.vz <= vzAfter1,
    'Story blocks mid-air double jump'
  );

  const survState = createSurvivalState(0, undefined, 'SurvJump', 'gus_dimas');
  const gp = survState.players[0];
  updatePlayer(survState, gp, jumpInput, 0.016);
  assert(gp.z > 0 && gp.jumpsRemaining === 0, 'Survival enforces single jump even for Gus Dimas');

  // 18B: All 6 heroes fire distinct ranged projectile kinds
  const expectedKinds: Array<{ hero: HeroId; kind: string }> = [
    { hero: 'bima', kind: 'slash' },
    { hero: 'mat_clurit', kind: 'clurit' },
    { hero: 'bambang', kind: 'bakiak' },
    { hero: 'gus_dimas', kind: 'tasbih' },
    { hero: 'pak_rt', kind: 'mercon_bomb' },
    { hero: 'mbak_sri', kind: 'piring' },
  ];
  for (const row of expectedKinds) {
    const st = createSandboxState(0, 'Tester', row.hero);
    const shotIn = createBlankInput();
    shotIn.projPressed = true;
    updatePlayer(st, st.players[0], shotIn, 0.016);
    assert(
      st.projectiles.some((pr) => pr.kind === row.kind),
      `${row.hero} fires unique projectile kind: ${row.kind}`
    );
  }

  // 18C: Mat Clurit boomerang switches to returnPhase
  const cluritSt = createSandboxState(1, 'Sakera', 'mat_clurit');
  const shotIn = createBlankInput();
  shotIn.projPressed = true;
  updatePlayer(cluritSt, cluritSt.players[0], shotIn, 0.016);
  for (let f = 0; f < 40; f++) {
    resolveCombat(cluritSt, 0.016);
  }
  assert(
    cluritSt.projectiles.some((pr) => pr.kind === 'clurit' && pr.returnPhase === true),
    'Mat Clurit boomerang enters returnPhase mid-flight'
  );

  // 18D: Bang Bambang bakiak stuns & Pak RT mercon_bomb explodes AoE
  const bambangSt = createSandboxState(2, 'Bambang', 'bambang');
  bambangSt.enemies = [spawnEnemy(bambangSt, 'zombie_gendruwo', 350, bambangSt.players[0].y)];
  updatePlayer(bambangSt, bambangSt.players[0], shotIn, 0.016);
  for (let f = 0; f < 15; f++) {
    resolveCombat(bambangSt, 0.016);
  }
  assert(bambangSt.enemies[0].stunTimer > 0.4, 'Bang Bambang bakiak stuns hit enemy');

  const rtSt = createSandboxState(4, 'PakRT', 'pak_rt');
  const ePrimary = spawnEnemy(rtSt, 'zombie_warga', 340, rtSt.players[0].y);
  const eSplash = spawnEnemy(rtSt, 'zombie_warga', 370, rtSt.players[0].y + 30);
  const splashBefore = eSplash.hp;
  updatePlayer(rtSt, rtSt.players[0], shotIn, 0.016);
  for (let f = 0; f < 25; f++) {
    resolveCombat(rtSt, 0.016);
  }
  assert(ePrimary.hp < 70 && eSplash.hp < splashBefore, 'Pak RT mercon_bomb deals AoE splash damage');
}

console.log('\n=== TEST 19: Procedural Texture Fallbacks & Full Render Smoke Test ===');
{
  const texMod = await import('../src/render/textures');
  const { renderGame } = await import('../src/render/renderer');

  const noop = () => {};
  const gradStub = () => ({ addColorStop: noop });
  const mockCtx = {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    font: '10px sans-serif',
    textAlign: 'left',
    save: noop,
    restore: noop,
    clearRect: noop,
    translate: noop,
    scale: noop,
    rotate: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    arc: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    fill: noop,
    stroke: noop,
    fillRect: noop,
    strokeRect: noop,
    fillText: noop,
    strokeText: noop,
    setLineDash: noop,
    drawImage: noop,
    createLinearGradient: gradStub,
    createRadialGradient: gradStub,
    createPattern: () => null,
  } as unknown as CanvasRenderingContext2D;

  // Texture helpers safely fall back to color strings when headless
  assert(typeof texMod.getGrassPattern(mockCtx) === 'string', 'getGrassPattern returns fallback string cleanly');
  assert(typeof texMod.getPavingPattern(mockCtx) === 'string', 'getPavingPattern returns fallback string cleanly');
  assert(typeof texMod.getAsphaltPattern(mockCtx, true) === 'string', 'getAsphaltPattern returns fallback string cleanly');
  assert(typeof texMod.getRoofTilePattern(mockCtx, '#9a3412', '#6c240c') === 'string', 'getRoofTilePattern returns fallback string cleanly');

  // Smoke-test renderGame across all 4 top-down map themes including expanded 1360px arena
  const topThemes = ['tambak', 'tunjungan', 'suramadu', 'perempatan'] as const;
  for (const theme of topThemes) {
    const st = createSurvivalState(0, undefined, 'Tester', 'bima');
    st.theme = theme;
    st.crates.push({
      id: 901,
      x: 320,
      y: 330,
      z: 0,
      vz: 0,
      radius: 18,
      hp: 30,
      maxHp: 30,
      hitFlashTimer: 0,
      lastHitSwingId: 0,
      style: 'wood',
    });
    st.pickups.push({
      id: 902,
      kind: 'kopi_giras',
      x: 360,
      y: 340,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      radius: 12,
      life: 10,
      bobPhase: 0,
    });
    spawnEnemy(st, 'zombie_dukun', 500, 310);
    renderGame(mockCtx, st, 'p1', false);
    assert(true, `renderGame completes cleanly on top-down theme: ${theme}`);
  }
}

console.log('\n=== TEST 20: Survival Warung Purchase System & Mabar Sync ===');
{
  const st = createSurvivalState(0, undefined, 'Tester', 'bima');
  const p = st.players[0];
  const surv = st.survival!;
  p.coins = 1000;

  // 1. Element upgrade preserves level even after toggling to 'none'
  const r1 = buyShopItem(st, p, 'elem_badai');
  assert(r1.ok && p.slashElement === 'badai' && p.slashElementLevel === 1 && p.coins === 925, 'Buy elem_badai Lv.1 costs 75 and equips Lv.1');
  p.slashElement = 'none';
  p.slashElementLevel = 1;
  const r2 = buyShopItem(st, p, 'elem_badai');
  assert(r2.ok && p.slashElement === 'badai' && p.slashElementLevel === 2 && p.coins === 775, 'After toggle to none, buying elem_badai upgrades Lv.1 -> Lv.2 for 150 (not reset)');
  const r3 = buyShopItem(st, p, 'elem_badai');
  assert(r3.ok && p.slashElementLevel === 3 && p.coins === 550, 'Buying elem_badai again upgrades Lv.2 -> Lv.3 for 225');
  const rMax = buyShopItem(st, p, 'elem_badai');
  assert(!rMax.ok && p.coins === 550, 'Buying elem_badai past Lv.3 is rejected without deducting coins');

  // 2. es_teh_jumbo guards against full HP & knockedDown
  p.hp = p.maxHp;
  surv.core.hp = surv.core.maxHp;
  const rFullHp = buyShopItem(st, p, 'es_teh_jumbo');
  assert(!rFullHp.ok && p.coins === 550, 'es_teh_jumbo rejected when Player HP and Core HP are both full');

  p.knockedDown = true;
  p.hp = 10;
  const rDowned = buyShopItem(st, p, 'es_teh_jumbo');
  assert(!rDowned.ok && p.coins === 550, 'es_teh_jumbo rejected when player is knockedDown');

  p.knockedDown = false;
  p.hp = 40;
  const rHealOk = buyShopItem(st, p, 'es_teh_jumbo');
  assert(rHealOk.ok && p.hp === p.maxHp && p.coins === 455, 'es_teh_jumbo heals player and deducts 95 Receh when HP < maxHp');

  // 3. kopi_pekat guards against full Ult
  p.ult = p.maxUlt;
  const rFullUlt = buyShopItem(st, p, 'kopi_pekat');
  assert(!rFullUlt.ok && p.coins === 455, 'kopi_pekat rejected when Ult is already 100%');

  p.ult = 20;
  const rUltOk = buyShopItem(st, p, 'kopi_pekat');
  assert(rUltOk.ok && p.ult === p.maxUlt && p.coins === 315, 'kopi_pekat refills Ult to 100% and deducts 140 Receh');

  // 4. Snapshot packs reviveTickets and barricade levels (including Wave 31+ bottom barricade)
  const rTicket = buyShopItem(st, p, 'tiket_revive');
  assert(rTicket.ok && p.reviveTickets === 1, 'tiket_revive increments player.reviveTickets');
  surv.barricades[0].level = 3;
  surv.wave = 31;
  surv.barricades.push({
    id: 'bottom',
    label: 'BARRICADE BAWAH',
    x: 434,
    y: 395,
    w: 92,
    h: 26,
    level: 2,
    hp: 300,
    maxHp: 380,
    hitFlashTimer: 0,
  });
  const snap = packGameSnapshot(st, 42);
  assert(snap.players[0].reviveTickets === 1, 'packGameSnapshot includes player.reviveTickets');
  const snapLeft = snap.barricades.find((b) => b.id === 'left');
  const snapBottom = snap.barricades.find((b) => b.id === 'bottom');
  assert(snapLeft?.level === 3, 'packGameSnapshot includes barricade level (Lv.3)');
  assert(snapBottom?.level === 2 && snapBottom.hp === 300, 'packGameSnapshot includes Wave 31+ bottom barricade and its level');
}

console.log('\n=== TEST 21: Freeze/Stun Visuals, Bima Buff, Pak RT Lifesteal ICD, Naga Path & Bluetooth Mabar ===');
{
  // 1. Freeze / Stun kinds & Snapshot encoding
  const stStun = createSurvivalState(0, undefined, 'Tester', 'bambang');
  const pb = stStun.players[0];
  pb.slashElement = 'es';
  pb.slashElementLevel = 2;
  const eIce = spawnEnemy(stStun, 'zombie_warga', pb.x + 36, pb.y);
  pb.meleeTimer = 0.2;
  pb.meleeSwingId = 1;
  pb.meleeAngle = 0;
  resolveCombat(stStun, 1 / 60);
  assert(eIce.stunKind === 'freeze' && eIce.stunTimer >= 0.85, 'Es melee sets enemy.stunKind = freeze and extends stunTimer');

  const eElec = spawnEnemy(stStun, 'zombie_warga', pb.x + 300, pb.y);
  pb.slashElement = 'petir';
  pb.slashElementLevel = 1;
  pb.x = eElec.x - 36;
  pb.meleeSwingId = 2;
  resolveCombat(stStun, 1 / 60);
  assert(eElec.stunKind === 'electric', 'Petir melee sets enemy.stunKind = electric');

  const stunSnap = packGameSnapshot(stStun, 1);
  const sIce = stunSnap.enemies?.find((x) => x.id === eIce.id);
  const sElec = stunSnap.enemies?.find((x) => x.id === eElec.id);
  assert(sIce?.stun === 3 && sElec?.stun === 2, 'Snapshot encodes freeze=3 and electric=2');

  // Gempa Ult deep freeze
  pb.ult = pb.maxUlt;
  pb.ultType = 'gempa';
  const eBoss = spawnEnemy(stStun, 'zombie_gendruwo', pb.x + 60, pb.y);
  const inpUlt = createBlankInput();
  inpUlt.ultPressed = true;
  updatePlayer(stStun, pb, inpUlt, 1 / 60);
  assert(eBoss.stunKind === 'freeze' && eBoss.stunTimer >= 1.8, 'Bang Bambang Gempa Ult freezes enemies solidly');

  // 2. Cak Bima dmgMult, Badai bonus damage, and Gasing Ult pull + stronger damage
  const bimaDef = getHeroDef('bima');
  assert(bimaDef.dmgMult >= 1.12, `Cak Bima dmgMult buffed >= 1.12 (got ${bimaDef.dmgMult})`);

  const stBima = createSurvivalState(0, undefined, 'Bima', 'bima');
  const pBima = stBima.players[0];
  const eNone = spawnEnemy(stBima, 'zombie_warga', pBima.x + 35, pBima.y);
  eNone.hp = 500;
  eNone.maxHp = 500;
  pBima.slashElement = 'none';
  pBima.meleeTimer = 0.2;
  pBima.meleeSwingId = 1;
  pBima.meleeAngle = 0;
  resolveCombat(stBima, 1 / 60);
  const dmgWithoutElem = 500 - eNone.hp;

  const eBadai = spawnEnemy(stBima, 'zombie_warga', pBima.x + 35, pBima.y);
  eBadai.hp = 500;
  eBadai.maxHp = 500;
  pBima.slashElement = 'badai';
  pBima.slashElementLevel = 2;
  pBima.meleeSwingId = 2;
  resolveCombat(stBima, 1 / 60);
  const dmgWithBadai = 500 - eBadai.hp;
  assert(dmgWithBadai > dmgWithoutElem + 10, `Badai element adds meaningful bonus damage (${dmgWithBadai} vs ${dmgWithoutElem})`);

  // Gasing Ult keeps enemy pulled in and deals strong tick + final burst damage
  const stGasing = createSurvivalState(0, undefined, 'Bima', 'bima');
  const pG = stGasing.players[0];
  const eG = spawnEnemy(stGasing, 'zombie_gendruwo', pG.x + 115, pG.y);
  eG.hp = 600;
  eG.maxHp = 600;
  pG.ultActiveTimer = 0.4;
  pG.ultTickTimer = 0;
  pG.ultType = 'gasing';
  resolveCombat(stGasing, 0.05);
  assert(eG.vx < 0, 'Gasing Ult active tick pulls/swirls enemy inward instead of knocking away');
  assert(600 - eG.hp >= 30, `Gasing Ult tick deals noticeably higher damage (${600 - eG.hp})`);

  // 3. Pak RT + Lifesteal ICD prevents infinite healing on multi-target AoE
  const stRt = createSurvivalState(0, undefined, 'PakRT', 'pak_rt');
  const pRt = stRt.players[0];
  pRt.lifestealOnHit = 6; // capped
  pRt.hp = 30;
  for (let i = 0; i < 5; i++) {
    const ez = spawnEnemy(stRt, 'zombie_warga', 520 + (i % 3) * 12, 300 + Math.floor(i / 3) * 12);
    ez.hp = 400;
    ez.maxHp = 400;
  }
  stRt.projectiles.push({
    id: 777,
    ownerId: pRt.id,
    kind: 'mercon_bomb',
    x: 520,
    y: 300,
    vx: 400,
    vy: 0,
    angle: 0,
    radius: 19,
    damage: 45,
    pierceLeft: 1,
    hitIds: [],
    life: 0.01,
    maxLife: 0.95,
    color: '#f97316',
  });
  resolveCombat(stRt, 1 / 60);
  assert(pRt.hp <= 35, `Lifesteal ICD limits multi-enemy bomb heal per tick (HP stayed ${pRt.hp} <= 35)`);
  assert(pRt.ult === 16, `Mercon bomb explosion grants capped Ult once per blast (10 direct + 6 blast = ${pRt.ult})`);

  // 4. Gus Dimas Naga Ult spawns flame hazards directly along exact diagonal flight path
  const stNaga = createSurvivalState(0, undefined, 'Gus', 'gus_dimas');
  const pGus = stNaga.players[0];
  pGus.x = 300;
  pGus.y = 300;
  pGus.dirX = Math.SQRT1_2;
  pGus.dirY = Math.SQRT1_2;
  pGus.ult = pGus.maxUlt;
  pGus.ultType = 'naga';
  const nagaInp = createBlankInput();
  nagaInp.ultPressed = true;
  updatePlayer(stNaga, pGus, nagaInp, 1 / 60);
  assert(stNaga.hazards.length === 0, 'Naga Ult does not pre-spawn misaligned static flames before dragon moves');
  for (let f = 0; f < 18; f++) {
    resolveCombat(stNaga, 1 / 60);
  }
  const nagaFlames = stNaga.hazards.filter((h) => h.kind === 'naga_flame');
  assert(nagaFlames.length >= 2, `Naga flight spawned dynamic trail flames (${nagaFlames.length})`);
  const aligned = nagaFlames.every((h) => Math.abs((h.x - pGus.x) - (h.y - pGus.y)) < 6);
  assert(aligned, 'Naga fire trail aligns cleanly along true 45-degree diagonal dragon path');

  // 5. Bluetooth Mabar signaling token encode/decode & Lobby UI presence
  const offerTok = encodeBluetoothSignal({ kind: 'offer', room: 'B7X2', sdp: 'v=0\r\no=- 123 2 IN IP4 192.168.44.1\r\n' });
  const decOffer = decodeBluetoothSignal(offerTok);
  assert(decOffer?.kind === 'offer' && decOffer.room === 'B7X2' && decOffer.sdp.includes('192.168.44.1'), 'encode/decodeBluetoothSignal round-trips BT1 Offer cleanly');
  const ansTok = encodeBluetoothSignal({ kind: 'answer', room: 'B7X2', sdp: 'v=0\r\no=- 456 2 IN IP4 192.168.44.2\r\n' });
  const decAns = decodeBluetoothSignal(ansTok);
  assert(decAns?.kind === 'answer' && decAns.room === 'B7X2', 'encode/decodeBluetoothSignal round-trips BT2 Answer cleanly');
  assert(decodeBluetoothSignal('INVALID') === null, 'decodeBluetoothSignal rejects invalid tokens safely');

  const htmlContent = fs.readFileSync(path.resolve('index.html'), 'utf-8');
  assert(htmlContent.includes('id="conn-mode-bt"') && htmlContent.includes('id="bluetooth-p2p-panel"'), 'Lobby HTML exposes Bluetooth Mabar toggle & panel');
}

console.log('\n=== TEST 22: 60 FPS Max Frame Rate Limiter ===');
{
  assert(MAX_FPS === 60, `MAX_FPS constant equals 60 (got ${MAX_FPS})`);

  const simFps = (stepMs: number): number => {
    let last = 0;
    let rendered = 0;
    for (let t = 0; t <= 1000; t += stepMs) {
      const g = shouldRenderFrame(t, last);
      if (g.render) {
        if (t > 0) rendered++;
        last = g.nextLastRenderTime;
      }
    }
    return rendered;
  };

  const fps120 = simFps(1000 / 120);
  const fps144 = simFps(1000 / 144);
  const fps60 = simFps(16.67);
  assert(fps120 >= 59 && fps120 <= 60, `120Hz display is capped cleanly to <= 60 FPS (${fps120})`);
  assert(fps144 >= 59 && fps144 <= 60, `144Hz display is capped cleanly to <= 60 FPS (${fps144})`);
  assert(fps60 >= 59 && fps60 <= 60, `60Hz display preserves full ~60 FPS without halving (${fps60})`);
}

console.log('\n=== TEST 23: Upgraded Combo Ult Cut-In/Finisher & Free Mixed-Role Mabar ===');
{
  const noop = () => {};
  const gradStub = () => ({ addColorStop: noop });
  const comboMockCtx = {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    font: '10px sans-serif',
    textAlign: 'left',
    save: noop,
    restore: noop,
    clip: noop,
    clearRect: noop,
    translate: noop,
    scale: noop,
    rotate: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    arc: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    fill: noop,
    stroke: noop,
    fillRect: noop,
    strokeRect: noop,
    fillText: noop,
    strokeText: noop,
    setLineDash: noop,
    drawImage: noop,
    createLinearGradient: gradStub,
    createRadialGradient: gradStub,
    createPattern: () => null,
  } as unknown as CanvasRenderingContext2D;

  const sampleParticipants = [
    { playerId: 'p1', name: 'Bima', heroId: 'bima' as const, paletteIndex: 0, element: 'badai' as const },
    { playerId: 'p2', name: 'Clurit', heroId: 'mat_clurit' as const, paletteIndex: 1, element: 'petir' as const },
    { playerId: 'p3', name: 'Bambang', heroId: 'bambang' as const, paletteIndex: 2, element: 'es' as const },
    { playerId: 'p4', name: 'GusDimas', heroId: 'gus_dimas' as const, paletteIndex: 3, element: 'suci' as const },
    { playerId: 'p5', name: 'MbakSri', heroId: 'mbak_sri' as const, paletteIndex: 5, element: 'daun' as const },
  ];

  const patterns = [
    'storm_lightning',
    'frost_shatter',
    'inferno_vortex',
    'sacred_dragon',
    'emerald_cyclone',
    'trinity_prism',
    'quartet_cross',
    'penta_shatter',
  ] as const;

  for (const pat of patterns) {
    const tierCount = pat === 'trinity_prism' ? 3 : pat === 'quartet_cross' ? 4 : pat === 'penta_shatter' ? 5 : 2;
    const parts = sampleParticipants.slice(0, tierCount);
    const spec = resolveComboUltSpec(parts);
    const stCombo = createSurvivalState(0, undefined, 'Bima', 'bima');
    stCombo.comboUlt = {
      ...spec,
      visualPattern: pat,
      elapsed: 0.45,
      cutinDuration: 1.25,
      totalDuration: 2.55,
      impactApplied: false,
      centerX: 480,
      centerY: 270,
    };
    drawComboUltCutIn(comboMockCtx, stCombo);
    stCombo.comboUlt.elapsed = 1.65;
    stCombo.comboUlt.impactApplied = true;
    drawComboUltArenaFinisher(comboMockCtx, stCombo);
    assert(true, `drawComboUltCutIn & ArenaFinisher render cleanly for pattern: ${pat}`);
  }

  // Verify mixed-role Mabar (Stick + Layar Sendiri freely allowed & live-switchable)
  const serverJs = fs.readFileSync(path.resolve('server.js'), 'utf-8');
  const protoTs = fs.readFileSync(path.resolve('src/net/protocol.ts'), 'utf-8');
  const peerTs = fs.readFileSync(path.resolve('src/net/localPeer.ts'), 'utf-8');
  const htmlContent = fs.readFileSync(path.resolve('index.html'), 'utf-8');
  const mainTs = fs.readFileSync(path.resolve('src/main.ts'), 'utf-8');

  assert(serverJs.includes("socket.on('set_role'"), 'server.js handles live client set_role changes');
  assert(serverJs.includes('for (let i = 1; i <= maxPlayers; i++)'), 'server.js starts fighter slots at p1 so Monitor hosts support full 5 fighters');
  assert(protoTs.includes("t: 'set_role'") && protoTs.includes("status?: 'playing' | 'victory' | 'gameover'"), 'protocol.ts supports set_role and StickPersonalSnapshot.status');
  assert(peerTs.includes('public sendSetRole(') && peerTs.includes("msg.t === 'set_role'"), 'localPeer.ts supports sendSetRole across transports');
  assert(htmlContent.includes('id="btn-pause-switch-role"'), 'index.html exposes mid-game Stick <-> Layar role switch button');
  assert(!mainTs.includes('btnRoleStick.click()') && !mainTs.includes('btnRoleCoop.click()'), 'setLocalPlayStyle does not override client join role selection');
}

console.log('\n=== TEST 24: v3.0.0 Major Overhaul (Unique Heroes, Passives, Upgrades, 1-5P Difficulty, Turret, Wave 31+/51+ Arena) ===');
{
  const serverJs = fs.readFileSync(path.resolve('server.js'), 'utf-8');
  const peerTs = fs.readFileSync(path.resolve('src/net/localPeer.ts'), 'utf-8');
  const htmlContent = fs.readFileSync(path.resolve('index.html'), 'utf-8');

  // 24A: Brawl completely removed & Unique Hero Lock present in server + localPeer + UI
  assert(!fs.existsSync(path.resolve('src/modes/brawl.ts')), 'src/modes/brawl.ts is completely removed');
  assert(!htmlContent.includes('brawl-victory-overlay') && !htmlContent.includes('btn-play-brawl'), 'HTML contains zero Brawl UI');
  assert(serverJs.includes('takenHeroes') && serverJs.includes('takenByOther'), 'server.js enforces unique Hero lock per Mabar room');
  assert(peerTs.includes('takenHeroes') && peerTs.includes('takenByOther'), 'localPeer.ts enforces unique Hero lock per Mabar room');

  // 24B: 6 Unique Hero Passives defined & active in combat/player
  assert(HERO_LIST.every((h) => h.passiveName.length > 0 && h.passiveDesc.length > 0), 'All 6 heroes define passiveName & passiveDesc');

  const stPass = createSurvivalState(0, undefined, 'Bima', 'bima');
  const bimaP = stPass.players[0];
  bimaP.meleeComboStep = 2;
  bimaP.meleeSwingId = 5;
  bimaP.meleeTimer = 0.14;
  const dummyZ = spawnEnemy(stPass, 'zombie_warga', bimaP.x + 28, bimaP.y);
  dummyZ.hp = 500;
  dummyZ.maxHp = 500;
  resolveCombat(stPass, 0.016);
  assert((bimaP.passiveBuffTimer || 0) > 1.5, 'Cak Bima 3rd-hit passive activates movement speed & damage buff');

  const stMat = createSurvivalState(0, undefined, 'Sakera', 'mat_clurit');
  const matP = stMat.players[0];
  const lowZ = spawnEnemy(stMat, 'zombie_warga', matP.x + 30, matP.y);
  lowZ.maxHp = 200;
  lowZ.hp = 50; // < 40% HP execute threshold
  matP.meleeTimer = 0.14;
  matP.meleeSwingId = 9;
  resolveCombat(stMat, 0.016);
  assert(lowZ.hp < 50 - 20, `Mat Clurit <40% HP execute passive dealt bonus damage (remaining hp=${lowZ.hp})`);

  const stBam = createSurvivalState(0, undefined, 'Bambang', 'bambang');
  const bamP = stBam.players[0];
  const nearAttacker = spawnEnemy(stBam, 'zombie_warga', bamP.x + 30, bamP.y);
  damagePlayer(stBam, bamP, 50, 1, 0);
  assert(bamP.hp === bamP.maxHp - 40, `Bang Bambang -20% DR passive mitigated 50 dmg to 40 (hp=${bamP.hp}/${bamP.maxHp})`);
  assert(nearAttacker.stunKind === 'freeze' && nearAttacker.stunTimer > 0, 'Bang Bambang counter-froze nearby attacker');

  // 24C: Warung Basic, Pecut & Ulti Upgrades Lv.0->5 & Snapshot Serialization
  const stUp = createSurvivalState(0, undefined, 'Upgrader', 'bima');
  const upP = stUp.players[0];
  upP.coins = 5000;
  const bRes = buyShopItem(stUp, upP, 'upgrade_basic');
  assert(bRes.ok && upP.basicUpgradeLv === 1 && upP.coins === 5000 - BASIC_UPGRADE_COST[0], 'upgrade_basic upgrades to Lv.1 & deducts cost');
  const pRes = buyShopItem(stUp, upP, 'upgrade_pecut');
  const uRes = buyShopItem(stUp, upP, 'upgrade_ulti');
  assert(pRes.ok && upP.pecutUpgradeLv === 1, 'upgrade_pecut upgrades to Lv.1');
  assert(uRes.ok && upP.ultUpgradeLv === 1 && upP.coins === 5000 - BASIC_UPGRADE_COST[0] - PECUT_UPGRADE_COST[0] - ULTI_UPGRADE_COST[0], 'upgrade_ulti upgrades to Lv.1 & deducts all 3 upgrade costs accurately');
  const upSnap = packGameSnapshot(stUp, 2);
  assert(upSnap.players[0].basicLv === 1 && upSnap.players[0].pecutLv === 1 && upSnap.players[0].ultLv === 1, 'Snapshot serializes basicLv, pecutLv, ultLv');

  // 24D: Dynamic 1-5 Player Difficulty Scaling
  const d1 = getPlayerCountDifficulty(1);
  const d3 = getPlayerCountDifficulty(3);
  const d5 = getPlayerCountDifficulty(5);
  assert(d1.hpMult < d3.hpMult && d3.hpMult < d5.hpMult && d5.countBonus > d1.countBonus, 'Difficulty scales progressively for 1-5 players');

  // 24E: Modified Turret Lv.2 Twin Bolts, Lv.3 Meriam AoE & Lv.4 Tesla Chain Stun
  const stTur = createSurvivalState(0, undefined, 'Defender', 'pak_rt');
  const sTur = stTur.survival!;
  const zTur = spawnEnemy(stTur, 'zombie_warga', sTur.core.x + 120, sTur.core.y);
  zTur.hp = 500;
  sTur.core.towerLevel = 2;
  sTur.core.towerActive = true;
  sTur.core.towerCooldown = 0;
  stepSurvival(stTur, createBlankInput(), 0.016);
  assert(stTur.projectiles.filter((pr) => pr.ownerId === 'tower').length === 2, 'Turret Lv.2 fires twin bolts');

  stTur.projectiles = [];
  sTur.core.towerLevel = 3;
  sTur.core.towerCooldown = 0;
  stepSurvival(stTur, createBlankInput(), 0.016);
  assert(stTur.projectiles.some((pr) => pr.ownerId === 'tower' && pr.kind === 'mercon_bomb'), 'Turret Lv.3 fires AoE mercon_bomb mortar');

  stTur.projectiles = [];
  sTur.core.towerLevel = 4;
  sTur.core.towerCooldown = 0;
  stepSurvival(stTur, createBlankInput(), 0.016);
  assert(stTur.projectiles.filter((pr) => pr.ownerId === 'tower' && pr.color === '#38bdf8').length === 3, 'Turret Lv.4 fires 3-way Tesla electric bolts');

  // 24F: Wave 31+ 4-Way Warning & Wave 51+ 1360px Expanded Arena + renderGame smoke check
  const stExp = createSurvivalState(0, undefined, 'Veteran', 'bima');
  const sx = stExp.survival!;
  sx.wave = 50;
  sx.phase = 'intermission';
  sx.intermissionTimer = 0.01;
  stepSurvival(stExp, createBlankInput(), 0.05);
  assert(sx.wave === 51 && sx.expandedArena === true && stExp.arenaWidth === 1360, `Wave 51 expands arena to 1360px (got ${stExp.arenaWidth})`);
  assert((sx.laneWarnTimer || 0) > 0 && sx.barricades.some((b) => b.id === 'bottom'), 'Wave 31+ sets 4-way warning timer & bottom barricade');
  assert(sx.core.x > 550, `Expanded arena re-centered Pos Warkop (core.x=${sx.core.x})`);
  const { renderGame } = await import('../src/render/renderer');
  const noop = () => {};
  const gradStub = () => ({ addColorStop: noop });
  const expMockCtx = {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    font: '10px sans-serif',
    textAlign: 'left',
    save: noop,
    restore: noop,
    clearRect: noop,
    translate: noop,
    scale: noop,
    rotate: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    arc: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    fill: noop,
    stroke: noop,
    fillRect: noop,
    strokeRect: noop,
    fillText: noop,
    strokeText: noop,
    setLineDash: noop,
    drawImage: noop,
    createLinearGradient: gradStub,
    createRadialGradient: gradStub,
    createPattern: () => null,
  } as unknown as CanvasRenderingContext2D;
  renderGame(expMockCtx, stExp, 'p1', false);
  assert(true, 'renderGame completes cleanly on expanded 1360px Wave 51+ arena');

  // 24G: v3.0.1 Bluetooth Room Creation & Device/Room Radar Discovery
  assert(serverJs.includes("app.get('/api/rooms'") && serverJs.includes('connType'), 'server.js exposes /api/rooms endpoint with connType metadata');
  assert(
    peerTs.includes('discoverLocalRooms(') &&
      peerTs.includes('scanWebBluetoothDevice(') &&
      peerTs.includes('getConnectedBluetoothGamepads('),
    'localPeer.ts exposes Bluetooth room & OS/Gamepad device discovery helpers'
  );
  assert(
    htmlContent.includes('id="btn-bt-create-room"') &&
      htmlContent.includes('id="btn-bt-scan-all"') &&
      htmlContent.includes('id="btn-bt-scan-os"') &&
      htmlContent.includes('id="bt-room-list"') &&
      htmlContent.includes('id="bt-device-list"'),
    'HTML exposes Buat Room Bluetooth, Cari Device / Room radar list & Scan Device OS controls'
  );

  // 24H: v3.0.2 Custom Device Name, Peer Slug Normalization & Join-by-Device-Name
  const protoTs = fs.readFileSync(path.resolve('src/net/protocol.ts'), 'utf-8');
  assert(
    normalizeDevicePeerSlug('  HP Bima #1! ') === 'hp-bima-1',
    `normalizeDevicePeerSlug formats device names cleanly (got "${normalizeDevicePeerSlug('  HP Bima #1! ')}")`
  );
  const devTok = encodeBluetoothSignal({
    kind: 'offer',
    room: 'BT01',
    sdp: 'v=0\r\no=- 123 2 IN IP4 127.0.0.1\r\n',
    device: 'HP Bima',
  });
  const decodedDev = decodeBluetoothSignal(devTok);
  assert(
    decodedDev?.device === 'HP Bima',
    `encode/decodeBluetoothSignal preserves device name (got "${decodedDev?.device}")`
  );
  assert(
    serverJs.includes('deviceName') &&
      protoTs.includes('deviceName?: string') &&
      peerTs.includes('joinByDeviceName('),
    'server.js, protocol.ts & localPeer.ts propagate deviceName and joinByDeviceName'
  );
  assert(
    htmlContent.includes('id="input-bt-device-name"') &&
      htmlContent.includes('id="input-bt-target-device"') &&
      htmlContent.includes('id="btn-bt-join-device"') &&
      htmlContent.includes('id="bt-recent-devices"'),
    'HTML exposes custom Device Name input, Target Device join input & recent devices chips'
  );

  // 24I: v3.0.3 Zero-Code Bluetooth Instant Join & Turbo Anti-Lag Netcode
  const stCompact = createSurvivalState(0, undefined, 'Tester', 'bima');
  stCompact.players[0].x = 412.74;
  stCompact.players[0].y = 309.32;
  stCompact.enemies = [];
  stCompact.projectiles = [];
  stCompact.crates = [];
  stCompact.pickups = [];
  stCompact.hazards = [];
  stCompact.slashes = [];
  const compactSnap = packGameSnapshot(stCompact, 7);
  assert(
    compactSnap.players[0].x === 413 &&
      compactSnap.players[0].y === 309 &&
      compactSnap.players[0].z === undefined &&
      compactSnap.players[0].knockedDown === undefined &&
      compactSnap.enemies === undefined &&
      compactSnap.projectiles === undefined &&
      compactSnap.crates === undefined,
    'packGameSnapshot strips zero defaults & empty arrays and rounds coordinates to integers'
  );
  assert(
    peerTs.includes('ordered: false') &&
      peerTs.includes('maxRetransmits: 0') &&
      peerTs.includes('reliable: false') &&
      peerTs.includes('8192') &&
      peerTs.includes('BT_OPEN_SLOT_PREFIX') &&
      peerTs.includes('discoverBluetoothRooms(') &&
      peerTs.includes('joinDiscoveredRoom('),
    'localPeer.ts implements unordered fast DataChannel, 8KB backpressure guard, Open Slots & instant room join'
  );
  assert(
    serverJs.includes("io.emit('rooms_updated'") && serverJs.includes("socket.on('list_rooms'"),
    'server.js broadcasts real-time rooms_updated events on room create/join/disconnect'
  );
  const mainTs = fs.readFileSync(path.resolve('src/main.ts'), 'utf-8');
  assert(
    htmlContent.includes('id="wifi-lobby-actions-row"') &&
      htmlContent.includes('id="bt-host-ready-bar"') &&
      htmlContent.includes('id="btn-bt-start-mabar"') &&
      htmlContent.includes('id="bt-role-coop"') &&
      htmlContent.includes('id="bt-role-stick"') &&
      mainTs.includes("wifiLobbyActionsRow?.classList.toggle('hidden', mode === 'bluetooth')"),
    'Bluetooth mode hides Wi-Fi room code boxes & exposes 1-Tap Join + Role & Host Ready bar'
  );
}

console.log('\n=============================================');
console.log(`SLASH & SARUNG VARIATION TESTS: ${passed} PASSED, ${failed} FAILED`);
if (failed > 0) {
  process.exit(1);
}
