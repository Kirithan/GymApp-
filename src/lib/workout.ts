import type { ExLog, ExerciseDef, SessionItem, SetLog, Workout } from './types';
import { store } from './store';
import { deloadActive, deloadSets, doneSets, setHints, suggest } from './progression';
import { isoDate, uid } from './utils';

const emptySet = (): SetLog => ({ w: null, r: null, done: false });

export function makeLog(def: ExerciseDef, item: Pick<SessionItem, 'sets' | 'repMin' | 'repMax' | 'rest'>, deload = false): ExLog {
  const sets = deload ? deloadSets(item.sets) : item.sets;
  return {
    exId: def.id,
    name: def.name,
    kind: def.kind,
    target: { sets, repMin: item.repMin, repMax: item.repMax, rest: item.rest },
    sets: Array.from({ length: sets }, emptySet)
  };
}

/** Démarre (ou reprend) une séance du programme. */
export function startWorkout(sessionId: string, date = isoDate()): Workout {
  const active = store.activeWorkout();
  if (active) return active;
  const program = store.program();
  const session = program.sessions.find((s) => s.id === sessionId) ?? program.sessions[0];
  const deload = deloadActive(store.settings());
  const now = Date.now();
  const w: Workout = {
    id: uid(),
    sessionId: session.id,
    sessionName: session.name,
    date,
    startedAt: now,
    endedAt: null,
    exercises: session.items
      .map((it) => {
        const def = program.exercises[it.exId];
        return def ? makeLog(def, it, deload) : null;
      })
      .filter((x): x is ExLog => x !== null),
    ...(deload ? { deload: true } : {})
  };
  store.saveWorkout(w);
  return w;
}

/** Applique une modification à une séance (en cours ou passée). */
export function patchWorkout(id: string, fn: (w: Workout) => void) {
  const w = store.get('workout', id);
  if (!w) return;
  const copy = structuredClone(w);
  fn(copy);
  store.saveWorkout(copy);
}

export function setValue(wid: string, ei: number, si: number, field: 'w' | 'r', value: number | null) {
  patchWorkout(wid, (w) => {
    const s = w.exercises[ei]?.sets[si];
    if (s) s[field] = value;
  });
}

/**
 * Valide / dévalide une série. Les champs vides prennent la valeur proposée.
 * Renvoie false si la série ne peut pas être validée (pas de charge connue).
 */
export function toggleSet(wid: string, ei: number, si: number): boolean {
  const w = store.get('workout', wid);
  const log = w?.exercises[ei];
  const set = log?.sets[si];
  if (!w || !log || !set) return false;
  if (set.done) {
    patchWorkout(wid, (x) => {
      x.exercises[ei].sets[si].done = false;
    });
    return true;
  }
  const def = store.program().exercises[log.exId];
  const sug = suggest(store.workouts(), log.exId, log.kind, log.target, def?.increment ?? 2.5, w.startedAt);
  const hint = setHints(log, sug)[si];
  const wv = set.w ?? hint.w ?? (log.kind === 'bodyweight' ? 0 : null);
  const rv = set.r ?? hint.r;
  if (wv === null || rv === null) return false;
  patchWorkout(wid, (x) => {
    const s = x.exercises[ei].sets[si];
    s.w = wv;
    s.r = rv;
    s.done = true;
  });
  return true;
}

export function addSet(wid: string, ei: number) {
  patchWorkout(wid, (w) => {
    const l = w.exercises[ei];
    const last = l.sets[l.sets.length - 1];
    l.sets.push({ w: last?.w ?? null, r: null, done: false });
  });
}

export function removeSet(wid: string, ei: number, si?: number) {
  patchWorkout(wid, (w) => {
    const l = w.exercises[ei];
    if (l.sets.length <= 1) return;
    l.sets.splice(si ?? l.sets.length - 1, 1);
  });
}

export function replaceExercise(wid: string, ei: number, def: ExerciseDef) {
  patchWorkout(wid, (w) => {
    const old = w.exercises[ei];
    w.exercises[ei] = { ...makeLog(def, { ...old.target, sets: old.sets.length }), target: { ...old.target } };
  });
}

export function addExercise(wid: string, def: ExerciseDef) {
  patchWorkout(wid, (w) => {
    w.exercises.push(makeLog(def, { sets: 3, repMin: 8, repMax: 10, rest: 120 }));
  });
}

export function removeExercise(wid: string, ei: number) {
  patchWorkout(wid, (w) => {
    w.exercises.splice(ei, 1);
  });
}

export function moveExercise(wid: string, ei: number, dir: -1 | 1) {
  patchWorkout(wid, (w) => {
    const j = ei + dir;
    if (j < 0 || j >= w.exercises.length) return;
    [w.exercises[ei], w.exercises[j]] = [w.exercises[j], w.exercises[ei]];
  });
}

/**
 * Version terminée d'une séance (sans l'enregistrer) : les séries remplies
 * mais non cochées sont comptées, les séries vides sont retirées.
 */
export function finalize(src: Workout, note?: string): Workout {
  const w = structuredClone(src);
  w.endedAt = w.endedAt ?? Date.now();
  if (note !== undefined) w.note = note;
  for (const l of w.exercises) {
    for (const s of l.sets) if (!s.done && (s.r ?? 0) > 0 && (s.w !== null || l.kind === 'bodyweight')) s.done = true;
    l.sets = l.sets.filter((s) => s.done);
  }
  w.exercises = w.exercises.filter((l) => l.sets.length > 0);
  return w;
}

export function finishWorkout(wid: string, note?: string) {
  const w = store.get('workout', wid);
  if (w) store.saveWorkout(finalize(w, note));
}

export function cancelWorkout(wid: string) {
  store.remove('workout', wid);
}

/** Séance ajoutée après coup (oubli, autre salle…). */
export function createPastWorkout(sessionId: string, date: string): Workout {
  const program = store.program();
  const session = program.sessions.find((s) => s.id === sessionId) ?? program.sessions[0];
  const start = new Date(`${date}T18:00:00`).getTime();
  const w: Workout = {
    id: uid(),
    sessionId: session.id,
    sessionName: session.name,
    date,
    startedAt: start,
    endedAt: start + 70 * 60000,
    exercises: session.items
      .map((it) => {
        const def = program.exercises[it.exId];
        return def ? makeLog(def, it) : null;
      })
      .filter((x): x is ExLog => x !== null)
  };
  store.saveWorkout(w);
  return w;
}

export function progressOf(w: Workout) {
  const total = w.exercises.reduce((a, l) => a + l.sets.length, 0);
  const done = w.exercises.reduce((a, l) => a + l.sets.filter((s) => s.done).length, 0);
  return { done, total };
}

export { doneSets };
