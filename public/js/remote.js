// Talking to Gainloop's training engine on the server (functions/api/engine.js). The engine works out this week's
// loads, what to aim for on each exercise and your starting weights, so that maths never reaches your phone.
// The app sends only dates, exercise ids, weights and reps: no name, age, measurements or health details.
// The last answer is kept, so the app still works with no signal. No DOM here.
import { exerciseById } from './data/exercises.js';
import { repRange } from './health.js';
import { testLifts } from './lifts.js';
import { addDays } from './util.js';

export const ENGINE_PATH = 'api/engine';
const HISTORY_DAYS = 190; // about 26 weeks, the most the engine looks back

// A short fingerprint of what was sent, to tell whether the saved answer still fits
export function fingerprint(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36) + text.length.toString(36);
}

export function weekPayload(S, today, rules) {
  const cutoff = addDays(today, -HISTORY_DAYS);
  const sessions = S.program.sessions.map((s) => ({ id: s.id, slots: s.slots.map((sl) => ({ ex: sl.ex, sets: sl.sets ?? 1, cardio: !!sl.cardio })) }));
  const ids = new Set(sessions.flatMap((s) => s.slots.map((sl) => sl.ex)));
  const exLog = {};
  let firstLog = null;
  for (const [id, log] of Object.entries(S.exLog || {})) {
    for (const h of log || []) if (h.reps?.length && (!firstLog || h.d < firstLog)) firstLog = h.d;
    // the engine adds up every exercise's load for the week, so it needs them all, not just those in the plan
    const recent = (log || []).filter((h) => h.d >= cutoff && h.reps?.length).slice(-60);
    if (recent.length) exLog[id] = recent.map((h) => ({ d: h.d, kg: h.kg ?? 0, reps: h.reps, ...(h.min ? { min: h.min } : {}) }));
  }
  const weights = (S.weights || []).filter((w) => w.d >= cutoff).slice(-300).map((w) => ({ d: w.d, kg: w.kg }));
  if (!weights.length && S.weights?.length) { const w = S.weights[S.weights.length - 1]; weights.push({ d: w.d, kg: w.kg }); }
  const ranges = {};
  for (const id of ids) { const ex = exerciseById(id); if (ex) ranges[id] = repRange(ex, rules); }
  return {
    v: 1,
    op: 'week',
    today,
    goal: S.profile.goal || 'build',
    ...(S.profile.weightKg ? { weightKg: S.profile.weightKg } : {}),
    stopShort: rules.stopShort || '',
    firstLog,
    custom: (S.customExercises || []).slice(0, 40).map((c) => ({ id: c.id, name: String(c.name || '').slice(0, 80), m: c.m, k: c.k === 'c' ? 'c' : 'i', load: c.load, rr: c.rr, step: c.step || 2.5, eq: c.eq || [] })),
    program: { sessions },
    exLog,
    weights,
    loads: S.loads || [],
    ranges,
    baseline: S.baseline?.roles ? { roles: S.baseline.roles, equipment: S.baseline.equipment } : null,
  };
}

// A saved set of test lifts waiting for the engine to turn it into starting weights
export function pendingBaseline(tested, profile, kg, d) {
  const lifts = {};
  for (const l of testLifts(profile.equipment)) {
    const t = tested?.[l.id];
    lifts[l.id] = { role: l.role, tested: !!t, ...(t ? { weight: t.weight, reps: t.reps } : {}) };
  }
  return { d, equipment: profile.equipment, lifts, roles: null, pending: { experience: profile.experience, sex: profile.sex, kg } };
}

export function baselinePayload(b) {
  const tested = {};
  for (const [id, l] of Object.entries(b.lifts || {})) if (l.tested && l.weight) tested[id] = { weight: l.weight, reps: l.reps };
  return { v: 1, op: 'baseline', tested, profile: { equipment: b.equipment, experience: b.pending.experience, sex: b.pending.sex }, kg: b.pending.kg, d: b.d };
}

export async function callEngine(payload, signal) {
  const res = await fetch(ENGINE_PATH, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), signal });
  if (!res.ok) throw new Error(`engine ${res.status}`);
  const data = await res.json();
  if (data?.v !== 1) throw new Error('engine reply');
  return data;
}

// {w:62.5} in the engine's text becomes the weight in the person's own unit
export const showWeights = (text, fmtW) => String(text ?? '').replace(/\{w:(-?\d+(?:\.\d+)?)\}/g, (_, n) => fmtW(Number(n)));
