import type { WalkInput } from "../people/Walker";
import type { DriverInput } from "../vehicle/driverInput";

export type GameAction = "camera" | "reset" | "map" | "pause" | "enter" | "interact" | "reply1" | "reply2" | "reply3" | "reply4" | "reply5" | "work" | "horn" | "phone" | "rude" | "crouch";
export type TouchControl = "left" | "right" | "gas" | "brake" | "handbrake" | "jump";

type Held = "forward" | "backward" | "left" | "right" | "space" | "run";

const HOLD_KEYS: Record<string, Held> = {
  KeyW: "forward", ArrowUp: "forward",
  KeyS: "backward", ArrowDown: "backward",
  KeyA: "left", ArrowLeft: "left",
  KeyD: "right", ArrowRight: "right",
  Space: "space",
  ShiftLeft: "run", ShiftRight: "run",
};
const ACTION_KEYS: Record<string, GameAction> = {
  KeyC: "camera", KeyR: "reset", KeyM: "map", Escape: "pause", KeyF: "enter", KeyE: "interact", KeyJ: "work", KeyH: "horn",
  Digit1: "reply1", Digit2: "reply2", Numpad1: "reply1", Numpad2: "reply2",
  Digit3: "reply3", Digit4: "reply4", Numpad3: "reply3", Numpad4: "reply4",
  Digit5: "reply5", Numpad5: "reply5",
  KeyP: "phone", KeyQ: "rude", KeyX: "crouch",
};
const TOUCH: Record<TouchControl, Held> = { left: "left", right: "right", gas: "forward", brake: "backward", handbrake: "space", jump: "space" };
/** Radian per piksel. */
const MOUSE_SPEED = 0.0023;
const DRAG_SPEED = 0.0055;
/** Tombol lari yang ditekan lagi dalam waktu ini berarti lari sekencangnya, milidetik. */
const DOUBLE_TAP = 340;

/** Keyboard, tetikus, dan sentuhan menjadi satu masukan untuk mobil dan pejalan kaki. */
export class InputManager {
  onAction: (action: GameAction) => void = () => {};
  onFirstInput: () => void = () => {};
  /** Pemain melepas kursor sendiri, misalnya dengan Esc. */
  onRelease: () => void = () => {};

  private readonly keys = new Set<string>();
  private readonly touches = new Map<number, Held>();
  private readonly stick = { x: 0, y: 0, far: false };
  private ranAt = -Infinity;
  private sprinting = false;
  /** Klik tetikus dianggap tombol interaksi, misalnya selama memegang kamera ponsel. */
  clickActs = false;
  private readonly turn = { x: 0, y: 0 };
  private touched = false;
  private locked = false;
  private expected = false;
  private wanted = false;
  /** Kunci kursor hanya untuk tetikus; di layar sentuh ia mengacaukan penangkapan jari. */
  private lockable = true;

  attach(target: Window): () => void {
    const down = (e: KeyboardEvent) => this.keyDown(e);
    const up = (e: KeyboardEvent) => this.keys.delete(e.code);
    const release = () => this.releaseAll();
    const hidden = () => document.hidden && this.releaseAll();
    const move = (e: MouseEvent) => this.locked && this.look(e.movementX * MOUSE_SPEED, e.movementY * MOUSE_SPEED);
    const lock = () => this.lockChanged();
    target.addEventListener("keydown", down);
    target.addEventListener("keyup", up);
    target.addEventListener("blur", release);
    target.addEventListener("mousemove", move);
    document.addEventListener("visibilitychange", hidden);
    document.addEventListener("pointerlockchange", lock);
    return () => {
      target.removeEventListener("keydown", down);
      target.removeEventListener("keyup", up);
      target.removeEventListener("blur", release);
      target.removeEventListener("mousemove", move);
      document.removeEventListener("visibilitychange", hidden);
      document.removeEventListener("pointerlockchange", lock);
      this.uncapture();
      this.releaseAll();
    };
  }

  private keyDown(e: KeyboardEvent): void {
    // Kombinasi seperti Ctrl+R tetap milik browser.
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const typing = e.target instanceof HTMLElement && e.target.matches("input, select, textarea");
    const action = ACTION_KEYS[e.code];
    if (action && (!typing || action === "pause")) {
      if (!e.repeat) this.onAction(action);
      e.preventDefault();
      this.first();
      return;
    }
    if (typing || !(e.code in HOLD_KEYS)) return;
    // Tombol UI yang masih terfokus tidak boleh ikut tertekan oleh spasi.
    if (e.target instanceof HTMLButtonElement && !e.target.closest("[data-dialog]")) e.target.blur();
    if (!(e.target instanceof HTMLElement && e.target.closest("[data-dialog]"))) e.preventDefault();
    if (HOLD_KEYS[e.code] === "run" && !e.repeat) {
      this.sprinting = e.timeStamp - this.ranAt < DOUBLE_TAP;
      this.ranAt = e.timeStamp;
    }
    this.keys.add(e.code);
    this.first();
  }

