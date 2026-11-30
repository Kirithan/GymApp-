import type { ExerciseDef, Muscle, Program, SessionDef, Settings, Kind } from './types';

export const MUSCLES: Record<Muscle, string> = {
  quads: 'Quadriceps',
  hams: 'Ischios',
  glutes: 'Fessiers',
  back: 'Dos',
  chest: 'Pectoraux',
  shoulders: 'Épaules',
  biceps: 'Biceps',
  triceps: 'Triceps',
  calves: 'Mollets',
  abs: 'Abdos'
};

export const KINDS: Record<Kind, { label: string; hint: string; unit: string }> = {
  plates: { label: 'Disques', hint: 'Machine à charger : note les disques ajoutés', unit: 'kg' },
  stack: { label: 'Pile / poulie', hint: 'Machine à goupille ou poulie', unit: 'kg' },
  free: { label: 'Haltères / barre', hint: 'Poids libres', unit: 'kg' },
  assisted: { label: 'Assistance', hint: 'Poids d’assistance : moins = mieux', unit: 'kg' },
  bodyweight: { label: 'Poids du corps', hint: 'Note le lest ajouté (0 si aucun)', unit: 'kg' }
};

/** Images de machines livrées avec l'appli. */
export const BUILTIN_IMAGES: { id: string; label: string }[] = [
  { id: 'pendulum', label: 'Pendulum Squat' },
  { id: 'power_row', label: 'Power Row' },
  { id: 'bench_press', label: 'Bench Press' },
  { id: 'leg_curl', label: 'Lying Leg Curl' },
  { id: 'dual_pulley', label: 'Dual Pulley' },
  { id: 'cable_crossover', label: 'Cable Crossover' },
  { id: 'vertical_leg_press', label: 'Vertical Leg Press' },
  { id: 'chinning', label: 'Chinning / Dip' },
  { id: 'shoulder_press', label: 'Shoulder Press' },
  { id: 'bootymizer', label: 'Bootymizer' },
  { id: 'duplex', label: 'Duplex' },
  { id: 'hack', label: 'Hack Squat' },
  { id: 'low_row', label: 'Low Row' },
  { id: 'dip', label: 'Triceps Dip' },
  { id: 'seated_leg_curl', label: 'Seated Leg Curl' }
];

const ex = (
  id: string,
  name: string,
  kind: Kind,
  muscles: Muscle[],
  img: string | null,
  increment: number,
  note: string,
  placeholder?: string
): ExerciseDef => ({ id, name, kind, muscles, img, increment, note, ...(placeholder ? { placeholder } : {}) });

export function defaultExercises(): Record<string, ExerciseDef> {
  const list: ExerciseDef[] = [
    ex('pendulum', 'Pendulum Squat', 'plates', ['quads', 'glutes'], 'pendulum', 5, 'Descends sous contrôle, pousse fort. Note uniquement les disques ajoutés.'),
    ex('powerrow', 'Power Row Dual', 'plates', ['back', 'biceps'], 'power_row', 2.5, 'Tire les coudes vers les hanches, poitrine collée au support.'),
    ex('bench', 'Bench Press Dual', 'plates', ['chest', 'triceps', 'shoulders'], 'bench_press', 2.5, 'Bras indépendants : pousse les deux côtés à la même vitesse. Seul exercice de pecs de la séance.'),
    ex('legcurl', 'Lying Leg Curl', 'stack', ['hams'], 'leg_curl', 2.5, 'Contrôle la descente, ne décolle pas les hanches.'),
    ex('curlpb', 'Curl poulie basse (barre droite ou EZ)', 'stack', ['biceps'], 'dual_pulley', 2.5, 'Descente en 2 secondes, coudes fixes.'),
    ex('tricorde', 'Triceps poulie corde', 'stack', ['triceps'], 'cable_crossover', 2.5, 'Écarte la corde en bas, coudes collés.'),
    ex('vleg', 'Vertical Leg Press', 'plates', ['quads', 'glutes'], 'vertical_leg_press', 5, 'Pieds à mi-hauteur, descente contrôlée.'),
    ex('chin', 'Tractions assistées en supination', 'assisted', ['back', 'biceps'], 'chinning', 2.5, 'Paumes vers toi. Note le poids d’assistance, vise le minimum. Objectif : 10 tractions strictes.'),
    ex('shoulder', 'Shoulder Press Dual (Pure Kraft)', 'plates', ['shoulders', 'triceps'], 'shoulder_press', 2.5, 'Coudes légèrement devant, ne cambre pas.'),
    ex('booty', 'Bootymizer (extension de hanche)', 'plates', ['glutes', 'hams'], 'bootymizer', 5, 'Pousse avec les fessiers et les ischios, contrôle le retour.'),
    ex('curlez', 'Curl barre EZ ou haltères', 'free', ['biceps'], null, 2, 'Si tu n’as pas de barre EZ, fais-le à la poulie basse.', 'Barre EZ / haltères'),
    ex('tricoh', 'Extension triceps au-dessus de la tête (poulie)', 'stack', ['triceps'], 'duplex', 2.5, 'Coudes serrés, étire bien en bas.'),
    ex('hack', 'Hack Squat', 'plates', ['quads', 'glutes'], 'hack', 5, 'Lourd, descente contrôlée.'),
    ex('lowrow', 'Low Row Dual, prise neutre', 'plates', ['back', 'biceps'], 'low_row', 2.5, 'Tire les coudes vers les hanches, pause d’une seconde en contraction.'),
    ex('dip', 'Triceps Dip Dual', 'plates', ['triceps', 'chest'], 'dip', 2.5, 'Lourd : amplitude complète, verrouille en haut.'),
    ex('sleg', 'Seated Leg Curl', 'stack', ['hams'], 'seated_leg_curl', 2.5, 'Serre bien le coussin sur les cuisses, retour contrôlé.'),
    ex('curlinc', 'Curl incliné haltères (ou poulie)', 'free', ['biceps'], null, 2, 'Étire le biceps en bas du mouvement.', 'Haltères / banc incliné'),
    ex('lat2', 'Élévations latérales à la poulie', 'stack', ['shoulders'], 'duplex', 1.25, 'Monte jusqu’à l’horizontale, sans élan.')
  ];
  return Object.fromEntries(list.map((e) => [e.id, e]));
}

