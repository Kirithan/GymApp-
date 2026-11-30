/** Invite d'installation (Chrome / Android). Safari iOS n'en a pas : on affiche un mode d'emploi. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const listeners = new Set<() => void>();

export const installPrompt = {
  event: null as BeforeInstallPromptEvent | null,
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
  async run() {
    const e = this.event;
    if (!e) return;
    await e.prompt();
    await e.userChoice.catch(() => undefined);
    this.event = null;
    listeners.forEach((l) => l());
  }
};

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt.event = e as BeforeInstallPromptEvent;
  listeners.forEach((l) => l());
});
