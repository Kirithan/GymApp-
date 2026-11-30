import { useEffect, useMemo, useState } from 'preact/hooks';
import { Check, ChevronRight, History as HistoryIcon, Minus, Pencil, Plus, Trash2, Trophy, TrendingDown, TrendingUp } from 'lucide-preact';
import type { Workout } from '../lib/types';
import { useStore } from '../lib/hooks';
import { navigate } from '../lib/router';
import { store } from '../lib/store';
import { doneSets, e1rm, lastLog, lowerIsBetter, RECORD_LABEL, workingWeight, workoutRecords, workoutSetCount, workoutVolume } from '../lib/progression';
import { createPastWorkout, patchWorkout } from '../lib/workout';
import { fmtDateLong, fmtDateShort, fmtDuration, fmtMonth, fmtNum, fmtVolume, isoDate, plural } from '../lib/utils';
import { Empty, NavBar, NumField, PageHead, SessionBadge, Sheet, confirmDialog, toast } from '../components/ui';

function sessionIdx(id: string) {
  return Math.max(0, store.program().sessions.findIndex((s) => s.id === id));
}

export function HistoryScreen() {
  const st = useStore();
  const program = st.program();
  const all = st.workouts();
  const [filter, setFilter] = useState<string>('all');
  const [adding, setAdding] = useState(false);
  const list = filter === 'all' ? all : all.filter((w) => w.sessionId === filter);
  const groups = useMemo(() => {
    const m = new Map<string, Workout[]>();
    for (const w of list) {
      const k = w.date.slice(0, 7);
      m.set(k, [...(m.get(k) ?? []), w]);
    }
    return [...m.entries()];
  }, [list]);
  const prCount = (w: Workout) => st.derive('pr:' + w.id, () => workoutRecords(all, w).length);

  return (
    <>
      <PageHead
        title="Historique"
        sub={all.length ? plural(all.length, 'séance') + ' au total' : undefined}
        right={
          <button class="icon-btn filled accent" aria-label="Ajouter une séance passée" onClick={() => setAdding(true)}>
            <Plus size={22} />
          </button>
        }
      />
      {all.length > 0 && (
        <div class="chips" style={{ marginBottom: 4 }}>
          <button class="chip" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
            Toutes
          </button>
          {program.sessions.map((s) => (
            <button class="chip" aria-pressed={filter === s.id} onClick={() => setFilter(s.id)}>
              {s.name}
            </button>
          ))}
        </div>
      )}

      {groups.map(([month, ws]) => (
        <div>
          <div class="section-title">
            {fmtMonth(month + '-01')} · {ws.length}
          </div>
          <div class="list">
            {ws.map((w) => {
              const n = prCount(w);
              return (
                <button class="item" onClick={() => navigate(`historique/${w.id}`)}>
                  <SessionBadge index={sessionIdx(w.sessionId)} name={w.sessionName} />
                  <div class="grow">
                    <div class="t">{w.sessionName}</div>
                    <div class="s">
                      {fmtDateShort(w.date)} · {fmtDuration((w.endedAt ?? w.startedAt) - w.startedAt)} · {fmtVolume(workoutVolume(w))}
                    </div>
                  </div>
                  {n > 0 && (
                    <span class="tag warn">
                      <Trophy size={13} /> {n}
                    </span>
                  )}
                  <ChevronRight size={18} class="chev" />
                </button>
              );
            })}
          </div>
        </div>
      ))}

      {!all.length && (
        <Empty icon={<HistoryIcon size={30} />} title="Aucune séance pour l’instant">
          <p class="small">Tes séances terminées apparaîtront ici. Tu peux aussi ajouter une séance passée avec le bouton +.</p>
        </Empty>
      )}
      {all.length > 0 && !list.length && <p class="muted small mt-16" style={{ textAlign: 'center' }}>Aucune séance de ce type.</p>}

      <AddPastSheet open={adding} onClose={() => setAdding(false)} />
    </>
  );
}

function AddPastSheet(props: { open: boolean; onClose: () => void }) {
  const st = useStore();
  const program = st.program();
  const [sid, setSid] = useState(program.sessions[0]?.id ?? '');
  const [date, setDate] = useState(isoDate());
  useEffect(() => {
    if (props.open) setDate(isoDate());
  }, [props.open]);
  return (
    <Sheet open={props.open} onClose={props.onClose} title="Ajouter une séance passée">
      <p class="small muted" style={{ margin: '0 4px 12px' }}>
        Pour une séance oubliée : choisis la séance et la date, puis saisis tes séries.
      </p>
      <div class="chips wrap">
        {program.sessions.map((s) => (
          <button class="chip" aria-pressed={sid === s.id} onClick={() => setSid(s.id)}>
            {s.name}
          </button>
        ))}
      </div>
      <label class="field mt-16">
        <span>Date</span>
        <input class="input" type="date" value={date} max={isoDate()} onInput={(e) => setDate(e.currentTarget.value)} />
      </label>
      <button
        class="btn block mt-16"
        disabled={!sid || !date}
        onClick={() => {
          const w = createPastWorkout(sid, date);
          props.onClose();
          navigate(`historique/${w.id}/modifier`);
        }}
      >
        Créer et saisir les séries
      </button>
    </Sheet>
  );
}

