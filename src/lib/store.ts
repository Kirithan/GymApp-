import type { Backend } from './db';
import type { DocKind, DocMap, Program, Settings, StoredDoc, Workout, BodyEntry } from './types';
import { defaultProgram, defaultSettings } from './defaults';

type Listener = () => void;

export const docKey = (kind: DocKind, id: string) => `${kind}:${id}`;

/**
 * Source de vérité locale : tous les documents en mémoire, recopiés dans
 * IndexedDB. Chaque modification locale est marquée « dirty » pour la synchro.
 */
export class Store {
  private docs = new Map<string, StoredDoc>();
  private listeners = new Set<Listener>();
  private pending = new Map<string, StoredDoc>();
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private memo = new Map<string, { v: number; value: unknown }>();
  version = 0;
  backend: Backend | null = null;
  /** Appelé après chaque modification locale (la synchro s'y branche). */
  onLocalChange: (() => void) | null = null;

  async init(backend: Backend) {
    this.backend = backend;
    const all = await backend.loadAll();
    this.docs = new Map(all.map((d) => [d.key, d]));
    this.emit();
  }

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emit() {
    this.version++;
    for (const l of this.listeners) l();
  }

  /** Mémorise un calcul dérivé jusqu'à la prochaine modification. */
  derive<T>(name: string, fn: () => T): T {
    const m = this.memo.get(name);
    if (m && m.v === this.version) return m.value as T;
    const value = fn();
    this.memo.set(name, { v: this.version, value });
    return value;
  }

  raw(key: string) {
    return this.docs.get(key);
  }

  allRaw() {
    return [...this.docs.values()];
  }

  get<K extends DocKind>(kind: K, id: string): DocMap[K] | null {
    const d = this.docs.get(docKey(kind, id));
    return d && !d.deleted ? (d.data as DocMap[K]) : null;
  }

  list<K extends DocKind>(kind: K): DocMap[K][] {
    const out: DocMap[K][] = [];
    for (const d of this.docs.values()) if (d.kind === kind && !d.deleted && d.data) out.push(d.data as DocMap[K]);
    return out;
  }

  put<K extends DocKind>(kind: K, id: string, data: DocMap[K]) {
    const key = docKey(kind, id);
    const prev = this.docs.get(key);
    const updatedAt = Math.max(Date.now(), (prev?.updatedAt ?? 0) + 1);
    const doc: StoredDoc = { key, kind, id, data, updatedAt, deleted: false, dirty: true };
    this.write(doc);
    this.onLocalChange?.();
  }

  remove(kind: DocKind, id: string) {
    const key = docKey(kind, id);
    const prev = this.docs.get(key);
    if (!prev) return;
    const updatedAt = Math.max(Date.now(), prev.updatedAt + 1);
    this.write({ key, kind, id, data: null, updatedAt, deleted: true, dirty: true });
    this.onLocalChange?.();
  }

  /** Version venue du serveur : remplace la version locale sans la marquer à envoyer. */
  applyRemote(doc: Omit<StoredDoc, 'key' | 'dirty'>) {
    const key = docKey(doc.kind, doc.id);
    this.write({ ...doc, key, dirty: false });
  }

  /** Document importé (sauvegarde, ancien site) : gardé tel quel mais à synchroniser. */
  importDoc(doc: Omit<StoredDoc, 'key' | 'dirty'>) {
    const key = docKey(doc.kind, doc.id);
    this.write({ ...doc, key, dirty: true });
    this.onLocalChange?.();
  }

  markClean(key: string, updatedAt: number) {
    const d = this.docs.get(key);
    if (d && d.dirty && d.updatedAt === updatedAt) {
      this.docs.set(key, { ...d, dirty: false });
      this.queue(this.docs.get(key)!);
      this.emit();
    }
  }

  dirtyDocs() {
    return this.allRaw().filter((d) => d.dirty);
  }

  /** Marque tout comme à envoyer (première connexion à un compte). */
  markAllDirty() {
    for (const d of this.docs.values()) {
      if (d.updatedAt > 0 && !d.dirty) {
        const nd = { ...d, dirty: true };
        this.docs.set(d.key, nd);
        this.queue(nd);
      }
    }
    this.emit();
  }

  private write(doc: StoredDoc) {
    this.docs.set(doc.key, doc);
    this.queue(doc);
    this.emit();
  }

  private queue(doc: StoredDoc) {
    this.pending.set(doc.key, doc);
    if (!this.flushTimer) this.flushTimer = setTimeout(() => void this.flush(), 120);
  }

  async flush() {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    if (!this.pending.size || !this.backend) return;
    const batch = [...this.pending.values()];
    this.pending.clear();
    try {
      await this.backend.putMany(batch);
    } catch (e) {
      console.error('Écriture locale impossible', e);
      for (const d of batch) if (!this.pending.has(d.key)) this.pending.set(d.key, d);
    }
  }

  async clearAll() {
    this.docs.clear();
    this.pending.clear();
    await this.backend?.clear();
    this.emit();
  }

  async getMeta<T>(key: string) {
    return this.backend?.getMeta<T>(key);
  }

  async setMeta(key: string, value: unknown) {
    await this.backend?.setMeta(key, value);
  }

  /* ---------- Sélecteurs ---------- */

  program(): Program {
    return this.get('program', 'main') ?? this.derive('defaultProgram', defaultProgram);
  }

  settings(): Settings {
    return this.derive('settings', () => ({ ...defaultSettings(), ...(this.get('settings', 'main') ?? {}) }));
  }

  /** Séances terminées, la plus récente d'abord. */
  workouts(): Workout[] {
    return this.derive('workouts', () =>
      this.list('workout')
        .filter((w) => w.endedAt !== null)
        .sort((a, b) => b.startedAt - a.startedAt)
    );
  }

  activeWorkout(): Workout | null {
    return this.derive('active', () => {
      const act = this.list('workout').filter((w) => w.endedAt === null);
      act.sort((a, b) => b.startedAt - a.startedAt);
      return act[0] ?? null;
    });
  }

  bodyEntries(): BodyEntry[] {
    return this.derive('body', () => this.list('body').sort((a, b) => a.date.localeCompare(b.date)));
  }

  saveProgram(p: Program) {
    this.put('program', 'main', p);
  }

  saveSettings(patch: Partial<Settings>) {
    this.put('settings', 'main', { ...this.settings(), ...patch });
  }

  saveWorkout(w: Workout) {
    this.put('workout', w.id, w);
  }
}

export const store = new Store();
