import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ChevronLeft, Dumbbell, Minus, Plus, X } from 'lucide-preact';
import type { ExerciseDef } from '../lib/types';
import { back } from '../lib/router';
import { numInput, parseNum } from '../lib/utils';

/* ---------- En-têtes ---------- */

export function PageHead(props: { title: string; sub?: ComponentChildren; right?: ComponentChildren }) {
  return (
    <header class="page-head">
      <div class="grow">
        <h1>{props.title}</h1>
        {props.sub && <p class="sub">{props.sub}</p>}
      </div>
      {props.right && <div class="row gap-4">{props.right}</div>}
    </header>
  );
}

export function NavBar(props: { title: ComponentChildren; sub?: ComponentChildren; fallback?: string; right?: ComponentChildren; onBack?: () => void }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 4);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return (
    <div class={'nav' + (scrolled ? ' scrolled' : '')}>
      <button class="icon-btn accent" aria-label="Retour" onClick={() => (props.onBack ? props.onBack() : back(props.fallback ?? ''))}>
        <ChevronLeft size={26} />
      </button>
      <div class="title ellipsis">
        {props.title}
        {props.sub && <small>{props.sub}</small>}
      </div>
      <div class="right">{props.right}</div>
    </div>
  );
}

/* ---------- Feuille du bas ---------- */

let openSheets = 0;
function lockScroll(on: boolean) {
  openSheets += on ? 1 : -1;
  document.documentElement.style.overflow = openSheets > 0 ? 'hidden' : '';
}

export function Sheet(props: { open: boolean; onClose: () => void; title?: ComponentChildren; children: ComponentChildren; right?: ComponentChildren }) {
  useEffect(() => {
    if (!props.open) return;
    lockScroll(true);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      lockScroll(false);
      window.removeEventListener('keydown', onKey);
    };
  }, [props.open]);
  if (!props.open) return null;
  return (
    <>
      <div class="backdrop" onClick={props.onClose} />
      <div class="sheet" role="dialog" aria-modal="true">
        <div class="grab" />
        <header>
          <h2>{props.title}</h2>
          {props.right}
          <button class="icon-btn filled sm" aria-label="Fermer" onClick={props.onClose}>
            <X size={18} />
          </button>
        </header>
        <div class="content">{props.children}</div>
      </div>
    </>
  );
}

/* ---------- Dialogues de confirmation ---------- */

interface DialogReq {
  title: string;
  message?: string;
  confirm?: string;
  cancel?: string;
  danger?: boolean;
  resolve: (v: boolean) => void;
}
let pushDialog: ((d: DialogReq | null) => void) | null = null;

export function confirmDialog(opts: Omit<DialogReq, 'resolve'>): Promise<boolean> {
  return new Promise((resolve) => {
    if (!pushDialog) return resolve(window.confirm(opts.title));
    pushDialog({ ...opts, resolve });
  });
}

export function DialogHost() {
  const [d, setD] = useState<DialogReq | null>(null);
  useEffect(() => {
    pushDialog = setD;
    return () => {
      pushDialog = null;
    };
  }, []);
  if (!d) return null;
  const done = (v: boolean) => {
    d.resolve(v);
    setD(null);
  };
  return (
    <>
      <div class="backdrop top" onClick={() => done(false)} />
      <div class="dialog" role="alertdialog" aria-modal="true">
        <h2>{d.title}</h2>
        {d.message && <p>{d.message}</p>}
        <div class="actions">
          <button class="btn ghost" onClick={() => done(false)}>
            {d.cancel ?? 'Annuler'}
          </button>
          <button class={'btn' + (d.danger ? ' danger-fill' : '')} style={d.danger ? { background: 'var(--danger)', color: '#fff' } : undefined} onClick={() => done(true)}>
            {d.confirm ?? 'Confirmer'}
          </button>
        </div>
      </div>
    </>
  );
}

/* ---------- Notifications ---------- */

interface ToastReq {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
  ms: number;
}
let pushToast: ((t: ToastReq) => void) | null = null;
let toastId = 0;

export function toast(text: string, action?: ToastReq['action'], ms = 2600) {
  pushToast?.({ id: ++toastId, text, action, ms });
}

/** Les notifications s'affichent l'une après l'autre (aucune n'en écrase une autre). */
export function ToastHost() {
  const [queue, setQueue] = useState<ToastReq[]>([]);
  const t = queue[0] ?? null;
  const next = () => setQueue((q) => q.slice(1));
  useEffect(() => {
    pushToast = (n) =>
      setQueue((q) => {
        if (q.some((x) => x.text === n.text)) return q;
        // Une notification qui attend se raccourcit pour ne pas bloquer la suivante.
        return [...q.slice(0, 3), n];
      });
    return () => {
      pushToast = null;
    };
  }, []);
  useEffect(() => {
    if (!t) return;
    const ms = queue.length > 1 ? Math.min(t.ms, 2200) : t.ms;
    const h = setTimeout(next, ms);
    return () => clearTimeout(h);
  }, [t?.id, queue.length > 1]);
  if (!t) return null;
  return (
    <div class="toast" role="status" key={t.id}>
      <span>{t.text}</span>
      {t.action && (
        <button
          onClick={() => {
            t.action!.run();
            next();
          }}
        >
          {t.action.label}
        </button>
      )}
    </div>
  );
}

