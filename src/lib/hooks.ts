import { useEffect, useState } from 'preact/hooks';
import { store } from './store';
import { account, type AccountState } from './account';
import { timer } from './timer';

function useSubscribe(sub: (fn: () => void) => () => void) {
  const [, setTick] = useState(0);
  useEffect(() => sub(() => setTick((x) => x + 1)), [sub]);
}

const subStore = (fn: () => void) => store.subscribe(fn);
const subAccount = (fn: () => void) => account.subscribe(fn);
const subTimer = (fn: () => void) => timer.subscribe(fn);

/** Re-rend le composant à chaque modification des données. */
export function useStore() {
  useSubscribe(subStore);
  return store;
}

export function useAccount(): AccountState {
  useSubscribe(subAccount);
  return account.state;
}

export function useTimer() {
  useSubscribe(subTimer);
  return timer;
}

/** Heure courante rafraîchie toutes les `ms` millisecondes. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(iv);
  }, [ms]);
  return now;
}

export function useMedia(q: string) {
  const [m, setM] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const mq = matchMedia(q);
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [q]);
  return m;
}
