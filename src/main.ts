import './style.css';
import { ProceduralAudio } from './audio/sfx';
import { FIXED_DT, MAX_FPS, PLAYER_PALETTES, ULT_DEFS, VIRTUAL_HEIGHT, VIRTUAL_WIDTH, shouldRenderFrame } from './core/constants';
import { HERO_DEFS, getHeroDef } from './core/heroes';
import { InputManager } from './core/input';
import { getHeroZombieMatchups } from './core/zombieMatchups';
import { ENEMY_SPECS } from './entities/enemyFactory';
import type { BuffId, EnemyKind, EnemyState, GameState, HeroId, PlayerInput, PlayerState, ProjectileState, SlashElement, UltType } from './core/types';
import { createSandboxState, stepSandbox } from './modes/sandbox';
import {
  createStoryState,
  loadStoryProgress,
  saveStageCleared,
  stepStory,
} from './modes/story';
import { getStoryDialogue, type StoryBeat, type StoryLine } from './modes/storyScript';
import {
  BUFF_DEFS,
  applyPlayerBuff,
  buyShopItem,
  canOpenWarung,
  createSurvivalState,
  getBarricadeActionInfo,
  loadBestWave,
  saveBestWave,
  skipIntermission,
  stepSurvival,
  getCoreUpgradeCost,
  BASIC_UPGRADE_COST,
  PECUT_UPGRADE_COST,
  ULTI_UPGRADE_COST,
  TOWER_TIER_NAME,
  TOWER_UPGRADE_COST,
  type ShopItemId,
} from './modes/survival';
import { LocalPeerManager, type DiscoveredBtDevice, type DiscoveredRoom } from './net/localPeer';
import {
  packGameSnapshot,
  type CompactGameSnapshot,
  type LobbyPlayerInfo,
  type StickPersonalSnapshot,
} from './net/protocol';
import { createPlayer } from './entities/player';
import { drawPlayer } from './render/characterRig';
import { renderGame } from './render/renderer';
import {
  isAutoFullscreenEnabled,
  isFullscreen,
  setAutoFullscreenEnabled,
  toggleFullscreen,
  triggerAutoFullscreenIfEnabled,
} from './ui/fullscreen';
import { HudController } from './ui/hud';
import { buildInviteUrl, renderQrCodeToCanvas } from './ui/qrHelper';
import { bindTouchControls, type TouchDisplayMode } from './ui/touchControls';
import { haptic } from './ui/haptics';

const NAME_STORAGE_KEY = 'arek_slayer_player_name_v1';
const SKIN_STORAGE_KEY = 'arek_slayer_player_skin_v1';
const HERO_STORAGE_KEY = 'arek_slayer_hero_v1';
const DEVICE_NAME_STORAGE_KEY = 'arek_slayer_device_name_v1';
const BT_RECENT_DEVICES_KEY = 'arek_slayer_bt_recent_v1';
const GFX_STORAGE_KEY = 'arek_slayer_gfx_v1';
const HAPTIC_STORAGE_KEY = 'arek_slayer_haptic_v1';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const stageWrap = document.getElementById('stage-wrap') as HTMLDivElement;
const ctx = (canvas.getContext('2d', { alpha: false }) || canvas.getContext('2d'))!;

const audio = new ProceduralAudio();
const input = new InputManager(() => audio.unlock());
const hud = new HudController();

let selectedPalette = Number(localStorage.getItem(SKIN_STORAGE_KEY) || '0') % PLAYER_PALETTES.length;
let playerName = (localStorage.getItem(NAME_STORAGE_KEY) || 'Cak Bima').slice(0, 14);
let deviceName = (
  localStorage.getItem(DEVICE_NAME_STORAGE_KEY) ||
  `${typeof navigator !== 'undefined' && /Android|iPhone|iPad|iOS/i.test(navigator.userAgent || '') ? 'HP' : 'PC'} ${playerName}`
).slice(0, 22);
let selectedHeroId: HeroId = (localStorage.getItem(HERO_STORAGE_KEY) as HeroId) || 'bima';
if (!HERO_DEFS[selectedHeroId]) selectedHeroId = 'bima';

let state: GameState = createStoryState(1, selectedPalette, playerName, selectedHeroId);
let menuOpen = true;
let lobbyOpen = false;
let shopOpen = false;
let shopTxPending = false;
let shopTxTimer: number | null = null;
let buffModalOpen = false;
let ultModalOpen = false;
let lastSkillPickTime = 0;

let pauseOpen = false;
let storyDialogueOpen = false;
let storyQueue: StoryLine[] = [];
let storyIndex = 0;
let storyBossShown = false;
let storyOutroDone = false;
let resultShown = false;
let lastBuffSig = '';

// Overlay DOM references
const menuOverlay = document.getElementById('menu-overlay') as HTMLDivElement;
const menuHomeView = document.getElementById('menu-home-view') as HTMLDivElement;
const menuPlayView = document.getElementById('menu-play-view') as HTMLDivElement;
const menuSettingsView = document.getElementById('menu-settings-view') as HTMLDivElement;
const menuStoryView = document.getElementById('menu-story-view') as HTMLDivElement;
const menuCreditsView = document.getElementById('menu-credits-view') as HTMLDivElement;
const menuChangelogView = document.getElementById('menu-changelog-view') as HTMLDivElement;
const menuHeroesView = document.getElementById('menu-heroes-view') as HTMLDivElement | null;
const menuTitleHero = document.getElementById('menu-title-hero') as HTMLDivElement | null;
const menuSideDock = document.getElementById('menu-side-dock') as HTMLDivElement | null;
const menuFooterCredit = document.getElementById('menu-footer-credit') as HTMLDivElement | null;

const lobbyOverlay = document.getElementById('lobby-overlay') as HTMLDivElement;
const shopOverlay = document.getElementById('shop-overlay') as HTMLDivElement;
const buffOverlay = document.getElementById('buff-overlay') as HTMLDivElement;
const buffChoicesGrid = document.getElementById('buff-choices-grid') as HTMLDivElement;
const ultOverlay = document.getElementById('ult-overlay') as HTMLDivElement;
const sandboxSkillsBar = document.getElementById('sandbox-skills-bar') as HTMLDivElement | null;
const pauseOverlay = document.getElementById('pause-overlay') as HTMLDivElement;
const pauseEyebrow = document.getElementById('pause-eyebrow') as HTMLDivElement;
const pauseSub = document.getElementById('pause-sub') as HTMLParagraphElement;
const btnPauseResume = document.getElementById('btn-pause-resume') as HTMLButtonElement;
const btnPauseSwitchRole = document.getElementById('btn-pause-switch-role') as HTMLButtonElement | null;
const btnPauseToggleTouch = document.getElementById('btn-pause-toggle-touch') as HTMLButtonElement | null;
const pauseTouchStateText = document.getElementById('pause-touch-state-text') as HTMLSpanElement | null;
const btnPauseRestart = document.getElementById('btn-pause-restart') as HTMLButtonElement;
const btnPauseQuit = document.getElementById('btn-pause-quit') as HTMLButtonElement;

const storyDialogueOverlay = document.getElementById('story-dialogue-overlay') as HTMLDivElement;
const storyDialogueBox = document.getElementById('story-dialogue-box') as HTMLDivElement;
const storyMissionBanner = document.getElementById('story-mission-banner') as HTMLDivElement;
const storyAvatar = document.getElementById('story-avatar') as HTMLDivElement;
const storySpeaker = document.getElementById('story-speaker') as HTMLElement;
const storyRole = document.getElementById('story-role') as HTMLSpanElement;
const storyProgress = document.getElementById('story-progress') as HTMLSpanElement;
const storyText = document.getElementById('story-text') as HTMLParagraphElement;
const btnStorySkip = document.getElementById('btn-story-skip') as HTMLButtonElement;
const btnStoryNext = document.getElementById('btn-story-next') as HTMLButtonElement;

const resultOverlay = document.getElementById('result-overlay') as HTMLDivElement;
const resultCard = document.getElementById('result-card') as HTMLDivElement | null;
const resultEyebrow = document.getElementById('result-eyebrow') as HTMLDivElement;
const resultTitle = document.getElementById('result-title') as HTMLHeadingElement;
const resultDesc = document.getElementById('result-desc') as HTMLParagraphElement;
const btnNextStage = document.getElementById('btn-next-stage') as HTMLButtonElement;
const btnRetryStage = document.getElementById('btn-retry-stage') as HTMLButtonElement;
const btnBackMenu = document.getElementById('btn-back-menu') as HTMLButtonElement;
const menuBestWaveEl = document.getElementById('menu-best-wave') as HTMLSpanElement;

// Profile & Settings DOM references
const inputPlayerName = document.getElementById('input-player-name') as HTMLInputElement | null;
const inputSettingsName = document.getElementById('input-settings-name') as HTMLInputElement | null;
const setSfxBtn = document.getElementById('set-sfx-btn') as HTMLButtonElement;
const setBgmBtn = document.getElementById('set-bgm-btn') as HTMLButtonElement;
const setHapticBtn = document.getElementById('set-haptic-btn') as HTMLButtonElement;
const setAutoFsBtn = document.getElementById('set-autofs-btn') as HTMLButtonElement | null;
const btnFullscreenToggle = document.getElementById('btn-fullscreen-toggle') as HTMLButtonElement | null;

// Lobby DOM references
const inputLobbyName = document.getElementById('input-lobby-name') as HTMLInputElement;
const localStyleNormalBtn = document.getElementById('local-style-normal') as HTMLButtonElement;
const localStyleMonitorBtn = document.getElementById('local-style-monitor') as HTMLButtonElement;
const connModeWifiBtn = document.getElementById('conn-mode-wifi') as HTMLButtonElement | null;
const connModeBtBtn = document.getElementById('conn-mode-bt') as HTMLButtonElement | null;
const btP2pPanel = document.getElementById('bluetooth-p2p-panel') as HTMLDivElement | null;
const btLanHintEl = document.getElementById('bt-lan-hint') as HTMLElement | null;
const inputBtDeviceName = document.getElementById('input-bt-device-name') as HTMLInputElement | null;
const inputBtTargetDevice = document.getElementById('input-bt-target-device') as HTMLInputElement | null;
const btnBtJoinDevice = document.getElementById('btn-bt-join-device') as HTMLButtonElement | null;
const btRecentDevicesEl = document.getElementById('bt-recent-devices') as HTMLDivElement | null;
const btnBtCreateRoom = document.getElementById('btn-bt-create-room') as HTMLButtonElement | null;
const btnBtScanAll = document.getElementById('btn-bt-scan-all') as HTMLButtonElement | null;
const btnBtScanOs = document.getElementById('btn-bt-scan-os') as HTMLButtonElement | null;
const btRoleCoopBtn = document.getElementById('bt-role-coop') as HTMLButtonElement | null;
const btRoleStickBtn = document.getElementById('bt-role-stick') as HTMLButtonElement | null;
const btHostReadyBar = document.getElementById('bt-host-ready-bar') as HTMLDivElement | null;
const btHostReadyTitle = document.getElementById('bt-host-ready-title') as HTMLDivElement | null;
const btnBtStartMabar = document.getElementById('btn-bt-start-mabar') as HTMLButtonElement | null;
const btnBtCloseRoom = document.getElementById('btn-bt-close-room') as HTMLButtonElement | null;
const wifiLobbyActionsRow = document.getElementById('wifi-lobby-actions-row') as HTMLDivElement | null;
const btRadarDotEl = document.getElementById('bt-radar-dot') as HTMLElement | null;
const btRadarStatusEl = document.getElementById('bt-radar-status') as HTMLElement | null;
const btRoomListEl = document.getElementById('bt-room-list') as HTMLDivElement | null;
const btDeviceListEl = document.getElementById('bt-device-list') as HTMLDivElement | null;
const btnBtCreateOffer = document.getElementById('btn-bt-create-offer') as HTMLButtonElement | null;
const btHostOfferOut = document.getElementById('bt-host-offer-out') as HTMLTextAreaElement | null;
const btnBtCopyOffer = document.getElementById('btn-bt-copy-offer') as HTMLButtonElement | null;
const btHostAnswerIn = document.getElementById('bt-host-answer-in') as HTMLTextAreaElement | null;
const btnBtCompleteAnswer = document.getElementById('btn-bt-complete-answer') as HTMLButtonElement | null;
const btClientOfferIn = document.getElementById('bt-client-offer-in') as HTMLTextAreaElement | null;
const btnBtAcceptOffer = document.getElementById('btn-bt-accept-offer') as HTMLButtonElement | null;
const btClientAnswerOut = document.getElementById('bt-client-answer-out') as HTMLTextAreaElement | null;
const btnBtCopyAnswer = document.getElementById('btn-bt-copy-answer') as HTMLButtonElement | null;
const hotspotGuideTitle = document.getElementById('hotspot-guide-title') as HTMLElement;
const hotspotGuideStep1 = document.getElementById('hotspot-guide-step1') as HTMLElement;
const hotspotGuideStep2 = document.getElementById('hotspot-guide-step2') as HTMLElement;
const hotspotGuideStep3 = document.getElementById('hotspot-guide-step3') as HTMLElement;
const labelHostModeEl = document.getElementById('label-host-mode') as HTMLElement;
const btnCreateRoom = document.getElementById('btn-create-room') as HTMLButtonElement;
const hostCodeWrap = document.getElementById('host-code-wrap') as HTMLElement;
const lobbyRoomCodeEl = document.getElementById('lobby-room-code') as HTMLElement;
const qrCodeCanvas = document.getElementById('qr-code-canvas') as HTMLCanvasElement;
const btnEnlargeQr = document.getElementById('btn-enlarge-qr') as HTMLElement;
const btnCopyLink = document.getElementById('btn-copy-link') as HTMLButtonElement;
const btnStartMabar = document.getElementById('btn-start-mabar') as HTMLButtonElement;
const btnRoleCoop = document.getElementById('btn-role-coop') as HTMLButtonElement;
const btnRoleStick = document.getElementById('btn-role-stick') as HTMLButtonElement;
const inputRoomCode = document.getElementById('input-room-code') as HTMLInputElement;
const btnJoinRoom = document.getElementById('btn-join-room') as HTMLButtonElement;
const lobbyRosterEl = document.getElementById('lobby-roster') as HTMLElement;
const lobbyPlayerCountEl = document.getElementById('lobby-player-count') as HTMLElement;
const lobbyStatusEl = document.getElementById('lobby-status') as HTMLElement;
const btnCloseLobby = document.getElementById('btn-close-lobby') as HTMLButtonElement;
const btnLobbyFullscreen = document.getElementById('btn-lobby-fullscreen') as HTMLButtonElement;

// QR Modal DOM references
const qrModalOverlay = document.getElementById('qr-modal-overlay') as HTMLDivElement;
const qrModalTitle = document.getElementById('qr-modal-title') as HTMLElement;
const qrModalCanvas = document.getElementById('qr-modal-canvas') as HTMLCanvasElement;
const qrModalCodeVal = document.getElementById('qr-modal-code-val') as HTMLElement;
const btnCloseQrModal = document.getElementById('btn-close-qr-modal') as HTMLButtonElement;

// Stick Controller HUD references
const stickHudBar = document.getElementById('stick-hud-bar') as HTMLDivElement;
const stickPlayerBadge = document.getElementById('stick-player-badge') as HTMLElement;
const stickPlayerName = document.getElementById('stick-player-name') as HTMLElement;
const stickWavePill = document.getElementById('stick-wave-pill') as HTMLElement;
const stickHpFill = document.getElementById('stick-hp-fill') as HTMLElement;
const stickHpText = document.getElementById('stick-hp-text') as HTMLElement;
const stickUltText = document.getElementById('stick-ult-text') as HTMLElement;
const stickCoinsText = document.getElementById('stick-coins-text') as HTMLElement;
const stickPingPill = document.getElementById('stick-ping-pill') as HTMLElement;
const vbtnStickShop = document.getElementById('vbtn-stick-shop') as HTMLButtonElement;
const btnStickExit = document.getElementById('btn-stick-exit') as HTMLButtonElement;
const stickToastEl = document.getElementById('stick-toast') as HTMLDivElement | null;
const btnLockLandscape = document.getElementById('btn-lock-landscape') as HTMLButtonElement | null;
let stickToastTimer: number | null = null;
let lastStickCanShop = false;

function showStickToast(message: string, isError = false): void {
  if (!stickToastEl) return;
  stickToastEl.textContent = message;
  stickToastEl.classList.toggle('toast-error', isError);
  stickToastEl.classList.remove('hidden');
  if (stickToastTimer !== null) {
    window.clearTimeout(stickToastTimer);
  }
  stickToastTimer = window.setTimeout(() => {
    stickToastEl.classList.add('hidden');
    stickToastTimer = null;
  }, 2400);
}

async function lockLandscapeOrientation(): Promise<void> {
  try {
    if (!isFullscreen()) {
      await toggleFullscreen();
    }
    const orient = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    if (orient && typeof orient.lock === 'function') {
      await orient.lock('landscape');
    }
  } catch {
    // Ignore on browsers that restrict orientation lock without user gesture
  }
}

btnLockLandscape?.addEventListener('click', () => {
  audio.unlock();
  haptic.tap();
  void lockLandscapeOrientation();
});

// Shop DOM references
const shopCoinsEl = document.getElementById('shop-coins') as HTMLElement;
const shopTicketsEl = document.getElementById('shop-tickets') as HTMLElement;
const shopFeedbackEl = document.getElementById('shop-feedback') as HTMLDivElement;
const btnSkipIntermission = document.getElementById('btn-skip-intermission') as HTMLButtonElement;

// HUD Quick Buttons
const btnWarungHud = document.getElementById('btn-warung-hud') as HTMLButtonElement;
const btnMenu = document.getElementById('btn-menu') as HTMLButtonElement;
const btnPalette = document.getElementById('btn-palette') as HTMLButtonElement | null;
const btnTouch = document.getElementById('btn-touch-toggle') as HTMLButtonElement | null;
const btnSfx = document.getElementById('btn-sfx') as HTMLButtonElement | null;
const btnBgm = document.getElementById('btn-bgm') as HTMLButtonElement | null;

// Hero Picker DOM references
const selectedHeroArchetypeEl = document.getElementById('selected-hero-archetype') as HTMLElement | null;
const heroSpecWeaponEl = document.getElementById('hero-spec-weapon') as HTMLElement | null;
const heroSpecProjEl = document.getElementById('hero-spec-proj') as HTMLElement | null;
const heroSpecUltEl = document.getElementById('hero-spec-ult') as HTMLElement | null;

let selectedHostRole: 'coop' | 'monitor' = 'coop';
let selectedJoinRole: 'coop' | 'stick' = 'coop';

if (inputPlayerName) inputPlayerName.value = playerName;
if (inputSettingsName) inputSettingsName.value = playerName;
if (inputLobbyName) inputLobbyName.value = playerName;
if (inputBtDeviceName) inputBtDeviceName.value = deviceName;

function getLocalPlayer() {
  if (localPeer.connected && !localPeer.isHost) {
    return state.players.find((p) => p.id === localPeer.localPlayerId) ?? state.players[0];
  }
  return state.players[0];
}