export function WorkoutDetail(props: { id: string; mode?: string }) {
  const st = useStore();
  const w = st.get('workout', props.id);
  const [edit, setEdit] = useState(props.mode === 'modifier');
  const celebrate = props.mode === 'bravo';

  if (!w) {
    return (
      <>
        <NavBar title="Séance" fallback="historique" />
        <Empty icon={<HistoryIcon size={30} />} title="Séance introuvable" />
      </>
    );
  }
  if (w.endedAt === null) {
    navigate('seance', true);
    return null;
  }

  const all = st.workouts();
  const prs = workoutRecords(all, w);
  const settings = st.settings();

  const del = async () => {
    const ok = await confirmDialog({ title: 'Supprimer cette séance ?', message: 'Elle disparaîtra de l’historique et des statistiques.', confirm: 'Supprimer', danger: true });
    if (!ok) return;
    store.remove('workout', w.id);
    toast('Séance supprimée');
    navigate('historique', true);
  };

  const duration = Math.round(((w.endedAt ?? w.startedAt) - w.startedAt) / 60000);

  return (
    <>
      <NavBar
        title={w.sessionName}
        sub={fmtDateShort(w.date)}
        fallback="historique"
        onBack={celebrate ? () => navigate('', true) : undefined}
        right={
          <button class="btn plain sm" onClick={() => setEdit(!edit)}>
            {edit ? (
              <>
                <Check size={17} /> OK
              </>
            ) : (
              <>
                <Pencil size={16} /> Modifier
              </>
            )}
          </button>
        }
      />

      {celebrate ? (
        <div class="celebrate">
          <div class="big">
            <Check size={40} strokeWidth={3} />
          </div>
          <h1>Séance terminée !</h1>
          <p class="muted mt-4">Bien joué{settings.name ? ` ${settings.name}` : ''}. {prs.length ? `${plural(prs.length, 'record')} au compteur.` : 'Récupère bien.'}</p>
        </div>
      ) : (
        <div style={{ padding: '14px 4px 4px' }}>
          <h1 style={{ fontSize: 26, fontWeight: 760, letterSpacing: '-0.02em' }}>{fmtDateLong(w.date)}</h1>
        </div>
      )}

      <div class="stats3 mt-12">
        <div>
          <b>{fmtDuration((w.endedAt ?? w.startedAt) - w.startedAt)}</b>
          <span>Durée</span>
        </div>
        <div>
          <b>{workoutSetCount(w)}</b>
          <span>Séries</span>
        </div>
        <div>
          <b>{fmtVolume(workoutVolume(w))}</b>
          <span>Volume</span>
        </div>
      </div>

      {edit && (
        <div class="card mt-12">
          <label class="field">
            <span>Date</span>
            <input
              class="input"
              type="date"
              value={w.date}
              onInput={(e) => {
                const d = e.currentTarget.value;
                if (!d) return;
                patchWorkout(w.id, (x) => {
                  const t = new Date(x.startedAt);
                  const [y, m, dd] = d.split('-').map(Number);
                  const ns = new Date(y, m - 1, dd, t.getHours(), t.getMinutes()).getTime();
                  const len = (x.endedAt ?? x.startedAt) - x.startedAt;
                  x.date = d;
                  x.startedAt = ns;
                  x.endedAt = ns + len;
                });
              }}
            />
          </label>
          <label class="field">
            <span>Durée (minutes)</span>
            <NumField
              class="input"
              value={duration}
              onValue={(v) => v !== null && v > 0 && patchWorkout(w.id, (x) => void (x.endedAt = x.startedAt + Math.round(v) * 60000))}
            />
          </label>
        </div>
      )}

      {prs.length > 0 && (
        <div class="card mt-12">
          <div class="card-head">
            <h3>Records</h3>
          </div>
          {prs.map((r) => (
            <div class="pr">
              <span class="ico">
                <Trophy size={18} />
              </span>
              <div class="grow">
                <div style={{ fontWeight: 600 }}>{r.name}</div>
                <div class="xs muted">
                  {RECORD_LABEL[r.type]} · avant {fmtNum(r.prev, 1)}
                </div>
              </div>
              <b class="num">
                {fmtNum(r.value, 1)}
                {r.type === 'reps' ? ' reps' : ' kg'}
              </b>
            </div>
          ))}
        </div>
      )}

      {(w.note || edit) && (
        <div class="card mt-12">
          {edit ? (
            <label class="field">
              <span>Note de séance</span>
              <textarea class="textarea" value={w.note ?? ''} onInput={(e) => patchWorkout(w.id, (x) => void (x.note = e.currentTarget.value || undefined))} />
            </label>
          ) : (
            <p class="muted">{w.note}</p>
          )}
        </div>
      )}

      <div class="section-title">Exercices</div>
      {w.exercises.map((l, ei) => {
        const ds = doneSets(l);
        const prev = lastLog(all, l.exId, w.startedAt);
        let delta: number | null = null;
        if (prev && !edit) {
          if (lowerIsBetter(l.kind)) {
            const a = workingWeight(ds, l.kind);
            const b = workingWeight(doneSets(prev.log), l.kind);
            if (a !== null && b !== null) delta = b - a;
          } else if (l.kind !== 'bodyweight') {
            const a = Math.max(0, ...ds.map((s) => e1rm(s.w ?? 0, s.r ?? 0)));
            const b = Math.max(0, ...doneSets(prev.log).map((s) => e1rm(s.w ?? 0, s.r ?? 0)));
            if (a && b) delta = ((a - b) / b) * 100;
          }
        }
        return (
          <div class="card">
            <div class="card-head" style={{ marginBottom: 6 }}>
              <button class="grow" style={{ background: 'none', border: 0, padding: 0, textAlign: 'left' }} onClick={() => navigate(`exercice/${l.exId}`)}>
                <h3>{l.name}</h3>
              </button>
              {delta !== null && Math.abs(delta) >= 0.05 && (
                <span class={'tag ' + (delta > 0 ? 'ok' : '')}>
                  {delta > 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
                  {lowerIsBetter(l.kind) ? `${delta > 0 ? '−' : '+'}${fmtNum(Math.abs(delta))} kg` : `${delta > 0 ? '+' : ''}${fmtNum(delta, 1)} %`}
                </span>
              )}
              {edit && (
                <button
                  class="icon-btn sm danger"
                  aria-label="Retirer l’exercice"
                  onClick={() =>
                    patchWorkout(w.id, (x) => {
                      x.exercises.splice(ei, 1);
                    })
                  }
                >
                  <Trash2 size={18} />
                </button>
              )}
            </div>
            {edit ? (
              <>
                {l.sets.map((s, si) => (
                  <div class="set-row" style={{ gridTemplateColumns: '30px 1fr 1fr 46px' }}>
                    <span class="n">{si + 1}</span>
                    <NumField value={s.w} placeholder={l.kind === 'assisted' ? 'Assist.' : 'kg'} onValue={(v) => patchWorkout(w.id, (x) => void (x.exercises[ei].sets[si].w = v))} />
                    <NumField
                      value={s.r}
                      inputMode="numeric"
                      placeholder="reps"
                      onValue={(v) =>
                        patchWorkout(w.id, (x) => {
                          const set = x.exercises[ei].sets[si];
                          set.r = v === null ? null : Math.round(v);
                          set.done = (set.r ?? 0) > 0;
                        })
                      }
                    />
                    <button
                      class="check"
                      aria-label="Supprimer la série"
                      onClick={() =>
                        patchWorkout(w.id, (x) => {
                          x.exercises[ei].sets.splice(si, 1);
                        })
                      }
                    >
                      <Minus size={20} />
                    </button>
                  </div>
                ))}
                <button
                  class="btn ghost sm mt-8"
                  onClick={() =>
                    patchWorkout(w.id, (x) => {
                      const ls = x.exercises[ei].sets;
                      ls.push({ w: ls[ls.length - 1]?.w ?? null, r: null, done: false });
                    })
                  }
                >
                  <Plus size={16} /> Série
                </button>
              </>
            ) : ds.length ? (
              ds.map((s, si) => (
                <div class="history-set">
                  <span class="n">{si + 1}</span>
                  <span>
                    <b>{fmtNum(s.w)}</b> {l.kind === 'assisted' ? 'kg d’assistance' : 'kg'} × <b>{s.r}</b>
                  </span>
                  <span class="faint xs">{l.kind !== 'assisted' && s.w ? `1RM ≈ ${fmtNum(e1rm(s.w, s.r ?? 0), 0)}` : ''}</span>
                </div>
              ))
            ) : (
              <p class="faint small">Aucune série validée.</p>
            )}
            {l.note && !edit && <p class="small muted mt-8">{l.note}</p>}
          </div>
        );
      })}

      <button class="btn danger block mt-24" onClick={del}>
        <Trash2 size={18} /> Supprimer la séance
      </button>
    </>
  );
}
