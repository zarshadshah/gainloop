// The training engine: how much to lift this week, what to aim for on each exercise, and your starting weights.
// It runs only on the server (functions/api/engine.js), so none of this maths is ever sent to anyone's phone.
// Each call is worked out from the numbers sent with it. Nothing is stored here.
import { exerciseById, isCardio, setCustomExercises } from '../public/js/data/exercises.js';
import { testLifts } from '../public/js/lifts.js';
import { MAX_CHANGE, closeWeeks, planWeek, rxText, weekSoFar } from './load.js';
import { CYCLE_WEEKS, weekSettings, weekSummary } from './week.js';
import { advice } from './advice.js';
import { makeBaseline, startFor } from './strength.js';
import { BadInput, readBaselineRequest, readWeekRequest } from './input.js';

// Weights go back to the app as {w:62.5}, which it shows in the person's own unit (kg, lb or stone)
const token = (kg) => `{w:${kg}}`;

export function baselineOp(d) {
  const r = readBaselineRequest(d);
  const baseline = makeBaseline(r.tested, r.profile, r.kg, r.d);
  const starts = {};
  for (const l of Object.keys(baseline.lifts)) starts[l] = baseline.lifts[l].start;
  return { baseline, starts };
}

export function weekOp(d) {
  const r = readWeekRequest(d);
  // the list of custom exercises is set for this one calculation, which has no waiting in it, so no other
  // request can see it
  setCustomExercises(r.custom);
  try {
    const state = {
      exLog: r.exLog, weights: r.weights, loads: r.loads, firstLog: r.firstLog,
      profile: { goal: r.goal, weightKg: r.weightKg }, program: r.program,
    };
    const loadsChanged = closeWeeks(state, r.today);
    const w = weekSettings(state, r.today, state.profile, { stopShort: r.stopShort });
    const sessions = r.program.sessions.map((s) => ({
      ...s,
      slots: s.slots.map((sl, i) => ({ ...sl, i, ...((sl.cardio || isCardio(exerciseById(sl.ex))) && w.cardioEasy ? { effort: 'easy' } : {}) })),
    }));
    const rangeOf = (ex) => r.ranges[ex.id] || ex.rr;
    const plan = planWeek(state, sessions, { settings: w, rangeOf, t: r.today });

    const adv = {};
    const starts = {};
    for (const s of sessions) {
      s.slots.forEach((sl, i) => {
        const ex = exerciseById(sl.ex);
        if (!ex || sl.cardio || isCardio(ex)) return;
        const start = ex.load === 'kg' ? startFor(r.baseline, ex.id) : null;
        if (start) starts[ex.id] = start;
        const rx = plan.rx.get(`${s.id}:${i}`);
        if (rx) { adv[`${s.id}:${i}`] = { kg: rx.kg, text: rxText(rx, token), rx: { load: rx.load, last: rx.last.load, recent: rx.last.recent, reps: rx.reps } }; return; }
        const hist = (r.exLog[ex.id] || []).filter((h) => h.d < r.today);
        adv[`${s.id}:${i}`] = advice(ex, hist, token, rangeOf(ex), w.stop, { load: w.mode === 'progress' ? 'progress' : 'hold', start });
      });
    }
    // the starting weight of each of the seven test lifts, for the summary of your lifts
    if (r.baseline) for (const l of testLifts(r.baseline.equipment)) { const k = startFor(r.baseline, l.id); if (k) starts[l.id] = k; }
    return {
      w: { ...w, summary: weekSummary(w, null), maxChange: MAX_CHANGE, cycleWeeks: CYCLE_WEEKS },
      groups: plan.groups,
      adv,
      starts,
      sofar: weekSoFar(state, r.today),
      loads: state.loads,
      loadsChanged,
    };
  } finally {
    setCustomExercises([]);
  }
}

export function run(d) {
  if (!d || typeof d !== 'object') throw new BadInput('shape');
  if (d.v !== 1) throw new BadInput('version');
  if (d.op === 'week') return weekOp(d);
  if (d.op === 'baseline') return baselineOp(d);
  throw new BadInput('op');
}
