import { useMemo, useState } from 'preact/hooks';
import { CalendarDays, ChartLine, ChevronRight, Dumbbell, Flame, Pencil, Scale, Timer, Trash2, TrendingUp } from 'lucide-preact';
import type { ExerciseDef, Kind, Muscle } from '../lib/types';
import { MUSCLES, KINDS } from '../lib/defaults';
import { useStore } from '../lib/hooks';
import { navigate } from '../lib/router';
import { store } from '../lib/store';
import { bestsFor, exerciseSeries, lowerIsBetter, muscleSets, weekStreak, workoutVolume, type ExPoint } from '../lib/progression';
import { addDays, fmtDateShort, fmtDuration, fmtNum, fmtVolume, isoDate, relativeDay, weekStart } from '../lib/utils';
import { Heatmap, LineChart, Sparkline } from '../components/charts';
import { Empty, ExImage, NavBar, NumField, PageHead, Segmented, Sheet, sessionColor, toast } from '../components/ui';
import { ExerciseForm } from '../components/exercise';

const PRIORITY: Muscle[] = ['biceps', 'triceps'];

export function ProgressScreen() {
  const st = useStore();
  const program = st.program();
  const settings = st.settings();
  const workouts = st.workouts();
  const today = isoDate();
  const [bodyOpen, setBodyOpen] = useState(false);

  const monday = weekStart(today);
  const thisWeek = workouts.filter((w) => w.date >= monday).length;
  const last30 = workouts.filter((w) => w.date >= addDays(today, -29));
  const vol30 = last30.reduce((a, w) => a + workoutVolume(w), 0);
  const avgDur = workouts.length ? workouts.slice(0, 12).reduce((a, w) => a + ((w.endedAt ?? w.startedAt) - w.startedAt), 0) / Math.min(12, workouts.length) : 0;
  const streak = weekStreak(workouts, settings.weeklyTarget);

  const days = useMemo(() => new Set(workouts.map((w) => w.date)), [workouts]);
  const dayColor = useMemo(() => {
    const m = new Map<string, string>();
    for (const w of workouts) m.set(w.date, sessionColor(Math.max(0, program.sessions.findIndex((s) => s.id === w.sessionId))));
    return m;
  }, [workouts, program]);

  // Moyenne hebdo des séries par muscle sur les 4 dernières semaines.
  const muscles = useMemo(() => {
    const raw = muscleSets(workouts, program, addDays(today, -27), today);
    return (Object.keys(MUSCLES) as Muscle[])
      .map((m) => ({ m, v: (raw[m] ?? 0) / 4 }))
      .filter((x) => x.v > 0)
      .sort((a, b) => b.v - a.v);
  }, [workouts, program]);
  const maxM = Math.max(1, ...muscles.map((x) => x.v));

  // Exercices : ceux du programme d'abord (dans l'ordre), puis les autres déjà faits.
  const exIds = useMemo(() => {
    const ids: string[] = [];
    for (const s of program.sessions) for (const i of s.items) if (!ids.includes(i.exId)) ids.push(i.exId);
    for (const w of workouts) for (const l of w.exercises) if (!ids.includes(l.exId)) ids.push(l.exId);
    return ids;
  }, [program, workouts]);

  const body = st.bodyEntries();
  const lastBody = body[body.length - 1];

  return (
    <>
      <PageHead title="Progrès" sub={workouts.length ? `Depuis le ${fmtDateShort(workouts[workouts.length - 1].date)}` : undefined} />

      <div class="kpis">
        <div class="kpi">
          <div class="v">{workouts.length}</div>
          <div class="k">
            <Dumbbell size={14} /> Séances
          </div>
        </div>
        <div class="kpi">
          <div class="v">
            {thisWeek}
            <small> / {settings.weeklyTarget}</small>
          </div>
          <div class="k">
            <CalendarDays size={14} /> Cette semaine
          </div>
        </div>
        <div class="kpi">
          <div class="v">{fmtVolume(vol30)}</div>
          <div class="k">
            <ChartLine size={14} /> Volume 30 jours
          </div>
        </div>
        <div class="kpi">
          <div class="v">
            {streak}
            <small> sem.</small>
          </div>
          <div class="k">
            <Flame size={14} /> Objectif tenu
          </div>
        </div>
      </div>

      <div class="section-title">Régularité</div>
      <div class="card">
        <Heatmap days={days} weeks={18} colorOf={(d) => dayColor.get(d)} />
        <div class="row between mt-12 xs muted">
          <span>{last30.length} séances sur 30 jours</span>
          {avgDur > 0 && (
            <span class="row gap-4">
              <Timer size={13} /> {fmtDuration(avgDur)} en moyenne
            </span>
          )}
        </div>
      </div>

      <div class="section-title">Séries par muscle · moyenne hebdo (4 sem.)</div>
      <div class="card">
        {muscles.length ? (
          <div class="bars">
            {muscles.map(({ m, v }) => (
              <div class={'b' + (PRIORITY.includes(m) ? ' prio' : '')}>
                <span class="ellipsis">{MUSCLES[m]}</span>
                <div class="track">
                  <i style={{ width: `${(v / maxM) * 100}%` }} />
                </div>
                <span class="v">{fmtNum(v, 1)}</span>
              </div>
            ))}
          </div>
        ) : (
          <p class="muted small">Pas encore de données sur les 4 dernières semaines.</p>
        )}
        <p class="xs faint mt-12">Muscle principal = 1 série, secondaire = 0,5. En couleur : les bras, ta priorité.</p>
      </div>

      <div class="section-title">Exercices</div>
      <div class="list">
        {exIds.map((id) => {
          const def = program.exercises[id];
          const series = st.derive('series:' + id, () => exerciseSeries(workouts, id));
          const logged = def ? undefined : workouts.flatMap((w) => w.exercises).find((l) => l.exId === id);
          return <ExerciseRow id={id} def={def} name={def?.name ?? logged?.name ?? id} kind={def?.kind ?? logged?.kind ?? 'stack'} series={series} />;
        })}
      </div>

      <div class="section-title">Poids de corps</div>
      <button class="card tap item" style={{ padding: 16, minHeight: 0 }} onClick={() => setBodyOpen(true)}>
        <span class="ico accent">
          <Scale size={18} />
        </span>
        <div class="grow">
          <div class="t">{lastBody ? `${fmtNum(lastBody.kg, 1)} kg` : 'Ajouter une pesée'}</div>
          <div class="s">{lastBody ? relativeDay(lastBody.date) : 'Suis ton poids pour mettre tes charges en perspective.'}</div>
        </div>
        <Sparkline values={body.slice(-12).map((b) => b.kg)} />
        <ChevronRight size={18} class="chev" />
      </button>

      <BodySheet open={bodyOpen} onClose={() => setBodyOpen(false)} />
    </>
  );
}

