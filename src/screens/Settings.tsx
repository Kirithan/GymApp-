import { useEffect, useState } from 'preact/hooks';
import { Cloud, Download, FileSpreadsheet, History, KeyRound, LogOut, Printer, RefreshCw, Server, Smartphone, Trash2, Upload } from 'lucide-preact';
import { useAccount, useStore } from '../lib/hooks';
import { account, hasLocalConfig, sbConfig } from '../lib/account';
import { store } from '../lib/store';
import { navigate } from '../lib/router';
import { makeBackup, readFile, restoreBackup, saveFile, workoutsCsv } from '../lib/exporters';
import { importLegacy, findLegacy } from '../lib/migrate';
import { fmtNum, isoDate, relativeDay, fmtTime } from '../lib/utils';
import { APP_VERSION, REPO_URL } from '../config';
import { PageHead, Segmented, SettingRow, Sheet, Stepper, Switch, confirmDialog, toast } from '../components/ui';
import { installPrompt } from '../lib/install';

const ALL_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25, 0.5];

export function SettingsScreen() {
  const st = useStore();
  const s = st.settings();
  const [persisted, setPersisted] = useState<boolean | null>(null);
  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null));
  }, []);

  const exportJson = async () => {
    await saveFile(`fonte-sauvegarde-${isoDate()}.json`, 'application/json', JSON.stringify(makeBackup(store), null, 1));
  };
  const exportCsv = async () => {
    const ws = store.workouts();
    if (!ws.length) return toast('Aucune séance à exporter');
    await saveFile(`fonte-seances-${isoDate()}.csv`, 'text/csv', workoutsCsv(ws));
  };
  const importJson = async (file: File | undefined) => {
    if (!file) return;
    try {
      const res = restoreBackup(store, JSON.parse(await readFile(file)));
      toast(`${res.added} élément(s) importé(s)${res.skipped ? `, ${res.skipped} déjà à jour` : ''}`);
    } catch (e) {
      toast((e as Error).message || 'Fichier illisible');
    }
  };
  const legacy = async () => {
    const found = Object.keys(findLegacy()).length;
    if (!found) return toast('Aucune donnée de l’ancien site sur cet appareil');
    const n = await importLegacy(store, true);
    toast(n ? `${n} séance(s) reprise(s)` : 'Déjà importé');
  };
  const wipe = async () => {
    const ok = await confirmDialog({
      title: 'Effacer toutes les données ?',
      message: 'Séances, programme et réglages seront supprimés de cet appareil. Pense à exporter une sauvegarde avant. Les données déjà synchronisées restent sur ton compte.',
      confirm: 'Tout effacer',
      danger: true
    });
    if (!ok) return;
    if (account.state.userId) await account.signOut();
    await store.clearAll();
    toast('Données effacées');
    navigate('', true);
  };

  return (
    <>
      <PageHead title="Réglages" />

      <div class="section-title first">Compte et synchronisation</div>
      <AccountCard />

      <div class="section-title">Profil</div>
      <div class="list">
        <div class="setting">
          <div class="grow t">Prénom</div>
          <input class="input" style={{ maxWidth: 170, minHeight: 40, padding: '8px 12px', textAlign: 'right' }} placeholder="Ton prénom" value={s.name} onInput={(e) => store.saveSettings({ name: e.currentTarget.value })} />
        </div>
      </div>

      <div class="section-title">Pendant la séance</div>
      <div class="list">
        <SettingRow title="Repos automatique" sub="Le minuteur démarre quand tu valides une série">
          <Switch checked={s.autoRest} onChange={(v) => store.saveSettings({ autoRest: v })} label="Repos automatique" />
        </SettingRow>
        <SettingRow title="Son en fin de repos">
          <Switch checked={s.sound} onChange={(v) => store.saveSettings({ sound: v })} label="Son" />
        </SettingRow>
        <SettingRow title="Vibration" sub="Android uniquement">
          <Switch checked={s.vibrate} onChange={(v) => store.saveSettings({ vibrate: v })} label="Vibration" />
        </SettingRow>
        <SettingRow title="Garder l’écran allumé">
          <Switch checked={s.wakeLock} onChange={(v) => store.saveSettings({ wakeLock: v })} label="Écran allumé" />
        </SettingRow>
      </div>

      <div class="section-title">Objectifs</div>
      <div class="list">
        <SettingRow title="Séances par semaine">
          <Stepper value={s.weeklyTarget} min={1} max={7} onChange={(v) => store.saveSettings({ weeklyTarget: v })} label="Séances par semaine" />
        </SettingRow>
        <SettingRow title="Durée max. d’une séance">
          <Stepper value={s.sessionMaxMin} min={30} max={180} step={5} format={(v) => `${v} min`} onChange={(v) => store.saveSettings({ sessionMaxMin: v })} label="Durée maximale" />
        </SettingRow>
        <SettingRow title="Décharge toutes les">
          <Stepper value={s.deloadEveryWeeks} min={3} max={16} format={(v) => `${v} sem.`} onChange={(v) => store.saveSettings({ deloadEveryWeeks: v })} label="Fréquence de décharge" />
        </SettingRow>
      </div>

      <div class="section-title">Disques disponibles</div>
      <div class="card">
        <div class="chips wrap">
          {ALL_PLATES.map((p) => {
            const on = s.plates.includes(p);
            return (
              <button
                class="chip"
                aria-pressed={on}
                onClick={() => store.saveSettings({ plates: on ? s.plates.filter((x) => x !== p) : [...s.plates, p].sort((a, b) => b - a) })}
              >
                {fmtNum(p)} kg
              </button>
            );
          })}
        </div>
        <p class="xs muted mt-8">Utilisés par le calculateur de disques.</p>
      </div>

      <div class="section-title">Apparence</div>
      <Segmented
        value={s.theme}
        options={[
          { value: 'auto', label: 'Auto' },
          { value: 'light', label: 'Clair' },
          { value: 'dark', label: 'Sombre' }
        ]}
        onChange={(v) => store.saveSettings({ theme: v })}
      />

      <div class="section-title">Données</div>
      <div class="list">
        <button class="item" onClick={exportJson}>
          <span class="ico accent">
            <Download size={18} />
          </span>
          <div class="grow">
            <div class="t">Exporter une sauvegarde</div>
            <div class="s">Fichier JSON complet (programme, séances, réglages)</div>
          </div>
        </button>
        <label class="item" style={{ cursor: 'pointer' }}>
          <span class="ico">
            <Upload size={18} />
          </span>
          <div class="grow">
            <div class="t">Importer une sauvegarde</div>
            <div class="s">Fusionne : la version la plus récente gagne</div>
          </div>
          <input type="file" accept="application/json,.json" class="sr-only" onChange={(e) => importJson(e.currentTarget.files?.[0])} />
        </label>
        <button class="item" onClick={exportCsv}>
          <span class="ico">
            <FileSpreadsheet size={18} />
          </span>
          <div class="grow">
            <div class="t">Exporter les séances (CSV)</div>
            <div class="s">Une ligne par série, format compatible Strong / tableurs</div>
          </div>
        </button>
        <a class="item" href="#/imprimer">
          <span class="ico">
            <Printer size={18} />
          </span>
          <div class="grow">
            <div class="t">Programme en PDF</div>
            <div class="s">Impression ou « Enregistrer en PDF »</div>
          </div>
        </a>
        <button class="item" onClick={legacy}>
          <span class="ico">
            <History size={18} />
          </span>
          <div class="grow">
            <div class="t">Reprendre l’ancien site</div>
            <div class="s">Historique enregistré par la première version, sur ce navigateur</div>
          </div>
        </button>
        <button class="item" onClick={wipe}>
          <span class="ico danger">
            <Trash2 size={18} />
          </span>
          <div class="t grow danger">Effacer les données de cet appareil</div>
        </button>
      </div>

      <InstallCard />

      <div class="section-title">À propos</div>
      <div class="list">
        <SettingRow title="Version" sub={`Fonte ${APP_VERSION} · publiée le ${new Date(__BUILD_TIME__).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`} />
        <SettingRow title="Stockage" sub={persisted === null ? 'Local (IndexedDB)' : persisted ? 'Local, protégé contre le nettoyage automatique' : 'Local (le navigateur peut le vider si l’espace manque : active la synchro)'} />
        <a class="item" href={REPO_URL} target="_blank" rel="noopener">
          <div class="grow">
            <div class="t">Code source et guide d’installation</div>
            <div class="s">GitHub</div>
          </div>
        </a>
      </div>
      <p class="xs faint mt-16" style={{ textAlign: 'center' }}>
        Fait pour un full body sur machines gym80 · données stockées sur ton appareil{s.name ? `, ${s.name}` : ''}.
      </p>
    </>
  );
}

