export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Date locale AAAA-MM-JJ. */
export function isoDate(d: Date | number = new Date()): string {
  const x = typeof d === 'number' ? new Date(d) : d;
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
}

export function parseDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

export function addDays(s: string, n: number): string {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return isoDate(d);
}

/** Lundi de la semaine de la date donnée. */
export function weekStart(s: string): string {
  const d = parseDate(s);
  const day = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - day);
  return isoDate(d);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 86400000);
}

const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const nf1 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

export function fmtNum(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '–';
  return (digits === 0 ? nf0 : digits === 1 ? nf1 : nf).format(n);
}

export function fmtKg(n: number | null | undefined): string {
  return n === null || n === undefined ? '–' : `${fmtNum(n)} kg`;
}

/** Volume lisible : 12 450 kg ou 12,5 t. */
export function fmtVolume(kg: number): string {
  if (kg >= 10000) return `${fmtNum(kg / 1000, 1)} t`;
  return `${fmtNum(kg, 0)} kg`;
}

export function fmtClock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  return `${m}:${pad(s % 60)}`;
}

export function fmtRest(sec: number): string {
  if (sec < 60) return `${sec} s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s ? `${m} min ${pad(s)}` : `${m} min`;
}

export function fmtDuration(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60000));
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${pad(min % 60)}`;
}

const dfLong = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const dfShort = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
const dfDay = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
const dfMonth = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' });
const dfTime = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });

export const fmtDateLong = (s: string) => capitalize(dfLong.format(parseDate(s)));
export const fmtDateShort = (s: string) => dfShort.format(parseDate(s));
export const fmtDay = (s: string) => dfDay.format(parseDate(s));
export const fmtMonth = (s: string) => capitalize(dfMonth.format(parseDate(s)));
export const fmtTime = (ms: number) => dfTime.format(new Date(ms));

export function relativeDay(s: string, today = isoDate()): string {
  const d = daysBetween(s, today);
  if (d === 0) return 'Aujourd’hui';
  if (d === 1) return 'Hier';
  if (d > 1 && d < 7) return `Il y a ${d} jours`;
  return fmtDateShort(s);
}

export function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Lit un nombre saisi en français (virgule acceptée). */
export function parseNum(v: string): number | null {
  const t = v.replace(/\s/g, '').replace(',', '.');
  if (t === '' || t === '.' || t === '-') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Valeur affichée dans un champ (virgule décimale). */
export function numInput(n: number | null | undefined): string {
  if (n === null || n === undefined) return '';
  return String(n).replace('.', ',');
}

export function clamp(n: number, a: number, b: number) {
  return Math.min(b, Math.max(a, n));
}

export function roundTo(n: number, step: number) {
  return Math.round(n / step) * step;
}

export function slug(s: string): string {
  return (
    s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32) || 'exercice'
  );
}

export function plural(n: number, one: string, many = one + 's') {
  return `${fmtNum(n, 0)} ${n > 1 ? many : one}`;
}
