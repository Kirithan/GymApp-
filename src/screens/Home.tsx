import { useState } from 'preact/hooks';
import { CalendarClock, ChevronRight, Cloud, CloudAlert, CloudOff, Dumbbell, Flame, Layers, Play, RefreshCw, Timer, Trophy } from 'lucide-preact';
import { useAccount, useNow, useStore } from '../lib/hooks';
import { navigate } from '../lib/router';
import { store } from '../lib/store';
import {
  deloadActive,
  estimateDuration,
  nextSession,
  RECORD_LABEL,
  recentRecords,
  weekStreak,
  weeksSinceDeload,
  workoutRecords,
  workoutVolume
} from '../lib/progression';
import { addDays, fmtClock, fmtDateLong, fmtDuration, fmtNum, fmtVolume, isoDate, relativeDay, weekStart, fmtDay } from '../lib/utils';
import { progressOf, startWorkout } from '../lib/workout';
import { ExImage, PageHead, SessionBadge, sessionColor, sessionLetter } from '../components/ui';

export function SyncBadge() {
  const a = useAccount();
  const st = useStore();
  if (!a.configured || !a.userId) return null;
  const pending = st.dirtyDocs().length;
  let Icon = Cloud;
  let label = 'Synchronisé';
  let cls = 'ok';
  if (a.syncing) {
    Icon = RefreshCw;
    label = 'Synchro…';
    cls = 'faint';
  } else if (!a.online) {
    Icon = CloudOff;
    label = 'Hors ligne';
    cls = 'faint';
  } else if (a.error) {
    Icon = CloudAlert;
    label = 'Erreur de synchro';
    cls = 'warn';
  } else if (pending) {
    label = `${pending} en attente`;
    cls = 'faint';
  }
  return (
    <button class={'icon-btn filled ' + cls} aria-label={label} title={label} onClick={() => navigate('reglages')}>
      <Icon size={20} />
    </button>
  );
}

const DAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

