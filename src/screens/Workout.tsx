import { useEffect, useMemo, useState } from 'preact/hooks';
import {
  ArrowDown,
  ArrowUp,
  ChartLine,
  Check,
  ChevronDown,
  Disc3,
  Ellipsis,
  Lightbulb,
  Minus,
  NotebookPen,
  Pencil,
  Plus,
  Repeat,
  Settings2,
  Timer,
  Trash2,
  TrendingUp,
  Trophy,
  X
} from 'lucide-preact';
import type { ExerciseDef, Workout } from '../lib/types';
import { useNow, useStore } from '../lib/hooks';
import { navigate } from '../lib/router';
import { store } from '../lib/store';
import { timer } from '../lib/timer';
import { unlockAudio } from '../lib/sound';
import { keepAwake } from '../lib/wakelock';
import { RECORD_LABEL, setHints, suggest, warmupSets, workoutRecords, workoutSetCount, workoutVolume } from '../lib/progression';
import {
  addExercise,
  addSet,
  cancelWorkout,
  finalize,
  finishWorkout,
  moveExercise,
  patchWorkout,
  progressOf,
  removeExercise,
  removeSet,
  replaceExercise,
  setValue,
  toggleSet
} from '../lib/workout';
import { fmtClock, fmtDuration, fmtNum, fmtRest, fmtVolume, numInput } from '../lib/utils';
import { Empty, ExImage, NumField, Sheet, confirmDialog, toast } from '../components/ui';
import { ExerciseForm, ExercisePicker, ImageViewer, PlateCalc } from '../components/exercise';

type PickerMode = { mode: 'add' } | { mode: 'replace'; ei: number } | null;

