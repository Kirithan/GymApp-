import type { DocKind } from './types';
import { docKey, type Store } from './store';

/** Ligne telle que stockée côté serveur (table `docs`). */
export interface RemoteRow {
  kind: DocKind;
  id: string;
  data: unknown;
  updated_at: number;
  deleted: boolean;
  /** Numéro de révision croissant attribué par le serveur. */
  rev?: number;
}

export interface Remote {
  /** Lignes modifiées après la révision `since` (toutes si null), triées par rev. */
  pull(since: number | null): Promise<RemoteRow[]>;
  push(rows: RemoteRow[]): Promise<void>;
}

export interface SyncResult {
  cursor: number | null;
  pulled: number;
  pushed: number;
}

/**
 * Un aller-retour de synchro, « dernière écriture gagnante » par document :
 * 1. on récupère ce qui a changé sur le serveur et on garde la version la plus récente ;
 * 2. on envoie les modifications locales restantes.
 */
export async function syncOnce(store: Store, remote: Remote, cursor: number | null): Promise<SyncResult> {
  const rows = await remote.pull(cursor);
  let next = cursor;
  let pulled = 0;
  for (const r of rows) {
    const key = docKey(r.kind, r.id);
    const local = store.raw(key);
    if (!local || r.updated_at > local.updatedAt) {
      store.applyRemote({ kind: r.kind, id: r.id, data: r.deleted ? null : (r.data as never), updatedAt: r.updated_at, deleted: r.deleted });
      pulled++;
    } else if (r.updated_at === local.updatedAt) {
      store.markClean(key, local.updatedAt);
    }
    if (typeof r.rev === 'number' && (next === null || r.rev > next)) next = r.rev;
  }

  const dirty = store.dirtyDocs().filter((d) => d.updatedAt > 0);
  if (dirty.length) {
    await remote.push(
      dirty.map((d) => ({ kind: d.kind, id: d.id, data: d.data, updated_at: d.updatedAt, deleted: d.deleted }))
    );
    for (const d of dirty) store.markClean(d.key, d.updatedAt);
  }
  return { cursor: next, pulled, pushed: dirty.length };
}

/** Faux serveur en mémoire (tests et démonstration). */
export function memoryRemote(): Remote & { rows: Map<string, RemoteRow & { rev: number }> } {
  const rows = new Map<string, RemoteRow & { rev: number }>();
  let rev = 0;
  return {
    rows,
    async pull(since) {
      return [...rows.values()].filter((r) => since === null || r.rev > since).sort((a, b) => a.rev - b.rev).map((r) => structuredClone(r));
    },
    async push(list) {
      for (const r of list) {
        const key = docKey(r.kind, r.id);
        const prev = rows.get(key);
        if (prev && prev.updated_at > r.updated_at) continue; // même règle que le trigger SQL
        rows.set(key, { ...structuredClone(r), rev: ++rev });
      }
    }
  };
}
