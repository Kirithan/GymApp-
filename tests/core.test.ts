import { describe, expect, it } from 'vitest';
import { Store } from '../src/lib/store';
import { memoryBackend } from '../src/lib/db';
import { memoryRemote, syncOnce } from '../src/lib/sync';
import { e1rm, nextSession, plateBreakdown, suggest, workoutRecords, setHints, warmupSets, weekStreak, muscleSets } from '../src/lib/progression';
import { workoutsCsv, makeBackup, restoreBackup } from '../src/lib/exporters';
import { legacyWorkouts } from '../src/lib/migrate';
import { defaultProgram } from '../src/lib/defaults';
import type { Workout, ExLog } from '../src/lib/types';

const log = (exId: string, sets: [number, number][], kind: ExLog['kind'] = 'plates', target = { sets: 3, repMin: 6, repMax: 8, rest: 180 }): ExLog => ({
  exId,
  name: exId,
  kind,
  target,
  sets: sets.map(([w, r]) => ({ w, r, done: true }))
});

const wk = (id: string, date: string, exercises: ExLog[], sessionId = 'a'): Workout => ({
  id,
  sessionId,
  sessionName: 'Séance ' + sessionId.toUpperCase(),
  date,
  startedAt: new Date(date + 'T18:00:00').getTime(),
  endedAt: new Date(date + 'T19:10:00').getTime(),
  exercises
});

async function newStore() {
  const s = new Store();
  await s.init(memoryBackend(null));
  return s;
}

describe('progression', () => {
  it('propose +incrément quand toutes les séries sont au haut de la fourchette', () => {
    const ws = [wk('1', '2026-11-20', [log('bench', [[60, 8], [60, 8], [60, 8]])])];
    const s = suggest(ws, 'bench', 'plates', { sets: 3, repMin: 6, repMax: 8 }, 2.5);
    expect(s.status).toBe('up');
    expect(s.weight).toBe(62.5);
  });

  it('garde la charge sinon, et propose les reps de la dernière fois', () => {
    const ws = [wk('1', '2026-11-20', [log('bench', [[60, 8], [60, 7], [60, 6]])])];
    const s = suggest(ws, 'bench', 'plates', { sets: 3, repMin: 6, repMax: 8 }, 2.5);
    expect(s.status).toBe('hold');
    expect(s.weight).toBe(60);
    const cur = log('bench', [], 'plates');
    cur.sets = [{ w: null, r: null, done: false }, { w: 62.5, r: null, done: false }, { w: null, r: null, done: false }];
    const h = setHints(cur, s);
    expect(h.map((x) => x.w)).toEqual([60, 60, 62.5]);
    expect(h.map((x) => x.r)).toEqual([8, 7, 6]);
  });

  it('réduit l’assistance aux tractions', () => {
    const ws = [wk('1', '2026-11-20', [log('chin', [[30, 8], [30, 8], [30, 8], [30, 8]], 'assisted')])];
    const s = suggest(ws, 'chin', 'assisted', { sets: 4, repMin: 5, repMax: 8 }, 2.5);
    expect(s.weight).toBe(27.5);
  });

  it('détecte les records (pas à la première séance)', () => {
    const a = wk('1', '2026-11-18', [log('bench', [[60, 8], [60, 8]])]);
    const b = wk('2', '2026-11-20', [log('bench', [[62.5, 6], [62.5, 6]])]);
    const all = [b, a];
    expect(workoutRecords(all, a)).toEqual([]);
    const prs = workoutRecords(all, b);
    expect(prs).toHaveLength(1);
    expect(prs[0].type).toBe('weight');
    expect(prs[0].value).toBe(62.5);
  });

  it('calcule e1RM, disques, échauffement', () => {
    expect(e1rm(100, 1)).toBe(100);
    expect(Math.round(e1rm(100, 8))).toBe(127);
    expect(plateBreakdown(32.5, [25, 20, 15, 10, 5, 2.5, 1.25])).toEqual({ plates: [25, 5, 2.5], rest: 0 });
    expect(plateBreakdown(3, [2.5]).rest).toBe(0.5);
    expect(warmupSets(100, true)).toEqual([{ w: 40, r: 8 }, { w: 60, r: 5 }, { w: 80, r: 3 }]);
    expect(warmupSets(10, true)).toEqual([]);
  });

  it('enchaîne les séances A → B → C → A', () => {
    const p = defaultProgram();
    expect(nextSession(p, [])!.id).toBe('a');
    expect(nextSession(p, [wk('1', '2026-11-20', [], 'b')])!.id).toBe('c');
    expect(nextSession(p, [wk('1', '2026-11-20', [], 'c')])!.id).toBe('a');
  });

  it('compte les séries par muscle et la série de semaines', () => {
    const p = defaultProgram();
    const ws = [wk('1', '2026-11-24', [log('bench', [[60, 8], [60, 8], [60, 8]]), log('curlpb', [[20, 10], [20, 10]], 'stack')])];
    const m = muscleSets(ws, p, '2026-11-24', '2026-11-30');
    expect(m.chest).toBe(3);
    expect(m.triceps).toBe(1.5);
    expect(m.biceps).toBe(2);
    const many = ['2026-11-10', '2026-11-12', '2026-11-14', '2026-11-17', '2026-11-19', '2026-11-21', '2026-11-24'].map((d, i) => wk(String(i), d, []));
    expect(weekStreak(many, 3, '2026-11-25')).toBe(2);
  });
});

