// The three groups a week's load is added up for, and which exercises count towards each. No DOM here.
import { isCardio } from './data/exercises.js';

export const LOAD_GROUPS = [
  { id: 'legs', name: 'Legs', what: 'quads, hamstrings, glutes, calves and abs' },
  { id: 'push', name: 'Push', what: 'chest, shoulders and triceps' },
  { id: 'pull', name: 'Pull', what: 'back, biceps and forearms' },
];
export const GROUP_OF = { quads: 'legs', hamstrings: 'legs', glutes: 'legs', calves: 'legs', abs: 'legs', chest: 'push', shoulders: 'push', triceps: 'push', back: 'pull', biceps: 'pull', forearms: 'pull' };
export const groupName = (id) => LOAD_GROUPS.find((g) => g.id === id)?.name || id;

// Cardio and timed holds have no weight × reps, so they aren't part of the load
export const countsInLoad = (ex) => !!ex && !isCardio(ex) && (ex.load === 'kg' || ex.load === 'bw') && !!GROUP_OF[ex.m];
export const groupOf = (ex) => (countsInLoad(ex) ? GROUP_OF[ex.m] : null);
