import { useEffect, useState } from 'preact/hooks';

/** Routage par hash (#/historique/123) : marche partout, y compris sur GitHub Pages. */
export function currentPath(): string[] {
  const h = location.hash;
  if (!h.startsWith('#/')) return [];
  return h
    .slice(2)
    .split('?')[0]
    .split('/')
    .filter(Boolean)
    .map(decodeURIComponent);
}

/** Nombre de pages empilées par l'appli (pour savoir si « retour » reste dans l'appli). */
let depth = 0;
window.addEventListener('popstate', () => {
  depth = Math.max(0, depth - 1);
});

export function navigate(path: string, replace = false) {
  const url = '#/' + path.replace(/^\/+/, '');
  if (url === location.hash) return;
  if (replace) history.replaceState(null, '', url);
  else {
    history.pushState(null, '', url);
    depth++;
  }
  window.dispatchEvent(new Event('fonte:route'));
  window.scrollTo(0, 0);
}

export function back(fallback = '') {
  if (depth > 0) history.back();
  else navigate(fallback, true);
}

export function useRoute(): string[] {
  const [path, setPath] = useState(currentPath);
  useEffect(() => {
    const on = () => setPath(currentPath());
    window.addEventListener('hashchange', on);
    window.addEventListener('popstate', on);
    window.addEventListener('fonte:route', on);
    return () => {
      window.removeEventListener('hashchange', on);
      window.removeEventListener('popstate', on);
      window.removeEventListener('fonte:route', on);
    };
  }, []);
  return path;
}
