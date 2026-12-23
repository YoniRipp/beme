import type { Exercise, WorkoutType } from '@/types/workout';

/**
 * Built-in starter routines.
 *
 * Saved templates live in localStorage and only exist once a user has built and saved a
 * workout — so a new account sees an empty picker. These ship with the app so there is
 * always something to start from.
 *
 * Every exercise name below is present in the seeded catalog, so each one resolves to a
 * real image and set of instructions.
 */
export interface StarterTemplate {
  id: string;
  title: string;
  /** One-line pitch shown on the template card. */
  description: string;
  type: WorkoutType;
  durationMinutes: number;
  exercises: Exercise[];
}

const ex = (name: string, sets: number, reps: number): Exercise => ({ name, sets, reps });

/**
 * The default split: Push/Pull/Legs in two variants, modelled on Jeff Nippard's Ultimate
 * Push Pull Legs System.
 *
 *   Push A → Pull A → Legs A → Push B → Pull B → Legs B → Push A …
 *
 * "Add Workout" offers one day at a time, in this order (`features/body/rotation.ts`). Rest days
 * are left out on purpose: the user takes them when it suits, and the next day waits.
 *
 * The A days follow the first-week Push #1 / Pull #1 / Legs #1 exercise order, mapped onto
 * the nearest catalog name where the program's exact variation is not in the catalog
 * (press-around → Cable Crossover, bottom-half lat pullover → Dumbbell Pullover, leg-press
 * toe press → Calf Press On The Leg Press Machine). The B days are built in the same style
 * around the program's second-half anchors (overhead press, pull-up, sumo deadlift). Sets
 * and reps are midpoints of the program's ranges; templates carry no weights.
 */
export const PPL_TEMPLATES: readonly StarterTemplate[] = [
  {
    id: 'ppl-push-a',
    title: 'Push A',
    description: 'Bench-led chest, shoulders and triceps',
    type: 'strength',
    durationMinutes: 60,
    exercises: [
      ex('Bench Press', 3, 5),
      ex('Arnold Press', 3, 10),
      ex('Push-up', 2, 12),
      ex('Cable Crossover', 3, 12),
      ex('Lateral Raise', 3, 15),
      ex('Cable Overhead Tricep Extension', 3, 12),
    ],
  },
  {
    id: 'ppl-pull-a',
    title: 'Pull A',
    description: 'Lats, mid-back, rear delts and biceps',
    type: 'strength',
    durationMinutes: 60,
    exercises: [
      ex('Lat Pulldown', 3, 10),
      ex('Machine Row', 3, 10),
      ex('Dumbbell Pullover', 3, 12),
      ex('Face Pull', 3, 15),
      ex('EZ-Bar Curl', 3, 10),
      ex('Preacher Curl', 2, 12),
    ],
  },
  {
    id: 'ppl-legs-a',
    title: 'Legs A',
    description: 'Squat-led quads, hamstrings, calves and abs',
    type: 'strength',
    durationMinutes: 70,
    exercises: [
      ex('Squat', 3, 5),
      ex('Romanian Deadlift', 3, 8),
      ex('Walking Lunge', 3, 10),
      ex('Seated Leg Curl', 3, 12),
      ex('Calf Press On The Leg Press Machine', 3, 12),
      ex('Decline Crunch', 3, 12),
    ],
  },
  {
    id: 'ppl-push-b',
    title: 'Push B',
    description: 'Overhead-press-led shoulders, chest and triceps',
    type: 'strength',
    durationMinutes: 60,
    exercises: [
      ex('Overhead Press', 3, 6),
      ex('Incline Dumbbell Press', 3, 10),
      ex('Pec Deck', 3, 12),
      ex('Cable Lateral Raise', 3, 15),
      ex('EZ-Bar Skullcrusher', 3, 10),
      ex('Rope Pushdown', 2, 12),
    ],
  },
  {
    id: 'ppl-pull-b',
    title: 'Pull B',
    description: 'Pull-up and row-led back and biceps',
    type: 'strength',
    durationMinutes: 60,
    exercises: [
      ex('Pull-up', 3, 8),
      ex('Pendlay Row', 3, 8),
      ex('Seated Cable Row', 3, 12),
      ex('Reverse Pec Deck', 3, 15),
      ex('Hammer Curl', 3, 12),
      ex('Incline Dumbbell Curl', 2, 12),
    ],
  },
  {
    id: 'ppl-legs-b',
    title: 'Legs B',
    description: 'Deadlift-led quads, hamstrings, calves and abs',
    type: 'strength',
    durationMinutes: 70,
    exercises: [
      ex('Sumo Deadlift', 3, 5),
      ex('Hack Squat', 3, 10),
      ex('Lying Leg Curls', 3, 12),
      ex('Leg Extension', 3, 15),
      ex('Standing Calf Raise', 3, 12),
      ex('Hanging Leg Raise', 3, 12),
    ],
  },
];

