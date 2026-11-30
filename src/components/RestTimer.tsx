import { Pause, Play, X } from 'lucide-preact';
import { useTimer } from '../lib/hooks';
import { fmtClock } from '../lib/utils';

/** Minuteur de repos flottant (affiché pendant la séance). */
export function RestTimer() {
  const t = useTimer();
  if (!t.active) return null;
  const s = t.state;
  if (s.finishedAt) {
    return (
      <div class="timer end" role="timer" aria-live="assertive" onClick={() => t.stop()}>
        <div class="grow" style={{ paddingLeft: 10 }}>
          <div class="t">C’est reparti !</div>
          <div class="l" style={{ opacity: 0.85 }}>
            Repos terminé{s.label ? ` · ${s.label}` : ''}
          </div>
        </div>
        <button aria-label="Fermer">
          <X size={20} />
        </button>
      </div>
    );
  }
  const left = t.left();
  const frac = s.duration ? Math.min(1, left / s.duration) : 0;
  const R = 22;
  const C = 2 * Math.PI * R;
  const paused = s.pausedLeft !== null;
  return (
    <div class="timer" role="timer">
      <div class="ring">
        <svg width="52" height="52" viewBox="0 0 52 52">
          <circle class="bg" cx="26" cy="26" r={R} fill="none" stroke-width="4" />
          <circle class="fg" cx="26" cy="26" r={R} fill="none" stroke-width="4" stroke-linecap="round" stroke-dasharray={C} stroke-dashoffset={C * (1 - frac)} />
        </svg>
      </div>
      <div class="grow">
        <div class="t">{fmtClock(Math.ceil(left))}</div>
        <div class="l ellipsis">{paused ? 'En pause' : s.label ? `Repos · ${s.label}` : 'Repos'}</div>
      </div>
      <button onClick={() => t.add(-15)} aria-label="Retirer 15 secondes">
        −15
      </button>
      <button onClick={() => t.add(15)} aria-label="Ajouter 15 secondes">
        +15
      </button>
      <button onClick={() => t.toggle()} aria-label={paused ? 'Reprendre' : 'Pause'}>
        {paused ? <Play size={18} /> : <Pause size={18} />}
      </button>
      <button onClick={() => t.stop()} aria-label="Arrêter le repos">
        <X size={18} />
      </button>
    </div>
  );
}