export function WorkoutScreen() {
  const st = useStore();
  const w = st.activeWorkout();
  const settings = st.settings();
  const now = useNow(1000);
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  const [picker, setPicker] = useState<PickerMode>(null);
  const [menu, setMenu] = useState<number | null>(null);
  const [plates, setPlates] = useState<{ w: number | null } | null>(null);
  const [viewer, setViewer] = useState<ExerciseDef | null>(null);
  const [editDef, setEditDef] = useState<ExerciseDef | null>(null);
  const [noteFor, setNoteFor] = useState<number | null>(null);
  const [finishing, setFinishing] = useState(false);

  useEffect(() => {
    keepAwake(!!w && settings.wakeLock);
    return () => keepAwake(false);
  }, [!!w, settings.wakeLock]);

  if (!w) {
    return (
      <div style={{ paddingTop: 60 }}>
        <Empty icon={<Timer size={30} />} title="Aucune séance en cours">
          <p class="small">Lance une séance depuis l’accueil.</p>
          <button class="btn mt-16" onClick={() => navigate('', true)}>
            Choisir une séance
          </button>
        </Empty>
      </div>
    );
  }

  const elapsed = (now - w.startedAt) / 1000;
  const over = elapsed / 60 > settings.sessionMaxMin;
  const { done, total } = progressOf(w);
  const menuLog = menu !== null ? w.exercises[menu] : null;
  const menuDef = menuLog ? st.program().exercises[menuLog.exId] : null;

  return (
    <>
      <div class="wk-head">
        <div class="bar">
          <button class="icon-btn" aria-label="Réduire la séance" onClick={() => navigate('')}>
            <ChevronDown size={26} />
          </button>
          <div class="ttl">
            <b>
              {w.sessionName}
              {w.deload ? ' · décharge' : ''}
            </b>
            <span class={over ? 'over' : ''}>
              {fmtClock(elapsed)} · {done}/{total} séries
            </span>
          </div>
          <button class="btn sm ok" onClick={() => setFinishing(true)}>
            Terminer
          </button>
        </div>
        <div class="progress">
          <i style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
        </div>
      </div>

      {w.deload && (
        <div class="banner accent" style={{ marginBottom: 12 }}>
          <Lightbulb size={18} /> Semaine de décharge : séries réduites d’environ 40 %, garde tes charges habituelles.
        </div>
      )}

      {w.exercises.map((_, ei) => (
        <ExerciseCard
          key={w.exercises[ei].exId + ei}
          w={w}
          ei={ei}
          open={!!expanded[ei]}
          onToggle={() => setExpanded((x) => ({ ...x, [ei]: !x[ei] }))}
          onMenu={() => setMenu(ei)}
          onView={setViewer}
          onPlates={(wt) => setPlates({ w: wt })}
        />
      ))}

      <button class="btn ghost block" onClick={() => setPicker({ mode: 'add' })}>
        <Plus size={18} /> Ajouter un exercice
      </button>
      <button class="btn block mt-12" onClick={() => setFinishing(true)}>
        <Check size={20} /> Terminer la séance
      </button>

      {/* Menu d'un exercice */}
      <Sheet open={menu !== null} onClose={() => setMenu(null)} title={menuLog?.name}>
        {menu !== null && menuLog && (
          <div class="list">
            <button
              class="item"
              onClick={() => {
                setPicker({ mode: 'replace', ei: menu });
                setMenu(null);
              }}
            >
              <span class="ico accent">
                <Repeat size={18} />
              </span>
              <div class="grow">
                <div class="t">Remplacer pour cette séance</div>
                <div class="s">Machine prise ? Change d’exercice sans toucher au programme.</div>
              </div>
            </button>
            {(menuLog.kind === 'plates' || menuLog.kind === 'free') && (
              <button
                class="item"
                onClick={() => {
                  const last = [...menuLog.sets].reverse().find((s) => s.w !== null);
                  setPlates({ w: last?.w ?? null });
                  setMenu(null);
                }}
              >
                <span class="ico">
                  <Disc3 size={18} />
                </span>
                <div class="t grow">Calculateur de disques</div>
              </button>
            )}
            <button class="item" onClick={() => addSet(w.id, menu)}>
              <span class="ico">
                <Plus size={18} />
              </span>
              <div class="t grow">Ajouter une série</div>
            </button>
            <button class="item" disabled={menuLog.sets.length <= 1} onClick={() => removeSet(w.id, menu)}>
              <span class="ico">
                <Minus size={18} />
              </span>
              <div class="t grow">Retirer la dernière série</div>
            </button>
            <button
              class="item"
              onClick={() => {
                setNoteFor(menu);
                setMenu(null);
              }}
            >
              <span class="ico">
                <NotebookPen size={18} />
              </span>
              <div class="t grow">Note pour cette séance</div>
            </button>
            {menuDef && (
              <button
                class="item"
                onClick={() => {
                  setEditDef(menuDef);
                  setMenu(null);
                }}
              >
                <span class="ico">
                  <Settings2 size={18} />
                </span>
                <div class="grow">
                  <div class="t">Réglages machine, consigne…</div>
                  <div class="s">Modifie l’exercice pour toutes les séances</div>
                </div>
              </button>
            )}
            <button class="item" disabled={menu === 0} onClick={() => (moveExercise(w.id, menu, -1), setMenu(menu - 1))}>
              <span class="ico">
                <ArrowUp size={18} />
              </span>
              <div class="t grow">Monter</div>
            </button>
            <button class="item" disabled={menu === w.exercises.length - 1} onClick={() => (moveExercise(w.id, menu, 1), setMenu(menu + 1))}>
              <span class="ico">
                <ArrowDown size={18} />
              </span>
              <div class="t grow">Descendre</div>
            </button>
            <button
              class="item"
              onClick={() => {
                setMenu(null);
                navigate(`exercice/${menuLog.exId}`);
              }}
            >
              <span class="ico">
                <ChartLine size={18} />
              </span>
              <div class="t grow">Voir la progression</div>
            </button>
            <button
              class="item"
              onClick={async () => {
                const ok = await confirmDialog({ title: 'Retirer cet exercice ?', message: 'Seulement pour cette séance.', confirm: 'Retirer', danger: true });
                if (ok) {
                  removeExercise(w.id, menu);
                  setMenu(null);
                }
              }}
            >
              <span class="ico danger">
                <Trash2 size={18} />
              </span>
              <div class="t grow danger">Retirer de la séance</div>
            </button>
          </div>
        )}
      </Sheet>

      <NoteSheet w={w} ei={noteFor} onClose={() => setNoteFor(null)} />

      <ExercisePicker
        open={picker !== null}
        title={picker?.mode === 'replace' ? 'Remplacer par…' : 'Ajouter un exercice'}
        onClose={() => setPicker(null)}
        onPick={(def) => {
          if (picker?.mode === 'replace') replaceExercise(w.id, picker.ei, def);
          else {
            addExercise(w.id, def);
            setTimeout(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }), 100);
          }
          setPicker(null);
        }}
      />
      <PlateCalc open={plates !== null} weight={plates?.w ?? null} onClose={() => setPlates(null)} />
      <ImageViewer def={viewer} onClose={() => setViewer(null)} />
      <ExerciseForm open={editDef !== null} def={editDef} onClose={() => setEditDef(null)} />
      <FinishSheet w={w} open={finishing} onClose={() => setFinishing(false)} />
    </>
  );
}