function InstallCard() {
  const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
  const [prompt, setPrompt] = useState(installPrompt.event);
  useEffect(() => installPrompt.subscribe(() => setPrompt(installPrompt.event)), []);
  if (standalone) return null;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  return (
    <>
      <div class="section-title">Installer l’appli</div>
      <div class="card">
        <div class="row gap-12">
          <span class="ico" style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--accent-soft)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
            <Smartphone size={20} />
          </span>
          <p class="small grow">
            {ios
              ? 'Dans Safari : bouton Partager, puis « Sur l’écran d’accueil ». L’appli s’ouvre alors en plein écran et marche hors ligne.'
              : 'Ajoute l’appli à ton écran d’accueil : plein écran et fonctionnement hors ligne à la salle.'}
          </p>
        </div>
        {prompt && (
          <button class="btn block mt-12" onClick={() => installPrompt.run()}>
            Installer
          </button>
        )}
      </div>
    </>
  );
}

function AccountCard() {
  const a = useAccount();
  const st = useStore();
  const [setup, setSetup] = useState(false);

  if (!a.ready) return <div class="card muted small">Chargement…</div>;

  if (!a.configured) {
    return (
      <>
        <div class="card">
          <div class="row gap-12">
            <span class="ico" style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--accent-soft)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
              <Cloud size={20} />
            </span>
            <div class="grow">
              <div style={{ fontWeight: 650 }}>Synchro désactivée</div>
              <div class="small muted">Tes données restent sur cet appareil. Connecte un projet Supabase (gratuit) pour les retrouver sur tous tes appareils.</div>
            </div>
          </div>
          {a.error && <p class="small danger mt-8">{a.error}</p>}
          <button class="btn block mt-12" onClick={() => setSetup(true)}>
            <Server size={18} /> Connecter Supabase
          </button>
        </div>
        <SupabaseSetup open={setup} onClose={() => setSetup(false)} />
      </>
    );
  }

  if (!a.userId) {
    return (
      <>
        <AuthForm />
        <button class="btn plain sm mt-8" onClick={() => setSetup(true)}>
          Changer de projet Supabase
        </button>
        <SupabaseSetup open={setup} onClose={() => setSetup(false)} />
      </>
    );
  }

  const pending = st.dirtyDocs().length;
  const status = a.syncing
    ? 'Synchronisation…'
    : !a.online
      ? 'Hors ligne : les modifications partiront au retour du réseau'
      : a.error
        ? a.error
        : pending
          ? `${pending} modification(s) en attente`
          : a.lastSync
            ? `Synchronisé ${relativeDay(isoDate(a.lastSync)).toLowerCase()} à ${fmtTime(a.lastSync)}`
            : 'Pas encore synchronisé';

  return (
    <div class="card">
      <div class="row gap-12">
        <span class="ico" style={{ width: 40, height: 40, borderRadius: 12, background: a.error ? 'var(--warn-soft)' : 'var(--ok-soft)', color: a.error ? 'var(--warn)' : 'var(--ok)', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
          <Cloud size={20} />
        </span>
        <div class="grow" style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 650 }} class="ellipsis">
            {a.email}
          </div>
          <div class={'small ' + (a.error ? 'warn' : 'muted')}>{status}</div>
        </div>
      </div>
      <div class="row gap-6 mt-12">
        <button class="btn soft sm grow" disabled={a.syncing} onClick={() => account.syncNow()}>
          <RefreshCw size={16} /> Synchroniser
        </button>
        <button
          class="btn ghost sm"
          onClick={async () => {
            const ok = await confirmDialog({ title: 'Se déconnecter ?', message: 'Tes données restent sur cet appareil.', confirm: 'Se déconnecter' });
            if (ok) await account.signOut();
          }}
        >
          <LogOut size={16} /> Déconnexion
        </button>
      </div>
    </div>
  );
}

