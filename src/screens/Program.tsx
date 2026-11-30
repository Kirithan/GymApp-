import { useEffect, useState } from 'preact/hooks';
import { ArrowDown, ArrowUp, BookOpen, CalendarClock, ChevronRight, Library, Pencil, Plus, Printer, RotateCcw, Trash2, TriangleAlert } from 'lucide-preact';
import type { ExerciseDef, Program, SessionDef, SessionItem } from '../lib/types';
import { KINDS, MUSCLES, RULES, defaultProgram } from '../lib/defaults';
import { useStore } from '../lib/hooks';
import { navigate } from '../lib/router';
import { store } from '../lib/store';
import { deloadActive, estimateDuration } from '../lib/progression';
import { addDays, fmtDay, fmtRest, isoDate, uid } from '../lib/utils';
import { Empty, ExImage, NavBar, PageHead, SessionBadge, Sheet, Stepper, confirmDialog, toast } from '../components/ui';
import { ExerciseForm, ExercisePicker } from '../components/exercise';

const reps = (i: Pick<SessionItem, 'repMin' | 'repMax'>) => (i.repMin === i.repMax ? `${i.repMin}` : `${i.repMin}-${i.repMax}`);

function editProgram(fn: (p: Program) => void) {
  const p = structuredClone(store.program());
  fn(p);
  store.saveProgram(p);
}

export function ProgramScreen() {
  const st = useStore();
  const program = st.program();
  const settings = st.settings();
  const deload = deloadActive(settings);
  const max = settings.sessionMaxMin;

  const addSession = () => {
    const n = program.sessions.length;
    const letter = String.fromCharCode(65 + n);
    const id = uid().slice(0, 8);
    editProgram((p) => p.sessions.push({ id, name: `Séance ${letter}`, subtitle: '', items: [] }));
    navigate(`programme/${id}`);
  };

  const reset = async () => {
    const ok = await confirmDialog({
      title: 'Réinitialiser le programme ?',
      message: 'Les séances A, B, C d’origine remplacent ton programme actuel. Ton historique est conservé.',
      confirm: 'Réinitialiser',
      danger: true
    });
    if (!ok) return;
    const def = defaultProgram();
    // Garde les exercices créés à la main (l'historique y fait référence).
    const custom = Object.fromEntries(Object.entries(program.exercises).filter(([id]) => !def.exercises[id]));
    store.saveProgram({ ...def, exercises: { ...def.exercises, ...custom } });
    toast('Programme réinitialisé');
  };

  return (
    <>
      <PageHead title="Programme" sub={`Full body · ${program.sessions.length} séances · ${Math.floor(max / 60)} h ${String(max % 60).padStart(2, '0')} max`} />

      {program.sessions.map((s, i) => {
        const dur = Math.round(estimateDuration(s.items) / 60);
        return (
          <button class="card tap" style={{ display: 'block', width: '100%', textAlign: 'left', border: 0 }} onClick={() => navigate(`programme/${s.id}`)}>
            <div class="row gap-12">
              <SessionBadge index={i} name={s.name} />
              <div class="grow">
                <h2>{s.name}</h2>
                <div class="small muted">{s.subtitle || 'Sans description'}</div>
              </div>
              <span class={'tag' + (dur > max ? ' warn' : '')}>~{dur} min</span>
              <ChevronRight size={18} class="faint" />
            </div>
            <div class="mt-12">
              {s.items.map((it, j) => {
                const d = program.exercises[it.exId];
                return (
                  <div class="row" style={{ padding: '6px 0', borderTop: j ? '1px solid var(--line)' : 0 }}>
                    <ExImage def={d} size={36} />
                    <span class="grow small ellipsis" style={{ fontWeight: 550 }}>
                      {d?.name ?? it.exId}
                    </span>
                    <span class="xs muted num" style={{ whiteSpace: 'nowrap' }}>
                      {it.sets} × {reps(it)} · {fmtRest(it.rest)}
                    </span>
                  </div>
                );
              })}
              {!s.items.length && <p class="small faint">Aucun exercice : touche pour en ajouter.</p>}
            </div>
          </button>
        );
      })}

      <button class="btn ghost block mt-12" onClick={addSession}>
        <Plus size={18} /> Ajouter une séance
      </button>

      <div class="section-title">Semaine de décharge</div>
      <div class="card">
        <div class="row gap-12">
          <span class="ico" style={{ width: 36, height: 36, borderRadius: 11, background: 'var(--accent-soft)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
            <CalendarClock size={18} />
          </span>
          <div class="grow">
            <div style={{ fontWeight: 600 }}>{deload ? `En cours jusqu’au ${fmtDay(settings.deloadUntil!)}` : 'Volume −40 % pendant 7 jours'}</div>
            <div class="xs muted">Conseillée toutes les {settings.deloadEveryWeeks} semaines. Charges inchangées, moins de séries.</div>
          </div>
        </div>
        <button
          class={'btn block mt-12 ' + (deload ? 'ghost' : 'soft')}
          onClick={() => {
            const today = isoDate();
            if (deload) store.saveSettings({ deloadUntil: null });
            else store.saveSettings({ deloadUntil: addDays(today, 6), lastDeload: today });
            toast(deload ? 'Décharge terminée' : 'Décharge activée pour 7 jours');
          }}
        >
          {deload ? 'Terminer la décharge' : 'Commencer une décharge'}
        </button>
      </div>

      <div class="section-title">Règles de progression</div>
      <div class="card">
        <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.55 }} class="small">
          {RULES.map((r) => (
            <li style={{ marginBottom: 4 }}>{r}</li>
          ))}
        </ul>
      </div>

      <div class="section-title">Outils</div>
      <div class="list">
        <a class="item" href="#/exercices">
          <span class="ico">
            <Library size={18} />
          </span>
          <div class="grow">
            <div class="t">Bibliothèque d’exercices</div>
            <div class="s">{Object.values(program.exercises).filter((e) => !e.archived).length} exercices · créer, modifier, photos</div>
          </div>
          <ChevronRight size={18} class="chev" />
        </a>
        <a class="item" href="#/imprimer">
          <span class="ico">
            <Printer size={18} />
          </span>
          <div class="grow">
            <div class="t">Imprimer ou exporter en PDF</div>
            <div class="s">Fiche du programme, comme pour 1Lift</div>
          </div>
          <ChevronRight size={18} class="chev" />
        </a>
        <button class="item" onClick={reset}>
          <span class="ico danger">
            <RotateCcw size={18} />
          </span>
          <div class="t grow danger">Réinitialiser le programme</div>
        </button>
      </div>
    </>
  );
}

