import { useEffect, useMemo, useState } from 'preact/hooks';
import { Archive, Camera, ChevronRight, ImageOff, Plus, Search } from 'lucide-preact';
import type { ExerciseDef, Kind, Muscle } from '../lib/types';
import { BUILTIN_IMAGES, KINDS, MUSCLES } from '../lib/defaults';
import { store } from '../lib/store';
import { useStore } from '../lib/hooks';
import { plateBreakdown } from '../lib/progression';
import { fmtNum, slug } from '../lib/utils';
import { ExImage, NumField, Sheet, Switch, confirmDialog, imgSrc, toast } from './ui';

/* ---------- Choix d'un exercice ---------- */

export function ExercisePicker(props: { open: boolean; onClose: () => void; onPick: (def: ExerciseDef) => void; title?: string }) {
  const st = useStore();
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    if (props.open) setQ('');
  }, [props.open]);
  const groups = useMemo(() => {
    const all = Object.values(st.program().exercises).filter((e) => !e.archived);
    const needle = q
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '');
    const hit = (e: ExerciseDef) =>
      !needle ||
      (e.name + ' ' + e.muscles.map((m) => MUSCLES[m]).join(' '))
        .toLowerCase()
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .includes(needle);
    return (Object.keys(MUSCLES) as Muscle[])
      .map((m) => ({ m, list: all.filter((e) => (e.muscles[0] ?? 'abs') === m && hit(e)).sort((a, b) => a.name.localeCompare(b.name)) }))
      .filter((g) => g.list.length);
  }, [st.version, q]);

  return (
    <>
      <Sheet open={props.open && !creating} onClose={props.onClose} title={props.title ?? 'Choisir un exercice'}>
        <label class="row" style={{ background: 'var(--surface-2)', borderRadius: 14, padding: '0 12px', marginBottom: 12 }}>
          <Search size={18} class="faint" />
          <input class="input" style={{ background: 'transparent', padding: '12px 0', border: 0 }} placeholder="Rechercher" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
        </label>
        <button class="btn soft block" onClick={() => setCreating(true)}>
          <Plus size={18} /> Créer un exercice
        </button>
        {groups.map((g) => (
          <div>
            <div class="section-title">{MUSCLES[g.m]}</div>
            <div class="list">
              {g.list.map((e) => (
                <button class="item has-thumb" onClick={() => props.onPick(e)}>
                  <ExImage def={e} size={44} />
                  <div class="grow">
                    <div class="t">{e.name}</div>
                    <div class="s">
                      {KINDS[e.kind].label} · {e.muscles.map((m) => MUSCLES[m]).join(', ')}
                    </div>
                  </div>
                  <ChevronRight size={18} class="chev" />
                </button>
              ))}
            </div>
          </div>
        ))}
        {!groups.length && <p class="muted small mt-16" style={{ textAlign: 'center' }}>Aucun exercice trouvé.</p>}
      </Sheet>
      <ExerciseForm
        open={creating}
        def={null}
        initialName={q}
        onClose={() => setCreating(false)}
        onSaved={(d) => {
          setCreating(false);
          props.onPick(d);
        }}
      />
    </>
  );
}

/* ---------- Création / modification d'un exercice ---------- */

async function resizeImage(file: File, max = 640): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.78);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const INCREMENTS = [0.5, 1, 1.25, 2, 2.5, 5, 10];