function syncPlayerName(newName: string): void {
  const cleaned = newName.trim().slice(0, 14) || 'Cak SBY';
  playerName = cleaned;
  try {
    localStorage.setItem(NAME_STORAGE_KEY, cleaned);
  } catch {}
  if (inputPlayerName && inputPlayerName.value !== newName) inputPlayerName.value = newName;
  if (inputSettingsName && inputSettingsName.value !== newName) inputSettingsName.value = newName;
  if (inputLobbyName && inputLobbyName.value !== newName) inputLobbyName.value = newName;

  const p = getLocalPlayer();
  if (p) p.name = cleaned;
}

function syncSelectedSkin(skinIdx: number): void {
  selectedPalette = Math.abs(Math.floor(skinIdx)) % PLAYER_PALETTES.length;
  try {
    localStorage.setItem(SKIN_STORAGE_KEY, String(selectedPalette));
  } catch {}
  const pal = PLAYER_PALETTES[selectedPalette];
  if (btnPalette) btnPalette.textContent = pal.label;

  document.querySelectorAll<HTMLButtonElement>('#settings-skin-picker .skin-swatch, #lobby-skin-picker .skin-swatch').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.skin) === selectedPalette);
  });

  const p = getLocalPlayer();
  if (p) {
    p.paletteIndex = selectedPalette;
  }
}

inputPlayerName?.addEventListener('input', () => syncPlayerName(inputPlayerName.value));
inputSettingsName?.addEventListener('input', () => syncPlayerName(inputSettingsName.value));
inputLobbyName?.addEventListener('input', () => syncPlayerName(inputLobbyName.value));

let wakeLockSentinel: {
  release: () => Promise<void>;
  addEventListener?: (type: string, listener: () => void) => void;
} | null = null;

async function requestScreenWakeLock(): Promise<void> {
  try {
    const nav = navigator as Navigator & {
      wakeLock?: {
        request: (type: 'screen') => Promise<{
          release: () => Promise<void>;
          addEventListener?: (type: string, listener: () => void) => void;
        }>;
      };
    };
    if (nav.wakeLock && !wakeLockSentinel) {
      wakeLockSentinel = await nav.wakeLock.request('screen');
      wakeLockSentinel.addEventListener?.('release', () => {
        wakeLockSentinel = null;
      });
    }
  } catch {}
}

function releaseScreenWakeLock(): void {
  if (wakeLockSentinel) {
    wakeLockSentinel.release().catch(() => {});
    wakeLockSentinel = null;
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && (!menuOpen || localPeer.connected)) {
    void requestScreenWakeLock();
  }
});

window.setInterval(() => {
  if (document.visibilityState === 'visible' && (!menuOpen || localPeer.connected)) {
    void requestScreenWakeLock();
  }
}, 20000);

function setStickMode(active: boolean): void {
  const appShell = document.querySelector('.app-shell');
  appShell?.classList.toggle('stick-controller-mode', active);
  stickHudBar?.classList.toggle('hidden', !active);
  if (active) {
    void requestScreenWakeLock();
    void lockLandscapeOrientation();
  }
}

function updateStickHud(): void {
  if (localPeer.localRole !== 'stick') return;
  const p = getLocalPlayer();
  const surv = state.survival;
  if (p) {
    const pal = PLAYER_PALETTES[p.paletteIndex % PLAYER_PALETTES.length];
    if (stickPlayerBadge) {
      stickPlayerBadge.textContent = p.id.toUpperCase();
      stickPlayerBadge.style.background = pal.accent;
    }
    if (stickPlayerName) stickPlayerName.textContent = p.name.toUpperCase();
    const hpPct = Math.max(0, Math.min(100, (p.hp / Math.max(1, p.maxHp)) * 100));
    if (stickHpFill) stickHpFill.style.width = `${hpPct}%`;
    if (stickHpText) {
      stickHpText.textContent = `${Math.ceil(p.hp)}/${p.maxHp}`;
    }
    if (stickUltText) stickUltText.textContent = `ULT ${Math.floor(p.ult)}%`;
    if (stickCoinsText) {
      stickCoinsText.textContent = `🪙 ${p.coins}`;
    }
    if (vbtnStickShop) vbtnStickShop.classList.toggle('shop-ready', state.mode === 'survival' && canOpenWarung(state, p));
  }
  if (stickWavePill && surv) {
    stickWavePill.textContent =
      surv.phase === 'intermission'
        ? `W${surv.wave} ⏱${Math.ceil(surv.intermissionTimer)}s`
        : `W${surv.wave}`;
  }
  if (stickPingPill) {
    stickPingPill.textContent = localPeer.pingMs > 0 ? `⚡ ${localPeer.pingMs}ms` : '⚡ LAN';
  }
}

const netPlayerTargets = new Map<string, { x: number; y: number; z: number; vx: number; vy: number }>();
const netEnemyTargets = new Map<number, { x: number; y: number }>();

function resetNetTargets(): void {
  netPlayerTargets.clear();
  netEnemyTargets.clear();
}

// ===== LOCAL WEBRTC P2P MANAGER =====
const localPeer = new LocalPeerManager({
  onStatus(msg, isError) {
    if (lobbyStatusEl) {
      lobbyStatusEl.textContent = msg;
      lobbyStatusEl.style.color = isError ? '#f87171' : '#94a3b8';
    }
  },
  onLobbyUpdate(roomCode, players, localId, isHost) {
    renderLobbyRoster(roomCode, players, localId, isHost);
  },
  onGameStart() {
    audio.unlock();
    if (state && state.mode === 'survival' && state.status === 'playing' && !lobbyOpen && !menuOpen) {
      return;
    }

    const activeRoster = localPeer.lobbyPlayers
      .filter((p) => p.role !== 'monitor')
      .map((p) => ({
        id: p.id,
        paletteIndex: p.paletteIndex,
        name: p.name,
        heroId: p.heroId || 'bima',
      }));

    state = createSurvivalState(selectedPalette, activeRoster, playerName, selectedHeroId);
    audio.setBgmTrack('mabar');
    lastStickCanShop = false;

    menuOpen = false;
    lobbyOpen = false;
    stopBtRadarAutoRefresh();
    shopOpen = false;
    buffModalOpen = false;
    ultModalOpen = false;
    pauseOpen = false;
    storyDialogueOpen = false;
    lastBuffSig = '';
    resultShown = false;

    menuOverlay.classList.add('hidden');
    lobbyOverlay.classList.add('hidden');
    shopOverlay.classList.add('hidden');
    buffOverlay.classList.add('hidden');
    ultOverlay.classList.add('hidden');
    sandboxSkillsBar?.classList.add('hidden');
    pauseOverlay.classList.add('hidden');
    storyDialogueOverlay.classList.add('hidden');
    resultOverlay.classList.add('hidden');

    setStickMode(localPeer.localRole === 'stick');
    resetNetTargets();
    resizeCanvas();
    updateStickHud();
    void requestScreenWakeLock();
  },
  onSnapshot(snap: CompactGameSnapshot) {
    if (localPeer.localRole === 'stick') return;
    // If start_game packet was missed on P2P/Wi-Fi, auto-enter gameplay as soon as Host snapshots arrive!
    if ((lobbyOpen || menuOpen) && snap.status === 'playing') {
      this.onGameStart();
    }
    // Replicate snapshot into local render state
    state.status = snap.status;
    state.koCount = snap.koCount;
    if (snap.theme) state.theme = snap.theme;
    if (snap.shakeIntensity > 0) {
      state.shakeIntensity = snap.shakeIntensity;
      state.shakeTimer = Math.max(state.shakeTimer, 0.14);
    } else {
      state.shakeIntensity = 0;
    }
    state.hitstopTimer = snap.status === 'playing' ? snap.hitstopTimer || 0 : 0;
    state.comboUlt = snap.comboUlt;

    if (snap.arenaWidth && snap.arenaWidth > 0) {
      state.arenaWidth = snap.arenaWidth;
      state.activeMaxX = snap.arenaWidth >= 1300 ? 1340 : 940;
    }

    if (state.survival) {
      state.survival.wave = snap.wave;
      state.survival.waveEvent = snap.waveEvent || 'normal';
      state.survival.phase = snap.phase;
      state.survival.intermissionTimer = snap.intermissionTimer;
      if (snap.laneWarnTimer !== undefined) state.survival.laneWarnTimer = snap.laneWarnTimer;
      if (snap.core.x !== undefined) state.survival.core.x = snap.core.x;
      state.survival.core.hp = snap.core.hp;
      state.survival.core.maxHp = snap.core.maxHp;
      state.survival.core.shieldActive = snap.core.shieldActive;
      state.survival.core.shieldHp = snap.core.shieldHp;
      state.survival.core.towerLevel = snap.core.towerLevel as 0 | 1 | 2 | 3 | 4;

      for (const sb of snap.barricades) {
        const lb = state.survival.barricades.find((b) => b.id === sb.id);
        if (lb) {
          if (sb.x !== undefined) lb.x = sb.x;
          lb.hp = sb.hp;
          lb.maxHp = sb.maxHp;
          if (sb.level !== undefined) lb.level = sb.level as 1 | 2 | 3 | 4;
        } else if (sb.id === 'bottom') {
          state.survival.barricades.push({
            id: 'bottom',
            label: 'BARRICADE BAWAH',
            x: sb.x ?? Math.round(state.survival.core.x + 2),
            y: 395,
            w: 92,
            h: 26,
            level: (sb.level ?? 1) as 1 | 2 | 3 | 4,
            hp: sb.hp,
            maxHp: sb.maxHp,
            hitFlashTimer: 0,
          });
        }
      }
    }

    // Sync players
    for (const sp of snap.players) {
      let lp = state.players.find((p) => p.id === sp.id);
      const hDef = getHeroDef(sp.heroId);
      if (!lp) {
        lp = {
          id: sp.id,
          name: sp.name,
          paletteIndex: sp.pal,
          heroId: sp.heroId || 'bima',
          slashStyle: hDef.slashStyle,
          sarungStyle: hDef.sarungStyle,
          slashElement: sp.elem || 'none',
          slashElementLevel: sp.elemLv || 1,
          unlockedElements: sp.elem && sp.elem !== 'none' ? { [sp.elem]: sp.elemLv || 1 } : {},
          basicUpgradeLv: sp.basicLv || 0,
          pecutUpgradeLv: sp.pecutLv || 0,
          ultUpgradeLv: sp.ultLv || 0,
          x: sp.x,
          y: sp.y,
          z: sp.z ?? 0,
          vx: sp.vx,
          vy: sp.vy,
          vz: 0,
          radius: 18,
          dirX: sp.dirX,
          dirY: sp.dirY ?? 0,
          jumpsRemaining: 2,
          hp: sp.hp,
          maxHp: sp.maxHp,
          ult: sp.ult,
          maxUlt: sp.maxUlt,
          coins: sp.coins,
          reviveTickets: sp.reviveTickets ?? 0,
          knockedDown: !!sp.knockedDown,
          invulnTimer: sp.invulnTimer ?? 0,
          hitFlashTimer: sp.hitFlashTimer ?? 0,
          dmgMult: 1,
          cdMult: 1,
          speedMult: 1,
          ultGainMult: 1,
          coinMult: 1,
          pendingBuffChoices: [],
          buffCount: sp.buffCount ?? 0,
          dashTimer: sp.dashTimer ?? 0,
          dashCooldown: 0,
          dashDirX: sp.dirX,
          dashDirY: 0,
          meleeTimer: sp.meleeTimer ?? 0,
          meleeCooldown: 0,
          meleeSwingId: 0,
          meleeComboStep: 0,
          meleeAngle: 0,
          projCooldown: 0,
          ultType: sp.ultType,
          ultActiveTimer: sp.ultActiveTimer ?? 0,
          ultTickTimer: 0,
          scaleX: 1,
          scaleY: 1,
          animTime: sp.animTime,
          afterimages: [],
        };
        state.players.push(lp);
      } else {
        netPlayerTargets.set(sp.id, { x: sp.x, y: sp.y, z: sp.z ?? 0, vx: sp.vx, vy: sp.vy });
        if (sp.id === localPeer.localPlayerId) {
          // Reconcile local predicted player smoothly; snap only if divergence > 115px
          const err = Math.hypot(sp.x - lp.x, sp.y - lp.y);
          if (err > 115) {
            lp.x = sp.x;
            lp.y = sp.y;
          }
          lp.z = sp.z ?? 0;
        } else {
          lp.dirX = sp.dirX;
          lp.dirY = sp.dirY ?? 0;
          lp.animTime = sp.animTime;
        }
        lp.vx = sp.vx;
        lp.vy = sp.vy;
        lp.invulnTimer = sp.invulnTimer ?? 0;
        lp.ultActiveTimer = sp.ultActiveTimer ?? 0;
        lp.meleeTimer = sp.meleeTimer ?? 0;
        lp.dashTimer = sp.dashTimer ?? 0;
        lp.hitFlashTimer = sp.hitFlashTimer ?? 0;
        lp.stunKind = sp.stunKind;
        lp.stunVisualTimer = sp.stunVisualTimer ?? 0;
        lp.hp = sp.hp;
        lp.maxHp = sp.maxHp;
        lp.ult = sp.ult;
        lp.coins = sp.coins;
        lp.reviveTickets = sp.reviveTickets ?? 0;
        lp.knockedDown = !!sp.knockedDown;
        lp.buffCount = sp.buffCount ?? 0;
        lp.ultType = sp.ultType;
        if (sp.heroId) {
          lp.heroId = sp.heroId;
          lp.slashStyle = hDef.slashStyle;
          lp.sarungStyle = hDef.sarungStyle;
        }
        if (sp.elem) lp.slashElement = sp.elem;
        if (sp.elemLv) lp.slashElementLevel = sp.elemLv;
        if (sp.elem && sp.elem !== 'none') {
          lp.unlockedElements = lp.unlockedElements || {};
          lp.unlockedElements[sp.elem] = Math.max(lp.unlockedElements[sp.elem] || 0, sp.elemLv || 1);
        }
        lp.basicUpgradeLv = sp.basicLv ?? 0;
        lp.pecutUpgradeLv = sp.pecutLv ?? 0;
        lp.ultUpgradeLv = sp.ultLv ?? 0;
      }
    }

    // Sync enemies from host snapshot (reset cleanly when wave clears)
    if (snap.enemies && snap.enemies.length > 0) {
      const seenIds = new Set<number>();
      for (const se of snap.enemies) {
        seenIds.add(se.id);
        netEnemyTargets.set(se.id, { x: se.x, y: se.y });
        const existing = state.enemies.find((e) => e.id === se.id);
        const aiState = se.aiState as EnemyState['aiState'];
        const decodedStunKind: EnemyState['stunKind'] =
          se.stun === 3 ? 'freeze' : se.stun === 2 ? 'electric' : se.stun === 1 ? 'normal' : undefined;
        const decodedStunTimer =
          se.stun === 3 ? 0.6 : se.stun === 2 ? 0.5 : se.stun === 1 ? 0.35 : 0;
        if (!existing) {
          const eKind = se.kind as EnemyKind;
          const spec = ENEMY_SPECS[eKind];
          const newEnemy: EnemyState = {
            id: se.id,
            kind: eKind,
            name: spec?.name || se.kind,
            isBoss: spec?.isBoss ?? se.kind.startsWith('boss_'),
            x: se.x,
            y: se.y,
            z: se.z || 0,
            vx: 0,
            vy: 0,
            vz: 0,
            radius: spec?.radius || 16,
            dirX: se.dirX,
            dirY: 0,
            hp: se.hp,
            maxHp: se.maxHp,
            hitFlashTimer: se.hitFlash ? 0.14 : 0,
            stunTimer: decodedStunTimer,
            stunKind: decodedStunKind,
            attackCooldown: 1,
            specialTimer: 0,
            aiState,
            aiTimer: 0,
            phase: 1,
            summonedReinforcements: false,
            lastHitSwingId: 0,
            scaleX: 1,
            scaleY: 1,
            animTime: Math.random() * 6,
            shirtColor: spec?.shirtColor || '#ef4444',
            sarungColor: spec?.sarungColor || '#1e293b',
          };
          state.enemies.push(newEnemy);
        } else {
          existing.hp = se.hp;
          existing.maxHp = se.maxHp;
          existing.dirX = se.dirX;
          existing.z = se.z || 0;
          existing.aiState = aiState;
          existing.hitFlashTimer = se.hitFlash ? 0.14 : 0;
          existing.stunTimer = decodedStunTimer;
          existing.stunKind = decodedStunKind;
        }
      }
      state.enemies = state.enemies.filter((e) => seenIds.has(e.id));
    } else {
      state.enemies = [];
      netEnemyTargets.clear();
    }

    // Sync projectiles, crates, pickups, hazards & slashes (default to [] when omitted)
    state.projectiles = (snap.projectiles || []).map((pr, idx) => ({
      id: idx + 1,
      ownerId: 'host',
      x: pr.x,
      y: pr.y,
      vx: 0,
      vy: 0,
      angle: pr.angle ?? 0,
      spin: pr.spin ?? 0,
      radius: pr.radius,
      damage: 0,
      life: 0.5,
      maxLife: 0.5,
      color: pr.color,
      fromPlayer: true,
      pierceLeft: 1,
      hitIds: [],
      kind: pr.kind as ProjectileState['kind'],
    }));

    state.crates = (snap.crates || []).map((c) => ({
      id: c.id,
      x: c.x,
      y: c.y,
      z: c.z ?? 0,
      vz: 0,
      hp: c.hp,
      maxHp: c.maxHp,
      radius: c.style === 'gold_kendi' ? 20 : 18,
      hitFlashTimer: 0,
      lastHitSwingId: -1,
      style: c.style,
      bobPhase: c.bobPhase ?? 0,
    }));

    state.pickups = (snap.pickups || []).map((pk) => ({
      id: pk.id,
      kind: pk.kind as any,
      x: pk.x,
      y: pk.y,
      z: pk.z,
      vx: 0,
      vy: 0,
      vz: 0,
      radius: 12,
      life: 10,
      bobPhase: pk.bobPhase,
    }));

    state.hazards = (snap.hazards || []).map((hz) => ({
      id: hz.id,
      kind: hz.kind as any,
      x: hz.x,
      y: hz.y,
      radius: hz.radius,
      delay: hz.delay,
      maxDelay: hz.maxDelay,
      damage: 0,
      detonated: hz.detonated,
      flashTimer: hz.flashTimer,
    }));

    state.slashes = (snap.slashes || []).map((sl) => ({
      x: sl.x,
      y: sl.y,
      angle: sl.angle,
      color: sl.color,
      stripeColor: sl.stripeColor,
      life: sl.life,
      maxLife: sl.maxLife,
      comboStep: sl.comboStep,
      heroId: sl.heroId,
      slashStyle: sl.slashStyle,
      element: sl.element,
      elementLevel: sl.elementLevel,
    }));

    // Sound queue
    if (snap.sounds.length > 0) {
      audio.playQueue(snap.sounds);
    }

    if (shopOpen) {
      refreshShopUI();
    }
    showResultIfNeeded();
  },
  onStickSnapshot(snap: StickPersonalSnapshot) {
    if (localPeer.localRole !== 'stick') return;
    if ((lobbyOpen || menuOpen) && (!snap.status || snap.status === 'playing')) {
      this.onGameStart();
    }
    if (snap.status) {
      state.status = snap.status;
    }
    if (state.mode !== 'survival' || !state.survival) {
      const activeRoster = localPeer.lobbyPlayers
        .filter((pl) => pl.role !== 'monitor')
        .map((pl) => ({ id: pl.id, paletteIndex: pl.paletteIndex, name: pl.name, heroId: pl.heroId || 'bima' }));
      state = createSurvivalState(selectedPalette, activeRoster, playerName, selectedHeroId);
    }
    lastStickCanShop = !!snap.canShop;
    const p = getLocalPlayer();
    if (p) {
      if (snap.x !== undefined) p.x = snap.x;
      if (snap.y !== undefined) p.y = snap.y;
      p.hp = snap.hp;
      p.maxHp = snap.maxHp;
      p.ult = snap.ult;
      p.coins = snap.coins;
      if (snap.reviveTickets !== undefined) p.reviveTickets = snap.reviveTickets;
      if (snap.basicLv !== undefined) p.basicUpgradeLv = snap.basicLv;
      if (snap.pecutLv !== undefined) p.pecutUpgradeLv = snap.pecutLv;
      if (snap.ultLv !== undefined) p.ultUpgradeLv = snap.ultLv;
      if (snap.elem) p.slashElement = snap.elem;
      if (snap.elemLv) p.slashElementLevel = snap.elemLv;
      if (snap.elem && snap.elem !== 'none') {
        p.unlockedElements = p.unlockedElements || {};
        p.unlockedElements[snap.elem] = Math.max(p.unlockedElements[snap.elem] || 0, snap.elemLv || 1);
      }
    }
    if (state.survival) {
      state.survival.wave = snap.wave;
      state.survival.phase = snap.phase;
      state.survival.intermissionTimer = snap.intermissionTimer;
      if (snap.coreX !== undefined) state.survival.core.x = snap.coreX;
      if (snap.core) {
        if (snap.core.x !== undefined) state.survival.core.x = snap.core.x;
        state.survival.core.hp = snap.core.hp;
        state.survival.core.maxHp = snap.core.maxHp;
        state.survival.core.shieldActive = snap.core.shieldActive;
        state.survival.core.shieldHp = snap.core.shieldHp;
        state.survival.core.towerLevel = snap.core.towerLevel as 0 | 1 | 2 | 3 | 4;
      }
      if (snap.barricades) {
        for (const sb of snap.barricades) {
          const lb = state.survival.barricades.find((b) => b.id === sb.id);
          if (lb) {
            lb.hp = sb.hp;
            lb.maxHp = sb.maxHp;
            if (sb.level !== undefined) lb.level = sb.level as 1 | 2 | 3 | 4;
          } else if (sb.id === 'bottom') {
            state.survival.barricades.push({
              id: 'bottom',
              label: 'BARRICADE BAWAH',
              x: 434,
              y: 395,
              w: 92,
              h: 26,
              level: (sb.level ?? 1) as 1 | 2 | 3 | 4,
              hp: sb.hp,
              maxHp: sb.maxHp,
              hitFlashTimer: 0,
            });
          }
        }
      }
    }
    if (vbtnStickShop) {
      vbtnStickShop.classList.toggle('shop-ready', !!snap.canShop);
    }
    if (snap.soundCue === 'player_hurt') {
      haptic.damage();
    }
    if (shopOpen) {
      refreshShopUI();
    }
    updateStickHud();
    showResultIfNeeded();
  },
  onClientBuyItem(playerId: string, itemId: ShopItemId) {
    if (!localPeer.isHost || state.mode !== 'survival') return;
    const p = state.players.find((pl) => pl.id === playerId);
    if (!p) return;
    const res = buyShopItem(state, p, itemId);
    localPeer.sendShopResult(playerId, res.ok, res.message);
    snapSeq++;
    localPeer.broadcastSnapshot(packGameSnapshot(state, snapSeq));
    audio.playQueue(state.soundQueue);
    state.soundQueue.length = 0;
  },
  onClientSkipIntermission(_playerId: string) {
    if (!localPeer.isHost || state.mode !== 'survival') return;
    skipIntermission(state);
  },
  onShopResult(ok: boolean, message: string) {
    shopTxPending = false;
    if (shopTxTimer !== null) {
      window.clearTimeout(shopTxTimer);
      shopTxTimer = null;
    }
    if (shopFeedbackEl) {
      shopFeedbackEl.textContent = message;
      shopFeedbackEl.style.color = ok ? '#4ade80' : '#f87171';
    }
    if (localPeer.localRole === 'stick') {
      showStickToast(message, !ok);
    }
    if (ok) {
      haptic.tap();
      audio.playQueue(['pickup_kopi']);
    } else {
      haptic.damage();
    }
    if (shopOpen) {
      refreshShopUI();
    }
  },
  onSkillPrompt(kind: 'buff' | 'ult', choices: string[]) {
    if (localPeer.isHost || localPeer.localRole === 'monitor') return;
    const exactLocal = state.players.find((pl) => pl.id === localPeer.localPlayerId) ?? getLocalPlayer();
    if (kind === 'buff') {
      if (exactLocal) exactLocal.pendingBuffChoices = choices as BuffId[];
      checkPendingBuffModal();
    } else {
      if (exactLocal) exactLocal.pendingUltChoice = true;
      checkPendingUltModal();
    }
  },
  onClientPickSkill(playerId: string, kind: 'buff' | 'ult', choice: string) {
    if (!localPeer.isHost) return;
    const target = state.players.find((p) => p.id === playerId);
    if (!target) return;
    if (kind === 'buff') {
      target.pendingBuffChoices = [];
      applyPlayerBuff(state, target, choice as BuffId);
      audio.playQueue(state.soundQueue);
      state.soundQueue.length = 0;
    } else {
      target.pendingUltChoice = false;
      target.ult = target.maxUlt;
      state.soundQueue.push('pickup_kopi');
    }
  },
  onDisconnect(reason: string) {
    setStickMode(false);
    releaseScreenWakeLock();
    state.shakeTimer = 0;
    state.shakeIntensity = 0;
    shopOpen = false;
    buffModalOpen = false;
    ultModalOpen = false;
    pauseOpen = false;
    resultShown = false;
    buffOverlay.classList.add('hidden');
    ultOverlay.classList.add('hidden');
    openLobby();
    if (lobbyStatusEl) {
      lobbyStatusEl.textContent = reason;
      lobbyStatusEl.style.color = '#f87171';
    }
  },
});