/* ---------- Édition d'une séance ---------- */

export function SessionEditor(props: { id: string }) {
  const st = useStore();
  const program = st.program();
  const idx = program.sessions.findIndex((s) => s.id === props.id);
  const s = program.sessions[idx];
  const [picking, setPicking] = useState<'add' | 'replace' | null>(null);
  const [itemUid, setItemUid] = useState<string | null>(null);
  const [editDef, setEditDef] = useState<ExerciseDef | null>(null);
  const [name, setName] = useState(s?.name ?? '');
  const [sub, setSub] = useState(s?.subtitle ?? '');
  useEffect(() => {
    setName(s?.name ?? '');
    setSub(s?.subtitle ?? '');
  }, [props.id]);

  if (!s) {
    return (
      <>
        <NavBar title="Séance" fallback="programme" />
        <Empty icon={<BookOpen size={28} />} title="Séance introuvable" />
      </>
    );
  }

  const patch = (fn: (x: SessionDef) => void) =>
    editProgram((p) => {
      const x = p.sessions.find((y) => y.id === props.id);
      if (x) fn(x);
    });
  const dur = Math.round(estimateDuration(s.items) / 60);
  const max = st.settings().sessionMaxMin;
  const item = s.items.find((i) => i.uid === itemUid) ?? null;
  const itemDef = item ? program.exercises[item.exId] : null;

  const move = (i: number, d: -1 | 1) =>
    patch((x) => {
      const j = i + d;
      if (j < 0 || j >= x.items.length) return;
      [x.items[i], x.items[j]] = [x.items[j], x.items[i]];
    });

  const del = async () => {
    const ok = await confirmDialog({ title: `Supprimer ${s.name} ?`, message: 'L’historique des séances déjà faites est conservé.', confirm: 'Supprimer', danger: true });
    if (!ok) return;
    editProgram((p) => {
      p.sessions = p.sessions.filter((x) => x.id !== props.id);
    });
    navigate('programme', true);
  };

  return (
    <>
      <NavBar title={s.name} fallback="programme" />
      <div class="card mt-12">
        <label class="field">
          <span>Nom</span>
          <input
            class="input"
            value={name}
            onInput={(e) => {
              setName(e.currentTarget.value);
              patch((x) => void (x.name = e.currentTarget.value || 'Séance'));
            }}
          />
        </label>
        <label class="field">
          <span>Description</span>
          <input
            class="input"
            value={sub}
            placeholder="Ex. Squat · rowing · pecs"
            onInput={(e) => {
              setSub(e.currentTarget.value);
              patch((x) => void (x.subtitle = e.currentTarget.value));
            }}
          />
        </label>
      </div>

      <div class="section-title row between">
        <span>Exercices · {s.items.length}</span>
        <span class={dur > max ? 'warn' : ''} style={{ textTransform: 'none', letterSpacing: 0 }}>
          ~{dur} min
        </span>
      </div>
      {dur > max && (
        <div class="banner" style={{ marginBottom: 12 }}>
          <TriangleAlert size={18} /> Plus de {max} min estimées : retire une série ou raccourcis un repos.
        </div>
      )}
      {s.items.length > 0 && (
        <div class="list">
          {s.items.map((it, i) => {
            const d = program.exercises[it.exId];
            return (
              <div class="item has-thumb" style={{ paddingRight: 6 }}>
                <button class="row grow" style={{ background: 'none', border: 0, padding: 0, textAlign: 'left', gap: 12 }} onClick={() => setItemUid(it.uid)}>
                  <ExImage def={d} size={44} />
                  <div class="grow">
                    <div class="t">{d?.name ?? it.exId}</div>
                    <div class="s num">
                      {it.sets} × {reps(it)} · repos {fmtRest(it.rest)}
                    </div>
                  </div>
                </button>
                <button class="icon-btn sm" aria-label="Monter" disabled={i === 0} onClick={() => move(i, -1)}>
                  <ArrowUp size={18} />
                </button>
                <button class="icon-btn sm" aria-label="Descendre" disabled={i === s.items.length - 1} onClick={() => move(i, 1)}>
                  <ArrowDown size={18} />
                </button>
              </div>
            );
          })}
        </div>
      )}
      <button class="btn soft block mt-12" onClick={() => setPicking('add')}>
        <Plus size={18} /> Ajouter un exercice
      </button>
      <button class="btn danger block mt-24" onClick={del}>
        <Trash2 size={18} /> Supprimer la séance
      </button>

      <ExercisePicker
        open={picking !== null}
        title={picking === 'replace' ? 'Remplacer par…' : 'Ajouter un exercice'}
        onClose={() => setPicking(null)}
        onPick={(d) => {
          if (picking === 'replace' && item) {
            patch((x) => {
              const t = x.items.find((y) => y.uid === item.uid);
              if (t) {
                t.exId = d.id;
                t.note = undefined;
              }
            });
          } else {
            const nu = uid().slice(0, 8);
            const big = d.muscles[0] === 'quads' || d.muscles[0] === 'back';
            patch((x) => x.items.push({ uid: nu, exId: d.id, sets: 3, repMin: big ? 6 : 8, repMax: big ? 8 : 10, rest: big ? 180 : 120 }));
            setItemUid(nu);
          }
          setPicking(null);
        }}
      />

      <Sheet open={!!item} onClose={() => setItemUid(null)} title={itemDef?.name ?? 'Exercice'}>
        {item && (
          <>
            <div class="list">
              <button class="item has-thumb" onClick={() => setPicking('replace')}>
                <ExImage def={itemDef} size={44} />
                <div class="grow">
                  <div class="t">{itemDef?.name}</div>
                  <div class="s">{itemDef ? `${KINDS[itemDef.kind].label} · ${itemDef.muscles.map((m) => MUSCLES[m]).join(', ')}` : ''}</div>
                </div>
                <span class="tag accent">Remplacer</span>
              </button>
            </div>
            <div class="list mt-12">
              <div class="setting">
                <div class="grow t">Séries</div>
                <Stepper value={item.sets} min={1} max={10} onChange={(v) => patch((x) => void (x.items.find((y) => y.uid === item.uid)!.sets = v))} label="Séries" />
              </div>
              <div class="setting">
                <div class="grow t">Reps min.</div>
                <Stepper
                  value={item.repMin}
                  min={1}
                  max={50}
                  onChange={(v) =>
                    patch((x) => {
                      const t = x.items.find((y) => y.uid === item.uid)!;
                      t.repMin = v;
                      if (t.repMax < v) t.repMax = v;
                    })
                  }
                  label="Répétitions minimum"
                />
              </div>
              <div class="setting">
                <div class="grow t">Reps max.</div>
                <Stepper
                  value={item.repMax}
                  min={1}
                  max={50}
                  onChange={(v) =>
                    patch((x) => {
                      const t = x.items.find((y) => y.uid === item.uid)!;
                      t.repMax = v;
                      if (t.repMin > v) t.repMin = v;
                    })
                  }
                  label="Répétitions maximum"
                />
              </div>
              <div class="setting">
                <div class="grow t">Repos</div>
                <Stepper value={item.rest} min={15} max={600} step={15} format={fmtRest} onChange={(v) => patch((x) => void (x.items.find((y) => y.uid === item.uid)!.rest = v))} label="Repos" />
              </div>
            </div>
            <label class="field mt-16">
              <span>Consigne pour cette séance</span>
              <textarea
                class="textarea"
                placeholder={itemDef?.note || 'Consigne'}
                value={item.note ?? ''}
                onInput={(e) => patch((x) => void (x.items.find((y) => y.uid === item.uid)!.note = e.currentTarget.value || undefined))}
              />
            </label>
            <p class="xs faint" style={{ margin: '6px 4px 0' }}>
              Vide = consigne générale de l’exercice.
            </p>
            {itemDef && (
              <button class="btn ghost block mt-16" onClick={() => setEditDef(itemDef)}>
                <Pencil size={17} /> Modifier l’exercice
              </button>
            )}
            <button
              class="btn danger block mt-8"
              onClick={() => {
                patch((x) => {
                  x.items = x.items.filter((y) => y.uid !== item.uid);
                });
                setItemUid(null);
              }}
            >
              <Trash2 size={18} /> Retirer de la séance
            </button>
          </>
        )}
      </Sheet>
      <ExerciseForm open={editDef !== null} def={editDef} onClose={() => setEditDef(null)} />
    </>
  );
}