export const STARTER_TEMPLATES: StarterTemplate[] = [
  ...PPL_TEMPLATES,
  {
    id: 'upper-body',
    title: 'Upper Body',
    description: 'Full upper session for a 4-day split',
    type: 'strength',
    durationMinutes: 55,
    exercises: [
      ex('Bench Press', 4, 8),
      ex('Barbell Row', 4, 8),
      ex('Dumbbell Shoulder Press', 3, 10),
      ex('Lat Pulldown', 3, 12),
      ex('Hammer Curl', 3, 12),
      ex('Skull Crusher', 3, 12),
    ],
  },
  {
    id: 'lower-body',
    title: 'Lower Body',
    description: 'Full lower session for a 4-day split',
    type: 'strength',
    durationMinutes: 55,
    exercises: [
      ex('Front Squat', 4, 8),
      ex('Hip Thrust', 3, 10),
      ex('Leg Extension', 3, 15),
      ex('Leg Curl', 3, 12),
      ex('Walking Lunge', 3, 12),
      ex('Seated Calf Raise', 4, 15),
    ],
  },
  {
    id: 'full-body-beginner',
    title: 'Full Body (Beginner)',
    description: 'Six simple lifts covering everything',
    type: 'strength',
    durationMinutes: 45,
    exercises: [
      ex('Goblet Squat', 3, 12),
      ex('Push-up', 3, 12),
      ex('Lat Pulldown', 3, 12),
      ex('Dumbbell Shoulder Press', 3, 10),
      ex('Glute Bridge', 3, 15),
      ex('Plank', 3, 30),
    ],
  },
  {
    id: 'strength-5x5',
    title: '5×5 Strength',
    description: 'Heavy compounds, low reps',
    type: 'strength',
    durationMinutes: 50,
    exercises: [
      ex('Squat', 5, 5),
      ex('Bench Press', 5, 5),
      ex('Barbell Row', 5, 5),
      ex('Overhead Press', 5, 5),
      ex('Deadlift', 1, 5),
    ],
  },
  {
    id: 'cable-machine-circuit',
    title: 'Cable & Machine Circuit',
    description: 'Joint-friendly, all on cables and machines',
    type: 'strength',
    durationMinutes: 45,
    exercises: [
      ex('Lat Pulldown', 3, 12),
      ex('Chest Press Machine', 3, 12),
      ex('Seated Cable Row', 3, 12),
      ex('Cable Lateral Raise', 3, 15),
      ex('Cable Curl', 3, 12),
      ex('Rope Pushdown', 3, 12),
      ex('Cable Crunch', 3, 15),
    ],
  },
  {
    id: 'core-abs',
    title: 'Core & Abs',
    description: 'Short finisher you can bolt onto any day',
    type: 'strength',
    durationMinutes: 20,
    exercises: [
      ex('Hanging Leg Raise', 3, 12),
      ex('Cable Crunch', 3, 15),
      ex('Russian Twist', 3, 20),
      ex('Pallof Press', 3, 12),
      ex('Plank', 3, 45),
    ],
  },
];