function renderLobbyRoster(
  roomCode: string,
  players: LobbyPlayerInfo[],
  localId: string,
  isHost: boolean
): void {
  const fighters = players.filter((p) => p.role !== 'monitor');
  const me = players.find((p) => p.id === localId);
  if (me && me.role !== 'monitor') {
    if (me.paletteIndex !== selectedPalette) syncSelectedSkin(me.paletteIndex);
    if (me.heroId && me.heroId !== selectedHeroId) {
      selectHero(me.heroId, false);
    }
  }

  const takenByOthers = new Set(
    fighters.filter((p) => p.id !== localId).map((p) => p.paletteIndex)
  );
  document.querySelectorAll<HTMLButtonElement>('#lobby-skin-picker .skin-swatch').forEach((btn) => {
    const idx = Number(btn.dataset.skin);
    const taken = takenByOthers.has(idx);
    btn.disabled = taken;
    btn.classList.toggle('taken', taken);
  });

  // Unique Hero Lock in Mabar Lobby: mark heroes picked by other players as DIPAKAI
  const takenHeroMap = new Map<HeroId, string>();
  for (const fp of fighters) {
    if (fp.id !== localId && fp.heroId) {
      takenHeroMap.set(fp.heroId, fp.name);
    }
  }
  document.querySelectorAll<HTMLButtonElement>('#lobby-hero-picker .hero-card').forEach((btn) => {
    const hId = btn.dataset.hero as HeroId;
    if (!hId) return;
    const ownerName = takenHeroMap.get(hId);
    const isTaken = !!ownerName;
    btn.disabled = isTaken;
    btn.classList.toggle('taken', isTaken);
    const badgeEl = btn.querySelector('.hero-card-badge');
    if (badgeEl) {
      badgeEl.textContent = isTaken ? `DIPAKAI (${ownerName.slice(0, 7)})` : getHeroDef(hId).archetype;
    }
  });

  if (roomCode && players.length > 0) {
    hostCodeWrap.classList.remove('hidden');
    lobbyRoomCodeEl.textContent = roomCode;
    qrModalCodeVal.textContent = roomCode;
    qrModalTitle.textContent = `ROOM ${roomCode}`;

    const inviteUrl = buildInviteUrl(roomCode, selectedHostRole === 'monitor' ? 'stick' : 'coop');
    if (qrCodeCanvas) {
      void renderQrCodeToCanvas(qrCodeCanvas, inviteUrl, { width: 96 });
    }
    if (qrModalCanvas) {
      void renderQrCodeToCanvas(qrModalCanvas, inviteUrl, { width: 240 });
    }

    const isMonitorHost =
      localPeer.connected && isHost ? localPeer.localRole === 'monitor' : selectedHostRole === 'monitor';
    btnStartMabar.classList.toggle('hidden', !isHost);
    btnStartMabar.disabled = isMonitorHost && fighters.length === 0;
    btnStartMabar.textContent =
      isMonitorHost && fighters.length === 0
        ? 'MENUNGGU STICK HP GABUNG...'
        : 'MULAI MABAR SURVIVAL ➔';

    if (btHostReadyBar) {
      const showBtHostBar = selectedConnMode === 'bluetooth' && localPeer.connected && isHost;
      btHostReadyBar.classList.toggle('hidden', !showBtHostBar);
      if (showBtHostBar && btHostReadyTitle) {
        const devLabel = localPeer.hostDeviceName || getCurrentDeviceName();
        btHostReadyTitle.textContent = `🟢 ROOM AKTIF: 📱 ${devLabel} (${fighters.length}/5 Pemain) — Teman tinggal klik JOIN di daftar perangkat!`;
      }
      if (btnBtStartMabar) {
        btnBtStartMabar.disabled = isMonitorHost && fighters.length === 0;
        btnBtStartMabar.textContent =
          isMonitorHost && fighters.length === 0
            ? 'MENUNGGU STICK HP GABUNG...'
            : 'MULAI MABAR SURVIVAL ➔';
      }
    }

    if (labelHostModeEl) {
      labelHostModeEl.textContent = isMonitorHost
        ? '👑 HOST MONITOR (LAYAR UTAMA)'
        : '👑 HOST CO-OP (LAYAR DEWE)';
    }
  } else {
    hostCodeWrap.classList.add('hidden');
    btnStartMabar.classList.add('hidden');
    btHostReadyBar?.classList.add('hidden');
  }

  lobbyPlayerCountEl.textContent = `${fighters.length}/5`;
  if (players.length === 0) {
    lobbyRosterEl.innerHTML = '<div class="roster-empty">Belum ada room aktif.</div>';
    return;
  }

  lobbyRosterEl.innerHTML = players
    .map((p) => {
      const isMon = p.role === 'monitor';
      const isStk = p.role === 'stick';
      const dotColor = isMon
        ? '#38bdf8'
        : PLAYER_PALETTES[p.paletteIndex % PLAYER_PALETTES.length].accent;
      const you = p.id === localId ? ' (KAMU)' : '';
      const hDef = getHeroDef(p.heroId);
      const devBadge = p.deviceName ? ` (📱 ${escapeHtmlSafe(p.deviceName)})` : '';
      const tag = isMon ? ' [MONITOR]' : isStk ? ' [STICK]' : ' [LAYAR]';
      return `<div class="roster-chip"><span class="roster-dot" style="background:${dotColor}"></span>${hDef.avatar} ${escapeHtmlSafe(p.name)}${devBadge}${tag}${you}</div>`;
    })
    .join('');
}

let selectedConnMode: 'wifi' | 'bluetooth' = 'wifi';

function refreshLobbyGuideText(style: 'normal' | 'coop' | 'monitor'): void {
  if (selectedConnMode === 'bluetooth') {
    hotspotGuideTitle.textContent = '🔵 Mabar Bluetooth Instant (Ala Two Guys & Zombies • 0 Kode Room):';
    hotspotGuideStep1.innerHTML =
      '1. Untuk offline 0 kuota: hubungkan HP lewat <b>Bluetooth Tethering (PAN)</b> atau <b>Hotspot HP</b> (buka alamat IP lokal Host di browser).';
    hotspotGuideStep2.innerHTML =
      '2. 1 orang klik <b>🔵 BUAT ROOM BLUETOOTH</b> — perangkat otomatis muncul di radar tanpa kode room!';
    hotspotGuideStep3.innerHTML =
      '3. Teman tinggal klik tombol hijau <b>JOIN ➔</b> di daftar perangkat (atau pakai jalur <b>P2P Online</b> jika main jarak jauh)!';
    return;
  }
  if (style === 'monitor') {
    hotspotGuideTitle.textContent = '📺 Cara Mabar Monitor + Bebas Stick / Layar Dewe (0 Kuota):';
    hotspotGuideStep1.innerHTML =
      '1. Konekno TV/Laptop &amp; kabeh HP nang <b>Wi-Fi / Hotspot HP seng podo</b>.';
    hotspotGuideStep2.innerHTML =
      '2. Layar Monitor (Laptop/Tablet/TV) pencet <b>BUAT ROOM MONITOR</b>.';
    hotspotGuideStep3.innerHTML =
      '3. Konco bebas milih gabung dadi <b>🎮 Stick Gamepad</b> utawa <b>📱 Layar Dewe</b> (iso dicampur sak room!).';
  } else {
    hotspotGuideTitle.textContent = '📱 Cara Mabar Bebas Campur (Layar Dewe &amp; Stick Gamepad):';
    hotspotGuideStep1.innerHTML =
      '1. Kabeh HP/Laptop konek nang <b>Wi-Fi / Hotspot / Bluetooth seng podo</b>.';
    hotspotGuideStep2.innerHTML =
      '2. Host klik <b>BUAT ROOM CO-OP</b>, konco liyane bebas milih <b>📱 Layar Dewe</b> utawa <b>🎮 Stick Gamepad</b>!';
    hotspotGuideStep3.innerHTML =
      '3. Bisa gonta-ganti peran <b>Layar Dewe ⇄ Stick</b> kapan wae lewat Lobi utawa menu Pause!';
  }
}

async function refreshBluetoothLanHint(): Promise<void> {
  if (!btLanHintEl) return;
  const padConnected =
    typeof navigator !== 'undefined' &&
    typeof navigator.getGamepads === 'function' &&
    Array.from(navigator.getGamepads()).some((g) => g && g.connected);
  const padSuffix = padConnected ? ' • 🎮 Gamepad Bluetooth Terdeteksi' : '';
  try {
    const res = await fetch('/api/lan-info');
    if (res.ok) {
      const data = (await res.json()) as { wifiIps?: string[]; bluetoothIps?: string[]; port?: number | string };
      if (data.bluetoothIps && data.bluetoothIps.length > 0) {
        btLanHintEl.textContent = `🔵 PAN Aktif: http://${data.bluetoothIps[0]}:${data.port || 3000}${padSuffix}`;
        return;
      }
    }
  } catch {
    // GitHub Pages or pure offline client
  }
  btLanHintEl.textContent =
    typeof RTCPeerConnection !== 'undefined'
      ? `✅ Bluetooth Direct P2P & Gamepad Siap${padSuffix}`
      : `⚠️ Gunakan Browser Chrome/Edge untuk P2P${padSuffix}`;
}

function detectFriendlyDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Perangkat Lokal';
  const ua = navigator.userAgent || '';
  if (/Android/i.test(ua)) return 'Android HP';
  if (/iPhone|iPad|iOS/i.test(ua)) return 'iPhone / iPad';
  if (/Windows/i.test(ua)) return 'Windows PC';
  if (/Mac/i.test(ua)) return 'MacBook / Mac';
  if (/Linux/i.test(ua)) return 'Linux PC';
  return 'Perangkat Mabar';
}

function escapeHtmlSafe(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getCurrentDeviceName(): string {
  const val = (inputBtDeviceName?.value ?? deviceName).trim().slice(0, 22);
  if (val) return val;
  return detectFriendlyDeviceLabel();
}

inputBtDeviceName?.addEventListener('input', () => {
  deviceName = inputBtDeviceName.value.slice(0, 22);
  try {
    localStorage.setItem(DEVICE_NAME_STORAGE_KEY, deviceName);
  } catch {}
});

function loadRecentBtDevices(): string[] {
  try {
    const raw = localStorage.getItem(BT_RECENT_DEVICES_KEY);
    const arr = raw ? (JSON.parse(raw) as unknown[]) : [];
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 5) : [];
  } catch {
    return [];
  }
}

function saveRecentBtDevice(name: string): void {
  const cleaned = name.trim().slice(0, 22);
  if (!cleaned) return;
  const list = [cleaned, ...loadRecentBtDevices().filter((d) => d.toLowerCase() !== cleaned.toLowerCase())].slice(0, 5);
  try {
    localStorage.setItem(BT_RECENT_DEVICES_KEY, JSON.stringify(list));
  } catch {}
  renderRecentBtDevices();
}

async function joinBluetoothByDevice(targetName: string): Promise<void> {
  const cleaned = targetName.trim().slice(0, 22);
  if (!cleaned) {
    if (btRadarStatusEl) btRadarStatusEl.textContent = '⚠️ Ketik dulu Nama Perangkat Host atau pilih dari Radar!';
    return;
  }
  audio.unlock();
  triggerAutoFullscreenIfEnabled();
  saveRecentBtDevice(cleaned);
  if (btRadarDotEl) btRadarDotEl.classList.add('scanning');
  if (btRadarStatusEl) btRadarStatusEl.textContent = `Menghubungkan ke perangkat "${cleaned}"...`;
  const res = await localPeer.joinByDeviceName(
    cleaned,
    selectedJoinRole,
    playerName,
    selectedPalette,
    selectedHeroId,
    getCurrentDeviceName()
  );
  if (btRadarDotEl) btRadarDotEl.classList.remove('scanning');
  if (btRadarStatusEl) btRadarStatusEl.textContent = res.message;
  if (lobbyStatusEl) {
    lobbyStatusEl.textContent = res.message;
    lobbyStatusEl.style.color = res.ok ? '#38bdf8' : '#f87171';
  }
}

function renderRecentBtDevices(): void {
  if (!btRecentDevicesEl) return;
  const recent = loadRecentBtDevices();
  btRecentDevicesEl.innerHTML = '';
  if (recent.length === 0) return;
  for (const name of recent) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'bt-recent-chip';
    chip.textContent = `🕒 ${name}`;
    chip.title = `Klik untuk langsung gabung ke ${name}`;
    chip.addEventListener('click', () => {
      if (inputBtTargetDevice) inputBtTargetDevice.value = name;
      void joinBluetoothByDevice(name);
    });
    btRecentDevicesEl.appendChild(chip);
  }
}

