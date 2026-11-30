import type { ExLog, Kind, Muscle, Program, SessionDef, SessionItem, SetLog, Settings, Workout } from './types';
import { fmtNum, isoDate, daysBetween, roundTo, weekStart, addDays } from './utils';

/* ---------- Bases ---------- */

/** Séries réellement faites (validées, avec des reps). */
export const doneSets = (l: ExLog): SetLog[] => l.sets.filter((s) => s.done && (s.r ?? 0) > 0);

/** Moins de charge = mieux pour l'assistance. */
export const lowerIsBetter = (k: Kind) => k === 'assisted';

/** Le volume (kg × reps) n'a de sens que pour les exercices chargés. */
export const loadsVolume = (k: Kind) => k === 'plates' || k === 'stack' || k === 'free';

/** 1RM estimé, formule d'Epley. */
export function e1rm(w: number, r: number): number {
  if (!w || r <= 0) return 0;
  if (r === 1) return w;
  return w * (1 + r / 30);
}

export function logVolume(l: ExLog): number {
  if (!loadsVolume(l.kind)) return 0;
  return doneSets(l).reduce((a, s) => a + (s.w ?? 0) * (s.r ?? 0), 0);
}

export function workoutVolume(w: Workout): number {
  return w.exercises.reduce((a, l) => a + logVolume(l), 0);
}

export function workoutSetCount(w: Workout): number {
  return w.exercises.reduce((a, l) => a + doneSets(l).length, 0);
}

export function workoutTotalSets(w: Workout): number {
  return w.exercises.reduce((a, l) => a + l.sets.length, 0);
}

/** Charge de référence d'une liste de séries : la plus lourde (ou la plus faible assistance). */
export function workingWeight(sets: SetLog[], kind: Kind): number | null {
  const ws = sets.map((s) => s.w).filter((w): w is number => w !== null);
  if (!ws.length) return null;
  return lowerIsBetter(kind) ? Math.min(...ws) : Math.max(...ws);
}

/* ---------- Dernière séance & suggestion ---------- */

/** Dernière séance terminée contenant l'exercice (workouts triés du plus récent au plus ancien). */
export function lastLog(workouts: Workout[], exId: string, beforeTs = Infinity): { workout: Workout; log: ExLog } | null {
  for (const w of workouts) {
    if (w.endedAt === null || w.startedAt >= beforeTs) continue;
    const log = w.exercises.find((l) => l.exId === exId && doneSets(l).length > 0);
    if (log) return { workout: w, log };
  }
  return null;
}

export interface Suggestion {
  weight: number | null;
  status: 'up' | 'hold' | 'new';
  /** Séries faites la dernière fois. */
  prev: SetLog[];
  prevDate: string | null;
  delta: number;
  message: string;
}

export function suggest(
  workouts: Workout[],
  exId: string,
  kind: Kind,
  target: { sets: number; repMin: number; repMax: number },
  increment: number,
  beforeTs = Infinity
): Suggestion {
  const last = lastLog(workouts, exId, beforeTs);
  if (!last) {
    return {
      weight: null,
      status: 'new',
      prev: [],
      prevDate: null,
      delta: 0,
      message: kind === 'assisted' ? 'Première fois : trouve l’assistance qui te laisse ' + target.repMin + ' à ' + target.repMax + ' reps.' : 'Première fois : trouve une charge pour ' + target.repMin + ' à ' + target.repMax + ' reps.'
    };
  }
  const done = doneSets(last.log);
  const ww = workingWeight(done, kind);
  const allHit = done.length >= target.sets && done.every((s) => (s.r ?? 0) >= target.repMax);
  const unit = kind === 'assisted' ? 'Assistance' : kind === 'bodyweight' ? 'Lest' : 'Charge';

  if (allHit && ww !== null) {
    if (lowerIsBetter(kind)) {
      const next = Math.max(0, roundTo(ww - increment, 0.25));
      return {
        weight: next,
        status: 'up',
        prev: done,
        prevDate: last.workout.date,
        delta: next - ww,
        message: next === 0 ? 'Toutes les séries au max : passe en tractions strictes !' : `${unit} : ${fmtNum(next)} kg (−${fmtNum(ww - next)}).`
      };
    }
    const next = roundTo(ww + increment, 0.25);
    return {
      weight: next,
      status: 'up',
      prev: done,
      prevDate: last.workout.date,
      delta: increment,
      message: `Haut de fourchette partout : ${fmtNum(next)} kg (+${fmtNum(increment)}).`
    };
  }

  const missing = done.filter((s) => (s.r ?? 0) < target.repMax).length;
  return {
    weight: ww,
    status: 'hold',
    prev: done,
    prevDate: last.workout.date,
    delta: 0,
    message:
      ww === null
        ? 'Vise le haut de la fourchette sur chaque série.'
        : `Garde ${fmtNum(ww)} kg, vise +1 rep${missing > 1 ? ` sur ${missing} séries` : ''}.`
  };
}