/* ---------- Champs ---------- */

/** Champ numérique tolérant (virgule, saisie partielle) qui ne renvoie que des nombres. */
export function NumField(
  props: { value: number | null; onValue: (v: number | null) => void; placeholder?: string } & Omit<JSX.HTMLAttributes<HTMLInputElement>, 'value' | 'onInput' | 'placeholder'>
) {
  const { value, onValue, placeholder, inputMode, ...rest } = props;
  const [text, setText] = useState(numInput(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current && parseNum(text) !== value) setText(numInput(value));
  }, [value]);
  return (
    <input
      {...rest}
      type="text"
      inputMode={inputMode ?? 'decimal'}
      autoComplete="off"
      value={text}
      placeholder={placeholder}
      onFocus={(e) => {
        focused.current = true;
        (e.currentTarget as HTMLInputElement).select();
      }}
      onBlur={() => {
        focused.current = false;
        setText(numInput(parseNum(text)));
      }}
      onInput={(e) => {
        const v = (e.currentTarget as HTMLInputElement).value.replace(/[^0-9.,]/g, '');
        setText(v);
        onValue(parseNum(v));
      }}
    />
  );
}

export function Stepper(props: { value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; format?: (v: number) => string; label?: string }) {
  const step = props.step ?? 1;
  const min = props.min ?? 0;
  const max = props.max ?? 999;
  const set = (v: number) => props.onChange(Math.min(max, Math.max(min, Math.round(v * 100) / 100)));
  return (
    <div class="stepper" role="group" aria-label={props.label}>
      <button type="button" aria-label="Moins" disabled={props.value <= min} onClick={() => set(props.value - step)}>
        <Minus size={18} />
      </button>
      <output>{props.format ? props.format(props.value) : props.value}</output>
      <button type="button" aria-label="Plus" disabled={props.value >= max} onClick={() => set(props.value + step)}>
        <Plus size={18} />
      </button>
    </div>
  );
}

export function Switch(props: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" class="switch" role="switch" aria-checked={props.checked} aria-label={props.label} onClick={() => props.onChange(!props.checked)} />;
}

export function Segmented<T extends string>(props: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div class="seg" role="group">
      {props.options.map((o) => (
        <button type="button" aria-pressed={o.value === props.value} onClick={() => props.onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SettingRow(props: { title: ComponentChildren; sub?: ComponentChildren; children?: ComponentChildren }) {
  return (
    <div class="setting">
      <div class="grow">
        <div class="t">{props.title}</div>
        {props.sub && <div class="s">{props.sub}</div>}
      </div>
      {props.children}
    </div>
  );
}

/* ---------- Visuels ---------- */

export function imgSrc(img: string | null | undefined): string | null {
  if (!img) return null;
  if (img.startsWith('data:') || img.startsWith('http')) return img;
  return `img/${img}.jpg`;
}

export function ExImage(props: { def?: Pick<ExerciseDef, 'img' | 'name' | 'placeholder'> | null; size?: number; class?: string; onClick?: () => void; hero?: boolean }) {
  const src = imgSrc(props.def?.img);
  const size = props.size ?? 48;
  const style = props.hero ? undefined : { width: size, height: size };
  return (
    <div class={'exi ' + (props.hero ? 'exi-hero ' : '') + (props.class ?? '')} style={style} onClick={props.onClick}>
      {src ? (
        <img src={src} alt={props.def?.name ?? ''} loading="lazy" decoding="async" />
      ) : (
        <div class="ph">
          <Dumbbell size={props.hero ? 44 : Math.max(18, size * 0.42)} strokeWidth={1.8} />
          {props.hero && props.def?.placeholder && <span>{props.def.placeholder}</span>}
        </div>
      )}
    </div>
  );
}

export function sessionColor(i: number) {
  return `var(--s${((i % 6) + 6) % 6})`;
}

export function sessionLetter(name: string, i: number) {
  const m = name.match(/\b([A-Z])\s*$/) ?? name.match(/^S[ée]ance\s+(\S)/i);
  return (m?.[1] ?? String.fromCharCode(65 + i)).toUpperCase().slice(0, 1);
}

export function SessionBadge(props: { index: number; name: string; small?: boolean }) {
  return (
    <span class={'badge' + (props.small ? ' sm' : '')} style={{ background: sessionColor(props.index) }} aria-hidden="true">
      {sessionLetter(props.name, props.index)}
    </span>
  );
}

export function Empty(props: { icon: ComponentChildren; title: string; children?: ComponentChildren }) {
  return (
    <div class="empty">
      <div class="ico">{props.icon}</div>
      <h3>{props.title}</h3>
      {props.children}
    </div>
  );
}