const discoveredBtDevices: DiscoveredBtDevice[] = [];
let btRadarInterval: number | null = null;
let btRadarScanning = false;

function stopBtRadarAutoRefresh(): void {
  if (btRadarInterval !== null) {
    window.clearInterval(btRadarInterval);
    btRadarInterval = null;
  }
  localPeer.stopLocalRoomSubscription();
}

function startBtRadarAutoRefresh(): void {
  stopBtRadarAutoRefresh();
  localPeer.subscribeLocalRoomUpdates((rooms) => {
    if (!lobbyOpen || selectedConnMode !== 'bluetooth') return;
    renderDiscoveredRooms(rooms);
  });
  btRadarInterval = window.setInterval(() => {
    if (!lobbyOpen || selectedConnMode !== 'bluetooth' || localPeer.connected) {
      if (!lobbyOpen || selectedConnMode !== 'bluetooth') stopBtRadarAutoRefresh();
      return;
    }
    void runBluetoothRadarScan();
  }, 4500);
}

function renderBluetoothDeviceList(): void {
  if (!btDeviceListEl) return;
  const pads = localPeer.getConnectedBluetoothGamepads();
  const merged = [...pads, ...discoveredBtDevices];
  btDeviceListEl.innerHTML = '';
  if (merged.length === 0) return;

  for (const dev of merged) {
    const chip = document.createElement('div');
    chip.className = 'bt-device-chip';

    const left = document.createElement('span');
    left.innerHTML = `${dev.kind === 'gamepad' ? '🎮' : '🔵'} <b>${escapeHtmlSafe(dev.name)}</b>`;

    const right = document.createElement('div');
    right.style.display = 'flex';
    right.style.gap = '6px';
    right.style.alignItems = 'center';

    const badge = document.createElement('span');
    badge.className = 'bt-device-badge';
    badge.textContent = dev.kind === 'gamepad' ? 'GAMEPAD AKTIF' : dev.connected ? 'TERHUBUNG' : 'TERDETEKSI';
    right.appendChild(badge);

    if (dev.kind === 'ble') {
      const useBtn = document.createElement('button');
      useBtn.type = 'button';
      useBtn.className = 'ghost-btn mini-btn';
      useBtn.textContent = 'PILIH';
      useBtn.addEventListener('click', () => {
        if (inputBtTargetDevice) inputBtTargetDevice.value = dev.name;
      });
      right.appendChild(useBtn);
    }

    chip.appendChild(left);
    chip.appendChild(right);
    btDeviceListEl.appendChild(chip);
  }
}

function renderDiscoveredRooms(rooms: DiscoveredRoom[]): void {
  if (btRoomListEl) {
    if (rooms.length === 0) {
      btRoomListEl.innerHTML =
        '<div class="bt-discovery-empty">Menunggu Host menekan <b>🔵 BUAT ROOM BLUETOOTH</b>... Begitu aktif, nama perangkat langsung muncul dan tinggal klik <b>JOIN ➔</b>!</div>';
    } else {
      btRoomListEl.innerHTML = '';
      for (const rm of rooms) {
        const card = document.createElement('div');
        card.className = 'bt-room-card';

        const meta = document.createElement('div');
        meta.className = 'bt-room-meta';
        const icon = rm.connType === 'bluetooth' ? '🔵' : '📶';
        const primaryTitle = rm.deviceName || rm.hostName || 'Perangkat Mabar';
        const title = document.createElement('strong');
        title.textContent = `${icon} 📱 ${primaryTitle}`;
        const sub = document.createElement('small');
        const viaLabel = rm.peerId ? 'Bluetooth P2P' : 'LAN / PAN';
        sub.textContent = `Host: ${rm.hostName} • ${rm.playerCount}/${rm.maxPlayers} Pemain • ${viaLabel}`;
        meta.appendChild(title);
        meta.appendChild(sub);

        const joinBtn = document.createElement('button');
        joinBtn.type = 'button';
        joinBtn.className = 'secondary-btn mini-btn bt-join-now-btn';
        joinBtn.textContent = 'JOIN ➔';
        joinBtn.addEventListener('click', () => {
          audio.unlock();
          triggerAutoFullscreenIfEnabled();
          if (rm.deviceName) saveRecentBtDevice(rm.deviceName);
          if (inputRoomCode && rm.code) inputRoomCode.value = rm.code;
          localPeer.joinDiscoveredRoom(
            rm,
            selectedJoinRole,
            playerName,
            selectedPalette,
            selectedHeroId,
            getCurrentDeviceName()
          );
        });

        card.appendChild(meta);
        card.appendChild(joinBtn);
        btRoomListEl.appendChild(card);
      }
    }
  }

  const padCount = localPeer.getConnectedBluetoothGamepads().length;
  if (btRadarStatusEl) {
    btRadarStatusEl.textContent =
      rooms.length > 0
        ? `✅ Ditemukan ${rooms.length} Perangkat Aktif — Tinggal klik JOIN ➔!`
        : `Radar otomatis mencari Room Bluetooth (${padCount + discoveredBtDevices.length} perangkat terdeteksi)...`;
  }
}

async function runBluetoothRadarScan(): Promise<void> {
  if (btRadarScanning) return;
  btRadarScanning = true;
  if (btRadarDotEl) btRadarDotEl.classList.add('scanning');
  if (btRadarStatusEl) btRadarStatusEl.textContent = 'Memindai perangkat & Room Bluetooth...';

  try {
    const rooms = await localPeer.discoverBluetoothRooms(loadRecentBtDevices());
    renderRecentBtDevices();
    renderBluetoothDeviceList();
    renderDiscoveredRooms(rooms);
  } finally {
    btRadarScanning = false;
    if (btRadarDotEl) btRadarDotEl.classList.remove('scanning');
  }
}

function syncJoinRoleButtons(): void {
  btnRoleCoop?.classList.toggle('active', selectedJoinRole === 'coop');
  btnRoleStick?.classList.toggle('active', selectedJoinRole === 'stick');
  btRoleCoopBtn?.classList.toggle('active', selectedJoinRole === 'coop');
  btRoleStickBtn?.classList.toggle('active', selectedJoinRole === 'stick');
}

function setConnectionMode(mode: 'wifi' | 'bluetooth'): void {
  selectedConnMode = mode;
  connModeWifiBtn?.classList.toggle('active', mode === 'wifi');
  connModeBtBtn?.classList.toggle('active', mode === 'bluetooth');
  btP2pPanel?.classList.toggle('hidden', mode !== 'bluetooth');
  wifiLobbyActionsRow?.classList.toggle('hidden', mode === 'bluetooth');
  syncJoinRoleButtons();
  refreshLobbyGuideText(selectedHostRole);
  if (mode === 'bluetooth') {
    void refreshBluetoothLanHint();
    void runBluetoothRadarScan();
    startBtRadarAutoRefresh();
  } else {
    stopBtRadarAutoRefresh();
    btHostReadyBar?.classList.add('hidden');
  }
}

function setLocalPlayStyle(style: 'normal' | 'coop' | 'monitor'): void {
  selectedHostRole = style === 'monitor' ? 'monitor' : 'coop';
  const isNormal = style === 'normal' || style === 'coop';
  localStyleNormalBtn.classList.toggle('active', isNormal);
  localStyleMonitorBtn.classList.toggle('active', style === 'monitor');

  refreshLobbyGuideText(style);

  if (style === 'monitor') {
    labelHostModeEl.textContent = '👑 HOST MONITOR (LAYAR UTAMA)';
    btnCreateRoom.textContent = 'BUAT ROOM MONITOR ➔';
  } else {
    labelHostModeEl.textContent = '👑 HOST CO-OP (LAYAR DEWE)';
    btnCreateRoom.textContent = 'BUAT ROOM CO-OP ➔';
  }
}

connModeWifiBtn?.addEventListener('click', () => {
  audio.unlock();
  setConnectionMode('wifi');
});

connModeBtBtn?.addEventListener('click', () => {
  audio.unlock();
  setConnectionMode('bluetooth');
});

btnBtCreateRoom?.addEventListener('click', () => {
  audio.unlock();
  triggerAutoFullscreenIfEnabled();
  localPeer.gameMode = 'survival';
  localPeer.createRoom(
    selectedHostRole,
    playerName,
    selectedPalette,
    selectedHeroId,
    'bluetooth',
    getCurrentDeviceName()
  );
  const myDev = getCurrentDeviceName();
  if (btRadarStatusEl) {
    btRadarStatusEl.textContent = `📡 Room Bluetooth "${myDev}" aktif! Teman tinggal klik JOIN ➔ di radar.`;
  }
  window.setTimeout(() => {
    void runBluetoothRadarScan();
  }, 450);
});

btnBtStartMabar?.addEventListener('click', () => {
  audio.unlock();
  triggerAutoFullscreenIfEnabled();
  localPeer.sendStartGame();
});

btnBtCloseRoom?.addEventListener('click', () => {
  audio.unlock();
  localPeer.disconnect();
  renderLobbyRoster('', [], 'p1', false);
  void runBluetoothRadarScan();
});

btRoleCoopBtn?.addEventListener('click', () => {
  selectedJoinRole = 'coop';
  syncJoinRoleButtons();
  if (localPeer.connected && !localPeer.isHost) {
    localPeer.sendSetRole('coop');
    setStickMode(false);
  }
});

btRoleStickBtn?.addEventListener('click', () => {
  selectedJoinRole = 'stick';
  syncJoinRoleButtons();
  if (localPeer.connected && !localPeer.isHost) {
    localPeer.sendSetRole('stick');
  }
});

btnBtJoinDevice?.addEventListener('click', () => {
  void joinBluetoothByDevice(inputBtTargetDevice?.value || '');
});

inputBtTargetDevice?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    void joinBluetoothByDevice(inputBtTargetDevice.value);
  }
});

btnBtScanAll?.addEventListener('click', () => {
  audio.unlock();
  void refreshBluetoothLanHint();
  void runBluetoothRadarScan();
});

btnBtScanOs?.addEventListener('click', async () => {
  audio.unlock();
  if (btRadarDotEl) btRadarDotEl.classList.add('scanning');
  if (btRadarStatusEl) btRadarStatusEl.textContent = 'Membuka pemindai perangkat Bluetooth OS...';
  const res = await localPeer.scanWebBluetoothDevice();
  if (btRadarDotEl) btRadarDotEl.classList.remove('scanning');
  if (res.device) {
    if (!discoveredBtDevices.some((d) => d.id === res.device!.id)) {
      discoveredBtDevices.push(res.device);
    }
    renderBluetoothDeviceList();
    if (btRadarStatusEl) {
      btRadarStatusEl.textContent = `✅ Perangkat ditemukan: ${res.device.name}`;
    }
  } else if (res.error && btRadarStatusEl) {
    btRadarStatusEl.textContent = res.error;
  }
});

btnBtCreateOffer?.addEventListener('click', async () => {
  audio.unlock();
  triggerAutoFullscreenIfEnabled();
  localPeer.gameMode = 'survival';
  try {
    if (btHostOfferOut) btHostOfferOut.value = 'Membuat kode Offer Bluetooth...';
    const token = await localPeer.createBluetoothHostOffer(
      selectedHostRole,
      playerName,
      selectedPalette,
      selectedHeroId,
      getCurrentDeviceName()
    );
    if (btHostOfferOut) btHostOfferOut.value = token;
    if (btHostAnswerIn) btHostAnswerIn.value = '';
  } catch (err) {
    if (lobbyStatusEl) {
      lobbyStatusEl.textContent = (err as Error).message || 'Gagal membuat Offer Bluetooth.';
      lobbyStatusEl.style.color = '#f87171';
    }
  }
});

btnBtCopyOffer?.addEventListener('click', () => {
  if (!btHostOfferOut?.value) return;
  navigator.clipboard?.writeText(btHostOfferOut.value).catch(() => {});
  btHostOfferOut.select();
  if (btnBtCopyOffer) {
    btnBtCopyOffer.textContent = '✅ TERSALIN!';
    window.setTimeout(() => {
      if (btnBtCopyOffer) btnBtCopyOffer.textContent = '📋 SALIN OFFER KE KONCO';
    }, 1500);
  }
});

btnBtCompleteAnswer?.addEventListener('click', async () => {
  audio.unlock();
  if (!btHostAnswerIn?.value.trim()) return;
  try {
    await localPeer.completeBluetoothAnswer(btHostAnswerIn.value.trim());
    btHostAnswerIn.value = '';
  } catch (err) {
    if (lobbyStatusEl) {
      lobbyStatusEl.textContent = (err as Error).message || 'Gagal menyambung Answer Bluetooth.';
      lobbyStatusEl.style.color = '#f87171';
    }
  }
});

btnBtAcceptOffer?.addEventListener('click', async () => {
  audio.unlock();
  triggerAutoFullscreenIfEnabled();
  if (!btClientOfferIn?.value.trim()) return;
  try {
    if (btClientAnswerOut) btClientAnswerOut.value = 'Membuat kode Balasan Bluetooth...';
    const answer = await localPeer.acceptBluetoothOffer(
      btClientOfferIn.value.trim(),
      selectedJoinRole,
      playerName,
      selectedPalette,
      selectedHeroId,
      getCurrentDeviceName()
    );
    if (btClientAnswerOut) btClientAnswerOut.value = answer;
  } catch (err) {
    if (lobbyStatusEl) {
      lobbyStatusEl.textContent = (err as Error).message || 'Kode Offer tidak valid.';
      lobbyStatusEl.style.color = '#f87171';
    }
  }
});

btnBtCopyAnswer?.addEventListener('click', () => {
  if (!btClientAnswerOut?.value) return;
  navigator.clipboard?.writeText(btClientAnswerOut.value).catch(() => {});
  btClientAnswerOut.select();
  if (btnBtCopyAnswer) {
    btnBtCopyAnswer.textContent = '✅ TERSALIN!';
    window.setTimeout(() => {
      if (btnBtCopyAnswer) btnBtCopyAnswer.textContent = '📋 SALIN BALASAN KE HOST';
    }, 1500);
  }
});

localStyleNormalBtn?.addEventListener('click', () => {
  audio.unlock();
  setLocalPlayStyle('normal');
});

localStyleMonitorBtn?.addEventListener('click', () => {
  audio.unlock();
  setLocalPlayStyle('monitor');
});

btnRoleCoop?.addEventListener('click', () => {
  selectedJoinRole = 'coop';
  syncJoinRoleButtons();
  if (localPeer.connected && !localPeer.isHost) {
    localPeer.sendSetRole('coop');
    setStickMode(false);
  }
});

btnRoleStick?.addEventListener('click', () => {
  selectedJoinRole = 'stick';
  syncJoinRoleButtons();
  if (localPeer.connected && !localPeer.isHost) {
    localPeer.sendSetRole('stick');
  }
});

btnCreateRoom?.addEventListener('click', () => {
  audio.unlock();
  triggerAutoFullscreenIfEnabled();
  localPeer.gameMode = 'survival';
  localPeer.createRoom(
    selectedHostRole,
    playerName,
    selectedPalette,
    selectedHeroId,
    selectedConnMode,
    getCurrentDeviceName()
  );
});

btnJoinRoom?.addEventListener('click', () => {
  audio.unlock();
  triggerAutoFullscreenIfEnabled();
  localPeer.joinRoom(
    inputRoomCode.value,
    selectedJoinRole,
    playerName,
    selectedPalette,
    selectedHeroId,
    getCurrentDeviceName()
  );
});

inputRoomCode?.addEventListener('input', () => {
  inputRoomCode.value = inputRoomCode.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4);
});

inputRoomCode?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    audio.unlock();
    triggerAutoFullscreenIfEnabled();
    localPeer.joinRoom(inputRoomCode.value, selectedJoinRole, playerName, selectedPalette, selectedHeroId);
  }
});

function selectHero(heroId: HeroId, broadcastToPeer = true): void {
  if (
    broadcastToPeer &&
    localPeer.connected &&
    localPeer.lobbyPlayers.some(
      (fp) => fp.id !== localPeer.localPlayerId && fp.role !== 'monitor' && fp.heroId === heroId
    )
  ) {
    if (lobbyStatusEl) {
      lobbyStatusEl.textContent = 'Hero ini sudah dipakai temanmu di room! Pilih hero lain.';
      lobbyStatusEl.style.color = '#f87171';
    }
    return;
  }

  selectedHeroId = heroId;
  localStorage.setItem(HERO_STORAGE_KEY, heroId);

  document.querySelectorAll('#play-hero-picker .hero-card, #lobby-hero-picker .hero-card, #settings-hero-picker .hero-card').forEach((card) => {
    card.classList.toggle('active', card.getAttribute('data-hero') === heroId);
  });
  sandboxSkillsBar?.querySelectorAll<HTMLButtonElement>('.sandbox-skill-btn[data-sandbox-hero]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.sandboxHero === heroId);
  });

  const hDef = getHeroDef(heroId);
  syncSelectedSkin(hDef.paletteIndex);
  const playHeroBadge = document.getElementById('play-hero-active-badge');
  if (playHeroBadge) {
    playHeroBadge.textContent = `${hDef.name} • ${hDef.archetype}`;
    playHeroBadge.style.color = hDef.accentColor;
  }

  const passiveHtml = `🌟 <strong>Pasif — ${hDef.passiveName}:</strong> ${hDef.passiveDesc}`;
  const playPassiveEl = document.getElementById('play-hero-passive');
  const lobbyPassiveEl = document.getElementById('lobby-hero-passive');
  if (playPassiveEl) playPassiveEl.innerHTML = passiveHtml;
  if (lobbyPassiveEl) lobbyPassiveEl.innerHTML = passiveHtml;

  if (selectedHeroArchetypeEl) selectedHeroArchetypeEl.textContent = hDef.archetype;
  if (heroSpecWeaponEl) heroSpecWeaponEl.textContent = hDef.weaponName;
  if (heroSpecProjEl) heroSpecProjEl.textContent = hDef.projName;
  if (heroSpecUltEl) heroSpecUltEl.textContent = hDef.ultName;
  const heroSpecSlashEl = document.getElementById('hero-spec-slash');
  const heroSpecSarungEl = document.getElementById('hero-spec-sarung');
  if (heroSpecSlashEl) heroSpecSlashEl.textContent = hDef.slashStyleName;
  if (heroSpecSarungEl) heroSpecSarungEl.textContent = hDef.sarungSilhouetteName;

  const p = getLocalPlayer();
  if (p) {
    p.heroId = heroId;
    p.slashStyle = hDef.slashStyle;
    p.sarungStyle = hDef.sarungStyle;
    p.ultType = hDef.ultType;
    p.maxHp = hDef.maxHp;
    p.hp = Math.min(p.hp, p.maxHp);
    p.dmgMult = hDef.dmgMult;
    p.cdMult = hDef.cdMult;
  }

  if (broadcastToPeer && localPeer.connected) {
    localPeer.sendPickHero(heroId);
  }
  updateSandboxElemButtons();
}

document.querySelectorAll<HTMLButtonElement>('#play-hero-picker .hero-card, #lobby-hero-picker .hero-card, #settings-hero-picker .hero-card').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.unlock();
    const hero = btn.dataset.hero as HeroId;
    if (hero) selectHero(hero);
  });
});