export function ExerciseForm(props: { open: boolean; def: ExerciseDef | null; initialName?: string; onClose: () => void; onSaved?: (d: ExerciseDef) => void }) {
  const blank = (): ExerciseDef => ({ id: '', name: props.initialName ?? '', kind: 'stack', muscles: [], img: null, note: '', increment: 2.5 });
  const [d, setD] = useState<ExerciseDef>(props.def ?? blank());
  useEffect(() => {
    if (props.open) setD(props.def ? structuredClone(props.def) : blank());
  }, [props.open, props.def]);
  const set = (patch: Partial<ExerciseDef>) => setD((x) => ({ ...x, ...patch }));

  const toggleMuscle = (m: Muscle) => set({ muscles: d.muscles.includes(m) ? d.muscles.filter((x) => x !== m) : [...d.muscles, m] });

  const save = () => {
    const name = d.name.trim();
    if (!name) return toast('Donne un nom à l’exercice');
    if (!d.muscles.length) return toast('Choisis au moins un muscle');
    const p = structuredClone(store.program());
    let id = d.id;
    if (!id) {
      const base = slug(name);
      id = base;
      let n = 2;
      while (p.exercises[id]) id = `${base}-${n++}`;
    }
    const { archived: _a, ...rest } = d;
    const def: ExerciseDef = { ...rest, id, name };
    p.exercises[id] = def;
    store.saveProgram(p);
    toast(props.def ? 'Exercice modifié' : 'Exercice créé');
    props.onSaved?.(def);
    props.onClose();
  };

  const archive = async () => {
    if (!props.def) return;
    const used = store.program().sessions.some((s) => s.items.some((i) => i.exId === props.def!.id));
    const ok = await confirmDialog({
      title: 'Archiver cet exercice ?',
      message: used ? 'Il sera aussi retiré des séances du programme. Son historique est conservé.' : 'Il n’apparaîtra plus dans la liste. Son historique est conservé.',
      confirm: 'Archiver',
      danger: true
    });
    if (!ok) return;
    const p = structuredClone(store.program());
    p.exercises[props.def.id] = { ...p.exercises[props.def.id], archived: true };
    for (const s of p.sessions) s.items = s.items.filter((i) => i.exId !== props.def!.id);
    store.saveProgram(p);
    props.onClose();
  };

  return (
    <Sheet
      open={props.open}
      onClose={props.onClose}
      title={props.def ? 'Modifier l’exercice' : 'Nouvel exercice'}
      right={
        <button class="btn sm" onClick={save}>
          Enregistrer
        </button>
      }
    >
      <div class="row gap-12" style={{ alignItems: 'flex-start' }}>
        <ExImage def={d} size={88} />
        <div class="grow">
          <label class="field">
            <span>Nom</span>
            <input class="input" value={d.name} placeholder="Ex. Pec Deck" onInput={(e) => set({ name: e.currentTarget.value })} />
          </label>
        </div>
      </div>

      <div class="section-title">Photo</div>
      <div class="img-grid">
        <label class="btn ghost" style={{ aspectRatio: '1', borderRadius: 12, padding: 0, flexDirection: 'column', gap: 4, fontSize: 12 }}>
          <Camera size={22} />
          Photo
          <input
            type="file"
            accept="image/*"
            class="sr-only"
            onChange={async (e) => {
              const f = e.currentTarget.files?.[0];
              if (!f) return;
              try {
                set({ img: await resizeImage(f) });
              } catch {
                toast('Image illisible');
              }
            }}
          />
        </label>
        <button aria-pressed={!d.img} onClick={() => set({ img: null })} aria-label="Sans photo">
          <ImageOff size={22} />
        </button>
        {d.img && d.img.startsWith('data:') && (
          <button aria-pressed="true">
            <img src={d.img} alt="" />
          </button>
        )}
        {BUILTIN_IMAGES.map((b) => (
          <button aria-pressed={d.img === b.id} onClick={() => set({ img: b.id })} aria-label={b.label}>
            <img src={imgSrc(b.id)!} alt="" loading="lazy" />
          </button>
        ))}
      </div>

      <div class="section-title">Type de charge</div>
      <div class="chips wrap">
        {(Object.keys(KINDS) as Kind[]).map((k) => (
          <button class="chip sm" aria-pressed={d.kind === k} onClick={() => set({ kind: k })}>
            {KINDS[k].label}
          </button>
        ))}
      </div>
      <p class="xs muted mt-8">{KINDS[d.kind].hint}</p>

      <div class="section-title">Muscles {d.muscles.length > 0 && <span style={{ textTransform: 'none', letterSpacing: 0 }}>· principal : {MUSCLES[d.muscles[0]]}</span>}</div>
      <div class="chips wrap">
        {(Object.keys(MUSCLES) as Muscle[]).map((m) => (
          <button class="chip sm" aria-pressed={d.muscles.includes(m)} onClick={() => toggleMuscle(m)}>
            {MUSCLES[m]}
          </button>
        ))}
      </div>

      <div class="section-title">Progression</div>
      <p class="xs muted" style={{ margin: '0 4px 8px' }}>
        {d.kind === 'assisted' ? 'Assistance retirée' : 'Charge ajoutée'} quand toutes les séries atteignent le haut de la fourchette.
      </p>
      <div class="chips wrap">
        {INCREMENTS.map((v) => (
          <button class="chip sm" aria-pressed={d.increment === v} onClick={() => set({ increment: v })}>
            {fmtNum(v)} kg
          </button>
        ))}
      </div>

      <div class="section-title">Détails</div>
      <label class="field">
        <span>Consigne</span>
        <textarea class="textarea" value={d.note} placeholder="Ex. Descente contrôlée, coudes fixes." onInput={(e) => set({ note: e.currentTarget.value })} />
      </label>
      <label class="field">
        <span>Réglages de la machine</span>
        <input class="input" value={d.setup ?? ''} placeholder="Ex. Siège cran 4, dossier 2" onInput={(e) => set({ setup: e.currentTarget.value })} />
      </label>

      <button class="btn block mt-24" onClick={save}>
        Enregistrer
      </button>
      {props.def && (
        <button class="btn danger block mt-8" onClick={archive}>
          <Archive size={18} /> Archiver l’exercice
        </button>
      )}
    </Sheet>
  );
}