describe('synchro', () => {
  it('fusionne deux appareils, dernière écriture gagnante', async () => {
    const remote = memoryRemote();
    const phone = await newStore();
    const laptop = await newStore();

    phone.saveWorkout(wk('w1', '2026-11-20', [log('bench', [[60, 8]])]));
    let r = await syncOnce(phone, remote, null);
    expect(r.pushed).toBe(1);
    expect(phone.dirtyDocs()).toHaveLength(0);

    r = await syncOnce(laptop, remote, null);
    expect(laptop.workouts()).toHaveLength(1);
    const laptopCursor = r.cursor;

    // Le programme par défaut (jamais modifié) ne doit jamais écraser celui du serveur.
    const p = phone.program();
    phone.saveProgram({ ...p, sessions: p.sessions.slice(0, 2) });
    await syncOnce(phone, remote, null);
    await syncOnce(laptop, remote, laptopCursor);
    expect(laptop.program().sessions).toHaveLength(2);

    // Suppression propagée
    phone.remove('workout', 'w1');
    await new Promise((res) => setTimeout(res, 2));
    await syncOnce(phone, remote, null);
    await syncOnce(laptop, remote, null);
    expect(laptop.workouts()).toHaveLength(0);
  });

  it('ne remplace pas une version locale plus récente', async () => {
    const remote = memoryRemote();
    const a = await newStore();
    const b = await newStore();
    a.saveSettings({ name: 'A' });
    await syncOnce(a, remote, null);
    await new Promise((res) => setTimeout(res, 5));
    b.saveSettings({ name: 'B' });
    await syncOnce(b, remote, null);
    expect(b.settings().name).toBe('B');
    await syncOnce(a, remote, null);
    expect(a.settings().name).toBe('B');
  });
});

describe('exports', () => {
  it('produit un CSV une ligne par série', () => {
    const csv = workoutsCsv([wk('1', '2026-11-20', [log('bench', [[60, 8], [62.5, 6]])])]);
    const lines = csv.trim().split('\n');
    expect(lines[0]).toMatch(/^Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps/);
    expect(lines).toHaveLength(3);
    expect(lines[2]).toContain('62.5,6');
    expect(lines[1]).toContain('1h 10m');
  });

  it('sauvegarde puis restaure', async () => {
    const a = await newStore();
    a.saveWorkout(wk('w1', '2026-11-20', [log('bench', [[60, 8]])]));
    const b = await newStore();
    const res = restoreBackup(b, JSON.parse(JSON.stringify(makeBackup(a))));
    expect(res.added).toBe(1);
    expect(b.workouts()[0].exercises[0].sets[0].w).toBe(60);
    expect(() => restoreBackup(b, { foo: 1 })).toThrow();
  });

  it('reprend l’historique de l’ancien site', () => {
    const ws = legacyWorkouts(defaultProgram(), {
      pendulum: [{ d: '2026-11-18', s: [['80', '8'], ['80', '7'], ['', ''], ['80,5', '6']] }],
      bench: [{ d: '2026-11-18', s: [['60', '8']] }],
      hack: [{ d: '2026-11-20', s: [['100', '6']] }]
    });
    expect(ws).toHaveLength(2);
    const a = ws.find((w) => w.date === '2026-11-18')!;
    expect(a.sessionId).toBe('a');
    expect(a.exercises.map((e) => e.exId)).toEqual(['pendulum', 'bench']);
    expect(a.exercises[0].sets).toHaveLength(3);
    expect(a.exercises[0].sets[2].w).toBe(80.5);
    expect(ws.find((w) => w.date === '2026-11-20')!.sessionId).toBe('c');
  });
});