btnStartMabar?.addEventListener('click', () => {
  if (!localPeer.isHost) return;
  triggerAutoFullscreenIfEnabled();
  localPeer.sendStartGame();
});

btnCopyLink?.addEventListener('click', () => {
  if (!localPeer.roomCode) return;
  const url = buildInviteUrl(localPeer.roomCode, selectedHostRole === 'monitor' ? 'stick' : 'coop');
  navigator.clipboard?.writeText(url).catch(() => {});
  if (lobbyStatusEl) {
    lobbyStatusEl.textContent = `Link disalin: ${url}`;
    lobbyStatusEl.style.color = '#4ade80';
  }
});

btnEnlargeQr?.addEventListener('click', () => {
  audio.unlock();
  qrModalOverlay.classList.remove('hidden');
});

btnCloseQrModal?.addEventListener('click', () => {
  qrModalOverlay.classList.add('hidden');
});

qrModalOverlay?.addEventListener('click', (e) => {
  if (e.target === qrModalOverlay) {
    qrModalOverlay.classList.add('hidden');
  }
});

btnStickExit?.addEventListener('click', () => {
  audio.unlock();
  openPauseMenu();
});

function refreshMenuProgress(): void {
  const prog = loadStoryProgress();
  ([1, 2, 3] as const).forEach((num) => {
    const btn = document.getElementById(`btn-stage-${num}`) as HTMLButtonElement | null;
    const statusEl = document.getElementById(`status-stage-${num}`) as HTMLSpanElement | null;
    if (!btn || !statusEl) return;
    const unlocked = num <= prog.unlockedStage;
    const cleared = prog.clearedStages.includes(num);

    btn.disabled = !unlocked;
    statusEl.classList.toggle('cleared', cleared);
    statusEl.classList.toggle('locked', !unlocked);
    statusEl.textContent = cleared ? 'SELESAI ✓' : unlocked ? 'TERBUKA' : 'TERKUNCI';
  });

  const bestWave = loadBestWave();
  if (menuBestWaveEl) {
    menuBestWaveEl.textContent = bestWave > 0 ? `REKOR: W${bestWave}/100` : 'SOLO WARKOP';
  }
}

function refreshShopUI(): void {
  const surv = state.survival;
  const player = getLocalPlayer();
  if (!surv || !player) return;

  shopCoinsEl.textContent = `${player.coins} Receh`;
  shopTicketsEl.textContent = `${player.reviveTickets}`;
  btnSkipIntermission.classList.toggle('hidden', surv.phase !== 'intermission');

  const bottomBtn = document.getElementById('shop-bar-bottom') as HTMLButtonElement | null;
  const hasBottom = surv.barricades.some((b) => b.id === 'bottom');
  if (bottomBtn && !hasBottom) {
    bottomBtn.disabled = true;
    const descEl = document.getElementById('shop-bar-bottom-desc');
    const costEl = document.getElementById('shop-bar-bottom-cost');
    if (descEl) descEl.textContent = 'Jalur Selatan Terbuka di Wave 31+';
    if (costEl) costEl.textContent = 'WAVE 31';
  }

  for (const bar of surv.barricades) {
    const info = getBarricadeActionInfo(bar);
    const btn = document.getElementById(`shop-bar-${bar.id}`) as HTMLButtonElement | null;
    const descEl = document.getElementById(`shop-bar-${bar.id}-desc`);
    const costEl = document.getElementById(`shop-bar-${bar.id}-cost`);
    if (btn) btn.disabled = info.disabled;
    if (descEl) descEl.textContent = `HP ${Math.ceil(bar.hp)}/${bar.maxHp} • ${info.actionLabel}`;
    if (costEl) costEl.textContent = info.disabled ? 'MAX' : `${info.cost} Receh`;
  }

  const towerBtn = document.getElementById('shop-tower-pos') as HTMLButtonElement | null;
  const towerDesc = document.getElementById('shop-tower-pos-desc');
  const towerCost = document.getElementById('shop-tower-pos-cost');
  const curTowerLv = surv.core.towerLevel || 0;
  if (curTowerLv >= 4) {
    if (towerBtn) towerBtn.disabled = true;
    if (towerDesc) towerDesc.textContent = `TOWER MAKSIMAL (Lv.4 ${TOWER_TIER_NAME[4]})`;
    if (towerCost) towerCost.textContent = 'MAX ✓';
  } else {
    const nextLv = (curTowerLv + 1) as 1 | 2 | 3 | 4;
    const cost = TOWER_UPGRADE_COST[nextLv];
    if (towerBtn) towerBtn.disabled = false;
    if (towerDesc) {
      towerDesc.textContent =
        curTowerLv === 0
          ? `Beli Senjata Lv.1 (${TOWER_TIER_NAME[1]})`
          : `Upgrade Lv.${curTowerLv} ➔ Lv.${nextLv} (${TOWER_TIER_NAME[nextLv]})`;
    }
    if (towerCost) towerCost.textContent = `${cost} Receh`;
  }

  const coreHpBtn = document.getElementById('shop-upgrade-core') as HTMLButtonElement | null;
  const coreHpDesc = document.getElementById('shop-upgrade-core-desc');
  const coreHpCost = document.getElementById('shop-upgrade-core-cost');
  const upCost = getCoreUpgradeCost(surv.core.maxHp);
  if (coreHpBtn) coreHpBtn.disabled = false;
  if (coreHpDesc) {
    coreHpDesc.textContent = `HP Sekarang: ${Math.ceil(surv.core.hp)}/${surv.core.maxHp} • Tambah +200 Max HP`;
  }
  if (coreHpCost) coreHpCost.textContent = `${upCost} Receh`;

  // Power Upgrades (Basic Attack, Pecut, Ulti Lv.0 -> Lv.5)
  const powerConfigs = [
    {
      id: 'basic',
      lv: player.basicUpgradeLv || 0,
      costs: BASIC_UPGRADE_COST,
      maxText: '⚔️ Basic Attack Lv.5/5 MAKSIMAL (+70% Dmg & +20px Reach)',
      stepText: (lv: number) => `Lv.${lv}/5 ➔ Lv.${lv + 1} • +14% Dmg & +4px Jangkauan`,
    },
    {
      id: 'pecut',
      lv: player.pecutUpgradeLv || 0,
      costs: PECUT_UPGRADE_COST,
      maxText: '🪢 Serangan Pecut Lv.5/5 MAKSIMAL (+90% Dmg & Reload -25%)',
      stepText: (lv: number) => `Lv.${lv}/5 ➔ Lv.${lv + 1} • +18% Dmg & Reload -5%`,
    },
    {
      id: 'ulti',
      lv: player.ultUpgradeLv || 0,
      costs: ULTI_UPGRADE_COST,
      maxText: '⚡ Kekuatan Ulti Lv.5/5 MAKSIMAL (+100% Dmg & +40% Cas Ulti)',
      stepText: (lv: number) => `Lv.${lv}/5 ➔ Lv.${lv + 1} • +20% Dmg Ulti & +8% Cas`,
    },
  ];
  for (const pcfg of powerConfigs) {
    const pBtn = document.getElementById(`shop-${pcfg.id}-btn`) as HTMLButtonElement | null;
    const pDesc = document.getElementById(`shop-${pcfg.id}-desc`);
    const pCost = document.getElementById(`shop-${pcfg.id}-cost`);
    if (pcfg.lv >= 5) {
      if (pBtn) pBtn.disabled = true;
      if (pDesc) pDesc.textContent = pcfg.maxText;
      if (pCost) pCost.textContent = 'MAX ✓';
    } else {
      const nextCost = pcfg.costs[pcfg.lv] ?? 100;
      if (pBtn) pBtn.disabled = false;
      if (pDesc) pDesc.textContent = pcfg.stepText(pcfg.lv);
      if (pCost) pCost.textContent = `${nextCost} Receh`;
    }
  }

  const shieldBtn = document.getElementById('shop-shield-core') as HTMLButtonElement | null;
  const shieldDesc = document.getElementById('shop-shield-core-desc');
  const shieldCost = document.getElementById('shop-shield-core-cost');
  const shieldActive = surv.core.shieldActive && surv.core.shieldHp > 0;
  if (shieldBtn) shieldBtn.disabled = shieldActive;
  if (shieldDesc) {
    shieldDesc.textContent = shieldActive
      ? `Tameng Aktif (${Math.ceil(surv.core.shieldHp)}/${surv.core.shieldMaxHp}) • Sengat Zombie`
      : 'Perisai pelindung Pos Ronda (1 Wave) + Sengat Zombie';
  }
  if (shieldCost) shieldCost.textContent = shieldActive ? 'AKTIF ✓' : '120 Receh';

  const esTehBtn = document.querySelector<HTMLButtonElement>('.shop-item-btn[data-item="es_teh_jumbo"]');
  if (esTehBtn) {
    const esTehPill = esTehBtn.querySelector<HTMLElement>('.price-pill');
    if (player.knockedDown) {
      esTehBtn.disabled = true;
      if (esTehPill) esTehPill.textContent = 'TUMBANG';
    } else if (player.hp >= player.maxHp && surv.core.hp >= surv.core.maxHp) {
      esTehBtn.disabled = true;
      if (esTehPill) esTehPill.textContent = 'PENUH ✓';
    } else {
      esTehBtn.disabled = false;
      if (esTehPill) esTehPill.textContent = '95 Receh';
    }
  }

  const kopiBtn = document.querySelector<HTMLButtonElement>('.shop-item-btn[data-item="kopi_pekat"]');
  if (kopiBtn) {
    const kopiPill = kopiBtn.querySelector<HTMLElement>('.price-pill');
    if (player.ult >= player.maxUlt) {
      kopiBtn.disabled = true;
      if (kopiPill) kopiPill.textContent = 'PENUH ✓';
    } else {
      kopiBtn.disabled = false;
      if (kopiPill) kopiPill.textContent = '140 Receh';
    }
  }

  const curUlt = player.ultType ?? 'gasing';
  const ultDef = ULT_DEFS[curUlt];
  const iconEl = document.getElementById('shop-ult-active-icon');
  const titleEl = document.getElementById('shop-ult-active-title');
  const descEl = document.getElementById('shop-ult-active-desc');
  if (iconEl && ultDef) iconEl.textContent = ultDef.icon;
  if (titleEl && ultDef) titleEl.textContent = ultDef.title;
  if (descEl && ultDef) descEl.textContent = ultDef.desc;

  // Refresh Elemental Upgrade Buttons (Locked strictly to chosen Hero's signature element)
  const heroDef = getHeroDef(player.heroId);
  const heroElem = heroDef.defaultElement;
  const elemConfigs = [
    { id: 'petir', name: 'Petir Halilintar', perk: 'Sengatan listrik & stun lumpuh' },
    { id: 'api', name: 'Api Kobaran', perk: 'Lidah api & luka bakar membara' },
    { id: 'badai', name: 'Badai Topan', perk: 'Jangkauan tebasan amba & puyuh angin' },
    { id: 'suci', name: 'Cahaya Suci', perk: 'Karomah suci, sedot darah & ulti' },
    { id: 'es', name: 'Es Gletser', perk: 'Kristal es tajam & beku stun musuh' },
    { id: 'daun', name: 'Daun Rimba', perk: 'Daun silet & angkat musuh ke udara' },
  ];

  for (const cfg of elemConfigs) {
    const btn = document.getElementById(`shop-elem-${cfg.id}`) as HTMLButtonElement | null;
    const desc = document.getElementById(`shop-elem-${cfg.id}-desc`);
    const cost = document.getElementById(`shop-elem-${cfg.id}-cost`);
    if (!btn) continue;

    const isHeroElement = !heroElem || heroElem === 'none' || cfg.id === heroElem;
    btn.classList.toggle('hidden', !isHeroElement);
    if (!isHeroElement) {
      btn.disabled = true;
      continue;
    }

    const isEquipped = player.slashElement === cfg.id;
    const curLv = Math.max(
      isEquipped ? (player.slashElementLevel || 1) : 0,
      player.unlockedElements?.[cfg.id as SlashElement] || 0
    );
    if (curLv >= 3) {
      btn.disabled = true;
      if (desc) desc.textContent = `${cfg.name} (Lv.3 MAKSIMAL) • ${cfg.perk}`;
      if (cost) cost.textContent = 'MAX ✓';
    } else {
      btn.disabled = false;
      const nextLv = curLv + 1;
      const c = nextLv === 1 ? 75 : nextLv === 2 ? 150 : 225;
      if (desc) {
        desc.textContent =
          curLv === 0
            ? `Aktifkan ${cfg.name} Lv.1 (${heroDef.name}) • ${cfg.perk}`
            : `Upgrade ${cfg.name} Lv.${curLv} ➔ Lv.${nextLv} • ${cfg.perk}`;
      }
      if (cost) cost.textContent = `${c} Receh`;
    }
  }
}

function checkPendingUltModal(): void {
  if (state.mode !== 'survival' || state.status !== 'playing' || menuOpen || lobbyOpen) {
    if (ultModalOpen) {
      ultModalOpen = false;
      ultOverlay.classList.add('hidden');
    }
    return;
  }

  const player = getLocalPlayer();
  if (!player || !player.pendingUltChoice) {
    if (ultModalOpen) {
      ultModalOpen = false;
      ultOverlay.classList.add('hidden');
    }
    return;
  }

  if (shopOpen) {
    shopOpen = false;
    shopOverlay.classList.add('hidden');
  }

  if (buffModalOpen) {
    buffModalOpen = false;
    buffOverlay.classList.add('hidden');
  }

  if (ultModalOpen) return;
  ultModalOpen = true;

  const ultCards = ultOverlay.querySelectorAll<HTMLButtonElement>('.ult-card-btn');
  for (const card of ultCards) {
    const uType = card.dataset.ult as UltType;
    card.classList.toggle('active-current', player.ultType === uType);
  }

  ultOverlay.classList.remove('hidden');
}

function pickUltChoice(ultType: UltType): void {
  const now = Date.now();
  if (now - lastSkillPickTime < 300) return;
  lastSkillPickTime = now;

  if (localPeer.connected && !localPeer.isHost) {
    localPeer.sendPickSkill('ult', ultType);
  } else {
    const player = getLocalPlayer();
    if (player) {
      player.ultType = ultType;
      player.ult = player.maxUlt;
      player.pendingUltChoice = false;
      const def = ULT_DEFS[ultType];
      state.soundQueue.push('pickup_kopi');
      state.floatingTexts.push({
        x: player.x,
        y: player.y - player.z - 58,
        vy: -50,
        text: `JURUS: ${def.title.toUpperCase()}! ${def.icon}`,
        color: '#facc15',
        scale: 1.25,
        life: 1.5,
        maxLife: 1.5,
      });
    }
  }

  ultModalOpen = false;
  ultOverlay.classList.add('hidden');
  haptic.ultimate();

  setTimeout(() => {
    checkPendingBuffModal();
  }, 220);
}

function checkPendingBuffModal(): void {
  if (
    state.mode !== 'survival' ||
    state.status !== 'playing' ||
    menuOpen ||
    lobbyOpen ||
    (localPeer.connected && localPeer.localRole === 'monitor')
  ) {
    if (buffModalOpen) {
      buffModalOpen = false;
      buffOverlay.classList.add('hidden');
    }
    return;
  }

  const player = localPeer.connected
    ? state.players.find((p) => p.id === localPeer.localPlayerId)
    : getLocalPlayer();
  if (ultModalOpen || player?.pendingUltChoice) {
    if (buffModalOpen) {
      buffModalOpen = false;
      buffOverlay.classList.add('hidden');
    }
    return;
  }

  const choices = player?.pendingBuffChoices ?? [];
  if (!player || choices.length === 0) {
    if (buffModalOpen) {
      buffModalOpen = false;
      lastBuffSig = '';
      buffOverlay.classList.add('hidden');
    }
    return;
  }

  if (shopOpen) {
    shopOpen = false;
    shopOverlay.classList.add('hidden');
  }

  const sig = choices.join(',');
  if (buffModalOpen && sig === lastBuffSig) return;

  lastBuffSig = sig;
  buffModalOpen = true;
  buffChoicesGrid.innerHTML = '';

  for (const buffId of choices) {
    const def = BUFF_DEFS[buffId];
    if (!def) continue;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'buff-choice-btn';
    btn.innerHTML = `
      <span class="buff-icon">${def.icon}</span>
      <strong>${def.title}</strong>
      <small>${def.desc}</small>
      <span class="buff-pick-tag">PILIH BUFF INI</span>
    `;
    btn.addEventListener('click', () => {
      audio.unlock();
      pickBuffChoice(buffId);
    });
    buffChoicesGrid.appendChild(btn);
  }

  buffOverlay.classList.remove('hidden');
}

function pickBuffChoice(buffId: BuffId): void {
  const now = Date.now();
  if (now - lastSkillPickTime < 300) return;
  lastSkillPickTime = now;

  const player = getLocalPlayer();
  if (player) {
    player.pendingBuffChoices = [];
  }

  if (localPeer.connected && !localPeer.isHost) {
    localPeer.sendPickSkill('buff', buffId);
  } else {
    if (player) {
      applyPlayerBuff(state, player, buffId);
      audio.playQueue(state.soundQueue);
      state.soundQueue.length = 0;
    }
  }

  buffModalOpen = false;
  lastBuffSig = '';
  buffOverlay.classList.add('hidden');
  haptic.tap();
}

function toggleWarung(): void {
  if (
    state.mode !== 'survival' ||
    menuOpen ||
    lobbyOpen ||
    buffModalOpen ||
    ultModalOpen ||
    state.status !== 'playing'
  ) {
    return;
  }
  const player = getLocalPlayer();
  if (!player) return;

  if (shopOpen) {
    shopOpen = false;
    shopTxPending = false;
    if (shopTxTimer !== null) {
      window.clearTimeout(shopTxTimer);
      shopTxTimer = null;
    }
    shopOverlay.classList.add('hidden');
    return;
  }

  const canOpen =
    localPeer.localRole === 'stick'
      ? lastStickCanShop || canOpenWarung(state, player)
      : canOpenWarung(state, player);

  if (!canOpen) {
    if (localPeer.localRole === 'stick') {
      showStickToast('🏪 Dekati Pos Warkop atau tunggu Jeda Wave!', true);
      haptic.damage();
    } else {
      state.floatingTexts.push({
        x: player.x,
        y: player.y - player.z - 54,
        vy: -40,
        text: 'DEKATI POS WARKOP / TUNGGU JEDA!',
        color: '#fde047',
        scale: 0.92,
        life: 1.1,
        maxLife: 1.1,
      });
    }
    return;
  }

  shopOpen = true;
  shopFeedbackEl.textContent = '';
  refreshShopUI();
  shopOverlay.classList.remove('hidden');
}