/** Valeurs proposées (placeholders) pour chaque série d'un exercice en cours. */
export function setHints(log: ExLog, sug: Suggestion): { w: number | null; r: number | null }[] {
  let carryW: number | null = sug.weight;
  return log.sets.map((s, i) => {
    const prev = sug.prev[i];
    const hintW = carryW;
    if (s.w !== null) carryW = s.w;
    let r: number | null;
    if (sug.status === 'up') r = log.target.repMin;
    else if (prev?.r) r = prev.r;
    else r = log.target.repMin;
    return { w: hintW, r };
  });
}

/* ---------- Échauffement & disques ---------- */

export function warmupSets(weight: number | null, first: boolean, step = 2.5): { w: number; r: number }[] {
  if (!weight || weight < 15) return [];
  const scheme = first
    ? [
        { p: 0.4, r: 8 },
        { p: 0.6, r: 5 },
        { p: 0.8, r: 3 }
      ]
    : [{ p: 0.6, r: 5 }];
  const out: { w: number; r: number }[] = [];
  for (const { p, r } of scheme) {
    const w = roundTo(weight * p, step);
    if (w > 0 && !out.some((o) => o.w === w)) out.push({ w, r });
  }
  return out;
}

/** Disques à mettre de chaque côté (méthode gloutonne). */
export function plateBreakdown(perSide: number, plates: number[]): { plates: number[]; rest: number } {
  const sorted = [...plates].filter((p) => p > 0).sort((a, b) => b - a);
  const out: number[] = [];
  let left = Math.round(perSide * 1000) / 1000;
  for (const p of sorted) {
    while (left + 1e-9 >= p) {
      out.push(p);
      left = Math.round((left - p) * 1000) / 1000;
    }
  }
  return { plates: out, rest: left };
}

/* ---------- Records ---------- */

export interface Bests {
  weight: number | null;
  e1rm: number;
  volume: number;
  reps: number;
}

export function bestsFor(workouts: Workout[], exId: string, kind: Kind, beforeTs = Infinity): Bests | null {
  let found = false;
  const b: Bests = { weight: null, e1rm: 0, volume: 0, reps: 0 };
  for (const w of workouts) {
    if (w.endedAt === null || w.startedAt >= beforeTs) continue;
    for (const l of w.exercises) {
      if (l.exId !== exId) continue;
      const ds = doneSets(l);
      if (!ds.length) continue;
      found = true;
      b.volume = Math.max(b.volume, logVolume(l));
      for (const s of ds) {
        const r = s.r ?? 0;
        b.reps = Math.max(b.reps, r);
        if (s.w !== null) {
          if (b.weight === null) b.weight = s.w;
          else b.weight = lowerIsBetter(kind) ? Math.min(b.weight, s.w) : Math.max(b.weight, s.w);
          if (!lowerIsBetter(kind)) b.e1rm = Math.max(b.e1rm, e1rm(s.w, r));
        }
      }
    }
  }
  return found ? b : null;
}

export type RecordType = 'weight' | 'e1rm' | 'volume' | 'reps' | 'assist';

export interface PR {
  exId: string;
  name: string;
  type: RecordType;
  value: number;
  prev: number;
  date: string;
  workoutId: string;
}

export const RECORD_LABEL: Record<RecordType, string> = {
  weight: 'Charge max',
  e1rm: '1RM estimé',
  volume: 'Volume',
  reps: 'Reps max',
  assist: 'Assistance min'
};

/** Records battus pendant une séance (un par exercice, le plus parlant). */
export function workoutRecords(all: Workout[], w: Workout): PR[] {
  const out: PR[] = [];
  for (const l of w.exercises) {
    const ds = doneSets(l);
    if (!ds.length) continue;
    const prior = bestsFor(all, l.exId, l.kind, w.startedAt);
    if (!prior) continue;
    const cur = bestsFor([{ ...w, endedAt: w.endedAt ?? w.startedAt, exercises: [l] }], l.exId, l.kind)!;
    const base = { exId: l.exId, name: l.name, date: w.date, workoutId: w.id };
    if (l.kind === 'assisted') {
      if (cur.weight !== null && prior.weight !== null && cur.weight < prior.weight) out.push({ ...base, type: 'assist', value: cur.weight, prev: prior.weight });
      else if (cur.reps > prior.reps) out.push({ ...base, type: 'reps', value: cur.reps, prev: prior.reps });
    } else if (l.kind === 'bodyweight') {
      if (cur.weight !== null && prior.weight !== null && cur.weight > prior.weight) out.push({ ...base, type: 'weight', value: cur.weight, prev: prior.weight });
      else if (cur.reps > prior.reps) out.push({ ...base, type: 'reps', value: cur.reps, prev: prior.reps });
    } else {
      if (cur.weight !== null && prior.weight !== null && cur.weight > prior.weight) out.push({ ...base, type: 'weight', value: cur.weight, prev: prior.weight });
      else if (cur.e1rm > prior.e1rm + 0.05) out.push({ ...base, type: 'e1rm', value: cur.e1rm, prev: prior.e1rm });
      else if (cur.volume > prior.volume + 0.05) out.push({ ...base, type: 'volume', value: cur.volume, prev: prior.volume });
    }
  }
  return out;
}

