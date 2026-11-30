# Fonte : appli de suivi de musculation, programme full body gym80

## Contexte
Ethan, 22 ans, s'entraîne dans une salle équipée de machines gym80 (Pure Kraft plate-loaded et Sygnum). L'appli remplace le premier site (`legacy/index.html`). Écrire à Ethan en français ; toute l'interface est en français.

Choix validés avec Ethan : **PWA** (pas d'app native) et **synchro cloud Supabase**.

## Règles du programme (à respecter)
- 3 séances full body (A, B, C), 1h15 max chacune, **aucun superset**.
- Charges lourdes : 6-8 reps sur les gros mouvements.
- Pecs = point fort, donc volume bas. Bras = point faible, donc prioritaires.
- Il déteste les machines guidées pour les bras : curl, triceps et épaules en poulie, haltères ou barre EZ.
- Ordre de chaque séance : jambes lourdes, tirage, poussée, ischios, bras.
- Progression : quand toutes les séries atteignent le haut de la fourchette, augmenter la charge à la séance suivante (2,5 à 5 kg). Décharge (-40 % de volume) toutes les 6 à 8 semaines.

Le programme par défaut est dans `src/lib/defaults.ts` (ids d'exercices identiques à l'ancien site pour la reprise des données). Ethan peut ensuite le modifier dans l'appli.

## Architecture
- Vite + Preact + TypeScript, vite-plugin-pwa (service worker Workbox, mode `prompt`), routage par hash (`#/historique/<id>`), `base: './'` pour GitHub Pages.
- Données : documents `{kind, id, data, updatedAt, deleted, dirty}` en mémoire + IndexedDB (`src/lib/store.ts`). Kinds : `program` (id `main`), `settings` (id `main`), `workout`, `body` (id = date).
- Valeurs par défaut (programme, réglages) avec `updatedAt = 0` : elles ne doivent jamais écraser une version du serveur.
- Synchro (`src/lib/sync.ts`, `src/lib/account.ts`) : table Supabase `docs`, « dernière écriture gagnante » par document, curseur `rev` (séquence côté serveur). Un trigger SQL refuse qu'une version plus ancienne écrase une plus récente. supabase-js est chargé à la demande.
- Une séance en cours = un `workout` avec `endedAt: null`.
- Charges : `kind` d'exercice `plates` (disques ajoutés), `stack` (pile/poulie), `free`, `assisted` (moins = mieux), `bodyweight` (lest).

## Commandes
- `npm run dev`, `npm test` (vitest), `npm run build` (tsc + vite), `npm run preview`.
- E2E (avec preview lancé) : `node scripts/e2e.mjs <dossier>` et `node scripts/e2e-sync.mjs` (faux serveur Supabase).
- `node scripts/make-icons.mjs` régénère les icônes PNG.

## Notes machines
- Pendulum Squat gym80 réf. 4353N : 350 kg de poids total, 300 kg de charge max, résistance à vide non publiée. Suivre uniquement les disques ajoutés.
- Images dans `public/img/` : pendulum, power_row, bench_press (photo de sa salle), leg_curl, dual_pulley, cable_crossover, vertical_leg_press, chinning, shoulder_press, bootymizer, duplex, hack, low_row, dip, seated_leg_curl.

## Pistes pour la suite
- Notifications de fin de repos écran verrouillé (Web Push).
- Format d'import propre à 1Lift si Ethan en a besoin (le CSV actuel suit le format Strong).
- Graphique de tonnage hebdomadaire, comparaison de séances.
