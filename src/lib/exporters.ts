import type { DocKind, StoredDoc, Workout } from './types';
import type { Store } from './store';
import { doneSets } from './progression';

export interface Backup {
  app: 'fonte';
  version: 1;
  exportedAt: string;
  docs: Omit<StoredDoc, 'key' | 'dirty'>[];
}

export function makeBackup(store: Store): Backup {
  return {
    app: 'fonte',
    version: 1,
    exportedAt: new Date().toISOString(),
    docs: store
      .allRaw()
      .filter((d) => d.updatedAt > 0)
      .map(({ kind, id, data, updatedAt, deleted }) => ({ kind, id, data, updatedAt, deleted }))
  };
}

const KINDS: DocKind[] = ['program', 'settings', 'workout', 'body'];

/** Fusionne une sauvegarde : la version la plus récente de chaque document gagne. */
export function restoreBackup(store: Store, raw: unknown): { added: number; skipped: number } {
  const b = raw as Partial<Backup>;
  if (!b || b.app !== 'fonte' || !Array.isArray(b.docs)) throw new Error('Ce fichier n’est pas une sauvegarde Fonte.');
  let added = 0;
  let skipped = 0;
  for (const d of b.docs) {
    if (!d || !KINDS.includes(d.kind) || typeof d.id !== 'string' || typeof d.updatedAt !== 'number') {
      skipped++;
      continue;
    }
    const local = store.raw(`${d.kind}:${d.id}`);
    if (local && local.updatedAt >= d.updatedAt) {
      skipped++;
      continue;
    }
    store.importDoc({ kind: d.kind, id: d.id, data: d.deleted ? null : (d.data as never), updatedAt: d.updatedAt, deleted: !!d.deleted });
    added++;
  }
  return { added, skipped };
}

const q = (v: string | number | null | undefined) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const pad = (n: number) => String(n).padStart(2, '0');
function stamp(ms: number) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/**
 * Export CSV au format le plus répandu (celui de Strong, importé par
 * la plupart des applis de muscu) : une ligne par série.
 */
export function workoutsCsv(workouts: Workout[]): string {
  const head = ['Date', 'Workout Name', 'Duration', 'Exercise Name', 'Set Order', 'Weight', 'Reps', 'Distance', 'Seconds', 'Notes', 'Workout Notes', 'RPE'];
  const lines = [head.join(',')];
  const sorted = [...workouts].filter((w) => w.endedAt !== null).sort((a, b) => a.startedAt - b.startedAt);
  for (const w of sorted) {
    const min = Math.round(((w.endedAt ?? w.startedAt) - w.startedAt) / 60000);
    const dur = min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min}m`;
    for (const l of w.exercises) {
      const notes = [l.kind === 'assisted' ? 'Assistance (kg)' : '', l.note ?? ''].filter(Boolean).join(' · ');
      doneSets(l).forEach((s, i) => {
        lines.push(
          [stamp(w.startedAt), w.sessionName, dur, l.name, i + 1, s.w ?? 0, s.r ?? 0, '', '', notes, w.note ?? '', ''].map(q).join(',')
        );
      });
    }
  }
  return lines.join('\n') + '\n';
}

/** Partage (mobile) ou téléchargement (ordinateur) d'un fichier généré. */
export async function saveFile(name: string, mime: string, content: string) {
  const blob = new Blob([content], { type: mime });
  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  try {
    const file = new File([blob], name, { type: mime });
    if (coarse && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
      return;
    }
  } catch (e) {
    if ((e as DOMException)?.name === 'AbortError') return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsText(file);
  });
}