function showMenuView(view: 'home' | 'play' | 'settings' | 'story' | 'credits' | 'changelog' | 'heroes'): void {
  const isHome = view === 'home';
  menuOverlay.classList.toggle('in-subview', !isHome);
  if (menuTitleHero) menuTitleHero.classList.toggle('hidden', !isHome);
  if (menuSideDock) menuSideDock.classList.toggle('hidden', !isHome);
  if (menuFooterCredit) menuFooterCredit.classList.toggle('hidden', !isHome);

  menuHomeView.classList.toggle('hidden', view !== 'home');
  menuPlayView.classList.toggle('hidden', view !== 'play');
  menuSettingsView.classList.toggle('hidden', view !== 'settings');
  menuStoryView.classList.toggle('hidden', view !== 'story');
  menuCreditsView.classList.toggle('hidden', view !== 'credits');
  menuChangelogView.classList.toggle('hidden', view !== 'changelog');
  menuHeroesView?.classList.toggle('hidden', view !== 'heroes');
}

let currentDexHeroId: HeroId = 'bima';
let heroesReturnView: 'home' | 'play' = 'home';
const dexHeroCanvas = document.getElementById('dex-hero-canvas') as HTMLCanvasElement | null;
const dexHeroCtx = dexHeroCanvas ? dexHeroCanvas.getContext('2d') : null;
let dexPreviewPlayer: PlayerState | null = null;

function renderHeroDexPreview(timeSec: number): void {
  if (!dexHeroCtx || !dexHeroCanvas || !dexPreviewPlayer) return;
  const w = dexHeroCanvas.width;
  const h = dexHeroCanvas.height;
  dexHeroCtx.clearRect(0, 0, w, h);

  // Subtle glowing arcade pedestal ring
  const hDef = getHeroDef(dexPreviewPlayer.heroId);
  dexHeroCtx.save();
  dexHeroCtx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  dexHeroCtx.beginPath();
  dexHeroCtx.ellipse(w * 0.5, h * 0.82, 36, 12, 0, 0, Math.PI * 2);
  dexHeroCtx.fill();
  dexHeroCtx.strokeStyle = hDef.accentColor;
  dexHeroCtx.globalAlpha = 0.55;
  dexHeroCtx.lineWidth = 2;
  dexHeroCtx.beginPath();
  dexHeroCtx.ellipse(w * 0.5, h * 0.82, 34, 11, 0, 0, Math.PI * 2);
  dexHeroCtx.stroke();
  dexHeroCtx.restore();

  // Animate breathing + periodic weapon swing showcase
  dexPreviewPlayer.animTime = timeSec * 4.2;
  const cycle = timeSec % 2.4;
  dexPreviewPlayer.meleeTimer = cycle < 0.24 ? 0.24 - cycle : 0;

  dexHeroCtx.save();
  dexHeroCtx.translate(w * 0.5, h * 0.8);
  dexHeroCtx.scale(1.42, 1.42);
  dexPreviewPlayer.x = 0;
  dexPreviewPlayer.y = 0;
  dexPreviewPlayer.z = 0;
  drawPlayer(dexHeroCtx, dexPreviewPlayer, timeSec, false, false);
  dexHeroCtx.restore();
}

function renderHeroEncyclopedia(heroId: HeroId): void {
  currentDexHeroId = heroId;
  const h = getHeroDef(heroId);
  dexPreviewPlayer = createPlayer('dex', 0, 0, h.paletteIndex, h.name, heroId);
  dexPreviewPlayer.slashElement = h.defaultElement;
  dexPreviewPlayer.slashElementLevel = 1;
  dexPreviewPlayer.dirX = 1;
  dexPreviewPlayer.dirY = 0;
  renderHeroDexPreview(performance.now() / 1000);
  const uDef = ULT_DEFS[h.ultType];
  const elemBadges: Record<SlashElement, string> = {
    none: '⚪ STANDAR',
    petir: '⚡ ELEMEN PETIR',
    api: '🔥 ELEMEN API',
    badai: '🌀 ELEMEN BADAI',
    suci: '✨ ELEMEN SUCI',
    es: '❄️ ELEMEN ES',
    daun: '🍃 ELEMEN DAUN',
  };

  document.querySelectorAll<HTMLButtonElement>('#hero-dex-tabs .hero-dex-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.dexHero === heroId);
  });

  const setText = (id: string, val: string) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  const setWidth = (id: string, pct: number) => {
    const el = document.getElementById(id) as HTMLElement | null;
    if (el) el.style.width = `${Math.max(12, Math.min(100, Math.round(pct)))}%`;
  };

  setText('dex-hero-avatar', h.avatar);
  setText('dex-hero-name', h.name);
  setText('dex-hero-archetype', h.archetype.toUpperCase());
  setText('dex-hero-elem', elemBadges[h.defaultElement] || '⚪ STANDAR');
  setText('dex-hero-alias', h.alias);
  setText('dex-hero-tagline', `"${h.tagline}"`);

  setWidth('dex-stat-hp', (h.maxHp / 145) * 100);
  setText('dex-stat-hp-val', `${h.maxHp}`);
  setWidth('dex-stat-spd', (h.moveSpeed / 255) * 100);
  setText('dex-stat-spd-val', `${h.moveSpeed}`);
  setWidth('dex-stat-dmg', (h.dmgMult / 1.4) * 100);
  setText('dex-stat-dmg-val', `${h.dmgMult.toFixed(2)}x`);
  setWidth('dex-stat-kb', (h.knockbackMult / 1.55) * 100);
  setText('dex-stat-kb-val', `${h.knockbackMult.toFixed(2)}x`);

  setText('dex-weapon-name', h.weaponName);
  setText('dex-weapon-desc', h.weaponDesc);
  setText('dex-sarung-style', `Sarung: ${h.sarungSilhouetteName}`);
  setText('dex-proj-name', h.projName);
  setText('dex-proj-desc', h.projDesc);
  setText('dex-slash-style', `Slash: ${h.slashStyleName}`);

  setText('dex-ult-icon', uDef?.icon || '🔥');
  setText('dex-ult-name', h.ultName);
  setText('dex-ult-desc', h.ultDesc);
  setText('dex-ult-impact', h.ultImpactDesc);
  setText('dex-passive-name', `Pasif — ${h.passiveName}:`);
  setText('dex-passive-desc', h.passiveDesc);

  const zMatch = getHeroZombieMatchups(heroId);
  const strongEl = document.getElementById('dex-strong-zombies');
  const weakEl = document.getElementById('dex-weak-zombies');
  if (strongEl) {
    strongEl.innerHTML = zMatch.strongVsZombies
      .map(
        (z) =>
          `<div class="dex-matchup-item"><strong>${z.zombieName}</strong><small>${z.weakReason}</small></div>`
      )
      .join('');
  }
  if (weakEl) {
    weakEl.innerHTML = zMatch.weakVsZombies
      .map(
        (z) =>
          `<div class="dex-matchup-item"><strong>${z.zombieName}</strong><small>${z.strongReason}</small></div>`
      )
      .join('');
  }

  const equipBtn = document.getElementById('btn-equip-dex-hero') as HTMLButtonElement | null;
  if (equipBtn) {
    const isEquipped = selectedHeroId === heroId;
    equipBtn.textContent = isEquipped ? '✓ SEDANG DIPAKAI' : `✅ PAKAI ${h.name.toUpperCase()}`;
  }
}

document.querySelectorAll<HTMLButtonElement>('#hero-dex-tabs .hero-dex-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.unlock();
    const id = btn.dataset.dexHero as HeroId;
    if (id) renderHeroEncyclopedia(id);
  });
});

document.getElementById('btn-open-heroes')?.addEventListener('click', () => {
  audio.unlock();
  heroesReturnView = 'home';
  renderHeroEncyclopedia(selectedHeroId);
  showMenuView('heroes');
});

document.getElementById('btn-play-hero-info')?.addEventListener('click', () => {
  audio.unlock();
  heroesReturnView = 'play';
  renderHeroEncyclopedia(selectedHeroId);
  showMenuView('heroes');
});

document.getElementById('btn-back-home-heroes')?.addEventListener('click', () => {
  audio.unlock();
  showMenuView(heroesReturnView);
});

document.getElementById('btn-equip-dex-hero')?.addEventListener('click', () => {
  audio.unlock();
  haptic.tap();
  selectHero(currentDexHeroId);
  renderHeroEncyclopedia(currentDexHeroId);
});

let gfxQuality: 'low' | 'med' | 'high' =
  (localStorage.getItem(GFX_STORAGE_KEY) as 'low' | 'med' | 'high') || 'med';
let hapticEnabled = localStorage.getItem(HAPTIC_STORAGE_KEY) !== '0';

function refreshSettingsUI(): void {
  if (inputSettingsName) inputSettingsName.value = playerName;
  const sfxMuted = btnSfx ? btnSfx.classList.contains('muted') : audio.isSfxMuted();
  setSfxBtn.textContent = sfxMuted ? 'MATI' : 'NYALA';
  setSfxBtn.classList.toggle('active', !sfxMuted);
  const bgmOff = btnBgm ? btnBgm.classList.contains('muted') : !audio.isBgmEnabled();
  setBgmBtn.textContent = bgmOff ? 'MATI' : 'NYALA';
  setBgmBtn.classList.toggle('active', !bgmOff);
  setHapticBtn.textContent = hapticEnabled ? 'NYALA' : 'MATI';
  setHapticBtn.classList.toggle('active', hapticEnabled);
  if (setAutoFsBtn) {
    const autofs = isAutoFullscreenEnabled();
    setAutoFsBtn.textContent = autofs ? 'AKTIF (LEGA)' : 'NONAKTIF';
    setAutoFsBtn.classList.toggle('active', autofs);
  }
  document.querySelectorAll<HTMLButtonElement>('#set-gfx-group .seg-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.gfx === gfxQuality);
  });
}

document.getElementById('btn-open-play')?.addEventListener('click', () => {
  audio.unlock();
  refreshMenuProgress();
  showMenuView('play');
});

document.getElementById('btn-open-mabar-home')?.addEventListener('click', () => {
  audio.unlock();
  openLobby();
});

document.getElementById('btn-open-lobby')?.addEventListener('click', () => {
  audio.unlock();
  openLobby();
});

document.getElementById('btn-home-sandbox')?.addEventListener('click', () => {
  audio.unlock();
  startSandbox();
});

document.getElementById('btn-open-settings')?.addEventListener('click', () => {
  audio.unlock();
  refreshSettingsUI();
  showMenuView('settings');
});

document.getElementById('btn-back-home-play')?.addEventListener('click', () => {
  audio.unlock();
  showMenuView('home');
});

document.getElementById('btn-back-home-settings')?.addEventListener('click', () => {
  audio.unlock();
  showMenuView('home');
});

document.querySelectorAll<HTMLButtonElement>('#settings-skin-picker .skin-swatch, #lobby-skin-picker .skin-swatch').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.unlock();
    syncSelectedSkin(Number(btn.dataset.skin));
  });
});

setSfxBtn.addEventListener('click', () => {
  audio.unlock();
  const muted = audio.toggleSfx();
  btnSfx?.classList.toggle('muted', muted);
  refreshSettingsUI();
});

setBgmBtn.addEventListener('click', () => {
  const enabled = audio.toggleBgm();
  btnBgm?.classList.toggle('muted', !enabled);
  refreshSettingsUI();
});

setHapticBtn.addEventListener('click', () => {
  hapticEnabled = !hapticEnabled;
  haptic.setEnabled(hapticEnabled);
  try {
    localStorage.setItem(HAPTIC_STORAGE_KEY, hapticEnabled ? '1' : '0');
  } catch {}
  if (hapticEnabled) {
    haptic.tap();
  }
  refreshSettingsUI();
});

document.querySelectorAll<HTMLButtonElement>('#set-gfx-group .seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const q = (btn.dataset.gfx as 'low' | 'med' | 'high') || 'med';
    gfxQuality = q;
    try {
      localStorage.setItem(GFX_STORAGE_KEY, q);
    } catch {
      // Ignore
    }
    resizeCanvas();
    refreshSettingsUI();
  });
});

setAutoFsBtn?.addEventListener('click', () => {
  audio.unlock();
  const next = !isAutoFullscreenEnabled();
  setAutoFullscreenEnabled(next);
  refreshSettingsUI();
  if (next && !isFullscreen()) {
    void toggleFullscreen();
  }
});

btnFullscreenToggle?.addEventListener('click', () => {
  audio.unlock();
  void toggleFullscreen();
});

btnLobbyFullscreen?.addEventListener('click', () => {
  audio.unlock();
  void toggleFullscreen();
});

document.addEventListener('fullscreenchange', () => {
  const fs = isFullscreen();
  if (btnFullscreenToggle) {
    btnFullscreenToggle.textContent = fs ? '🗗' : '⛶';
    btnFullscreenToggle.title = fs ? 'Keluar Layar Penuh [Esc]' : 'Layar Penuh / Fullscreen [F11]';
  }
  if (btnLobbyFullscreen) {
    btnLobbyFullscreen.textContent = fs ? '🗗 KELUAR FULLSCREEN' : '⛶ FULLSCREEN';
  }
  setTimeout(resizeCanvas, 80);
});

function openPauseMenu(): void {
  if (menuOpen || lobbyOpen || resultShown || buffModalOpen || ultModalOpen) return;
  if (shopOpen) {
    shopOpen = false;
    shopOverlay.classList.add('hidden');
  }
  pauseOpen = true;
  pauseEyebrow.textContent = localPeer.connected ? 'JEDA MABAR LOCAL' : 'PERMAINAN DIJEDA';
  pauseSub.textContent = localPeer.connected
    ? 'Room tetap aktif di jaringan Wi-Fi. Tekan Lanjutkan untuk bermain!'
    : 'Simulasi dijeda sementara. Ambil napas dulu rek!';
  btnPauseRestart.classList.toggle('hidden', localPeer.connected && !localPeer.isHost);
  if (btnPauseSwitchRole) {
    const canSwitchRole = localPeer.connected && !localPeer.isHost;
    btnPauseSwitchRole.classList.toggle('hidden', !canSwitchRole);
    if (canSwitchRole) {
      btnPauseSwitchRole.textContent =
        localPeer.localRole === 'stick'
          ? '📱 PINDAH KE LAYAR DEWE (LIHAT ARENA)'
          : '🎮 PINDAH KE STICK GAMEPAD HP';
    }
  }
  pauseOverlay.classList.remove('hidden');
}

btnPauseSwitchRole?.addEventListener('click', () => {
  if (!localPeer.connected || localPeer.isHost) return;
  audio.unlock();
  const nextRole: 'coop' | 'stick' = localPeer.localRole === 'stick' ? 'coop' : 'stick';
  selectedJoinRole = nextRole;
  btnRoleCoop?.classList.toggle('active', nextRole === 'coop');
  btnRoleStick?.classList.toggle('active', nextRole === 'stick');
  localPeer.sendSetRole(nextRole);
  setStickMode(nextRole === 'stick');
  closePauseMenu();
  setTimeout(resizeCanvas, 60);
});

function closePauseMenu(): void {
  pauseOpen = false;
  pauseOverlay.classList.add('hidden');
}

btnPauseResume.addEventListener('click', () => {
  audio.unlock();
  closePauseMenu();
});

pauseOverlay?.addEventListener('click', (e) => {
  if (e.target === pauseOverlay) {
    audio.unlock();
    closePauseMenu();
  }
});

btnPauseRestart.addEventListener('click', () => {
  audio.unlock();
  closePauseMenu();
  if (state.mode === 'story') {
    startStoryStage(state.stageNumber);
  } else if (state.mode === 'survival') {
    if (localPeer.connected && localPeer.isHost) {
      localPeer.sendStartGame();
    } else {
      startSoloSurvival();
    }
  } else {
    startSandbox();
  }
});

btnPauseQuit.addEventListener('click', () => {
  audio.unlock();
  closePauseMenu();
  openMenu();
});

function openStoryCutscene(beat: StoryBeat): void {
  const lines = getStoryDialogue(state.stageNumber, beat, playerName);
  if (lines.length === 0) return;
  storyQueue = lines;
  storyIndex = 0;
  storyDialogueOpen = true;
  renderStoryLine();
  storyDialogueOverlay.classList.remove('hidden');
}

function renderStoryLine(): void {
  const line = storyQueue[storyIndex];
  if (!line) return;
  storyDialogueBox.classList.toggle('side-right', line.side === 'right');
  storyAvatar.textContent = line.avatar;
  storyAvatar.style.borderColor = line.accent;
  storySpeaker.textContent = line.speaker;
  storySpeaker.style.color = line.accent;
  storyRole.textContent = line.role;
  storyProgress.textContent = `${storyIndex + 1}/${storyQueue.length}`;
  storyText.textContent = line.text;
  if (line.mission) {
    storyMissionBanner.textContent = line.mission;
    storyMissionBanner.classList.remove('hidden');
  } else {
    storyMissionBanner.classList.add('hidden');
  }
  btnStoryNext.textContent =
    storyIndex + 1 >= storyQueue.length ? 'MULAI AKSI ➔' : 'LANJUT ➔';
}

function closeStoryCutscene(): void {
  storyDialogueOpen = false;
  storyDialogueOverlay.classList.add('hidden');
  if (state.mode === 'story' && state.status !== 'playing') {
    showResultIfNeeded();
  }
}

function advanceStoryCutscene(): void {
  if (!storyDialogueOpen) return;
  audio.unlock();
  if (storyIndex + 1 < storyQueue.length) {
    storyIndex++;
    renderStoryLine();
  } else {
    closeStoryCutscene();
  }
}

btnStoryNext.addEventListener('click', (e) => {
  e.stopPropagation();
  audio.unlock();
  advanceStoryCutscene();
});

btnStorySkip.addEventListener('click', (e) => {
  e.stopPropagation();
  audio.unlock();
  closeStoryCutscene();
});

storyDialogueBox?.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('button')) return;
  audio.unlock();
  advanceStoryCutscene();
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && qrModalOverlay && !qrModalOverlay.classList.contains('hidden')) {
    e.preventDefault();
    qrModalOverlay.classList.add('hidden');
    return;
  }
  if (storyDialogueOpen) {
    if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyJ' || e.code === 'KeyZ') {
      e.preventDefault();
      advanceStoryCutscene();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      closeStoryCutscene();
      return;
    }
  }
  if (e.key === 'Escape' && lobbyOpen) {
    e.preventDefault();
    openMenu();
    return;
  }
  if (e.key === 'Escape' && menuOpen) {
    if (!menuHomeView.classList.contains('hidden')) {
      return; // Already on home view
    }
    e.preventDefault();
    if (!menuStoryView.classList.contains('hidden')) {
      showMenuView('play');
    } else {
      showMenuView('home');
    }
    return;
  }
  if (e.key === 'Escape' && resultShown) {
    e.preventDefault();
    openMenu();
    return;
  }
  if (e.key === 'Escape' && !menuOpen && !lobbyOpen && !resultShown) {
    if (shopOpen) {
      shopOpen = false;
      shopOverlay.classList.add('hidden');
    } else if (!buffModalOpen && !ultModalOpen) {
      if (pauseOpen) closePauseMenu();
      else openPauseMenu();
    }
  }
  if (e.code === 'KeyQ' && !menuOpen && !lobbyOpen && !storyDialogueOpen) {
    const player = getLocalPlayer();
    if (player) {
      e.preventDefault();
      cycleSlashElement(player);
    }
  }
  if (e.code === 'KeyE' && !menuOpen && !lobbyOpen && !storyDialogueOpen && state.mode === 'sandbox') {
    const player = getLocalPlayer();
    if (player) {
      e.preventDefault();
      upgradeSlashElementLevel(player);
    }
  }

  if (state.mode === 'sandbox' && ['1', '2', '3', '4', '5', '6'].includes(e.key)) {
    const ults: UltType[] = ['gasing', 'petir', 'gempa', 'naga', 'mercon', 'selendang'];
    const idx = parseInt(e.key, 10) - 1;
    const chosen = ults[idx];
    const player = getLocalPlayer();
    if (player && chosen) {
      player.ultType = chosen;
      player.ult = player.maxUlt;
      haptic.tap();
      const def = ULT_DEFS[chosen];
      sandboxSkillsBar?.querySelectorAll('.sandbox-skill-btn[data-ult]').forEach((b) => {
        b.classList.toggle('active', (b as HTMLElement).dataset.ult === chosen);
      });
      state.soundQueue.push('pickup_kopi');
      state.floatingTexts.push({
        x: player.x,
        y: player.y - player.z - 58,
        vy: -50,
        text: `JURUS: ${def.title.toUpperCase()}! ${def.icon}`,
        color: '#facc15',
        scale: 1.2,
        life: 1.3,
        maxLife: 1.3,
      });
    }
  }
});

