import { beep, vibrate } from './sound';
import { store } from './store';

export interface TimerState {
  /** Fin prévue (ms) quand le minuteur tourne. */
  endAt: number | null;
  /** Temps restant figé quand il est en pause. */
  pausedLeft: number | null;
  duration: number;
  label: string;
  /** Moment où le repos s'est terminé (affichage « C'est reparti »). */
  finishedAt: number | null;
}

const KEY = 'fonte:timer';
const idle: TimerState = { endAt: null, pausedLeft: null, duration: 0, label: '', finishedAt: null };

class RestTimer {
  state: TimerState = idle;
  private listeners = new Set<() => void>();
  private iv: ReturnType<typeof setInterval> | null = null;

  constructor() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || 'null') as TimerState | null;
      if (s && (s.endAt || s.pausedLeft)) {
        this.state = { ...idle, ...s };
        // Repos terminé pendant que l'appli était fermée : on n'affiche pas l'alerte.
        if (s.endAt && s.endAt < Date.now()) this.state = idle;
      }
    } catch {
      /* ignore */
    }
    this.loop();
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private set(s: TimerState) {
    this.state = s;
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {
      /* ignore */
    }
    this.emit();
    this.loop();
  }

  private emit() {
    for (const l of this.listeners) l();
  }

  get running() {
    return this.state.endAt !== null;
  }

  get active() {
    return this.state.endAt !== null || this.state.pausedLeft !== null || this.state.finishedAt !== null;
  }

  /** Secondes restantes. */
  left(now = Date.now()): number {
    if (this.state.pausedLeft !== null) return this.state.pausedLeft;
    if (this.state.endAt !== null) return Math.max(0, (this.state.endAt - now) / 1000);
    return 0;
  }

  start(sec: number, label = '') {
    this.set({ endAt: Date.now() + sec * 1000, pausedLeft: null, duration: sec, label, finishedAt: null });
  }

  toggle() {
    if (this.state.endAt !== null) this.set({ ...this.state, pausedLeft: this.left(), endAt: null });
    else if (this.state.pausedLeft !== null) this.set({ ...this.state, endAt: Date.now() + this.state.pausedLeft * 1000, pausedLeft: null });
  }

  add(sec: number) {
    if (this.state.endAt !== null) {
      const endAt = Math.max(Date.now() + 1000, this.state.endAt + sec * 1000);
      this.set({ ...this.state, endAt, duration: Math.max(this.state.duration + sec, 1) });
    } else if (this.state.pausedLeft !== null) {
      this.set({ ...this.state, pausedLeft: Math.max(1, this.state.pausedLeft + sec), duration: Math.max(this.state.duration + sec, 1) });
    }
  }

  stop() {
    this.set(idle);
  }

  private finish() {
    const s = store.settings();
    if (s.sound) beep();
    if (s.vibrate) vibrate([250, 120, 250, 120, 400]);
    this.set({ ...this.state, endAt: null, pausedLeft: null, finishedAt: Date.now() });
  }

  private loop() {
    const need = this.state.endAt !== null || this.state.finishedAt !== null;
    if (need && !this.iv) {
      this.iv = setInterval(() => {
        if (this.state.endAt !== null && this.state.endAt <= Date.now()) this.finish();
        else if (this.state.finishedAt !== null && Date.now() - this.state.finishedAt > 5000) this.set(idle);
        else this.emit();
      }, 250);
    } else if (!need && this.iv) {
      clearInterval(this.iv);
      this.iv = null;
    }
  }
}

export const timer = new RestTimer();