/** Derniers records, toutes séances confondues. */
export function recentRecords(workouts: Workout[], limit = 6): PR[] {
  const out: PR[] = [];
  for (const w of workouts) {
    out.push(...workoutRecords(workouts, w));
    if (out.length >= limit) break;
  }
  return out.slice(0, limit);
}

/* ---------- Séries temporelles ---------- */

export interface ExPoint {
  date: string;
  t: number;
  workoutId: string;
  e1rm: number;
  top: number | null;
  volume: number;
  reps: number;
  sets: SetLog[];
}

/** Historique d'un exercice, du plus ancien au plus récent. */
export function exerciseSeries(workouts: Workout[], exId: string): ExPoint[] {
  const out: ExPoint[] = [];
  for (const w of workouts) {
    if (w.endedAt === null) continue;
    for (const l of w.exercises) {
      if (l.exId !== exId) continue;
      const ds = doneSets(l);
      if (!ds.length) continue;
      out.push({
        date: w.date,
        t: w.startedAt,
        workoutId: w.id,
        e1rm: Math.max(0, ...ds.map((s) => (s.w ? e1rm(s.w, s.r ?? 0) : 0))),
        top: workingWeight(ds, l.kind),
        volume: logVolume(l),
        reps: ds.reduce((a, s) => a + (s.r ?? 0), 0),
        sets: ds
      });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

/* ---------- Programme & planning ---------- */

export function nextSession(program: Program, workouts: Workout[]): SessionDef | null {
  const ss = program.sessions;
  if (!ss.length) return null;
  const last = workouts.find((w) => w.endedAt !== null && ss.some((s) => s.id === w.sessionId));
  if (!last) return ss[0];
  const i = ss.findIndex((s) => s.id === last.sessionId);
  return ss[(i + 1) % ss.length];
}

/** Durée estimée d'une séance, en secondes (≈45 s par série + repos + 5 min d'échauffement). */
export function estimateDuration(items: SessionItem[]): number {
  const work = items.reduce((a, i) => a + i.sets * 45 + Math.max(0, i.sets - 1) * i.rest + 60, 0);
  return work + 5 * 60;
}

export function deloadSets(sets: number) {
  return Math.max(1, Math.round(sets * 0.6));
}

export function deloadActive(s: Settings, today = isoDate()) {
  return !!s.deloadUntil && s.deloadUntil >= today;
}

/** Semaines d'entraînement depuis la dernière décharge (ou la première séance). */
export function weeksSinceDeload(s: Settings, workouts: Workout[], today = isoDate()): number {
  const first = workouts.length ? workouts[workouts.length - 1].date : null;
  const from = s.lastDeload ?? first;
  if (!from) return 0;
  return Math.floor(daysBetween(from, today) / 7);
}

/** Séries par muscle (principal = 1, secondaires = 0,5) entre deux dates incluses. */
export function muscleSets(workouts: Workout[], program: Program, from: string, to: string): Record<Muscle, number> {
  const out = {} as Record<Muscle, number>;
  for (const w of workouts) {
    if (w.endedAt === null || w.date < from || w.date > to) continue;
    for (const l of w.exercises) {
      const n = doneSets(l).length;
      if (!n) continue;
      const muscles = program.exercises[l.exId]?.muscles ?? [];
      muscles.forEach((m, i) => {
        out[m] = (out[m] ?? 0) + n * (i === 0 ? 1 : 0.5);
      });
    }
  }
  return out;
}

/** Séances par semaine (lundi → dimanche) sur les n dernières semaines. */
export function weeklyCounts(workouts: Workout[], weeks: number, today = isoDate()): { week: string; count: number }[] {
  const start = weekStart(today);
  const out: { week: string; count: number }[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const wk = addDays(start, -7 * i);
    const end = addDays(wk, 6);
    out.push({ week: wk, count: workouts.filter((w) => w.endedAt !== null && w.date >= wk && w.date <= end).length });
  }
  return out;
}

/** Nombre de semaines consécutives (jusqu'à cette semaine) où l'objectif hebdo est atteint. */
export function weekStreak(workouts: Workout[], target: number, today = isoDate()): number {
  const counts = weeklyCounts(workouts, 104, today);
  let streak = 0;
  for (let i = counts.length - 1; i >= 0; i--) {
    const isCurrent = i === counts.length - 1;
    if (counts[i].count >= target) streak++;
    else if (isCurrent) continue; // la semaine en cours n'est pas finie
    else break;
  }
  return streak;
}
