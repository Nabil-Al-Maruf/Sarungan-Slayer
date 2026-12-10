import type { PlayerInput } from './types';

export type VirtualAction =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'jump'
  | 'dash'
  | 'melee'
  | 'proj'
  | 'ult'
  | 'shop';

const KEY_TO_ACTION: Record<string, VirtualAction> = {
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  Space: 'jump',
  ShiftLeft: 'dash',
  ShiftRight: 'dash',
  KeyL: 'dash',
  KeyJ: 'melee',
  KeyZ: 'melee',
  KeyK: 'proj',
  KeyX: 'proj',
  KeyU: 'ult',
  KeyC: 'ult',
  KeyB: 'shop',
  KeyE: 'shop',
};

export class InputManager {
  private keyHeld = new Set<string>();
  private touchHeld = new Set<VirtualAction>();
  private pendingPresses = new Set<VirtualAction>();
  private analogX = 0;
  private analogY = 0;
  private lastTouchMeleeTime = 0;
  private lastTouchProjTime = 0;
  private prevState: Record<VirtualAction, boolean> = {
    up: false,
    down: false,
    left: false,
    right: false,
    jump: false,
    dash: false,
    melee: false,
    proj: false,
    ult: false,
    shop: false,
  };

  private onFirstGestureCallback?: () => void;
  private gestured = false;

  constructor(onFirstGesture?: () => void) {
    this.onFirstGestureCallback = onFirstGesture;
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
  }

  private triggerGesture(): void {
    if (!this.gestured) {
      this.gestured = true;
      this.onFirstGestureCallback?.();
    }
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }

    this.triggerGesture();
    const action = KEY_TO_ACTION[e.code];
    if (action) {
      e.preventDefault();
      if (!this.keyHeld.has(e.code)) {
        this.pendingPresses.add(action);
      }
      this.keyHeld.add(e.code);
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keyHeld.delete(e.code);
  };

  private handleBlur = (): void => {
    this.keyHeld.clear();
    this.touchHeld.clear();
    this.pendingPresses.clear();
    this.analogX = 0;
    this.analogY = 0;
  };

  public setVirtualAction(action: VirtualAction, active: boolean): void {
    if (active) {
      this.triggerGesture();
      if (!this.touchHeld.has(action)) {
        this.pendingPresses.add(action);
      }
      this.touchHeld.add(action);
    } else {
      this.touchHeld.delete(action);
    }
  }

  /**
   * 360° Mobile Analog Thumbstick vector (-1..1).
   * Also sets digital up/down/left/right flags for network delta compatibility!
   */
  public setAnalogMove(nx: number, ny: number): void {
    this.triggerGesture();
    this.analogX = nx;
    this.analogY = ny;
  }

  private isActionHeld(action: VirtualAction): boolean {
    if (this.touchHeld.has(action)) return true;
    for (const code of this.keyHeld) {
      if (KEY_TO_ACTION[code] === action) return true;
    }
    return false;
  }

  private sampleBluetoothGamepad(): {
    gx: number;
    gy: number;
    up: boolean;
    down: boolean;
    left: boolean;
    right: boolean;
    jump: boolean;
    dash: boolean;
    melee: boolean;
    proj: boolean;
    ult: boolean;
    shop: boolean;
  } {
    const empty = {
      gx: 0,
      gy: 0,
      up: false,
      down: false,
      left: false,
      right: false,
      jump: false,
      dash: false,
      melee: false,
      proj: false,
      ult: false,
      shop: false,
    };
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return empty;
    }
    const pads = navigator.getGamepads();
    for (const gp of pads) {
      if (!gp || !gp.connected) continue;
      const ax0 = gp.axes[0] ?? 0;
      const ax1 = gp.axes[1] ?? 0;
      const gx = Math.abs(ax0) > 0.25 ? ax0 : 0;
      const gy = Math.abs(ax1) > 0.25 ? ax1 : 0;
      const btn = (idx: number) => !!gp.buttons[idx]?.pressed;
      return {
        gx,
        gy,
        up: btn(12) || gy < -0.35,
        down: btn(13) || gy > 0.35,
        left: btn(14) || gx < -0.35,
        right: btn(15) || gx > 0.35,
        jump: btn(0),
        dash: btn(1),
        melee: btn(2),
        proj: btn(3),
        ult: btn(5) || btn(7),
        shop: btn(4) || btn(9),
      };
    }
    return empty;
  }

  public sample(): PlayerInput {
    const gp = this.sampleBluetoothGamepad();
    const gpActive = Math.hypot(gp.gx, gp.gy) > 0.25;
    const stickActive = Math.hypot(this.analogX, this.analogY) > 0.14;
    const effX = stickActive ? this.analogX : gp.gx;
    const effY = stickActive ? this.analogY : gp.gy;
    const hasVector = stickActive || gpActive;

    const up = this.isActionHeld('up') || (stickActive && this.analogY < -0.28) || gp.up;
    const down = this.isActionHeld('down') || (stickActive && this.analogY > 0.28) || gp.down;
    const left = this.isActionHeld('left') || (stickActive && this.analogX < -0.28) || gp.left;
    const right = this.isActionHeld('right') || (stickActive && this.analogX > 0.28) || gp.right;

    const jump = this.isActionHeld('jump') || gp.jump;
    const dash = this.isActionHeld('dash') || gp.dash;
    const melee = this.isActionHeld('melee') || gp.melee;
    const proj = this.isActionHeld('proj') || gp.proj;
    const ult = this.isActionHeld('ult') || gp.ult;
    const shop = this.isActionHeld('shop') || gp.shop;

    const consumeEdge = (action: VirtualAction, held: boolean): boolean => {
      return (held && !this.prevState[action]) || this.pendingPresses.has(action);
    };

    // Holding KIBAS or PECUT on mobile touch auto-fires smoothly every ~220ms (not 60Hz spam!)
    const now = performance.now();
    let touchAutoMelee = false;
    if (this.touchHeld.has('melee') && now - this.lastTouchMeleeTime >= 220) {
      this.lastTouchMeleeTime = now;
      touchAutoMelee = true;
    }
    let touchAutoProj = false;
    if (this.touchHeld.has('proj') && now - this.lastTouchProjTime >= 260) {
      this.lastTouchProjTime = now;
      touchAutoProj = true;
    }

    const input: PlayerInput = {
      up,
      down,
      left,
      right,
      moveX: hasVector ? Math.round(effX * 100) / 100 : undefined,
      moveY: hasVector ? Math.round(effY * 100) / 100 : undefined,
      jumpPressed: consumeEdge('jump', jump),
      dashPressed: consumeEdge('dash', dash),
      meleePressed: consumeEdge('melee', melee) || touchAutoMelee,
      projPressed: consumeEdge('proj', proj) || touchAutoProj,
      ultPressed: consumeEdge('ult', ult),
      shopPressed: consumeEdge('shop', shop),
    };

    this.pendingPresses.clear();
    this.prevState = { up, down, left, right, jump, dash, melee, proj, ult, shop };
    return input;
  }
}