/* ---------- Bibliothèque ---------- */

export function LibraryScreen() {
  const st = useStore();
  const program = st.program();
  const [editing, setEditing] = useState<ExerciseDef | null | 'new'>(null);
  const [showArchived, setShowArchived] = useState(false);
  const list = Object.values(program.exercises)
    .filter((e) => showArchived || !e.archived)
    .sort((a, b) => a.name.localeCompare(b.name));
  const used = new Set(program.sessions.flatMap((s) => s.items.map((i) => i.exId)));
  const archivedCount = Object.values(program.exercises).filter((e) => e.archived).length;

  return (
    <>
      <NavBar
        title="Bibliothèque"
        fallback="programme"
        right={
          <button class="icon-btn accent" aria-label="Nouvel exercice" onClick={() => setEditing('new')}>
            <Plus size={22} />
          </button>
        }
      />
      <p class="small muted" style={{ margin: '14px 4px 12px' }}>
        Tous tes exercices. Touche-en un pour changer sa photo, son type de charge, ses muscles ou les réglages de la machine.
      </p>
      <div class="list">
        {list.map((e) => (
          <button class="item has-thumb" onClick={() => setEditing(e)}>
            <ExImage def={e} size={44} />
            <div class="grow">
              <div class="t">
                {e.name}
                {e.archived && <span class="faint"> (archivé)</span>}
              </div>
              <div class="s">
                {KINDS[e.kind].label} · {e.muscles.map((m) => MUSCLES[m]).join(', ')}
                {used.has(e.id) ? '' : ' · hors programme'}
              </div>
            </div>
            <ChevronRight size={18} class="chev" />
          </button>
        ))}
      </div>
      {archivedCount > 0 && (
        <button class="btn plain block mt-12" onClick={() => setShowArchived(!showArchived)}>
          {showArchived ? 'Masquer les archivés' : `Voir les archivés (${archivedCount})`}
        </button>
      )}
      <ExerciseForm open={editing !== null} def={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
    </>
  );
}

/* ---------- Impression ---------- */

export function PrintScreen() {
  const st = useStore();
  const program = st.program();
  const max = st.settings().sessionMaxMin;
  return (
    <div class="print-page">
      <div class="print">
        <div class="tools no-print">
          <button class="btn ghost sm" onClick={() => history.back()}>
            Retour
          </button>
          <button class="btn sm" onClick={() => window.print()}>
            <Printer size={16} /> Imprimer / PDF
          </button>
        </div>
        <h1>Programme full body, machines gym80</h1>
        <p class="lead">
          {program.sessions.length} séances par semaine, charges lourdes, {Math.floor(max / 60)} h {String(max % 60).padStart(2, '0')} maximum par séance, sans supersets.
        </p>
        {program.sessions.map((s) => (
          <section>
            <h2>{s.name}</h2>
            <p class="s">{s.subtitle}</p>
            <table>
              <thead>
                <tr>
                  <th style={{ width: 28 }}>#</th>
                  <th>Exercice</th>
                  <th style={{ width: 92 }}>Séries x reps</th>
                  <th style={{ width: 70 }}>Repos</th>
                  <th>Consigne</th>
                </tr>
              </thead>
              <tbody>
                {s.items.map((it, i) => {
                  const d = program.exercises[it.exId];
                  return (
                    <tr>
                      <td>{i + 1}</td>
                      <td>
                        <b>{d?.name ?? it.exId}</b>
                      </td>
                      <td>
                        <b>
                          {it.sets} x {reps(it)}
                        </b>
                      </td>
                      <td>{fmtRest(it.rest)}</td>
                      <td>{it.note || d?.note}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        ))}
        <section>
          <h2>Règles de progression</h2>
          <ul class="rules">
            {RULES.map((r) => (
              <li>{r}</li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
