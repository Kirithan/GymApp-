let ctx: AudioContext | null = null;

/** À appeler pendant un geste de l'utilisateur (iOS n'autorise le son qu'après). */
export function unlockAudio() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    if (!ctx) ctx = new AC();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    /* pas de son */
  }
}

/** Trois bips courts, le dernier plus aigu. */
export function beep() {
  if (!ctx) return;
  const t0 = ctx.currentTime + 0.02;
  [0, 0.22, 0.44].forEach((dt, i) => {
    const o = ctx!.createOscillator();
    const g = ctx!.createGain();
    o.type = 'sine';
    o.frequency.value = i === 2 ? 1320 : 880;
    g.gain.setValueAtTime(0.0001, t0 + dt);
    g.gain.exponentialRampToValueAtTime(0.35, t0 + dt + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + (i === 2 ? 0.32 : 0.16));
    o.connect(g).connect(ctx!.destination);
    o.start(t0 + dt);
    o.stop(t0 + dt + 0.4);
  });
}

export function vibrate(pattern: number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* non supporté (iPhone) */
  }
}
