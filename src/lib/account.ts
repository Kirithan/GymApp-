import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_KEY, SUPABASE_URL } from '../config';
import { store } from './store';
import { syncOnce, type Remote, type RemoteRow } from './sync';
import { navigate } from './router';

export interface SbConfig {
  url: string;
  key: string;
}

export interface AccountState {
  configured: boolean;
  ready: boolean;
  email: string | null;
  userId: string | null;
  syncing: boolean;
  lastSync: number | null;
  error: string | null;
  online: boolean;
  /** Arrivée via le lien « mot de passe oublié ». */
  recovery: boolean;
  /** Connexion Google activée dans le projet Supabase (null : pas encore vérifié). */
  google: boolean | null;
}

const CFG_KEY = 'fonte:supabase';

export function sbConfig(): SbConfig | null {
  try {
    const raw = localStorage.getItem(CFG_KEY);
    if (raw) {
      const c = JSON.parse(raw) as SbConfig;
      if (c.url && c.key) return c;
    }
  } catch {
    /* ignore */
  }
  return SUPABASE_URL && SUPABASE_KEY ? { url: SUPABASE_URL, key: SUPABASE_KEY } : null;
}

/** Config saisie dans l'appli (prioritaire sur src/config.ts). */
export function hasLocalConfig() {
  try {
    return !!localStorage.getItem(CFG_KEY);
  } catch {
    return false;
  }
}

function translate(err: unknown): Error {
  const msg = (err as { message?: string })?.message ?? String(err);
  const map: [RegExp, string][] = [
    [/invalid login credentials/i, 'E-mail ou mot de passe incorrect.'],
    [/email not confirmed/i, 'Confirme d’abord ton e-mail (lien reçu par mail), puis reconnecte-toi.'],
    [/already registered|already exists/i, 'Un compte existe déjà avec cet e-mail.'],
    [/password should be at least|weak password/i, 'Mot de passe trop court (6 caractères minimum).'],
    [/rate limit|too many/i, 'Trop de tentatives, réessaie dans quelques minutes.'],
    [/failed to fetch|network|load failed/i, 'Pas de connexion au serveur.'],
    [/relation .*docs.* does not exist|could not find the table/i, 'Table « docs » introuvable : exécute supabase/schema.sql dans ton projet.'],
    [/invalid api key|no api key|jwt/i, 'Clé Supabase invalide.'],
    [/unable to validate email|invalid email/i, 'Adresse e-mail invalide.'],
    [/provider is not enabled|unsupported provider/i, 'La connexion Google n’est pas activée dans Supabase.'],
    [/otp_expired|link is invalid or has expired|expired/i, 'Lien expiré ou déjà utilisé : reconnecte-toi.'],
    [/access_denied|cancel/i, 'Connexion annulée.']
  ];
  for (const [re, fr] of map) if (re.test(msg)) return new Error(fr);
  return new Error(msg);
}

function supabaseRemote(client: SupabaseClient, userId: string): Remote {
  return {
    async pull(since) {
      const out: RemoteRow[] = [];
      let cur = since ?? 0;
      for (;;) {
        const { data, error } = await client
          .from('docs')
          .select('kind,id,data,updated_at,deleted,rev')
          .gt('rev', cur)
          .order('rev', { ascending: true })
          .limit(500);
        if (error) throw translate(error);
        const rows = (data ?? []) as RemoteRow[];
        out.push(...rows);
        if (rows.length < 500) break;
        cur = rows[rows.length - 1].rev ?? cur;
      }
      return out;
    },
    async push(rows) {
      for (let i = 0; i < rows.length; i += 100) {
        const chunk = rows.slice(i, i + 100).map((r) => ({ user_id: userId, kind: r.kind, id: r.id, data: r.data, updated_at: r.updated_at, deleted: r.deleted }));
        const { error } = await client.from('docs').upsert(chunk, { onConflict: 'user_id,kind,id' });
        if (error) throw translate(error);
      }
    }
  };
}

class Account {
  state: AccountState = {
    configured: false,
    ready: false,
    email: null,
    userId: null,
    syncing: false,
    lastSync: null,
    error: null,
    online: typeof navigator === 'undefined' ? true : navigator.onLine,
    recovery: false,
    google: null
  };
  /** Messages à afficher (branché sur les notifications de l'appli). */
  onNotice: ((msg: string) => void) | null = null;
  private listeners = new Set<() => void>();
  private client: SupabaseClient | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private again = false;
  private unsubAuth: (() => void) | null = null;

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private set(patch: Partial<AccountState>) {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l();
  }

