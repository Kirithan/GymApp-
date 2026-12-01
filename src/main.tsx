import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import './styles.css';
import { App } from './app';
import { openBackend } from './lib/db';
import { store } from './lib/store';
import { account } from './lib/account';
import { importLegacy } from './lib/migrate';
import { toast } from './components/ui';
import './lib/install';

async function boot() {
  // Thème appliqué au plus tôt pour éviter un flash clair/sombre.
  await store.init(await openBackend());
  render(<App />, document.getElementById('app')!);

  void navigator.storage?.persist?.().catch(() => undefined);
  account.onNotice = (msg) => toast(msg, undefined, 4000);
  void account.init();
  const n = await importLegacy(store);
  if (n) toast(`${n} séance(s) reprise(s) de l’ancien site`);

  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    const update = registerSW({
      onNeedRefresh() {
        toast('Nouvelle version disponible', { label: 'Mettre à jour', run: () => void update(true) }, 15000);
      },
      onOfflineReady() {
        toast('Prête à fonctionner hors ligne');
      }
    });
  }
}

void boot();