function metricOf(kind: Kind) {
  if (kind === 'assisted') return { key: 'top' as const, label: 'Assistance', unit: 'kg' };
  if (kind === 'bodyweight') return { key: 'reps' as const, label: 'Reps totales', unit: 'reps' };
  return { key: 'e1rm' as const, label: '1RM estimé', unit: 'kg' };
}

function ExerciseRow(props: { id: string; def?: ExerciseDef; name: string; kind: Kind; series: ExPoint[] }) {
  const { series, def } = props;
  const m = metricOf(props.kind);
  const vals = series.map((p) => (m.key === 'top' ? p.top ?? 0 : p[m.key]));
  const last = vals[vals.length - 1];
  const first = vals.length > 1 ? vals[Math.max(0, vals.length - 8)] : undefined;
  let trend: number | null = null;
  if (first !== undefined && last !== undefined && first > 0) trend = ((last - first) / first) * 100;
  const better = trend !== null && (props.kind === 'assisted' ? trend < 0 : trend > 0);
  return (
    <button class="item has-thumb" onClick={() => navigate(`exercice/${props.id}`)}>
      <ExImage def={def ?? { img: null, name: props.name }} size={44} />
      <div class="grow">
        <div class="t ellipsis">{props.name}</div>
        <div class="s ellipsis">
          {last !== undefined ? (
            <>
              {m.label} {fmtNum(last, m.key === 'reps' ? 0 : 1)} {m.unit}
              {trend !== null && Math.abs(trend) >= 0.5 && (
                <span class={better ? 'ok' : 'warn'} style={{ fontWeight: 600 }}>
                  {'\u00a0'}
                  {trend > 0 ? '+' : ''}
                  {fmtNum(trend, 0)}{'\u00a0'}%
                </span>
              )}
            </>
          ) : (
            'Pas encore fait'
          )}
        </div>
      </div>
      <Sparkline values={vals.slice(-10)} color={props.kind === 'assisted' ? 'var(--s1)' : undefined} />
      <ChevronRight size={18} class="chev" />
    </button>
  );
}