function GoogleLogo() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function AuthForm() {
  const a = useAccount();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const submit = async (e: Event) => {
    e.preventDefault();
    setErr(null);
    setInfo(null);
    setBusy(true);
    try {
      if (mode === 'in') await account.signIn(email, pw);
      else {
        const confirm = await account.signUp(email, pw);
        if (confirm) setInfo('Compte créé ! Ouvre le lien reçu par e-mail pour le confirmer, puis reviens ici te connecter.');
      }
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    setErr(null);
    if (a.google === false) {
      setErr('La connexion Google n’est pas encore activée dans Supabase : Authentication → Sign In / Providers → Google.');
      return;
    }
    setBusy(true);
    try {
      await account.signInWithGoogle();
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };

  const forgot = async () => {
    if (!email) return setErr('Indique ton e-mail ci-dessus.');
    setBusy(true);
    try {
      await account.resetPassword(email);
      setInfo('E-mail envoyé : suis le lien pour choisir un nouveau mot de passe.');
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form class="card" onSubmit={submit}>
      {a.google === true && (
        <>
          <button type="button" class="btn google block" disabled={busy} onClick={google}>
            <GoogleLogo /> Continuer avec Google
          </button>
          <div class="or">
            <span>ou avec ton e-mail</span>
          </div>
        </>
      )}
      <Segmented
        value={mode}
        options={[
          { value: 'in', label: 'Se connecter' },
          { value: 'up', label: 'Créer un compte' }
        ]}
        onChange={(v) => {
          setMode(v);
          setErr(null);
          setInfo(null);
        }}
      />
      <label class="field mt-16">
        <span>E-mail</span>
        <input class="input" type="email" autoComplete="email" required value={email} onInput={(e) => setEmail(e.currentTarget.value)} />
      </label>
      <label class="field">
        <span>Mot de passe</span>
        <input
          class="input"
          type="password"
          autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
          minLength={6}
          required
          value={pw}
          onInput={(e) => setPw(e.currentTarget.value)}
        />
      </label>
      {err && <p class="small danger mt-8">{err}</p>}
      {info && <p class="small ok mt-8">{info}</p>}
      <button class="btn block mt-16" type="submit" disabled={busy}>
        {busy ? 'Patiente…' : mode === 'in' ? 'Se connecter' : 'Créer mon compte'}
      </button>
      {mode === 'in' && (
        <button type="button" class="btn plain sm block mt-8" onClick={forgot} disabled={busy}>
          Mot de passe oublié ?
        </button>
      )}
      <p class="xs faint mt-8">À la première connexion, ce qui est sur cet appareil est fusionné avec ton compte.</p>
    </form>
  );
}

function SupabaseSetup(props: { open: boolean; onClose: () => void }) {
  const cur = sbConfig();
  const [url, setUrl] = useState(cur?.url ?? '');
  const [key, setKey] = useState(cur?.key ?? '');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (props.open) {
      setUrl(sbConfig()?.url ?? '');
      setKey(sbConfig()?.key ?? '');
    }
  }, [props.open]);
  const save = async () => {
    if (!/^https:\/\/.+/.test(url.trim()) || key.trim().length < 20) return toast('URL ou clé invalide');
    setBusy(true);
    await account.configure({ url, key });
    setBusy(false);
    if (account.state.configured) {
      toast('Supabase connecté');
      props.onClose();
    } else toast(account.state.error ?? 'Connexion impossible');
  };
  return (
    <Sheet open={props.open} onClose={props.onClose} title="Connecter Supabase">
      <ol class="small muted" style={{ paddingLeft: 18, margin: '0 0 14px', lineHeight: 1.55 }}>
        <li>Crée un projet gratuit sur supabase.com.</li>
        <li>SQL Editor : colle et exécute le fichier supabase/schema.sql du dépôt.</li>
        <li>Project Settings → API : copie l’URL du projet et la clé publique (anon ou publishable).</li>
      </ol>
      <label class="field">
        <span>URL du projet</span>
        <input class="input" type="url" placeholder="https://xxxx.supabase.co" value={url} onInput={(e) => setUrl(e.currentTarget.value)} autoComplete="off" autoCapitalize="off" />
      </label>
      <label class="field">
        <span>Clé publique</span>
        <input class="input" placeholder="eyJhbGciOi… ou sb_publishable_…" value={key} onInput={(e) => setKey(e.currentTarget.value)} autoComplete="off" autoCapitalize="off" />
      </label>
      <p class="xs faint mt-8">
        <KeyRound size={12} style={{ verticalAlign: '-1px' }} /> Cette clé est publique par conception : tes données sont protégées par les règles de sécurité (RLS) du schéma.
      </p>
      <button class="btn block mt-16" disabled={busy} onClick={save}>
        {busy ? 'Connexion…' : 'Enregistrer'}
      </button>
      {hasLocalConfig() && (
        <button
          class="btn danger block mt-8"
          onClick={async () => {
            await account.configure(null);
            props.onClose();
          }}
        >
          Oublier ce projet
        </button>
      )}
    </Sheet>
  );
}

/** Fenêtre « nouveau mot de passe » après un lien de réinitialisation. */
export function RecoverySheet() {
  const a = useAccount();
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open={a.recovery} onClose={() => account.dismissRecovery()} title="Nouveau mot de passe">
      <label class="field">
        <span>Nouveau mot de passe</span>
        <input class="input" type="password" autoComplete="new-password" minLength={6} value={pw} onInput={(e) => setPw(e.currentTarget.value)} />
      </label>
      <button
        class="btn block mt-16"
        disabled={busy || pw.length < 6}
        onClick={async () => {
          setBusy(true);
          try {
            await account.updatePassword(pw);
            toast('Mot de passe modifié');
          } catch (e) {
            toast((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        Enregistrer
      </button>
    </Sheet>
  );
}
