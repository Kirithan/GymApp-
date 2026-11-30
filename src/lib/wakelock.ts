let sentinel: WakeLockSentinel | null = null;
let wanted = false;

async function acquire() {
  try {
    if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    sentinel = await navigator.wakeLock.request('screen');
    sentinel.addEventListener('release', () => {
      sentinel = null;
    });
  } catch {
    /* refusé ou non supporté */
  }
}

document.addEventListener('visibilitychange', () => {
  if (wanted && document.visibilityState === 'visible' && !sentinel) void acquire();
});

/** Garde l'écran allumé tant que `on` est vrai. */
export function keepAwake(on: boolean) {
  wanted = on;
  if (on && !sentinel) void acquire();
  if (!on && sentinel) {
    void sentinel.release();
    sentinel = null;
  }
}
