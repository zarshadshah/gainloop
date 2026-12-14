// The seven test lifts and the screens around them. The maths that turns them into starting weights runs on
// the server (see engine.js), so nothing here says how strong anyone is expected to be. No DOM here.
import { exerciseById } from './data/exercises.js';

export const MAX_TEST_REPS = 10; // the test is only reliable up to about 10 reps

// The seven test lifts, by where you train. Bodyweight-only plans have no weights to test.
export const TEST_LIFTS = {
  gym: [
    { id: 'bench', role: 'bench', name: 'Bench press' },
    { id: 'deadlift', role: 'deadlift', name: 'Deadlift' },
    { id: 'squat', role: 'squat', name: 'Squat' },
    { id: 'lat-pulldown', role: 'pulldown', name: 'Lat pulldown' },
    { id: 'cable-row', role: 'row', name: 'Seated row' },
    { id: 'ohp', role: 'press', name: 'Shoulder press' },
    { id: 'standing-calf', role: 'calf', name: 'Calf raise' },
  ],
  // the dumbbell version of each, for training at home (weights are for one dumbbell)
  home: [
    { id: 'db-bench', role: 'bench', name: 'Dumbbell bench press', each: true },
    { id: 'db-rdl', role: 'deadlift', name: 'Dumbbell Romanian deadlift', each: true },
    { id: 'goblet-squat', role: 'squat', name: 'Goblet squat' },
    { id: 'one-arm-row', role: 'pulldown', name: 'One-arm dumbbell row', each: true },
    { id: 'cs-row', role: 'row', name: 'Chest-supported dumbbell row', each: true },
    { id: 'db-press', role: 'press', name: 'Dumbbell shoulder press', each: true },
    { id: 'step-calf', role: 'calf', name: 'Dumbbell calf raise', each: true },
  ],
};
export const testLifts = (equipment) => TEST_LIFTS[equipment] || [];

// Safety notes shown with the test
export const TEST_TIPS = {
  deadlift: 'Keep your back flat and stop if your form slips.',
  squat: 'Use a rack with safety bars, or a machine, and a spotter if you can.',
  bench: 'Use a spotter or safety bars, and never test alone with a loaded bar.',
  ohp: 'Brace your stomach and glutes and stop if your lower back arches.',
};

// A table of the seven lifts for the summary screen. starts: the server's starting weight for each lift.
export function summary(baseline, starts = {}) {
  return testLifts(baseline.equipment).map((l) => {
    const ex = exerciseById(l.id);
    return { ...l, ...baseline.lifts[l.id], start: starts[l.id] ?? baseline.lifts[l.id]?.start ?? null, rr: ex.rr };
  });
}

export const hasEstimates = (baseline) => Object.values(baseline?.lifts || {}).some((l) => !l.tested);
