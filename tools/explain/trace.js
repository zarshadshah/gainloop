// Explains the training engine step by step for any person. Private tool: it is never part of the website.
// It runs the REAL engine (server/engine.js, server/strength.js) and then re-does every sum by hand, in plain
// steps, and checks that its own working matches the engine's answer. A step that disagrees is shown as failed.
import { exerciseById, isCardio } from '../../public/js/data/exercises.js';
import { buildProgram } from '../../public/js/plan.js';
import { blankHealth, healthRules, repRange } from '../../public/js/health.js';
import { testLifts } from '../../public/js/lifts.js';
import { LOAD_GROUPS, groupOf } from '../../public/js/groups.js';
import { addDays, mondayOf, sum } from '../../public/js/util.js';
import { oneRepMax, MODEL, STANDARD, EXPERIENCE, UPPER, ROLE_OF_MUSCLE, strengthFrom, startWeight, makeBaseline } from '../../server/strength.js';
import { weekOp } from '../../server/engine.js';
import { entryLoad, bodyKg, MAX_CHANGE } from '../../server/load.js';

export const ROLE_NAMES = { bench: 'Bench (chest, triceps)', press: 'Press (shoulders)', squat: 'Squat (quads, glutes)', deadlift: 'Deadlift (hamstrings)', pulldown: 'Pulldown (lats)', row: 'Row (back, biceps)', calf: 'Calf raise' };
const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return !s.length ? 1 : s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };

// ---------- Job 1: strength from the tests ----------
export function traceStrength(tested, person) {
  const { sex, experience, equipment, kg } = person;
  const typical = (role) => kg * STANDARD[role] * (EXPERIENCE[experience] || 1) * (sex === 'female' ? (UPPER.has(role) ? 0.6 : 0.75) : 1);
  const tests = [];
  const roles = {};
  const ratios = [];
  for (const l of testLifts(equipment)) {
    const t = tested[l.id];
    const rm = t ? oneRepMax(t.weight, t.reps) : null;
    if (!rm) { tests.push({ l, skipped: true }); continue; }
    const share = MODEL[l.id][1];
    const rawRM = t.weight / (1.0278 - 0.0278 * t.reps);
    const roleStrength = rm / share;
    const typ = typical(l.role);
    roles[l.role] = roleStrength;
    ratios.push(roleStrength / typ);
    tests.push({ l, t, pct: 1.0278 - 0.0278 * t.reps, rawRM, rm, share, roleStrength, typ, ratio: roleStrength / typ });
  }
  const mid = median(ratios);
  const scaleRaw = 1 + 0.7 * (mid - 1);
  const scale = Math.min(2.5, Math.max(0.5, scaleRaw));
  const all = [];
  for (const role of Object.keys(STANDARD)) {
    if (roles[role]) all.push({ role, source: 'tested', typ: typical(role), value: roles[role] });
    else { const typ = typical(role); roles[role] = typ * scale * 0.9; all.push({ role, source: 'guessed', typ, value: roles[role] }); }
  }
  const real = strengthFrom(tested, { equipment, experience, sex }, kg);
  const checks = Object.keys(STANDARD).map((role) => ({ ok: near(real.roles[role], roles[role], 1e-6), label: `${ROLE_NAMES[role]} strength matches the engine (${r1(roles[role])} kg)` }));
  return { tests, mid, scaleRaw, scale, hasTests: ratios.length > 0, roles: all, rolesMap: roles, checks };
}

// ---------- Job 1b: a starting weight for every exercise ----------
export function traceStarts(program, rolesMap) {
  const seen = new Set();
  const rows = [];
  const checks = [];
  for (const s of program.sessions) for (const sl of s.slots) {
    const ex = exerciseById(sl.ex);
    if (!ex || seen.has(ex.id) || ex.load !== 'kg' || isCardio(ex)) continue;
    seen.add(ex.id);
    const m = MODEL[ex.id];
    const role = m ? m[0] : ROLE_OF_MUSCLE[ex.m];
    if (!role) continue;
    const share = m ? m[1] : 0.4;
    const rm = rolesMap[role] * share;
    const reps = Math.min(15, ex.rr[1] + 2);
    const pct = 1.0278 - 0.0278 * reps;
    const raw = rm * pct;
    const step = ex.step || 2.5;
    const start = Math.max(step, r2(Math.floor(raw / step + 1e-9) * step));
    const real = startWeight(ex, rolesMap);
    rows.push({ ex, role, share, viaTable: !!m, rm, reps, pct, raw, step, start });
    checks.push({ ok: near(real, start, 1e-9), label: `${ex.name} starting weight matches the engine (${start} kg)` });
  }
  return { rows, checks };
}

