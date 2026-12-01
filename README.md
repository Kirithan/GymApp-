# Fonte

Appli de suivi de musculation pour le programme full body sur machines gym80.
Installable sur téléphone (PWA), utilisable hors ligne à la salle, synchronisée entre appareils via Supabase.

## Fonctionnalités

- **Séance guidée** : photo de la machine, consigne, réglages de la machine, séries × reps, séries d'échauffement calculées, colonne « Précédent », validation série par série.
- **Progression automatique** : quand toutes les séries atteignent le haut de la fourchette, l'appli propose la charge suivante (incrément réglable par exercice). Pour les tractions assistées, elle baisse l'assistance.
- **Minuteur de repos** : démarre tout seul à chaque série validée, ±15 s, pause, son et vibration, écran gardé allumé.
- **Historique** : toutes les séances, modifiables (date, durée, séries), ajout d'une séance oubliée.
- **Progrès** : records (charge, 1RM estimé, volume, reps), courbes par exercice, calendrier de régularité, séries par muscle et par semaine (bras mis en avant), poids de corps.
- **Programme éditable** : séances, exercices, ordre, séries, reps, repos, consignes, photos (y compris prises avec le téléphone), bibliothèque d'exercices, durée estimée par rapport à la limite de 1 h 15.
- **Semaine de décharge** : rappel toutes les N semaines, séries réduites d'environ 40 %.
- **Calculateur de disques** pour les machines à charger.
- **Exports** : sauvegarde JSON complète (et restauration), CSV une ligne par série (format Strong, lisible par les tableurs et la plupart des applis), programme imprimable en PDF.
- **Synchro** : compte e-mail + mot de passe, fusion automatique entre appareils, fonctionne hors ligne et rattrape au retour du réseau.
- Thème clair / sombre, reprise automatique des données de l'ancien site (`legacy/`).

## Installer sur le téléphone

1. Ouvre l'adresse de l'appli (GitHub Pages, voir plus bas) dans **Safari** (iPhone) ou **Chrome** (Android).
2. iPhone : bouton Partager → « Sur l'écran d'accueil ». Android : menu → « Installer l'application ».

## Mettre en place la synchro (Supabase, gratuit)

1. Crée un compte et un projet sur [supabase.com](https://supabase.com).
2. **SQL Editor** → New query → colle le contenu de [`supabase/schema.sql`](supabase/schema.sql) → Run.
3. **Authentication → URL Configuration** : mets l'adresse de l'appli dans *Site URL* (ex. `https://kirithan.github.io/GymApp-/`). Elle sert aux liens de confirmation et de mot de passe oublié.
4. Optionnel : **Authentication → Providers → Email**, désactive « Confirm email » pour pouvoir te connecter sans cliquer sur le lien reçu.
5. **Project Settings → API** : copie l'URL du projet et la clé publique (*anon* ou *publishable*).
6. Dans l'appli : Réglages → Connecter Supabase → colle l'URL et la clé, puis crée ton compte.
   Pour que tous les appareils soient préconfigurés, mets plutôt ces deux valeurs dans [`src/config.ts`](src/config.ts).

### Connexion avec Google (optionnel)

1. [Google Cloud Console](https://console.cloud.google.com) : crée un projet, puis **Google Auth Platform → Get started** (nom de l'appli, e-mail d'assistance, audience *External*).
2. **Clients → Create client** → *Web application* :
   - *Authorized JavaScript origins* : `https://kirithan.github.io`
   - *Authorized redirect URIs* : `https://<projet>.supabase.co/auth/v1/callback`
3. **Audience** : ajoute ton adresse Gmail dans *Test users* (ou publie l'appli).
4. Supabase → **Authentication → Sign In / Providers → Google** : active-le, colle le *Client ID* et le *Client secret*, Save.
5. Supabase → **Authentication → URL Configuration** : *Site URL* = l'adresse de l'appli, et ajoute `https://kirithan.github.io/GymApp-/**` dans *Redirect URLs*.

Le bouton « Continuer avec Google » apparaît dans Réglages dès que le fournisseur est activé.

La clé publique n'est pas un secret : chaque utilisateur ne peut lire et écrire que ses propres données grâce aux règles RLS du schéma.

## Publier sur GitHub Pages

1. Sur GitHub : **Settings → Pages → Source : GitHub Actions**.
2. Chaque push sur `main` lance les tests, construit l'appli et la publie (`.github/workflows/deploy.yml`).
3. L'appli est alors à l'adresse `https://<utilisateur>.github.io/<dépôt>/`.

Quand une nouvelle version est publiée, l'appli propose « Mettre à jour » au prochain lancement.

## Développement

```bash
npm install
npm run dev        # serveur local avec rechargement
npm test           # tests unitaires (progression, records, synchro, exports)
npm run build      # vérification TypeScript + build de production dans dist/
npm run preview    # sert dist/ sur http://localhost:4173
```

Tests de bout en bout (Chromium via Playwright, avec `npm run preview` lancé) :

```bash
node scripts/e2e.mjs captures/      # parcours complet + captures d'écran
node scripts/e2e-sync.mjs           # synchro entre deux appareils avec un faux serveur Supabase
```

### Organisation

| Dossier | Contenu |
| --- | --- |
| `src/lib/` | Données et logique : modèle (`types.ts`), programme par défaut (`defaults.ts`), stockage IndexedDB (`db.ts`, `store.ts`), progression et records (`progression.ts`), séance en cours (`workout.ts`), synchro (`sync.ts`, `account.ts`), exports, minuteur |
| `src/screens/` | Écrans : accueil, séance, historique, progrès, programme, réglages |
| `src/components/` | Composants : feuilles, champs, graphiques, minuteur, choix d'exercice |
| `public/img/` | Photos des machines |
| `supabase/schema.sql` | Table `docs` + règles de sécurité |
| `legacy/` | Première version (site en un fichier) et PDF du programme |

Stack : Vite, Preact, TypeScript, vite-plugin-pwa (Workbox), supabase-js, icônes Lucide. Aucun framework CSS.