  async init() {
    window.addEventListener('online', () => {
      this.set({ online: true });
      this.schedule(0);
    });
    window.addEventListener('offline', () => this.set({ online: false }));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        void store.flush();
        if (store.dirtyDocs().length) void this.syncNow();
      } else this.schedule(400);
    });
    setInterval(() => {
      if (document.visibilityState === 'visible') this.schedule(0);
    }, 120000);
    store.onLocalChange = () => this.schedule(3000);

    const lastSync = await store.getMeta<number>('lastSync');
    this.set({ lastSync: lastSync ?? null });
    const cfg = sbConfig();
    if (cfg) await this.connect(cfg);
    this.set({ ready: true });
  }

  private async connect(cfg: SbConfig) {
    // Retour d'une connexion Google / d'un lien reçu par mail : jetons ou erreur dans l'adresse.
    const params = new URLSearchParams(location.hash.slice(1) || location.search.slice(1));
    const urlError = params.get('error_description') || params.get('error_code') || params.get('error');
    const fromUrl = params.has('access_token');
    void this.loadProviders(cfg);
    try {
      const { createClient } = await import('@supabase/supabase-js');
      this.client = createClient(cfg.url, cfg.key, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'fonte-auth' }
      });
      const { data } = this.client.auth.onAuthStateChange((event, session) => {
        if (event === 'PASSWORD_RECOVERY') this.set({ recovery: true });
        this.onSession(session);
      });
      this.unsubAuth = () => data.subscription.unsubscribe();
      this.set({ configured: true, error: null });
      const { data: s } = await this.client.auth.getSession();
      this.onSession(s.session);
      if (urlError) {
        this.onNotice?.(translate(new Error(urlError)).message);
        navigate('reglages', true);
      } else if (fromUrl && s.session) {
        this.onNotice?.(`Connecté : ${s.session.user.email ?? 'compte'}`);
      }
    } catch (e) {
      this.client = null;
      this.set({ configured: false, error: translate(e).message });
    }
  }

  /** Lit les fournisseurs de connexion activés (pour n'afficher Google que s'il est prêt). */
  private async loadProviders(cfg: SbConfig) {
    try {
      const r = await fetch(`${cfg.url}/auth/v1/settings`, { headers: { apikey: cfg.key } });
      if (!r.ok) return;
      const s = (await r.json()) as { external?: Record<string, boolean> };
      this.set({ google: !!s.external?.google });
    } catch {
      /* hors ligne */
    }
  }

  private onSession(session: Session | null) {
    const userId = session?.user?.id ?? null;
    const changed = userId !== this.state.userId;
    this.set({ userId, email: session?.user?.email ?? null });
    if (userId && changed) this.schedule(0);
  }

  async configure(cfg: SbConfig | null) {
    this.unsubAuth?.();
    this.unsubAuth = null;
    this.client = null;
    this.set({ configured: false, userId: null, email: null, error: null, google: null });
    try {
      if (cfg) localStorage.setItem(CFG_KEY, JSON.stringify({ url: cfg.url.trim().replace(/\/+$/, ''), key: cfg.key.trim() }));
      else localStorage.removeItem(CFG_KEY);
    } catch {
      /* ignore */
    }
    const next = sbConfig();
    if (next) await this.connect(next);
  }

  private need() {
    if (!this.client) throw new Error('Supabase n’est pas configuré.');
    return this.client;
  }

  private redirect() {
    return location.href.split('#')[0];
  }

  async signIn(email: string, password: string) {
    const { error } = await this.need().auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw translate(error);
  }

  /** Redirige vers Google ; la session revient dans l'adresse au retour. */
  async signInWithGoogle() {
    const { error } = await this.need().auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: this.redirect(), queryParams: { prompt: 'select_account' } }
    });
    if (error) throw translate(error);
  }

  /** Renvoie true si un e-mail de confirmation a été envoyé. */
  async signUp(email: string, password: string): Promise<boolean> {
    const { data, error } = await this.need().auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: this.redirect() } });
    if (error) throw translate(error);
    return !data.session;
  }

  async resetPassword(email: string) {
    const { error } = await this.need().auth.resetPasswordForEmail(email.trim(), { redirectTo: this.redirect() });
    if (error) throw translate(error);
  }

  async updatePassword(password: string) {
    const { error } = await this.need().auth.updateUser({ password });
    if (error) throw translate(error);
    this.set({ recovery: false });
  }

  dismissRecovery() {
    this.set({ recovery: false });
  }

  async signOut() {
    await this.syncNow().catch(() => undefined);
    if (this.state.userId) await store.setMeta(`cursor:${this.state.userId}`, null);
    await this.client?.auth.signOut();
    this.set({ userId: null, email: null });
  }

  schedule(delay = 2000) {
    if (!this.client || !this.state.userId) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.syncNow(), delay);
  }

  async syncNow(): Promise<void> {
    if (!this.client || !this.state.userId) return;
    if (this.running) {
      this.again = true;
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.set({ online: false });
      return;
    }
    this.running = true;
    this.set({ syncing: true });
    const userId = this.state.userId;
    try {
      const cursorKey = `cursor:${userId}`;
      const cursor = (await store.getMeta<number | null>(cursorKey)) ?? null;
      // Première synchro sur cet appareil pour ce compte : on envoie tout ce qui existe localement.
      if (cursor === null) store.markAllDirty();
      const res = await syncOnce(store, supabaseRemote(this.client, userId), cursor);
      await store.setMeta(cursorKey, res.cursor ?? 0);
      const now = Date.now();
      await store.setMeta('lastSync', now);
      this.set({ lastSync: now, error: null, online: true });
    } catch (e) {
      this.set({ error: translate(e).message });
    } finally {
      this.running = false;
      this.set({ syncing: false });
      if (this.again) {
        this.again = false;
        this.schedule(500);
      }
    }
  }
}

export const account = new Account();