// ---------- A program for the person ----------
export function makeProgram(person) {
  const profile = { sex: person.sex, age: 25, heightCm: 175, experience: person.experience, goal: person.goal, days: person.days, minutes: person.minutes, equipment: person.equipment, pullupBar: false, activity: 'medium', diet: { style: 'any', halal: false, avoid: [], dislikes: '' }, health: blankHealth() };
  const program = buildProgram(profile, [], {}, { mine: [], avoid: new Set() });
  return {
    sessions: program.sessions.map((s) => ({ id: s.id, name: s.name, slots: s.slots.map((sl) => ({ ex: sl.ex, sets: sl.sets ?? 1, cardio: !!sl.cardio })) })),
  };
}

// What last week's log would be if nothing is typed: the starting weight, and a middle rep count in every set
export function defaultLog(program, starts) {
  const out = {};
  for (const s of program.sessions) for (const sl of s.slots) {
    const ex = exerciseById(sl.ex);
    if (!ex || sl.cardio || isCardio(ex) || out[ex.id]) continue;
    if (ex.load !== 'kg' && ex.load !== 'bw') continue;
    const mid = Math.round((ex.rr[0] + ex.rr[1]) / 2);
    out[ex.id] = { kg: ex.load === 'kg' ? (starts[ex.id] || 0) : 0, reps: Array.from({ length: sl.sets || 1 }, () => mid) };
  }
  return out;
}