/* ---------- Calculateur de disques ---------- */

const PLATE_COLORS: Record<string, string> = {
  '25': '#c0352b',
  '20': '#2d5f8f',
  '15': '#c99a14',
  '10': '#2a7a57',
  '5': '#e8e5de',
  '2.5': '#3b3b3f',
  '1.25': '#9a9893',
  '0.5': '#cfcac0'
};

export function PlateCalc(props: { open: boolean; onClose: () => void; weight: number | null }) {
  const st = useStore();
  const [w, setW] = useState<number | null>(props.weight);
  const [sides, setSides] = useState(true);
  useEffect(() => {
    if (props.open) setW(props.weight);
  }, [props.open, props.weight]);
  const plates = st.settings().plates;
  const per = w ? (sides ? w / 2 : w) : 0;
  const res = plateBreakdown(per, plates);
  return (
    <Sheet open={props.open} onClose={props.onClose} title="Calculateur de disques">
      <label class="field">
        <span>Disques à ajouter (total, kg)</span>
        <NumField class="input" value={w} onValue={setW} placeholder="0" style={{ fontSize: 22, fontWeight: 700 }} />
      </label>
      <div class="setting" style={{ padding: '14px 4px' }}>
        <div class="grow">
          <div class="t">Répartir sur deux côtés</div>
          <div class="s">Machines Dual et à deux manchons</div>
        </div>
        <Switch checked={sides} onChange={setSides} label="Répartir sur deux côtés" />
      </div>
      <div class="card" style={{ background: 'var(--surface)' }}>
        <div class="label">{sides ? 'Par côté' : 'Sur le manchon'}</div>
        <div style={{ fontSize: 28, fontWeight: 760 }} class="num">
          {fmtNum(per)} kg
        </div>
        <div class="row mt-12" style={{ alignItems: 'center', minHeight: 90, gap: 3 }}>
          <div style={{ width: 26, height: 14, background: 'var(--text-3)', borderRadius: 3 }} />
          {res.plates.map((p) => {
            const hgt = 34 + Math.min(1, p / 25) * 54;
            const col = PLATE_COLORS[String(p)] ?? '#888';
            const light = p === 5 || p === 0.5;
            return (
              <div
                style={{
                  width: p >= 10 ? 22 : 15,
                  height: hgt,
                  borderRadius: 5,
                  background: col,
                  color: light ? '#333' : '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 9,
                  fontWeight: 700,
                  writingMode: 'vertical-rl'
                }}
              >
                {fmtNum(p)}
              </div>
            );
          })}
          <div style={{ flex: 1, height: 14, background: 'var(--text-3)', borderRadius: 3, minWidth: 20 }} />
        </div>
        <p class="mt-12">{res.plates.length ? res.plates.map((p) => fmtNum(p)).join(' + ') : 'Aucun disque'}</p>
        {res.rest > 0 && <p class="warn small mt-4">Il manque {fmtNum(res.rest)} kg avec tes disques.</p>}
      </div>
      <p class="xs muted mt-12">Disques disponibles : {plates.map((p) => fmtNum(p)).join(', ')} kg (modifiable dans Réglages).</p>
    </Sheet>
  );
}

/* ---------- Visionneuse ---------- */

export function ImageViewer(props: { def: ExerciseDef | null; onClose: () => void }) {
  return (
    <Sheet open={!!props.def} onClose={props.onClose} title={props.def?.name}>
      {props.def && <ExImage def={props.def} hero />}
      {props.def?.note && <p class="muted mt-12">{props.def.note}</p>}
      {props.def?.setup && <p class="warn small mt-8">Réglages : {props.def.setup}</p>}
    </Sheet>
  );
}