  private first(): void {
    if (this.touched) return;
    this.touched = true;
    this.onFirstInput();
  }

  // ------------------------------------------------------------ kursor
  /** Kunci kursor untuk melihat sekeliling. Browser boleh menolak; geser tetikus tetap berfungsi. */
  capture(element: HTMLElement): void {
    this.wanted = true;
    if (this.locked || !this.lockable || typeof element.requestPointerLock !== "function") return;
    try {
      const pending = element.requestPointerLock() as unknown as Promise<void> | undefined;
      pending?.catch(() => {});
    } catch {
      // Tanpa kunci kursor, kamera masih bisa diputar dengan menahan tombol tetikus.
    }
  }

  allowLock(on: boolean): void {
    this.lockable = on;
    if (!on) this.uncapture();
  }

  /** Klik di kanvas mengunci kursor; menahan tombol tetikus memutar kamera bila kunci ditolak. */
  watchSurface(element: HTMLElement, wanted: () => boolean): () => void {
    let dragging = false;
    const down = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || !wanted()) return;
      dragging = true;
      if (this.clickActs && this.locked && e.button === 0) this.onAction("interact");
      this.capture(element);
    };
    const move = (e: PointerEvent) => dragging && !this.locked && wanted() && this.drag(e.movementX, e.movementY);
    const up = () => (dragging = false);
    element.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      element.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }

  uncapture(): void {
    this.wanted = false;
    this.expected = true;
    if (this.locked) document.exitPointerLock();
  }

  get captured(): boolean {
    return this.locked;
  }

  private lockChanged(): void {
    const before = this.locked;
    this.locked = document.pointerLockElement !== null;
    if (before && !this.locked && !this.expected) this.onRelease();
    if (!this.locked) return;
    this.expected = !this.wanted;
    // Browser menjawab belakangan; bila menu sudah terbuka, kursornya langsung dilepas lagi.
    if (!this.wanted) document.exitPointerLock();
  }

  look(x: number, y: number): void {
    this.turn.x += x;
    this.turn.y += y;
  }

  /** Geseran jari atau tetikus tanpa kunci, dalam piksel. */
  drag(dx: number, dy: number): void {
    this.look(dx * DRAG_SPEED, dy * DRAG_SPEED);
  }

  takeLook(): { x: number; y: number } {
    const { x, y } = this.turn;
    this.turn.x = this.turn.y = 0;
    return { x, y };
  }

  // ------------------------------------------------------------ sentuh
  touchStart(pointer: number, control: TouchControl): void {
    this.touches.set(pointer, TOUCH[control]);
    this.first();
  }

  touchEnd(pointer: number): void {
    this.touches.delete(pointer);
  }

  /** Tongkat gerak di layar; x kanan, y maju, masing-masing -1 sampai 1. `far`: jarinya ditarik jauh melewati tepi. */
  setStick(x: number, y: number, far = false): void {
    this.stick.x = x;
    this.stick.y = y;
    this.stick.far = far;
    if (x || y) this.first();
  }

  releaseAll(): void {
    this.keys.clear();
    this.touches.clear();
    this.stick.far = this.sprinting = false;
    this.stick.x = this.stick.y = this.turn.x = this.turn.y = 0;
  }

  private held(what: Held): boolean {
    for (const code of this.keys) if (HOLD_KEYS[code] === what) return true;
    for (const h of this.touches.values()) if (h === what) return true;
    return false;
  }

  read(out: DriverInput): DriverInput {
    out.forward = this.held("forward") ? 1 : 0;
    out.backward = this.held("backward") ? 1 : 0;
    out.steer = (this.held("left") ? 1 : 0) - (this.held("right") ? 1 : 0);
    out.handbrake = this.held("space");
    return out;
  }

  readWalk(out: WalkInput): WalkInput {
    const x = (this.held("right") ? 1 : 0) - (this.held("left") ? 1 : 0) + this.stick.x;
    const y = (this.held("forward") ? 1 : 0) - (this.held("backward") ? 1 : 0) + this.stick.y;
    const size = Math.max(1, Math.hypot(x, y));
    out.x = x / size;
    out.y = y / size;
    // Tongkat yang didorong penuh berarti lari.
    out.run = this.held("run") || Math.hypot(this.stick.x, this.stick.y) > 0.92;
    out.sprint = this.stick.far || (this.sprinting && this.held("run"));
    out.jump = this.held("space");
    return out;
  }
}
