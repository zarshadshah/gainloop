// Checks everything the app sends before any maths runs. Anything that doesn't fit is turned away.
// Runs only on the server. The app sends numbers, dates and exercise ids: no name, age, measurements or health details.

export class BadInput extends Error {}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[\w-]{1,40}$/;
const bad = (msg = 'bad input') => { throw new BadInput(msg); };

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : bad());
const arr = (v, max) => (Array.isArray(v) && v.length <= max ? v : bad());
export const date = (v) => (typeof v === 'string' && DATE.test(v) && !Number.isNaN(Date.parse(v)) ? v : bad('date'));
export const id = (v) => (typeof v === 'string' && ID.test(v) ? v : bad('id'));
export const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : bad('number'));
const int = (v, lo, hi) => (Number.isInteger(num(v, lo, hi)) ? v : bad('integer'));
const oneOf = (v, list) => (list.includes(v) ? v : bad('choice'));
const text = (v, max) => (typeof v === 'string' && v.length <= max ? v : bad('text'));
const optNum = (v, lo, hi) => (v === undefined || v === null ? undefined : num(v, lo, hi));

const MUSCLES = ['chest', 'shoulders', 'triceps', 'back', 'biceps', 'forearms', 'quads', 'hamstrings', 'glutes', 'calves', 'abs', 'cardio', 'core', 'full'];

function custom(list) {
  return arr(list ?? [], 40).map((c) => {
    obj(c);
    return {
      id: id(c.id), name: text(c.name, 80), m: text(c.m, 20), k: oneOf(c.k, ['c', 'i']),
      load: oneOf(c.load, ['kg', 'bw', 's', 'min']), rr: [int(c.rr?.[0], 0, 600), int(c.rr?.[1], 0, 600)],
      step: optNum(c.step, 0.1, 100), eq: arr(c.eq ?? [], 5).map((e) => text(e, 12)), custom: true,
    };
  });
}

function profile(p) {
  obj(p);
  return { equipment: oneOf(p.equipment, ['gym', 'home', 'bw']), experience: oneOf(p.experience, ['beginner', 'intermediate', 'advanced']), sex: oneOf(p.sex, ['male', 'female']) };
}

function baselineIn(b) {
  if (b === undefined || b === null) return null;
  obj(b);
  const roles = {};
  for (const [k, v] of Object.entries(obj(b.roles))) roles[id(k)] = num(v, 0, 1000);
  return { roles, equipment: oneOf(b.equipment, ['gym', 'home', 'bw']), lifts: {} };
}

export function readBaselineRequest(d) {
  const tested = {};
  for (const [k, v] of Object.entries(obj(d.tested ?? {}))) {
    if (v === null) continue;
    obj(v);
    tested[id(k)] = { weight: num(v.weight, 0, 1000), reps: int(v.reps, 1, 10) };
  }
  return { tested, profile: profile(d.profile), kg: num(d.kg, 20, 400), d: date(d.d) };
}

export function readWeekRequest(d) {
  const today = date(d.today);
  const program = obj(d.program);
  const sessions = arr(program.sessions, 8).map((s) => ({
    id: id(s.id),
    slots: arr(s.slots, 14).map((sl) => ({ ex: id(sl.ex), sets: int(sl.sets ?? 1, 0, 12), cardio: !!sl.cardio })),
  }));
  const exLog = {};
  for (const [k, list] of Object.entries(obj(d.exLog ?? {}))) {
    if (Object.keys(exLog).length >= 300) bad();
    exLog[id(k)] = arr(list, 80).map((h) => ({
      d: date(h.d),
      kg: h.kg === undefined || h.kg === null ? 0 : num(h.kg, 0, 1000),
      reps: arr(h.reps ?? [], 12).map((r) => num(r, 0, 1000)),
      ...(h.min !== undefined ? { min: num(h.min, 0, 1000) } : {}),
    }));
  }
  const weights = arr(d.weights ?? [], 400).map((w) => ({ d: date(w.d), kg: num(w.kg, 20, 400) }));
  const loads = arr(d.loads ?? [], 60).map((r) => {
    obj(r);
    const out = { ws: date(r.ws) };
    for (const g of ['legs', 'push', 'pull']) out[g] = { load: num(r[g]?.load ?? 0, 0, 1e8), n: int(r[g]?.n ?? 0, 0, 200), p: int(r[g]?.p ?? 0, 0, 200) };
    return out;
  });
  const ranges = {};
  for (const [k, v] of Object.entries(obj(d.ranges ?? {}))) ranges[id(k)] = [int(v?.[0], 0, 600), int(v?.[1], 0, 600)];
  return {
    today,
    goal: oneOf(d.goal ?? 'build', ['build', 'lean', 'recomp']),
    weightKg: d.weightKg === undefined || d.weightKg === null ? undefined : num(d.weightKg, 20, 400),
    stopShort: typeof d.stopShort === 'string' ? text(d.stopShort, 20) : '',
    firstLog: d.firstLog ? date(d.firstLog) : null,
    custom: custom(d.custom),
    program: { sessions },
    exLog, weights, loads, ranges,
    baseline: baselineIn(d.baseline),
  };
}