function BodySheet(props: { open: boolean; onClose: () => void }) {
  const st = useStore();
  const body = st.bodyEntries();
  const [kg, setKg] = useState<number | null>(null);
  const [date, setDate] = useState(isoDate());
  const save = () => {
    if (!kg || kg < 20 || kg > 400) return toast('Poids invalide');
    store.put('body', date, { date, kg });
    setKg(null);
    toast('Pesée enregistrée');
  };
  return (
    <Sheet open={props.open} onClose={props.onClose} title="Poids de corps">
      <div class="row gap-12">
        <label class="field grow">
          <span>Poids (kg)</span>
          <NumField class="input" value={kg} onValue={setKg} placeholder={body.length ? String(body[body.length - 1].kg).replace('.', ',') : '75'} />
        </label>
        <label class="field grow" style={{ marginTop: 0 }}>
          <span>Date</span>
          <input class="input" type="date" value={date} max={isoDate()} onInput={(e) => setDate(e.currentTarget.value)} />
        </label>
      </div>
      <button class="btn block mt-12" onClick={save}>
        Enregistrer
      </button>
      {body.length > 1 && (
        <div class="card mt-16">
          <LineChart points={body.map((b) => ({ t: new Date(b.date + 'T12:00').getTime(), y: b.kg }))} format={(v) => fmtNum(v, 1)} height={170} />
        </div>
      )}
      {body.length > 0 && (
        <div class="list mt-16">
          {[...body].reverse().map((b) => (
            <div class="item">
              <div class="grow">
                <div class="t num">{fmtNum(b.kg, 1)} kg</div>
                <div class="s">{fmtDateShort(b.date)}</div>
              </div>
              <button class="icon-btn sm" aria-label="Supprimer" onClick={() => store.remove('body', b.date)}>
                <Trash2 size={17} class="faint" />
              </button>
            </div>
          ))}
        </div>
      )}
    </Sheet>
  );
}

type MetricKey = 'e1rm' | 'top' | 'volume' | 'reps';