function cycleSlashElement(player: PlayerState): void {
  if (state.mode === 'survival') {
    const unlocked = Object.keys(player.unlockedElements || {}) as SlashElement[];
    if (unlocked.length === 0) {
      haptic.tap();
      audio.unlock();
      state.soundQueue.push('kibas');
      state.floatingTexts.push({
        x: player.x,
        y: player.y - player.z - 48,
        vy: -40,
        text: 'Beli Upgrade Elemen ing Warung Warkop!',
        color: '#f87171',
        scale: 1.15,
        life: 1.3,
        maxLife: 1.3,
      });
      return;
    }
    const survivalCycle: SlashElement[] = ['none', ...unlocked];
    const curIdx = survivalCycle.indexOf(player.slashElement || 'none');
    const nextIdx = (curIdx + 1) % survivalCycle.length;
    const chosen = survivalCycle[nextIdx];
    player.slashElement = chosen;
    player.slashElementLevel = chosen === 'none' ? 1 : (player.unlockedElements?.[chosen] || 1);
  } else if (state.mode === 'sandbox') {
    const elements: SlashElement[] = ['none', 'petir', 'api', 'badai', 'suci', 'es', 'daun'];
    const curIdx = elements.indexOf(player.slashElement || 'none');
    const nextIdx = (curIdx + 1) % elements.length;
    player.slashElement = elements[nextIdx];
    player.slashElementLevel = player.slashElement === 'none' ? 1 : Math.min(3, Math.max(1, player.slashElementLevel || 1));
  } else {
    haptic.tap();
    const msg = 'Upgrade & Ganti Elemen bebas hanya di Pelatihan Dojo!';
    if (localPeer.localRole === 'stick') {
      showStickToast(msg, true);
    } else {
      state.floatingTexts.push({
        x: player.x,
        y: player.y - player.z - 48,
        vy: -40,
        text: msg,
        color: '#f87171',
        scale: 1.05,
        life: 1.2,
        maxLife: 1.2,
      });
    }
    return;
  }
  haptic.tap();
  audio.unlock();
  state.soundQueue.push('pickup_kopi');

  const names: Record<SlashElement, string> = {
    none: 'SARUNG STANDAR',
    petir: `PETIR HALILINTAR LV.${player.slashElementLevel}`,
    api: `API KOBARAN LV.${player.slashElementLevel}`,
    badai: `BADAI TOPAN LV.${player.slashElementLevel}`,
    suci: `CAHAYA SUCI LV.${player.slashElementLevel}`,
    es: `ES GLETSER LV.${player.slashElementLevel}`,
    daun: `DAUN RIMBA LV.${player.slashElementLevel}`,
  };
  const colors: Record<SlashElement, string> = {
    none: '#94a3b8',
    petir: '#38bdf8',
    api: '#f97316',
    badai: '#34d399',
    suci: '#facc15',
    es: '#67e8f9',
    daun: '#4ade80',
  };

  state.floatingTexts.push({
    x: player.x,
    y: player.y - player.z - 48,
    vy: -45,
    text: `ELEMEN: ${names[player.slashElement]}!`,
    color: colors[player.slashElement],
    scale: 1.15,
    life: 1.2,
    maxLife: 1.2,
  });

  updateSandboxElemButtons();
}

function upgradeSlashElementLevel(player: PlayerState): void {
  if (state.mode !== 'sandbox') {
    const msg =
      state.mode === 'survival'
        ? 'Upgrade Level Elemen ing Warung Warkop!'
        : 'Upgrade Bebas hanya di Pelatihan Dojo!';
    state.floatingTexts.push({
      x: player.x,
      y: player.y - player.z - 48,
      vy: -40,
      text: msg,
      color: '#fbbf24',
      scale: 1.05,
      life: 1.2,
      maxLife: 1.2,
    });
    return;
  }
  if (!player.slashElement || player.slashElement === 'none') {
    player.slashElement = 'petir';
    player.slashElementLevel = 1;
  } else {
    player.slashElementLevel = ((player.slashElementLevel || 1) % 3) + 1;
  }
  haptic.tap();
  audio.unlock();
  state.soundQueue.push('pickup_kopi');

  const names: Record<SlashElement, string> = {
    none: 'SARUNG STANDAR',
    petir: `PETIR HALILINTAR LV.${player.slashElementLevel}`,
    api: `API KOBARAN LV.${player.slashElementLevel}`,
    badai: `BADAI TOPAN LV.${player.slashElementLevel}`,
    suci: `CAHAYA SUCI LV.${player.slashElementLevel}`,
    es: `ES GLETSER LV.${player.slashElementLevel}`,
    daun: `DAUN RIMBA LV.${player.slashElementLevel}`,
  };
  const colors: Record<SlashElement, string> = {
    none: '#94a3b8',
    petir: '#38bdf8',
    api: '#f97316',
    badai: '#34d399',
    suci: '#facc15',
    es: '#67e8f9',
    daun: '#4ade80',
  };

  state.floatingTexts.push({
    x: player.x,
    y: player.y - player.z - 48,
    vy: -45,
    text: `UPGRADE: ${names[player.slashElement]}!`,
    color: colors[player.slashElement],
    scale: 1.15,
    life: 1.2,
    maxLife: 1.2,
  });

  updateSandboxElemButtons();
}

function updateSandboxElemButtons(): void {
  const p = getLocalPlayer();
  if (!p) return;
  const curElem = p.slashElement || 'none';
  const curLv = p.slashElementLevel || 1;

  sandboxSkillsBar?.querySelectorAll<HTMLButtonElement>('.sandbox-skill-btn[data-elem]').forEach((b) => {
    b.classList.toggle('active', b.dataset.elem === curElem);
  });

  const lvlBtn = document.getElementById('btn-sandbox-elem-lvl');
  if (lvlBtn) {
    lvlBtn.textContent = `⬆️ LV.${curLv}`;
    lvlBtn.title = `Upgrade Level Elemen [E] (Sekarang Lv.${curLv})`;
  }

  sandboxSkillsBar?.querySelectorAll<HTMLButtonElement>('.sandbox-skill-btn[data-sandbox-hero]').forEach((b) => {
    b.classList.toggle('active', b.dataset.sandboxHero === p.heroId);
  });

  sandboxSkillsBar?.querySelectorAll<HTMLButtonElement>('.sandbox-skill-btn[data-ult]').forEach((b) => {
    b.classList.toggle('active', b.dataset.ult === p.ultType);
  });
}

const hudElementPill = document.getElementById('hud-element-pill');
hudElementPill?.addEventListener('click', (e) => {
  audio.unlock();
  const player = getLocalPlayer();
  if (player) {
    if (e.shiftKey) {
      upgradeSlashElementLevel(player);
    } else {
      cycleSlashElement(player);
    }
  }
});

function closeAllModals(): void {
  menuOverlay.classList.add('hidden');
  lobbyOverlay.classList.add('hidden');
  shopOverlay.classList.add('hidden');
  buffOverlay.classList.add('hidden');
  ultOverlay.classList.add('hidden');
  pauseOverlay.classList.add('hidden');
  storyDialogueOverlay.classList.add('hidden');
  resultOverlay.classList.add('hidden');
  qrModalOverlay?.classList.add('hidden');
  sandboxSkillsBar?.classList.add('hidden');
}

function openMenu(): void {
  setStickMode(false);
  audio.setBgmTrack('menu');
  releaseScreenWakeLock();
  localPeer.disconnect();
  state.shakeTimer = 0;
  state.shakeIntensity = 0;
  state.hitstopTimer = 0;
  menuOpen = true;
  lobbyOpen = false;
  stopBtRadarAutoRefresh();
  shopOpen = false;
  buffModalOpen = false;
  ultModalOpen = false;
  pauseOpen = false;
  storyDialogueOpen = false;
  resultShown = false;
  refreshMenuProgress();
  selectHero(selectedHeroId);
  showMenuView('home');
  closeAllModals();
  menuOverlay.classList.remove('hidden');
}

function openLobby(): void {
  audio.unlock();
  menuOpen = false;
  lobbyOpen = true;
  shopOpen = false;
  buffModalOpen = false;
  ultModalOpen = false;
  pauseOpen = false;
  resultShown = false;
  closeAllModals();
  lobbyOverlay.classList.remove('hidden');
  selectHero(selectedHeroId);
  setLocalPlayStyle(selectedHostRole);
  setConnectionMode(selectedConnMode);
  renderLobbyRoster(localPeer.roomCode, localPeer.lobbyPlayers, localPeer.localPlayerId, localPeer.isHost);
}

btnCloseLobby?.addEventListener('click', () => {
  openMenu();
});

lobbyOverlay?.addEventListener('click', (e) => {
  if (e.target === lobbyOverlay) {
    audio.unlock();
    openMenu();
  }
});

function startStoryStage(stage: 1 | 2 | 3): void {
  audio.unlock();
  audio.setBgmTrack('story');
  triggerAutoFullscreenIfEnabled();
  setStickMode(false);
  localPeer.disconnect();
  state = createStoryState(stage, selectedPalette, playerName, selectedHeroId);
  menuOpen = false;
  lobbyOpen = false;
  stopBtRadarAutoRefresh();
  shopOpen = false;
  buffModalOpen = false;
  ultModalOpen = false;
  pauseOpen = false;
  storyBossShown = false;
  storyOutroDone = false;
  resultShown = false;
  closeAllModals();
  openStoryCutscene('intro');
  void requestScreenWakeLock();
}

function startSoloSurvival(): void {
  audio.unlock();
  audio.setBgmTrack('mabar');
  triggerAutoFullscreenIfEnabled();
  setStickMode(false);
  localPeer.disconnect();
  state = createSurvivalState(selectedPalette, undefined, playerName, selectedHeroId);
  menuOpen = false;
  lobbyOpen = false;
  stopBtRadarAutoRefresh();
  shopOpen = false;
  buffModalOpen = false;
  ultModalOpen = false;
  pauseOpen = false;
  storyDialogueOpen = false;
  lastBuffSig = '';
  resultShown = false;
  closeAllModals();
  void requestScreenWakeLock();
}

function startSandbox(): void {
  audio.unlock();
  triggerAutoFullscreenIfEnabled();
  setStickMode(false);
  localPeer.disconnect();
  state = createSandboxState(selectedPalette, playerName, selectedHeroId);
  const p0 = state.players[0];
  if (p0) {
    p0.ult = p0.maxUlt;
  }
  menuOpen = false;
  lobbyOpen = false;
  stopBtRadarAutoRefresh();
  shopOpen = false;
  buffModalOpen = false;
  ultModalOpen = false;
  pauseOpen = false;
  storyDialogueOpen = false;
  resultShown = false;
  closeAllModals();
  sandboxSkillsBar?.classList.remove('hidden');
  updateSandboxElemButtons();
  void requestScreenWakeLock();
}

// Menu Buttons
document.getElementById('btn-open-story')!.addEventListener('click', () => {
  audio.unlock();
  refreshMenuProgress();
  showMenuView('story');
});

document.getElementById('btn-open-credits')!.addEventListener('click', () => {
  audio.unlock();
  showMenuView('credits');
});

document.getElementById('btn-open-changelog')!.addEventListener('click', () => {
  audio.unlock();
  showMenuView('changelog');
});

document.getElementById('btn-back-home-story')!.addEventListener('click', () => showMenuView('play'));
document.getElementById('btn-back-home-credits')!.addEventListener('click', () => showMenuView('home'));
document.getElementById('btn-back-home-changelog')!.addEventListener('click', () => showMenuView('home'));

document.querySelectorAll<HTMLButtonElement>('.stage-btn[data-stage]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const stageNum = Number(btn.dataset.stage) as 1 | 2 | 3;
    startStoryStage(stageNum);
  });
});

document.getElementById('btn-quick-survival')?.addEventListener('click', () => {
  audio.unlock();
  startSoloSurvival();
});

document.getElementById('btn-play-survival')!.addEventListener('click', () => startSoloSurvival());
document.getElementById('btn-play-sandbox')!.addEventListener('click', () => startSandbox());

document.getElementById('btn-unlock-all')!.addEventListener('click', () => {
  saveStageCleared(1);
  saveStageCleared(2);
  refreshMenuProgress();
});

// Shop & Ultimate Jurus Buttons
document.querySelectorAll<HTMLButtonElement>('.shop-item-btn[data-item], .shop-ult-btn[data-item]').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.unlock();
    const itemId = btn.dataset.item as ShopItemId;
    const player = getLocalPlayer();
    if (!player) return;

    if (localPeer.connected && !localPeer.isHost) {
      if (shopTxPending) return;
      shopTxPending = true;
      if (shopTxTimer !== null) window.clearTimeout(shopTxTimer);
      shopTxTimer = window.setTimeout(() => {
        shopTxPending = false;
        shopTxTimer = null;
      }, 1500);
      localPeer.sendBuyItem(itemId);
      shopFeedbackEl.textContent = 'Memproses transaksi ke Host...';
      shopFeedbackEl.style.color = '#38bdf8';
      return;
    }

    const res = buyShopItem(state, player, itemId);
    shopFeedbackEl.textContent = res.message;
    shopFeedbackEl.style.color = res.ok ? '#4ade80' : '#f87171';
    audio.playQueue(state.soundQueue);
    state.soundQueue.length = 0;
    refreshShopUI();
  });
});

btnSkipIntermission.addEventListener('click', () => {
  audio.unlock();
  if (localPeer.connected && !localPeer.isHost) {
    localPeer.sendSkipIntermission();
  } else {
    skipIntermission(state);
  }
  shopOpen = false;
  shopTxPending = false;
  shopOverlay.classList.add('hidden');
});

document.getElementById('btn-close-shop')!.addEventListener('click', () => {
  shopOpen = false;
  shopTxPending = false;
  shopOverlay.classList.add('hidden');
});

shopOverlay?.addEventListener('click', (e) => {
  if (e.target === shopOverlay) {
    audio.unlock();
    shopOpen = false;
    shopTxPending = false;
    shopOverlay.classList.add('hidden');
  }
});

// Result Buttons
btnNextStage.addEventListener('click', () => {
  if (state.stageNumber < 3) {
    startStoryStage((state.stageNumber + 1) as 1 | 2 | 3);
  } else {
    openMenu();
  }
});

btnRetryStage.addEventListener('click', () => {
  if (state.mode === 'story') {
    startStoryStage(state.stageNumber);
  } else if (state.mode === 'survival') {
    if (localPeer.connected && localPeer.isHost) {
      localPeer.sendStartGame();
    } else {
      startSoloSurvival();
    }
  } else {
    startSandbox();
  }
});

btnBackMenu.addEventListener('click', () => openMenu());

const touchHandle = bindTouchControls(
  input,
  () => {
    if (state.mode === 'survival') {
      toggleWarung();
    } else if (localPeer.localRole === 'stick') {
      showStickToast('🏪 Warung hanya aktif di mode Survival!', true);
      haptic.damage();
    } else {
      const player = getLocalPlayer();
      if (player) {
        state.floatingTexts.push({
          x: player.x,
          y: player.y - player.z - 54,
          vy: -40,
          text: 'WARUNG AKTIF DI MODE SURVIVAL!',
          color: '#fde047',
          scale: 0.92,
          life: 1.1,
          maxLife: 1.1,
        });
      }
    }
  },
  () => {
    void requestScreenWakeLock();
  },
  () => {
    const player = getLocalPlayer();
    if (player) {
      cycleSlashElement(player);
    }
  }
);

// Settings & Pause Touch Mode Sync
const setTouchGroup = document.getElementById('set-touch-group');
function syncTouchModeUI(mode: TouchDisplayMode) {
  if (setTouchGroup) {
    setTouchGroup.querySelectorAll<HTMLButtonElement>('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.touch === mode);
    });
  }
  if (pauseTouchStateText) {
    pauseTouchStateText.textContent =
      mode === 'auto' ? 'OTOMATIS' : mode === 'on' ? 'SELALU TAMPIL' : 'SEMBUNYIKAN';
  }
  if (btnTouch) {
    btnTouch.classList.toggle('muted', !touchHandle.isTouchActive());
  }
}

setTouchGroup?.querySelectorAll<HTMLButtonElement>('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.touch as TouchDisplayMode;
    if (mode) {
      touchHandle.setTouchMode(mode);
      syncTouchModeUI(mode);
    }
  });
});

btnPauseToggleTouch?.addEventListener('click', () => {
  const current = touchHandle.getTouchMode();
  const next: TouchDisplayMode = current === 'auto' ? 'on' : current === 'on' ? 'off' : 'auto';
  touchHandle.setTouchMode(next);
  syncTouchModeUI(next);
});

// 10-Wave Jurus Ultimate Picker Modal Buttons
ultOverlay.querySelectorAll<HTMLButtonElement>('.ult-card-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.unlock();
    const uType = btn.dataset.ult as UltType;
    if (uType) {
      pickUltChoice(uType);
    }
  });
});