function focusNext(el: HTMLElement) {
  const all = Array.from(document.querySelectorAll<HTMLInputElement>('[data-nav]'));
  const i = all.indexOf(el as HTMLInputElement);
  if (i >= 0 && all[i + 1]) all[i + 1].focus();
  else el.blur();
}

function ExerciseCard(props: {
  w: Workout;
  ei: number;
  open: boolean;
  onToggle: () => void;
  onMenu: () => void;
  onView: (d: ExerciseDef) => void;
  onPlates: (w: number | null) => void;
}) {
  const { w, ei } = props;
  const st = useStore();
  const settings = st.settings();
  const log = w.exercises[ei];
  const program = st.program();
  const def = program.exercises[log.exId];
  const sug = useMemo(() => suggest(st.workouts(), log.exId, log.kind, log.target, def?.increment ?? 2.5, w.startedAt), [st.version, log.exId]);
  const hints = setHints(log, sug);
  const allDone = log.sets.length > 0 && log.sets.every((s) => s.done);
  const collapsed = allDone && !props.open;
  const item = program.sessions.find((s) => s.id === w.sessionId)?.items.find((i) => i.exId === log.exId);
  const note = item?.note || def?.note;
  const unit = log.kind === 'assisted' ? 'Assist.' : log.kind === 'bodyweight' ? 'Lest' : 'kg';
  const loaded = log.kind === 'plates' || log.kind === 'stack' || log.kind === 'free';
  const warm = loaded && !w.deload ? warmupSets(sug.weight ?? log.sets[0]?.w ?? null, ei === 0, (def?.increment ?? 2.5) >= 5 ? 5 : 2.5) : [];
  const [shake, setShake] = useState<number | null>(null);

  const onCheck = (si: number) => {
    unlockAudio();
    const wasDone = log.sets[si].done;
    if (!toggleSet(w.id, ei, si)) {
      toast(log.kind === 'assisted' ? 'Indique l’assistance de cette série' : 'Indique la charge de cette série');
      setShake(si);
      setTimeout(() => setShake(null), 400);
      document.querySelector<HTMLInputElement>(`[data-k="${ei}-${si}-w"]`)?.focus();
      return;
    }
    if (wasDone) return;
    const after = store.get('workout', w.id);
    if (!after) return;
    const everything = after.exercises.every((l) => l.sets.every((s) => s.done));
    const exDone = after.exercises[ei]?.sets.every((s) => s.done);
    if (everything) {
      timer.stop();
      toast('Dernière série validée, bravo ! Tu peux terminer la séance.', undefined, 3500);
    } else if (settings.autoRest) timer.start(log.target.rest, def?.name ?? log.name);
    if (exDone) {
      setTimeout(() => {
        const next = document.querySelectorAll('.ex-card')[ei + 1];
        next?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 450);
    }
  };

  return (
    <section class={'ex-card' + (allDone ? ' done' : '')}>
      <div class="top">
        <ExImage def={def ?? { img: null, name: log.name }} size={58} onClick={() => def && props.onView(def)} />
        <div class="grow" onClick={allDone ? props.onToggle : undefined}>
          <div class="kick">
            {ei + 1}/{w.exercises.length} · {log.target.sets} × {log.target.repMin === log.target.repMax ? log.target.repMin : `${log.target.repMin}-${log.target.repMax}`} · {fmtRest(log.target.rest)}
          </div>
          <h3>{log.name}</h3>
        </div>
        <button class="icon-btn" aria-label="Options de l’exercice" onClick={props.onMenu}>
          <Ellipsis size={22} />
        </button>
      </div>

      {collapsed ? (
        <div class="summary" onClick={props.onToggle}>
          <Check size={18} class="ok" />
          <span class="grow num">
            {log.sets.map((s) => `${fmtNum(s.w)}×${s.r}`).join(' · ')}
            {log.kind === 'assisted' ? ' (assist.)' : ' kg'}
          </span>
          <ChevronDown size={18} class="faint" />
        </div>
      ) : (
        <div class="body">
          <div class={'hint' + (sug.status === 'up' ? ' up' : '')}>
            {sug.status === 'up' ? <TrendingUp size={17} /> : <Lightbulb size={17} />}
            <span>{sug.message}</span>
          </div>
          {def?.setup && (
            <div class="hint setup">
              <Settings2 size={17} />
              <span>{def.setup}</span>
            </div>
          )}
          {note && <p class="note">{note}</p>}
          {log.note && (
            <p class="note" style={{ color: 'var(--text)' }}>
              <NotebookPen size={14} style={{ verticalAlign: '-2px' }} /> {log.note}
            </p>
          )}
          {warm.length > 0 && (
            <div class="warmup">
              <span class="tag">Échauffement</span>
              <span class="num">{warm.map((x) => `${fmtNum(x.w)} × ${x.r}`).join(' · ')}</span>
            </div>
          )}

          <div class="sets">
            <div class="sets-head">
              <span style={{ textAlign: 'center' }}>#</span>
              <span>Précédent</span>
              <span>{unit}</span>
              <span>Reps</span>
              <span />
            </div>
            {log.sets.map((s, si) => {
              const prev = sug.prev[si];
              const hint = hints[si];
              return (
                <div class={'set-row' + (s.done ? ' done' : '') + (shake === si ? ' shake' : '')}>
                  <span class="n">{si + 1}</span>
                  <span
                    class="prev"
                    onClick={() => {
                      if (!prev) return;
                      setValue(w.id, ei, si, 'w', prev.w);
                      setValue(w.id, ei, si, 'r', prev.r);
                    }}
                  >
                    {prev ? `${fmtNum(prev.w)} × ${prev.r}` : '–'}
                  </span>
                  <NumField
                    data-nav
                    data-k={`${ei}-${si}-w`}
                    value={s.w}
                    placeholder={hint.w !== null ? numInput(hint.w) : log.kind === 'bodyweight' ? '0' : '–'}
                    enterkeyhint="next"
                    aria-label={`${unit} série ${si + 1}`}
                    onValue={(v) => setValue(w.id, ei, si, 'w', v)}
                    onKeyDown={(e) => e.key === 'Enter' && focusNext(e.currentTarget)}
                  />
                  <NumField
                    data-nav
                    value={s.r}
                    inputMode="numeric"
                    placeholder={hint.r !== null ? String(hint.r) : '–'}
                    enterkeyhint={si === log.sets.length - 1 ? 'done' : 'next'}
                    aria-label={`Répétitions série ${si + 1}`}
                    onValue={(v) => setValue(w.id, ei, si, 'r', v === null ? null : Math.round(v))}
                    onKeyDown={(e) => e.key === 'Enter' && focusNext(e.currentTarget)}
                  />
                  <button class="check" aria-pressed={s.done} aria-label={s.done ? 'Annuler la validation' : 'Valider la série'} onClick={() => onCheck(si)}>
                    <Check size={22} strokeWidth={3} />
                  </button>
                </div>
              );
            })}
          </div>

          <div class="set-tools">
            <button class="btn ghost sm" onClick={() => addSet(w.id, ei)}>
              <Plus size={16} /> Série
            </button>
            <button
              class="btn ghost sm"
              onClick={() => {
                unlockAudio();
                timer.start(log.target.rest, def?.name ?? log.name);
              }}
            >
              <Timer size={16} /> {fmtRest(log.target.rest)}
            </button>
            {(log.kind === 'plates' || log.kind === 'free') && (
              <button
                class="btn ghost sm"
                onClick={() => {
                  const last = [...log.sets].reverse().find((s) => s.w !== null);
                  props.onPlates(last?.w ?? sug.weight);
                }}
              >
                <Disc3 size={16} /> Disques
              </button>
            )}
            {allDone && (
              <button class="btn plain sm" onClick={props.onToggle}>
                Replier
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function NoteSheet(props: { w: Workout; ei: number | null; onClose: () => void }) {
  const log = props.ei !== null ? props.w.exercises[props.ei] : null;
  const [text, setText] = useState('');
  useEffect(() => setText(log?.note ?? ''), [props.ei]);
  return (
    <Sheet open={props.ei !== null} onClose={props.onClose} title="Note">
      <textarea class="textarea" placeholder="Sensations, douleur, prise utilisée…" value={text} onInput={(e) => setText(e.currentTarget.value)} />
      <button
        class="btn block mt-12"
        onClick={() => {
          patchWorkout(props.w.id, (x) => {
            const l = x.exercises[props.ei!];
            if (l) l.note = text.trim() || undefined;
          });
          props.onClose();
        }}
      >
        Enregistrer
      </button>
    </Sheet>
  );
}

function FinishSheet(props: { w: Workout; open: boolean; onClose: () => void }) {
  const st = useStore();
  const [note, setNote] = useState('');
  useEffect(() => {
    if (props.open) setNote(props.w.note ?? '');
  }, [props.open]);
  if (!props.open) return null;
  const preview = finalize(props.w, note);
  const records = workoutRecords(st.workouts(), preview);
  const sets = workoutSetCount(preview);
  const empty = props.w.exercises.reduce((a, l) => a + l.sets.filter((s) => !s.done && !(s.r ?? 0)).length, 0);
  const autoCounted = props.w.exercises.reduce((a, l) => a + l.sets.filter((s) => !s.done && (s.r ?? 0) > 0).length, 0);

  const save = () => {
    finishWorkout(props.w.id, note.trim() || undefined);
    timer.stop();
    props.onClose();
    navigate(`historique/${props.w.id}/bravo`, true);
  };
  const abandon = async () => {
    const ok = await confirmDialog({ title: 'Abandonner la séance ?', message: 'Les séries saisies seront perdues.', confirm: 'Abandonner', danger: true });
    if (!ok) return;
    cancelWorkout(props.w.id);
    timer.stop();
    props.onClose();
    navigate('', true);
  };

  return (
    <Sheet open onClose={props.onClose} title="Terminer la séance">
      <div class="stats3">
        <div>
          <b>{fmtDuration(Date.now() - props.w.startedAt)}</b>
          <span>Durée</span>
        </div>
        <div>
          <b>{sets}</b>
          <span>Séries</span>
        </div>
        <div>
          <b>{fmtVolume(workoutVolume(preview))}</b>
          <span>Volume</span>
        </div>
      </div>

      {records.length > 0 && (
        <div class="card mt-12">
          <div class="card-head">
            <h3>
              {records.length} record{records.length > 1 ? 's' : ''} battu{records.length > 1 ? 's' : ''}
            </h3>
          </div>
          {records.map((r) => (
            <div class="pr">
              <span class="ico">
                <Trophy size={18} />
              </span>
              <div class="grow">
                <div style={{ fontWeight: 600 }}>{r.name}</div>
                <div class="xs muted">
                  {RECORD_LABEL[r.type]} : {fmtNum(r.value, 1)}
                  {r.type === 'reps' ? ' reps' : ' kg'} (avant {fmtNum(r.prev, 1)})
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {autoCounted > 0 && <p class="small muted mt-12">{autoCounted} série(s) remplie(s) mais non cochée(s) seront comptées.</p>}
      {empty > 0 && sets > 0 && <p class="small muted mt-8">{empty} série(s) vide(s) seront ignorées.</p>}

      {sets > 0 ? (
        <>
          <label class="field mt-16">
            <span>Note de séance</span>
            <textarea class="textarea" placeholder="Énergie, sommeil, sensations…" value={note} onInput={(e) => setNote(e.currentTarget.value)} />
          </label>
          <button class="btn block mt-16" onClick={save}>
            <Check size={20} /> Enregistrer la séance
          </button>
        </>
      ) : (
        <p class="banner mt-16">Aucune série saisie pour l’instant.</p>
      )}
      <button class="btn ghost block mt-8" onClick={props.onClose}>
        <Pencil size={17} /> Continuer la séance
      </button>
      <button class="btn danger block mt-8" onClick={abandon}>
        <X size={18} /> Abandonner la séance
      </button>
    </Sheet>
  );
}