// ---------- Jobs 2 and 3: the week ----------
export function traceWeek(person, program, baselineRoles, lastLog, opts) {
  const { today, weekNo, weeksAgo } = opts;
  const rules = healthRules(blankHealth());
  const thisMon = mondayOf(today);
  const lastMon = addDays(thisMon, -7 * weeksAgo); // the Monday of the week they last trained
  const firstLog = addDays(thisMon, -7 * (Math.max(weekNo, weeksAgo + 1) - 1));
  const exLog = {};
  // one log entry for every time the exercise appears in the week's sessions, in session order, with that slot's number of sets
  let n = 0;
  for (const s of program.sessions) for (const sl of s.slots) {
    const h = lastLog[sl.ex];
    if (!h || !h.reps.some((r) => r > 0)) continue;
    const reps = Array.from({ length: sl.sets || 1 }, (_, k) => h.reps[k] ?? h.reps[h.reps.length - 1]);
    (exLog[sl.ex] ||= []).push({ d: addDays(lastMon, n % 7), kg: h.kg, reps });
    n += 1;
  }
  const ranges = {};
  for (const s of program.sessions) for (const sl of s.slots) { const ex = exerciseById(sl.ex); if (ex) ranges[ex.id] = repRange(ex, rules); }
  const req = {
    v: 1, op: 'week', today, goal: person.goal, weightKg: person.kg, stopShort: '', firstLog, custom: [],
    program: { sessions: program.sessions.map((s) => ({ id: s.id, slots: s.slots })) },
    exLog, weights: [{ d: addDays(today, -1), kg: person.kg }], loads: [], ranges,
    baseline: baselineRoles ? { roles: baselineRoles, equipment: person.equipment } : null,
  };
  const res = weekOp(req);
  const w = res.w;
  const state = { weights: req.weights, profile: { weightKg: person.kg } };
  const body = bodyKg(state, today);
  const checks = [];
  const flags = [];
  const expectedWeek = Math.floor((new Date(thisMon) - new Date(mondayOf(firstLog))) / 864e5 / 7) + 1;
  checks.push({ ok: w.week === expectedWeek, label: `Week number is ${expectedWeek}` });
  const lighter = w.week % 4 === 0;
  checks.push({ ok: lighter === w.deload, label: `Week ${w.week} is ${lighter ? 'a lighter week (every 4th)' : 'a normal week'}` });
  const delta = lighter ? -MAX_CHANGE : MAX_CHANGE / 2;
  checks.push({ ok: near(w.delta, delta, 1e-12), label: `Planned change is ${delta > 0 ? '+' : ''}${r1(delta * 100)}%` });

  const groups = [];
  for (const g of LOAD_GROUPS) {
    const items = [];
    for (const s of program.sessions) s.slots.forEach((sl, i) => {
      const ex = exerciseById(sl.ex);
      if (!ex || sl.cardio || groupOf(ex) !== g.id) return;
      const key = `${s.id}:${i}`;
      const last = exLog[ex.id]?.[exLog[ex.id].length - 1];
      const adv = res.adv[key];
      const rx = adv?.rx;
      // what the engine compares against: the exercise's latest weight × its average reps × this slot's sets
      const lastLoad = last ? entryLoad(ex, { ...last, reps: Array.from({ length: sl.sets || 1 }, () => sum(last.reps) / last.reps.length) }, body) : 0;
      const lastActual = last ? entryLoad(ex, last, body) : 0;
      const sets = sl.sets || 1;
      const lo = ranges[ex.id][0], hi = ranges[ex.id][1];
      const newKg = adv?.kg ?? null;
      const newReps = rx?.reps || null;
      const newLoad = rx ? rx.load : null;
      const fixed = ex.load === 'bw';
      const row = { ex, key, sets, lo, hi, last, lastLoad, lastActual, newKg, newReps, newLoad, text: adv?.text || '', fixed, step: ex.step || 2.5 };
      items.push(row);
      if (rx && newReps) {
        const total = sum(newReps);
        checks.push({ ok: total >= sets * lo && total <= sets * hi, label: `${ex.name}: ${total} reps over ${sets} sets is inside ${sets * lo} to ${sets * hi}` });
        if (!fixed) {
          const steps = Math.abs(newKg - last.kg) / row.step;
          checks.push({ ok: steps <= 2 + 1e-9, label: `${ex.name}: weight moves ${r1(steps)} step${steps === 1 ? '' : 's'} (limit 2)` });
          checks.push({ ok: near((newKg || 0) * total, newLoad, 0.06), label: `${ex.name}: ${newKg} kg × ${total} reps = ${r1((newKg || 0) * total)} kg of load` });
          if (lighter && newKg > last.kg) flags.push(`${ex.name}: weight goes UP (${last.kg} to ${newKg} kg) in a lighter week.`);
          if (!lighter && newKg === last.kg && last.reps.every((r) => r >= hi) && last.reps.length) flags.push(`${ex.name}: every set hit the top of the range (${hi}) but the weight stays at ${newKg} kg.`);
        }
        const ratio = lastLoad ? newLoad / lastLoad : 1;
        checks.push({ ok: Math.abs(ratio - 1) <= 0.15 + 1e-9, label: `${ex.name}: load is within 15% of last time (${r1((ratio - 1) * 100)}%)` });
      }
    });
    const info = res.groups[g.id];
    const base = sum(Object.entries(exLog).flatMap(([id, list]) => (groupOf(exerciseById(id)) === g.id ? list.map((h) => entryLoad(exerciseById(id), h, body)) : [])));
    const target = base * (1 + delta);
    const planned = sum(items.map((i) => i.newLoad || 0));
    const pct = base ? (planned / base - 1) * 100 : 0;
    if (items.length && info?.base != null) {
      if (!info.rebased) checks.push({ ok: Math.abs(info.base - base) <= 1, label: `${g.name}: last week's load is ${Math.round(base)} kg (the engine says ${info.base})` });
      checks.push({ ok: Math.abs(info.target - Math.round(info.base * (1 + delta))) <= 1, label: `${g.name}: target is last week's load × ${1 + delta} = ${info.target} kg` });
      checks.push({ ok: Math.abs(pct) <= 5 + 0.05, label: `${g.name}: planned load ${Math.round(planned)} kg is ${r1(pct)}% on last week, inside ±5%` });
      checks.push({ ok: Math.abs(info.planned - Math.round(planned)) <= 1, label: `${g.name}: the exercises add up to the planned total` });
    }
    groups.push({ g, items, info, base, target, planned, pct, lo: base * 0.95, hi: base * 1.05 });
  }
  if (weeksAgo > 2) flags.push(`They last trained ${weeksAgo} weeks ago, yet the plan carries on from those loads and calls them "last week".`);
  return { req, res, week: w.week, lighter, delta, groups, checks, flags, body };
}

export function allChecks(...lists) { return lists.flat(); }
export { makeBaseline };