// Camp Latihan (Sandbox) Jurus Tester Dock
if (sandboxSkillsBar) {
  sandboxSkillsBar.querySelectorAll<HTMLButtonElement>('.sandbox-skill-btn[data-ult]').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.unlock();
      haptic.tap();
      const uType = btn.dataset.ult as UltType;
      const player = getLocalPlayer();
      if (player && uType) {
        player.ultType = uType;
        player.ult = player.maxUlt;
        sandboxSkillsBar.querySelectorAll('.sandbox-skill-btn[data-ult]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const def = ULT_DEFS[uType];
        state.soundQueue.push('pickup_kopi');
        state.floatingTexts.push({
          x: player.x,
          y: player.y - player.z - 58,
          vy: -50,
          text: `JURUS: ${def.title.toUpperCase()}! ${def.icon}`,
          color: '#facc15',
          scale: 1.2,
          life: 1.3,
          maxLife: 1.3,
        });
      }
    });
  });

  document.getElementById('btn-sandbox-refill')?.addEventListener('click', () => {
    audio.unlock();
    haptic.ultimate();
    const player = getLocalPlayer();
    if (player) {
      player.ult = player.maxUlt;
      state.soundQueue.push('pickup_kopi');
      state.floatingTexts.push({
        x: player.x,
        y: player.y - player.z - 54,
        vy: -40,
        text: '🔥 BAR ULTIMATE 100%!',
        color: '#fde047',
        scale: 1.1,
        life: 1.1,
        maxLife: 1.1,
      });
    }
  });

  sandboxSkillsBar.querySelectorAll<HTMLButtonElement>('.sandbox-skill-btn[data-elem]').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.unlock();
      const elem = btn.dataset.elem as SlashElement;
      const player = getLocalPlayer();
      if (player && elem) {
        player.slashElement = elem;
        player.slashElementLevel = elem === 'none' ? 1 : Math.max(1, player.slashElementLevel || 1);
        haptic.tap();
        state.soundQueue.push('pickup_kopi');
        updateSandboxElemButtons();
      }
    });
  });

  document.getElementById('btn-sandbox-elem-lvl')?.addEventListener('click', () => {
    audio.unlock();
    const player = getLocalPlayer();
    if (player) {
      upgradeSlashElementLevel(player);
    }
  });

  sandboxSkillsBar.querySelectorAll<HTMLButtonElement>('.sandbox-skill-btn[data-sandbox-hero]').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.unlock();
      const hero = btn.dataset.sandboxHero as HeroId;
      if (hero) {
        selectHero(hero);
        updateSandboxElemButtons();
      }
    });
  });
}

syncSelectedSkin(selectedPalette);
selectHero(selectedHeroId);

btnWarungHud.addEventListener('click', () => {
  audio.unlock();
  toggleWarung();
});

btnMenu.addEventListener('click', () => {
  audio.unlock();
  openPauseMenu();
});

btnPalette?.addEventListener('click', () => {
  audio.unlock();
  syncSelectedSkin((selectedPalette + 1) % PLAYER_PALETTES.length);
  const pal = PLAYER_PALETTES[selectedPalette];
  const player = getLocalPlayer();
  if (player) {
    state.floatingTexts.push({
      x: player.x,
      y: player.y - player.z - 54,
      vy: -45,
      text: pal.name.toUpperCase(),
      color: '#fde047',
      scale: 0.92,
      life: 1.0,
      maxLife: 1.0,
    });
  }
});

btnTouch?.addEventListener('click', () => {
  audio.unlock();
  const active = touchHandle.toggleTouchOverlay();
  btnTouch?.classList.toggle('muted', !active);
  syncTouchModeUI(touchHandle.getTouchMode());
});

syncTouchModeUI(touchHandle.getTouchMode());

btnSfx?.addEventListener('click', () => {
  audio.unlock();
  const muted = audio.toggleSfx();
  btnSfx?.classList.toggle('muted', muted);
});

if (btnBgm) {
  btnBgm.classList.add('muted');
  btnBgm.addEventListener('click', () => {
    const enabled = audio.toggleBgm();
    btnBgm?.classList.toggle('muted', !enabled);
  });
}

function showResultIfNeeded(): void {
  if (resultShown || state.status === 'playing' || storyDialogueOpen) return;
  resultShown = true;
  state.shakeTimer = 0;
  state.shakeIntensity = 0;
  state.hitstopTimer = 0;
  shopOpen = false;
  buffModalOpen = false;
  ultModalOpen = false;
  pauseOpen = false;
  shopOverlay.classList.add('hidden');
  buffOverlay.classList.add('hidden');
  ultOverlay.classList.add('hidden');
  pauseOverlay.classList.add('hidden');

  btnRetryStage.textContent = localPeer.connected && localPeer.isHost ? 'MAIN LAGI (HOST)' : 'MAIN LAGI';

  if (state.mode === 'survival' && state.survival) {
    saveBestWave(state.survival.wave);
  }
  refreshMenuProgress();

  if (state.status === 'victory' && state.mode === 'survival') {
    haptic.victory();
    resultEyebrow.textContent = 'SURVIVAL 100 WAVE CLEAR! 🏆';
    resultTitle.textContent = 'PENDEKAR ABADI SUROBOYO!';
    resultDesc.textContent = `Luar biasa! Seluruh 100 Wave berhasil ditaklukkan & Raja Sarung Baja tumbang! Total KO: ${state.koCount}`;
    btnNextStage.classList.add('hidden');
  } else if (state.status === 'victory') {
    haptic.victory();
    resultEyebrow.textContent = `STAGE ${state.stageNumber} CLEAR!`;
    resultTitle.textContent =
      state.stageNumber === 3 ? 'JUARA SUROBOYO REK!' : 'MANTAP POLL CAK!';
    resultDesc.textContent =
      state.stageNumber === 3
        ? `Raja Sarung Baja Suramadu tumbang! Total KO: ${state.koCount}`
        : `Stage ${state.stageNumber} beres! Stage ${state.stageNumber + 1} sudah terbuka. Total KO: ${state.koCount}`;
    btnNextStage.classList.toggle('hidden', state.stageNumber >= 3);
  } else if (state.mode === 'survival' && state.survival) {
    resultEyebrow.textContent = 'SURVIVAL GAME OVER';
    resultTitle.textContent = `BERTAHAN SAMPAI WAVE ${state.survival.wave}/100!`;
    resultDesc.textContent =
      state.survival.core.hp <= 0
        ? `Pos Warkop Pusat jebol diserbu zombie! Total KO: ${state.koCount}`
        : `Arek Suroboyo tumbang di Wave ${state.survival.wave}/100! Total KO: ${state.koCount}`;
    btnNextStage.classList.add('hidden');
  } else {
    resultEyebrow.textContent = 'GAME OVER';
    resultTitle.textContent = 'TUMBANG CAK!';
    resultDesc.textContent = `Ojo nyerah rek! Coba maneh ning Stage ${state.stageNumber}. Total KO: ${state.koCount}`;
    btnNextStage.classList.add('hidden');
  }

  if (resultCard) {
    const isVictory = state.status === 'victory';
    resultCard.classList.toggle('is-victory', isVictory);
    resultCard.classList.toggle('is-gameover', !isVictory);
  }

  resultOverlay.classList.remove('hidden');
}

// Adaptive 16:9 Canvas Fit
function resizeCanvas(): void {
  const rect = stageWrap.getBoundingClientRect();
  if (rect.width < 10 || rect.height < 10) return;
  const aspect = VIRTUAL_WIDTH / VIRTUAL_HEIGHT;
  let displayW = rect.width;
  let displayH = displayW / aspect;

  if (displayH > rect.height) {
    displayH = rect.height;
    displayW = displayH * aspect;
  }

  canvas.style.width = `${Math.floor(displayW)}px`;
  canvas.style.height = `${Math.floor(displayH)}px`;

  const isTouchDevice =
    'ontouchstart' in window ||
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
  const maxDpr = isTouchDevice
    ? (gfxQuality === 'low' ? 1.0 : gfxQuality === 'high' ? 1.25 : 1.1)
    : (gfxQuality === 'low' ? 1.0 : gfxQuality === 'high' ? 1.5 : 1.25);
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  const targetW = Math.round(VIRTUAL_WIDTH * dpr);
  const targetH = Math.round(VIRTUAL_HEIGHT * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

window.addEventListener('resize', resizeCanvas);
window.addEventListener('orientationchange', () => setTimeout(resizeCanvas, 80));
resizeCanvas();
refreshMenuProgress();

// Check URL query parameters for auto joining room
const urlParams = new URLSearchParams(window.location.search);
const inviteRoom = urlParams.get('room');
const inviteRole = urlParams.get('role');
const autoJoin = urlParams.get('autojoin') === '1';

if (inviteRoom && inviteRoom.trim().length === 4) {
  const code = inviteRoom.trim().toUpperCase();
  inputRoomCode.value = code;
  selectedJoinRole = inviteRole === 'stick' ? 'stick' : 'coop';
  btnRoleCoop?.classList.toggle('active', selectedJoinRole === 'coop');
  btnRoleStick?.classList.toggle('active', selectedJoinRole === 'stick');
  openLobby();

  if (autoJoin) {
    if (lobbyStatusEl) {
      lobbyStatusEl.textContent = `⚡ Link terdeteksi! Menggabungkan ke Room ${code}...`;
      lobbyStatusEl.style.color = '#38bdf8';
    }
    setTimeout(() => {
      audio.unlock();
      triggerAutoFullscreenIfEnabled();
      localPeer.joinRoom(code, selectedJoinRole, playerName, selectedPalette, selectedHeroId);
    }, 400);
  }
}

// Fixed-timestep 60Hz Loop + 60 FPS Hard Cap + Network Sync
let lastTime = performance.now();
let lastRenderTime = 0;
let accumulator = 0;
let fpsFrames = 0;
let fpsLastSample = performance.now();
let currentFps = MAX_FPS;
let snapSeq = 0;
let snapAccum = 0;

function frame(now: number): void {
  requestAnimationFrame(frame);

  const gate = shouldRenderFrame(now, lastRenderTime);
  if (!gate.render) return;
  lastRenderTime = gate.nextLastRenderTime;

  const delta = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  accumulator += delta;

  fpsFrames++;
  if (now - fpsLastSample >= 500) {
    currentFps = Math.min(MAX_FPS, Math.round((fpsFrames * 1000) / (now - fpsLastSample)));
    fpsFrames = 0;
    fpsLastSample = now;
  }

  while (accumulator >= FIXED_DT) {
    const sampled = input.sample();
    if (
      sampled.shopPressed &&
      state.mode === 'survival' &&
      !menuOpen &&
      !lobbyOpen &&
      !buffModalOpen &&
      !ultModalOpen &&
      state.status === 'playing'
    ) {
      toggleWarung();
    }

    if (menuOpen || lobbyOpen) {
      state.time += FIXED_DT;
    }

    if (!menuOpen && !lobbyOpen && state.status === 'playing') {
      if (localPeer.connected && !localPeer.isHost) {
        // Client: Send input immediately on change (0ms) + 15Hz heartbeat
        localPeer.sendInput(sampled);
        if (localPeer.localRole === 'stick') {
          updateStickHud();
        } else {
          // Advance client visual clock & shake decay so all animations run smoothly at 60 FPS!
          state.time += FIXED_DT;
          if (state.shakeTimer > 0) {
            state.shakeTimer = Math.max(0, state.shakeTimer - FIXED_DT);
            if (state.shakeTimer === 0) state.shakeIntensity = 0;
          }
          if (state.comboUlt) {
            state.comboUlt.elapsed += FIXED_DT;
          }

          // Client-side local player movement prediction (0ms visual response)
          const lp = state.players.find((p) => p.id === localPeer.localPlayerId);
          if (lp && !lp.knockedDown && lp.hp > 0) {
            const ix =
              typeof sampled.moveX === 'number' && Math.abs(sampled.moveX) > 0.05
                ? sampled.moveX
                : (sampled.right ? 1 : 0) - (sampled.left ? 1 : 0);
            const iy =
              typeof sampled.moveY === 'number' && Math.abs(sampled.moveY) > 0.05
                ? sampled.moveY
                : (sampled.down ? 1 : 0) - (sampled.up ? 1 : 0);
            const len = Math.hypot(ix, iy);
            if (len > 0) {
              const clamped = Math.min(1, len);
              const nx = (ix / len) * clamped;
              const ny = (iy / len) * clamped;
              const predSpeed = (getHeroDef(lp.heroId).moveSpeed || 240) * (lp.speedMult || 1);
              lp.x = Math.max(24, Math.min((state.arenaWidth || VIRTUAL_WIDTH) - 24, lp.x + nx * predSpeed * FIXED_DT));
              lp.y = Math.max(96, Math.min(VIRTUAL_HEIGHT - 28, lp.y + ny * predSpeed * FIXED_DT));
              lp.dirX = nx >= 0 ? 1 : -1;
              lp.dirY = ny;
              lp.animTime += FIXED_DT * 13;
            } else {
              lp.animTime += FIXED_DT * 3;
            }
            const target = netPlayerTargets.get(lp.id);
            if (target) {
              const dx = target.x - lp.x;
              const dy = target.y - lp.y;
              const err = Math.hypot(dx, dy);
              const pull = err > 55 ? 0.35 : 0.14;
              lp.x += dx * pull;
              lp.y += dy * pull;
              lp.z += (target.z - lp.z) * 0.5;
            }
          }

          // Smooth 60 FPS exponential interpolation for remote players & enemies (silky even at 20Hz BT)
          const rpAlpha = 1 - Math.exp(-16 * FIXED_DT);
          for (const rp of state.players) {
            if (rp.id === localPeer.localPlayerId) continue;
            const target = netPlayerTargets.get(rp.id);
            if (target) {
              const tx = target.x + Math.max(-14, Math.min(14, target.vx * FIXED_DT * 0.45));
              const ty = target.y + Math.max(-10, Math.min(10, target.vy * FIXED_DT * 0.45));
              rp.x += (tx - rp.x) * rpAlpha;
              rp.y += (ty - rp.y) * rpAlpha;
              rp.z += (target.z - rp.z) * rpAlpha;
            }
          }
          const enAlpha = 1 - Math.exp(-15 * FIXED_DT);
          for (const re of state.enemies) {
            const target = netEnemyTargets.get(re.id);
            if (target) {
              const distMoved = Math.hypot(target.x - re.x, target.y - re.y);
              re.x += (target.x - re.x) * enAlpha;
              re.y += (target.y - re.y) * enAlpha;
              re.animTime += FIXED_DT * (distMoved > 0.4 ? 11 : 3);
            }
          }
        }
      } else if (localPeer.connected && localPeer.isHost) {
        // Host: Simulate game with all player inputs
        const allInputs: Record<string, PlayerInput> = {};
        if (localPeer.localRole !== 'monitor') {
          allInputs[localPeer.localPlayerId] =
            shopOpen || buffModalOpen || ultModalOpen || pauseOpen || storyDialogueOpen
              ? {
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
                }
              : sampled;
        }

        for (const p of state.players) {
          if (p.id === localPeer.localPlayerId) continue;
          const rem = localPeer.consumeClientInput(p.id);
          if (rem) allInputs[p.id] = rem;
        }

        stepSurvival(state, allInputs, FIXED_DT);

        // Check Milestone Buffs & Jurus for players
        for (const p of state.players) {
          if (p.id === localPeer.localPlayerId) {
            checkPendingBuffModal();
            checkPendingUltModal();
          } else {
            if (p.pendingBuffChoices.length > 0) {
              localPeer.promptClientSkill(p.id, 'buff', p.pendingBuffChoices);
              p.pendingBuffChoices = [];
            }
            if (p.pendingUltChoice) {
              localPeer.promptClientSkill(p.id, 'ult', ['gasing', 'petir', 'mercon', 'naga']);
              p.pendingUltChoice = false;
            }
          }
        }

        if (state.soundQueue.includes('player_hurt')) {
          haptic.damage();
        }
        audio.playQueue(state.soundQueue);

        // Broadcast snapshot at steady 30Hz (every 33ms) for zero Wi-Fi congestion + silky 60 FPS client interpolation!
        snapAccum += FIXED_DT;
        if (snapAccum >= 1 / 30 || state.status !== 'playing') {
          snapAccum = 0;
          snapSeq++;
          const snap = packGameSnapshot(state, snapSeq);
          localPeer.broadcastSnapshot(snap);
          state.soundQueue.length = 0;
        }

        if (state.status !== 'playing') {
          state.shakeTimer = 0;
          state.shakeIntensity = 0;
          state.hitstopTimer = 0;
          showResultIfNeeded();
        }
      } else if (!shopOpen && !buffModalOpen && !ultModalOpen && !pauseOpen && !storyDialogueOpen) {
        // Offline Solo Mode
        if (state.mode === 'story') {
          stepStory(state, sampled, FIXED_DT);
          if (!storyBossShown && state.storyZones?.some((z) => z.isBossZone && z.triggered && !z.cleared)) {
            storyBossShown = true;
            openStoryCutscene('boss');
          }
          const storyStatus = (state as GameState).status;
          if (storyStatus === 'victory' && !storyOutroDone) {
            storyOutroDone = true;
            openStoryCutscene('outro');
          }
        } else if (state.mode === 'survival') {
          stepSurvival(state, sampled, FIXED_DT);
          checkPendingBuffModal();
          checkPendingUltModal();
        } else {
          stepSandbox(state, sampled, FIXED_DT);
        }

        if (state.soundQueue.includes('player_hurt')) {
          haptic.damage();
        }
        audio.playQueue(state.soundQueue);
        state.soundQueue.length = 0;
        if (state.status !== 'playing') {
          state.shakeTimer = 0;
          state.shakeIntensity = 0;
          state.hitstopTimer = 0;
        }
        showResultIfNeeded();
      }
    }
    if (state.mode === 'survival') {
      const maxCamX = Math.max(0, (state.arenaWidth || VIRTUAL_WIDTH) - VIRTUAL_WIDTH);
      if (maxCamX > 0) {
        const focusPlayer = getLocalPlayer();
        let targetFocusX = focusPlayer ? focusPlayer.x : (state.arenaWidth || VIRTUAL_WIDTH) * 0.5;
        if (localPeer.connected && localPeer.localRole === 'monitor') {
          const alive = state.players.filter((pl) => !pl.knockedDown);
          if (alive.length > 0) {
            targetFocusX = alive.reduce((sum, pl) => sum + pl.x, 0) / alive.length;
          }
        }
        const desiredCamX = Math.max(0, Math.min(maxCamX, targetFocusX - VIRTUAL_WIDTH * 0.5));
        state.cameraX += (desiredCamX - state.cameraX) * Math.min(1, FIXED_DT * 8);
      } else {
        state.cameraX = 0;
      }
    }
    accumulator -= FIXED_DT;
  }

  if (menuOpen && menuHeroesView && !menuHeroesView.classList.contains('hidden')) {
    renderHeroDexPreview(now / 1000);
  }

  if (localPeer.localRole !== 'stick') {
    renderGame(ctx, state, localPeer.localPlayerId, localPeer.localRole === 'monitor');
  }

  if (sandboxSkillsBar) {
    const isSandboxActive =
      state.mode === 'sandbox' &&
      state.status === 'playing' &&
      !menuOpen &&
      !lobbyOpen &&
      !pauseOpen &&
      !resultShown;
    sandboxSkillsBar.classList.toggle('hidden', !isSandboxActive);
    sandboxSkillsBar.style.display = isSandboxActive ? 'flex' : 'none';
  }

  const sigDot =
    localPeer.pingMs <= 45 ? '🟢' : localPeer.pingMs <= 110 ? '🟡' : '🔴';
  const netLabel =
    localPeer.transport === 'offline-rtc'
      ? 'BT'
      : localPeer.transport === 'peerjs'
        ? 'P2P'
        : 'LAN';
  const perfText = localPeer.connected
    ? `${currentFps} FPS • ${sigDot} ${localPeer.pingMs}ms ${netLabel}`
    : `${currentFps} FPS`;
  hud.update(
    state,
    localPeer.localPlayerId,
    perfText,
    localPeer.connected && localPeer.localRole === 'monitor'
  );
}

requestAnimationFrame(frame);