const it = (exId: string, sets: number, reps: string, rest: number) => {
  const [a, b] = reps.split('-').map(Number);
  return { uid: exId, exId, sets, repMin: a, repMax: b ?? a, rest };
};

export function defaultSessions(): SessionDef[] {
  return [
    {
      id: 'a',
      name: 'Séance A',
      subtitle: 'Squat · rowing · pecs',
      items: [
        it('pendulum', 4, '6-8', 180),
        it('powerrow', 4, '6-8', 180),
        it('bench', 3, '6-8', 180),
        it('legcurl', 3, '8-10', 120),
        it('curlpb', 3, '8-10', 120),
        it('tricorde', 3, '8-10', 120)
      ]
    },
    {
      id: 'b',
      name: 'Séance B',
      subtitle: 'Presse · tractions · épaules',
      items: [
        it('vleg', 4, '6-8', 180),
        it('chin', 4, '5-8', 180),
        it('shoulder', 3, '6-8', 180),
        it('booty', 3, '8-10', 150),
        it('curlez', 3, '8-10', 120),
        it('tricoh', 3, '10-12', 90)
      ]
    },
    {
      id: 'c',
      name: 'Séance C',
      subtitle: 'Hack · dips · latérales',
      items: [
        it('hack', 4, '6-8', 180),
        it('lowrow', 3, '6-8', 150),
        it('dip', 3, '6-8', 180),
        it('sleg', 3, '8-10', 120),
        it('curlinc', 3, '8-10', 120),
        it('lat2', 3, '12-15', 90)
      ]
    }
  ];
}

export function defaultProgram(): Program {
  return { sessions: defaultSessions(), exercises: defaultExercises() };
}

export function defaultSettings(): Settings {
  return {
    name: '',
    theme: 'auto',
    autoRest: true,
    sound: true,
    vibrate: true,
    wakeLock: true,
    weeklyTarget: 3,
    sessionMaxMin: 75,
    deloadEveryWeeks: 7,
    plates: [25, 20, 15, 10, 5, 2.5, 1.25],
    deloadUntil: null,
    lastDeload: null
  };
}

export const RULES = [
  'Termine chaque série de travail à 1 répétition de l’échec.',
  'Quand tu atteins le haut de la fourchette sur toutes les séries, ajoute 2,5 à 5 kg à la séance suivante.',
  'Fais 1 à 3 séries d’approche légères avant le premier exercice, puis 1 série d’approche sur les suivants.',
  'Allège le volume d’environ 40 % pendant une semaine toutes les 6 à 8 semaines.',
  'Ordre de chaque séance : jambes lourdes, tirage, poussée, ischios, puis bras. Aucun superset.'
];