export function ExerciseDetail(props: { id: string }) {
  const st = useStore();
  const def = st.program().exercises[props.id];
  const workouts = st.workouts();
  const series = st.derive('series:' + props.id, () => exerciseSeries(workouts, props.id));
  const kind = def?.kind ?? workouts.flatMap((w) => w.exercises).find((l) => l.exId === props.id)?.kind ?? 'stack';
  const name = def?.name ?? workouts.flatMap((w) => w.exercises).find((l) => l.exId === props.id)?.name ?? 'Exercice';
  const options: { value: MetricKey; label: string }[] =
    kind === 'assisted'
      ? [
          { value: 'top', label: 'Assistance' },
          { value: 'reps', label: 'Reps' }
        ]
      : kind === 'bodyweight'
        ? [
            { value: 'reps', label: 'Reps' },
            { value: 'top', label: 'Lest' }
          ]
        : [
            { value: 'e1rm', label: '1RM est.' },
            { value: 'top', label: 'Charge' },
            { value: 'volume', label: 'Volume' }
          ];
  const [metric, setMetric] = useState<MetricKey>(options[0].value);
  const [editing, setEditing] = useState(false);
  const bests = bestsFor(workouts, props.id, kind);
  const unit = metric === 'reps' ? 'reps' : 'kg';
  const points = series.map((p) => ({ t: p.t, y: metric === 'top' ? p.top ?? 0 : p[metric] }));

  return (
    <>
      <NavBar
        title={name}
        fallback="progres"
        right={
          def && (
            <button class="icon-btn accent" aria-label="Modifier l’exercice" onClick={() => setEditing(true)}>
              <Pencil size={20} />
            </button>
          )
        }
      />
      <div class="mt-12">
        <ExImage def={def ?? { img: null, name }} hero />
      </div>
      <div class="row wrap gap-6 mt-12">
        <span class="tag accent">{KINDS[kind].label}</span>
        {def?.muscles.map((m) => <span class="tag">{MUSCLES[m]}</span>)}
        {def && <span class="tag">+{fmtNum(def.increment)} kg / palier</span>}
      </div>
      {def?.note && <p class="muted small mt-12">{def.note}</p>}
      {def?.setup && <p class="warn small mt-8">Réglages : {def.setup}</p>}

      {series.length ? (
        <>
          <div class="section-title">Évolution</div>
          <div class="card">
            <Segmented value={metric} options={options} onChange={setMetric} />
            <div class="mt-16">
              <LineChart points={points} format={(v) => fmtNum(v, unit === 'kg' && v < 100 ? 1 : 0)} />
            </div>
            {lowerIsBetter(kind) && metric === 'top' && <p class="xs faint mt-8">Moins d’assistance = plus fort. Objectif : 0 kg, 10 tractions strictes.</p>}
          </div>

          {bests && (
            <>
              <div class="section-title">Records</div>
              <div class="kpis">
                <div class="kpi">
                  <div class="v">
                    {fmtNum(bests.weight)}
                    <small> kg</small>
                  </div>
                  <div class="k">{kind === 'assisted' ? 'Assistance min.' : kind === 'bodyweight' ? 'Lest max.' : 'Charge max.'}</div>
                </div>
                {kind !== 'assisted' && kind !== 'bodyweight' ? (
                  <div class="kpi">
                    <div class="v">
                      {fmtNum(bests.e1rm, 1)}
                      <small> kg</small>
                    </div>
                    <div class="k">1RM estimé</div>
                  </div>
                ) : (
                  <div class="kpi">
                    <div class="v">
                      {bests.reps}
                      <small> reps</small>
                    </div>
                    <div class="k">Reps max. (1 série)</div>
                  </div>
                )}
                {kind !== 'assisted' && kind !== 'bodyweight' && (
                  <>
                    <div class="kpi">
                      <div class="v">{fmtVolume(bests.volume)}</div>
                      <div class="k">Meilleur volume</div>
                    </div>
                    <div class="kpi">
                      <div class="v">
                        {bests.reps}
                        <small> reps</small>
                      </div>
                      <div class="k">Reps max. (1 série)</div>
                    </div>
                  </>
                )}
              </div>
            </>
          )}

          <div class="section-title">Historique · {series.length}</div>
          <div class="list">
            {[...series].reverse().map((p) => (
              <button class="item" onClick={() => navigate(`historique/${p.workoutId}`)}>
                <div class="grow">
                  <div class="t">{fmtDateShort(p.date)}</div>
                  <div class="s num">{p.sets.map((s) => `${fmtNum(s.w)}×${s.r}`).join(' · ')}</div>
                </div>
                {kind !== 'assisted' && kind !== 'bodyweight' && <span class="faint xs num">{fmtNum(p.e1rm, 0)} kg</span>}
                <ChevronRight size={18} class="chev" />
              </button>
            ))}
          </div>
        </>
      ) : (
        <Empty icon={<TrendingUp size={28} />} title="Pas encore de données">
          <p class="small">Fais cet exercice dans une séance pour voir ta courbe.</p>
        </Empty>
      )}
      <ExerciseForm open={editing} def={def ?? null} onClose={() => setEditing(false)} />
    </>
  );
}