export function HomeScreen() {
  const st = useStore();
  const now = useNow(30000);
  const program = st.program();
  const settings = st.settings();
  const workouts = st.workouts();
  const active = st.activeWorkout();
  const suggested = nextSession(program, workouts);
  const [pick, setPick] = useState<string | null>(null);
  const session = program.sessions.find((s) => s.id === pick) ?? suggested;

  const today = isoDate();
  const hour = new Date(now).getHours();
  const hello = hour < 5 || hour >= 18 ? 'Bonsoir' : 'Bonjour';
  const name = settings.name.trim();

  const monday = weekStart(today);
  const weekDays = DAYS.map((d, i) => ({ d, date: addDays(monday, i) }));
  const weekWorkouts = workouts.filter((w) => w.date >= monday);
  const streak = weekStreak(workouts, settings.weeklyTarget);
  const last = workouts[0];
  const lastPRs = last ? workoutRecords(workouts, last) : [];
  const records = st.derive('recentRecords', () => recentRecords(workouts, 5));
  const deload = deloadActive(settings);
  const weeks = weeksSinceDeload(settings, workouts);
  const deloadDue = !deload && workouts.length > 0 && weeks >= settings.deloadEveryWeeks;
  const sessionIdx = (id: string) => Math.max(0, program.sessions.findIndex((s) => s.id === id));

  const start = (id: string) => {
    startWorkout(id);
    navigate('seance');
  };

  return (
    <>
      <PageHead title={name ? `${hello} ${name}` : hello} sub={fmtDateLong(today)} right={<SyncBadge />} />

      {active ? (
        <ActiveCard />
      ) : session ? (
        <>
          <div class="hero">
            <div class="eyebrow">{pick && pick !== suggested?.id ? 'Séance choisie' : 'Prochaine séance'}</div>
            <h2>{session.name}</h2>
            <div class="sub">{session.subtitle}</div>
            <div class="meta">
              <span>
                <Dumbbell size={16} /> {session.items.length} exercices
              </span>
              <span>
                <Layers size={16} /> {session.items.reduce((a, i) => a + i.sets, 0)} séries
              </span>
              <span>
                <Timer size={16} /> ~{Math.round(estimateDuration(session.items) / 60)} min
              </span>
            </div>
            <div class="thumbs">
              {session.items.slice(0, 7).map((it) => (
                <ExImage def={program.exercises[it.exId]} size={40} />
              ))}
            </div>
            <button class="btn block mt-16" onClick={() => start(session.id)}>
              <Play size={18} fill="currentColor" /> Commencer
            </button>
          </div>
          {program.sessions.length > 1 && (
            <div class="chips mt-12" role="group" aria-label="Choisir une autre séance">
              {program.sessions.map((s, i) => (
                <button class="chip" aria-pressed={s.id === session.id} onClick={() => setPick(s.id)}>
                  <span class="badge sm" style={{ background: sessionColor(i), width: 20, height: 20, fontSize: 11, borderRadius: 6 }}>
                    {sessionLetter(s.name, i)}
                  </span>
                  {s.name}
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <div class="card">
          <p>Ton programme est vide.</p>
          <button class="btn mt-12" onClick={() => navigate('programme')}>
            Créer une séance
          </button>
        </div>
      )}

      {deload && (
        <div class="banner accent mt-12">
          <CalendarClock size={20} />
          <span class="grow">Semaine de décharge jusqu’au {fmtDay(settings.deloadUntil!)} : séries réduites, mêmes charges.</span>
        </div>
      )}
      {deloadDue && (
        <div class="banner mt-12">
          <CalendarClock size={20} />
          <span class="grow">
            {weeks} semaines d’entraînement : pense à une semaine de décharge.
          </span>
          <button
            class="btn sm"
            style={{ background: 'var(--warn)' }}
            onClick={() => store.saveSettings({ deloadUntil: addDays(today, 6), lastDeload: today })}
          >
            Activer
          </button>
        </div>
      )}

      <div class="section-title">Cette semaine</div>
      <div class="card">
        <div class="row between">
          <div>
            <span style={{ fontSize: 28, fontWeight: 760 }} class="num">
              {weekWorkouts.length}
            </span>
            <span class="muted"> / {settings.weeklyTarget} séances</span>
          </div>
          {streak > 0 && (
            <span class="tag warn">
              <Flame size={14} /> {streak} sem. d’affilée
            </span>
          )}
        </div>
        <div class="week mt-12">
          {weekDays.map(({ d, date }) => {
            const wk = weekWorkouts.find((w) => w.date === date);
            const i = wk ? sessionIdx(wk.sessionId) : 0;
            return (
              <div>
                <div class="d">{d}</div>
                <div
                  class={'dot' + (date === today && !wk ? ' today' : '')}
                  style={wk ? { background: sessionColor(i) } : undefined}
                  title={wk?.sessionName}
                  onClick={() => wk && navigate(`historique/${wk.id}`)}
                >
                  {wk ? sessionLetter(wk.sessionName, i) : ''}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {last && (
        <>
          <div class="section-title">Dernière séance</div>
          <button class="card tap item" style={{ padding: 16, minHeight: 0 }} onClick={() => navigate(`historique/${last.id}`)}>
            <SessionBadge index={sessionIdx(last.sessionId)} name={last.sessionName} />
            <div class="grow">
              <div class="t">{last.sessionName}</div>
              <div class="s">
                {relativeDay(last.date)} · {fmtDuration((last.endedAt ?? last.startedAt) - last.startedAt)} · {fmtVolume(workoutVolume(last))}
              </div>
            </div>
            {lastPRs.length > 0 && (
              <span class="tag warn">
                <Trophy size={13} /> {lastPRs.length}
              </span>
            )}
            <ChevronRight size={18} class="chev" />
          </button>
        </>
      )}

      {records.length > 0 && (
        <>
          <div class="section-title">Records récents</div>
          <div class="card">
            {records.map((r) => (
              <div class="pr" onClick={() => navigate(`exercice/${r.exId}`)} style={{ cursor: 'pointer' }}>
                <span class="ico">
                  <Trophy size={18} />
                </span>
                <div class="grow">
                  <div style={{ fontWeight: 600 }} class="ellipsis">
                    {r.name}
                  </div>
                  <div class="xs muted">
                    {RECORD_LABEL[r.type]} · {relativeDay(r.date)}
                  </div>
                </div>
                <b class="num">
                  {fmtNum(r.value, 1)}
                  {r.type === 'reps' ? ' reps' : ' kg'}
                </b>
              </div>
            ))}
          </div>
        </>
      )}

      {!workouts.length && !active && (
        <>
          <div class="section-title">Bienvenue</div>
          <div class="card">
            <h2>Ton carnet de muscu</h2>
            <ul class="muted small" style={{ paddingLeft: 18, margin: '8px 0 0', lineHeight: 1.6 }}>
              <li>Lance une séance, note charge et reps, coche chaque série : le repos démarre tout seul.</li>
              <li>L’appli te propose la charge suivante quand tu atteins le haut de la fourchette.</li>
              <li>Records, graphiques et volume par muscle dans « Progrès ».</li>
              <li>Programme modifiable, synchro entre appareils et sauvegardes dans « Réglages ».</li>
            </ul>
          </div>
        </>
      )}
    </>
  );
}

function ActiveCard() {
  const st = useStore();
  const now = useNow(1000);
  const w = st.activeWorkout()!;
  const { done, total } = progressOf(w);
  return (
    <div class="hero">
      <div class="eyebrow row gap-6">
        <span class="pulse" /> En cours
      </div>
      <h2>{w.sessionName}</h2>
      <div class="stats3 mt-12">
        <div>
          <b class="num">{fmtClock((now - w.startedAt) / 1000)}</b>
          <span>Durée</span>
        </div>
        <div>
          <b>
            {done}/{total}
          </b>
          <span>Séries</span>
        </div>
        <div>
          <b>{fmtVolume(workoutVolume({ ...w, exercises: w.exercises }))}</b>
          <span>Volume</span>
        </div>
      </div>
      <button class="btn block mt-16" onClick={() => navigate('seance')}>
        <Play size={18} fill="currentColor" /> Reprendre la séance
      </button>
    </div>
  );
}
