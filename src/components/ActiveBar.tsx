import { ChevronRight } from 'lucide-preact';
import { useNow, useStore, useTimer } from '../lib/hooks';
import { navigate } from '../lib/router';
import { fmtClock } from '../lib/utils';
import { progressOf } from '../lib/workout';

/** Rappel de la séance en cours, au-dessus des onglets. */
export function ActiveBar() {
  const st = useStore();
  const t = useTimer();
  const now = useNow(1000);
  const w = st.activeWorkout();
  if (!w) return null;
  const { done, total } = progressOf(w);
  const rest = t.running || t.state.pausedLeft !== null ? `Repos ${fmtClock(Math.ceil(t.left()))}` : null;
  return (
    <button class="active-bar" onClick={() => navigate('seance')}>
      <span class="pulse" />
      <div class="grow">
        <b>{w.sessionName} en cours</b>
        <span class="num">
          {fmtClock((now - w.startedAt) / 1000)} · {done}/{total} séries{rest ? ` · ${rest}` : ''}
        </span>
      </div>
      <span class="go">
        Reprendre <ChevronRight size={16} />
      </span>
    </button>
  );
}
