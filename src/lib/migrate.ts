import type { ExLog, Program, Workout } from './types';
import type { Store } from './store';
import { parseNum } from './utils';

/**
 * Reprise des données de l'ancien site (index.html, clés localStorage « gym80: »).
 * Seul l'historique `h:<exercice>` contient des dates : on regroupe par jour
 * pour recréer les séances. Ne fonctionne que si l'appli est servie depuis
 * la même adresse que l'ancien site.
 */
export function findLegacy(ls: Storage = localStorage): Record<string, { d: string; s: [string, string][] }[]> {
  const out: Record<string, { d: string; s: [string, string][] }[]> = {};
  for (let i = 0; i < ls.length; i++) {
    const k = ls.key(i);
    if (!k || !k.startsWith('gym80:h:')) continue;
    try {
      const h = JSON.parse(ls.getItem(k) || '{}');
      const id = k.slice('gym80:h:'.length);
      out[id] = [h.p, h.c].filter((x) => x && typeof x.d === 'string' && Array.isArray(x.s));
    } catch {
      /* entrée illisible */
    }
  }
  return out;
}

export function legacyWorkouts(program: Program, hist: ReturnType<typeof findLegacy>): Workout[] {
  const byDate = new Map<string, { exId: string; s: [string, string][] }[]>();
  for (const [exId, entries] of Object.entries(hist)) {
    for (const e of entries) {
      const list = byDate.get(e.d) ?? [];
      if (!list.some((x) => x.exId === exId)) list.push({ exId, s: e.s });
      byDate.set(e.d, list);
    }
  }
  const out: Workout[] = [];
  for (const [date, list] of byDate) {
    // Séance qui contient le plus d'exercices de ce jour-là.
    const ranked = program.sessions
      .map((s) => ({ s, n: s.items.filter((it) => list.some((l) => l.exId === it.exId)).length }))
      .sort((a, b) => b.n - a.n);
    const session = ranked[0]?.s;
    if (!session) continue;
    const order = (id: string) => {
      const i = session.items.findIndex((it) => it.exId === id);
      return i < 0 ? 99 : i;
    };
    const exercises: ExLog[] = list
      .sort((a, b) => order(a.exId) - order(b.exId))
      .map(({ exId, s }) => {
        const def = program.exercises[exId];
        const item = session.items.find((it) => it.exId === exId);
        return {
          exId,
          name: def?.name ?? exId,
          kind: def?.kind ?? 'stack',
          target: item ? { sets: item.sets, repMin: item.repMin, repMax: item.repMax, rest: item.rest } : { sets: s.length, repMin: 8, repMax: 10, rest: 120 },
          sets: s
            .map(([w, r]) => ({ w: parseNum(w ?? ''), r: parseNum(r ?? ''), done: true }))
            .filter((x) => x.w !== null || x.r !== null)
        };
      })
      .filter((l) => l.sets.length > 0);
    if (!exercises.length) continue;
    const [y, m, d] = date.split('-').map(Number);
    const start = new Date(y, m - 1, d, 18, 0).getTime();
    out.push({
      id: `legacy-${date}`,
      sessionId: session.id,
      sessionName: session.name,
      date,
      startedAt: start,
      endedAt: start + 70 * 60000,
      exercises,
      note: 'Importée depuis l’ancien site'
    });
  }
  return out;
}

/** Importe une seule fois ; renvoie le nombre de séances créées. */
export async function importLegacy(store: Store, force = false): Promise<number> {
  if (!force && (await store.getMeta<boolean>('legacyImported'))) return 0;
  let n = 0;
  try {
    const ws = legacyWorkouts(store.program(), findLegacy());
    for (const w of ws) {
      if (store.raw(`workout:${w.id}`)) continue;
      store.saveWorkout(w);
      n++;
    }
  } catch {
    /* pas d'accès à localStorage */
  }
  await store.setMeta('legacyImported', true);
  return n;
}
