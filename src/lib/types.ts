/** Façon de charger l'exercice : change l'affichage et la logique de progression. */
export type Kind = 'plates' | 'stack' | 'free' | 'assisted' | 'bodyweight';

export type Muscle =
  | 'quads'
  | 'hams'
  | 'glutes'
  | 'back'
  | 'chest'
  | 'shoulders'
  | 'biceps'
  | 'triceps'
  | 'calves'
  | 'abs';

export interface ExerciseDef {
  id: string;
  name: string;
  kind: Kind;
  /** Muscle principal en premier. */
  muscles: Muscle[];
  /** Nom de fichier dans /img (sans extension) ou data URL d'une photo. */
  img: string | null;
  /** Libellé affiché quand il n'y a pas de photo. */
  placeholder?: string;
  note: string;
  /** Réglages de la machine (siège, dossier, prise…). */
  setup?: string;
  /** Pas d'augmentation de charge, en kg. */
  increment: number;
  archived?: boolean;
}

export interface SessionItem {
  uid: string;
  exId: string;
  sets: number;
  repMin: number;
  repMax: number;
  /** Repos en secondes. */
  rest: number;
  /** Consigne propre à cette séance (sinon celle de l'exercice). */
  note?: string;
}

export interface SessionDef {
  id: string;
  name: string;
  subtitle: string;
  items: SessionItem[];
}

export interface Program {
  sessions: SessionDef[];
  exercises: Record<string, ExerciseDef>;
}

export interface SetLog {
  w: number | null;
  r: number | null;
  done: boolean;
}

export interface ExLog {
  exId: string;
  /** Copie du nom au moment de la séance (l'exercice peut être renommé ensuite). */
  name: string;
  kind: Kind;
  target: { sets: number; repMin: number; repMax: number; rest: number };
  sets: SetLog[];
  note?: string;
}

export interface Workout {
  id: string;
  sessionId: string;
  sessionName: string;
  /** Date locale AAAA-MM-JJ. */
  date: string;
  startedAt: number;
  /** null tant que la séance est en cours. */
  endedAt: number | null;
  exercises: ExLog[];
  note?: string;
  deload?: boolean;
}

export interface BodyEntry {
  date: string;
  kg: number;
}

export interface Settings {
  name: string;
  theme: 'auto' | 'light' | 'dark';
  autoRest: boolean;
  sound: boolean;
  vibrate: boolean;
  wakeLock: boolean;
  weeklyTarget: number;
  sessionMaxMin: number;
  deloadEveryWeeks: number;
  /** Disques disponibles, en kg. */
  plates: number[];
  /** Fin de la semaine de décharge en cours (AAAA-MM-JJ), ou null. */
  deloadUntil: string | null;
  /** Date de la dernière décharge terminée, pour le rappel. */
  lastDeload: string | null;
}

export type DocKind = 'program' | 'settings' | 'workout' | 'body';

export interface DocMap {
  program: Program;
  settings: Settings;
  workout: Workout;
  body: BodyEntry;
}

/** Enveloppe stockée localement et synchronisée. */
export interface StoredDoc<K extends DocKind = DocKind> {
  key: string;
  kind: K;
  id: string;
  data: DocMap[K] | null;
  /** Horodatage client (ms) de la dernière modification. 0 = valeur par défaut jamais modifiée. */
  updatedAt: number;
  deleted: boolean;
  /** Modifié localement, pas encore envoyé au serveur. */
  dirty: boolean;
}
