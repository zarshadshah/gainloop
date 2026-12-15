// The page: pick any person, see every step of the engine's working, and whether each step checks out.
import { exerciseById } from '../../public/js/data/exercises.js';
import { testLifts } from '../../public/js/lifts.js';
import { LOAD_GROUPS } from '../../public/js/groups.js';
import { isoDate } from '../../public/js/util.js';
import { traceStrength, traceStarts, makeProgram, defaultLog, traceWeek, ROLE_NAMES } from './trace.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const n1 = (n) => (Math.round(n * 10) / 10).toLocaleString('en-GB');
const n0 = (n) => Math.round(n).toLocaleString('en-GB');
const pct = (n, dp = 1) => `${n > 0 ? '+' : ''}${(Math.round(n * 10 ** dp) / 10 ** dp).toFixed(dp)}%`;
const kgText = (t) => String(t).replace(/\{w:(-?[\d.]+)\}/g, (_, n) => `${n1(Number(n))} kg`);

const PRESETS = {
  sam: { label: 'Sam: beginner man, gym', person: { sex: 'male', kg: 80, experience: 'beginner', goal: 'build', equipment: 'gym', days: 4, minutes: 60 }, tests: { bench: [50, 8], squat: [60, 8] } },
  amira: { label: 'Amira: intermediate woman, home, leaning out', person: { sex: 'female', kg: 62, experience: 'intermediate', goal: 'lean', equipment: 'home', days: 3, minutes: 45 }, tests: { 'db-bench': [12, 8], 'goblet-squat': [20, 10] } },
  marcus: { label: 'Marcus: advanced man, gym, 5 days', person: { sex: 'male', kg: 95, experience: 'advanced', goal: 'recomp', equipment: 'gym', days: 5, minutes: 75 }, tests: { bench: [110, 5], squat: [140, 5], deadlift: [170, 3], ohp: [70, 6] } },
  none: { label: 'Complete beginner, no tests', person: { sex: 'male', kg: 70, experience: 'beginner', goal: 'build', equipment: 'gym', days: 3, minutes: 60 }, tests: {} },
};

const today = isoDate();
const S = { person: { ...PRESETS.sam.person }, tests: { ...PRESETS.sam.tests }, weekNo: 11, weeksAgo: 1, today, log: null, logKey: '' };

// ---------- the form ----------
function formHtml() {
  const p = S.person;
  const sel = (id, opts, v) => `<select id="${id}">${opts.map(([val, lab]) => `<option value="${val}"${String(val) === String(v) ? ' selected' : ''}>${lab}</option>`).join('')}</select>`;
  const lifts = testLifts(p.equipment);
  return `
  <section class="card">
    <h2>1. Pick a person</h2>
    <div class="row presets">${Object.entries(PRESETS).map(([k, v]) => `<button class="chip" data-preset="${k}">${esc(v.label)}</button>`).join('')}</div>
    <div class="grid">
      <label>Sex ${sel('sex', [['male', 'Male'], ['female', 'Female']], p.sex)}</label>
      <label>Body weight (kg) <input id="kg" type="number" min="30" max="250" step="0.5" value="${p.kg}"></label>
      <label>Experience ${sel('experience', [['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced']], p.experience)}</label>
      <label>Goal ${sel('goal', [['build', 'Build muscle'], ['recomp', 'Recomp'], ['lean', 'Lean out']], p.goal)}</label>
      <label>Where they train ${sel('equipment', [['gym', 'Gym'], ['home', 'Home dumbbells'], ['bw', 'Bodyweight only']], p.equipment)}</label>
      <label>Days a week ${sel('days', [2, 3, 4, 5, 6].map((d) => [d, d]), p.days)}</label>
      <label>Minutes a session ${sel('minutes', [30, 45, 60, 75, 90].map((d) => [d, d]), p.minutes)}</label>
    </div>
    <h3>Test lifts <span class="muted">(a weight they could lift for 1 to 10 reps; leave blank if skipped)</span></h3>
    ${lifts.length ? `<div class="tests">${lifts.map((l) => { const t = S.tests[l.id] || ['', '']; return `<div class="test"><span>${esc(l.name)}${l.each ? ' (each dumbbell)' : ''}</span><input data-t="${l.id}" data-k="0" type="number" min="0" step="0.5" placeholder="kg" value="${t[0]}"><span class="x">×</span><input data-t="${l.id}" data-k="1" type="number" min="1" max="10" step="1" placeholder="reps" value="${t[1]}"></div>`; }).join('')}</div>` : '<p class="muted">Bodyweight-only plans have no test lifts, so the weights are guessed from body weight alone.</p>'}
    <h3>Where they are in the cycle</h3>
    <div class="grid">
      <label>Today's date <input id="today" type="date" value="${S.today}"></label>
      <label>Week of training <input id="weekNo" type="number" min="2" max="104" value="${S.weekNo}"></label>
      <label>Weeks since they last trained <input id="weeksAgo" type="number" min="1" max="26" value="${S.weeksAgo}"></label>
    </div>
  </section>`;
}

function logHtml(program, log) {
  const rows = [];
  const seen = new Set();
  for (const s of program.sessions) for (const sl of s.slots) {
    const ex = exerciseById(sl.ex);
    if (!ex || !log[ex.id] || seen.has(ex.id)) continue;
    seen.add(ex.id);
    const h = log[ex.id];
    rows.push(`<tr><td>${esc(ex.name)}</td><td>${ex.load === 'bw' ? '<span class="muted">bodyweight</span>' : `<input class="small" data-lk="${ex.id}" type="number" min="0" step="0.5" value="${h.kg}"> kg`}</td><td><input class="reps" data-lr="${ex.id}" value="${h.reps.join(', ')}"></td></tr>`);
  }
  return `<section class="card"><h2>2. What they did last time</h2>
    <p class="muted">Filled in with the starting weight and a middle rep count. Change any weight or reps (one number per set, like <code>10, 10, 9</code>) to try a different history.</p>
    <table class="t"><thead><tr><th>Exercise</th><th>Weight</th><th>Reps in each set</th></tr></thead><tbody>${rows.join('')}</tbody></table>
    <button class="chip" id="resetLog">Reset to starting weights</button></section>`;
}

// ---------- the explanation ----------
function strengthHtml(sr) {
  const tests = sr.tests.map((t) => (t.skipped
    ? `<tr><td>${esc(t.l.name)}</td><td colspan="5" class="muted">Not tested, so the strength is guessed in the table below.</td></tr>`
    : `<tr><td>${esc(t.l.name)}</td><td>${n1(t.t.weight)} kg × ${t.t.reps}</td><td>${n1(t.pct * 100)}%</td><td>${n1(t.t.weight)} ÷ ${t.pct.toFixed(4)} = ${n1(t.rawRM)} → <b>${n1(t.rm)} kg</b></td><td>${t.share}</td><td><b>${n1(t.roleStrength)} kg</b></td></tr>`)).join('');
  const roleRows = sr.roles.map((r) => `<tr><td>${ROLE_NAMES[r.role]}</td><td>${n1(r.typ)} kg</td><td>${r.source === 'tested' ? 'Tested' : 'Guessed'}</td><td>${r.source === 'tested' ? `${n1(r.value)} kg, from the test` : `${n1(r.typ)} × ${sr.scale.toFixed(2)} × 0.9 = <b>${n1(r.value)} kg</b>`}</td></tr>`).join('');
  return `<section class="card"><h2>3. Strength, from the tests</h2>
    <p>Each test is turned into a one-rep max with <code>weight ÷ (1.0278 − 0.0278 × reps)</code>. That is divided by the exercise's share of its family to get the family's strength.</p>
    ${sr.tests.length ? `<div class="scroll"><table class="t"><thead><tr><th>Test</th><th>Lifted</th><th>Share of max at those reps</th><th>One-rep max</th><th>Family share</th><th>Family strength</th></tr></thead><tbody>${tests}</tbody></table></div>` : ''}
    <p>${sr.hasTests ? `Against a typical ${esc(S.person.experience)} ${esc(S.person.sex)} of ${S.person.kg} kg, the tests say they are <b>${n1(sr.mid * 100)}%</b> as strong. That is pulled 70% of the way toward 100% (so a few tests don't say too much): <b>1 + 0.7 × (${sr.mid.toFixed(2)} − 1) = ${sr.scaleRaw.toFixed(2)}</b>${sr.scale !== sr.scaleRaw ? `, held to ${sr.scale}` : ''}.` : 'No tests, so the strength is the typical figure for their sex, weight and experience, with no adjustment.'}</p>
    <div class="scroll"><table class="t"><thead><tr><th>Family</th><th>Typical lifter</th><th>Source</th><th>Strength used</th></tr></thead><tbody>${roleRows}</tbody></table></div>
    <p class="muted">Typical = body weight × a standard multiple (bench 0.6, squat 0.8, deadlift 1.0, rows and pulldowns 0.6, press 0.4, calf 0.8) × experience (1, 1.35 or 1.8), cut to 60% (upper body) or 75% (lower body) for women. A guess is cut by a further 10% so week one is never too heavy.</p></section>`;
}

function startsHtml(st) {
  const rows = st.rows.map((r) => `<tr><td>${esc(r.ex.name)}</td><td>${ROLE_NAMES[r.role].split(' (')[0]}${r.viaTable ? '' : ' <span class="muted">(by muscle)</span>'}</td><td>${r.share}</td><td>${n1(r.rm)} kg</td><td>${r.ex.rr[0]}–${r.ex.rr[1]} → ${r.reps}</td><td>${n1(r.raw)} kg</td><td><b>${n1(r.start)} kg</b></td></tr>`).join('');
  return `<section class="card"><h2>4. Starting weight for each exercise</h2>
    <p>Each exercise's strength is its family strength × its share. The starting weight is what they could lift for <b>2 reps more than the top of the rep range</b>, rounded down to the exercise's step (${'2.5 kg for most'}). Reaching the top of the range then leaves about 2 reps in reserve.</p>
    <div class="scroll"><table class="t"><thead><tr><th>Exercise</th><th>Family</th><th>Share</th><th>Its max</th><th>Reps (range → plan for)</th><th>Weight for those reps</th><th>Start</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
}

function bandSvg(g) {
  const lo = g.lo, hi = g.hi, span = hi - lo, W = 520, pad = 40;
  const x = (v) => pad + ((v - (lo - span * 0.15)) / (span * 1.3)) * (W - 2 * pad);
  const mark = (v, label, cls, y) => `<line x1="${x(v)}" x2="${x(v)}" y1="14" y2="46" class="m ${cls}"/><text x="${x(v)}" y="${y}" text-anchor="middle" class="ml ${cls}">${label}</text>`;
  return `<svg viewBox="0 0 ${W} 74" class="band" role="img" aria-label="Planned load against the allowed band"><rect x="${x(lo)}" y="22" width="${x(hi) - x(lo)}" height="16" class="okband"/>${mark(lo, '−5%', 'lim', 60)}${mark(hi, '+5%', 'lim', 60)}${mark(g.target, 'target', 'tgt', 10)}${mark(g.planned, 'planned', 'pln', 72)}</svg>`;
}

function weekHtml(w) {
  const head = `<p>This is <b>week ${w.week}</b> of training, so it is <b>${w.lighter ? 'a lighter week' : 'a normal week'}</b>${w.lighter ? ' (every 4th week)' : ''}. The week's load may change by <b>${pct(w.delta * 100)}</b> on last week's. Load means weight × reps × sets, added up for the legs, push and pull groups.</p>`;
  const groups = w.groups.map(({ g, items, info, base, target, planned, pct: p, lo, hi }) => {
    if (!items.length || !info || info.base == null) return `<div class="grp"><h3>${g.name}</h3><p class="muted">Nothing logged last time for this group, so there is no plan to explain yet.</p></div>`;
    const rows = items.map((i) => {
      const lastTxt = `${i.fixed ? 'bodyweight' : `${n1(i.last.kg)} kg`} × ${i.last.reps.join(', ')}`;
      const newTxt = i.newReps ? `${i.fixed ? 'bodyweight' : `${n1(i.newKg)} kg`} × ${i.newReps.join(', ')}` : '–';
      const up = !i.fixed && i.newKg > i.last.kg, down = !i.fixed && i.newKg < i.last.kg;
      return `<tr><td>${esc(i.ex.name)}<div class="muted">${i.sets} sets of ${i.lo}–${i.hi}</div></td><td>${lastTxt}<div class="muted">${n0(i.lastActual)} kg</div></td><td>${newTxt}${up ? ' <span class="tag up">weight up</span>' : down ? ' <span class="tag down">weight down</span>' : ''}<div class="muted">${i.newLoad != null ? `${n0(i.newLoad)} kg` : ''}</div></td><td class="say">${esc(kgText(i.text))}</td></tr>`;
    }).join('');
    return `<div class="grp"><h3>${g.name}</h3>
      <p>Last week: <b>${n0(base)} kg</b>. Target: ${n0(base)} × ${(1 + w.delta).toFixed(3)} = <b>${n0(target)} kg</b>. Allowed: ${n0(lo)} to ${n0(hi)} kg. Planned: <b>${n0(planned)} kg (${pct(p)})</b>.${info.rebased ? ' <span class="tag">plan changed, so it started from the last session of each exercise</span>' : ''}</p>
      ${bandSvg({ lo, hi, target, planned })}
      <div class="scroll"><table class="t"><thead><tr><th>Exercise</th><th>Last time</th><th>This week</th><th>What the app says</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
  }).join('');
  return `<section class="card"><h2>5. This week's plan</h2>${head}
    <p class="muted">The engine lists every weight (up to 2 steps either side of last time) and total rep count each exercise could take, keeps those within 15% of last time, then adjusts one exercise at a time until the group's total lands closest to the target without leaving the ±5% band. A small penalty means reps change before weights.</p>${groups}</section>`;
}

function summaryHtml(checks, flags) {
  const bad = checks.filter((c) => !c.ok);
  return `<section class="card sum ${bad.length ? 'bad' : 'good'}"><h2>${bad.length ? `${bad.length} check${bad.length > 1 ? 's' : ''} failed` : `All ${checks.length} checks passed`}</h2>
    <p>${bad.length ? 'These steps disagree with the engine or break a rule:' : 'Every step below was re-worked by hand and matches the engine, and every weekly load stays inside the ±5% limit.'}</p>
    ${bad.length ? `<ul>${bad.map((c) => `<li>${esc(c.label)}</li>`).join('')}</ul>` : ''}
    ${flags.length ? `<div class="flags"><b>Worth a look (not errors; known weak spots):</b><ul>${flags.map((f) => `<li>${esc(f)}</li>`).join('')}</ul></div>` : ''}
    <details><summary>Show all ${checks.length} checks</summary><ul class="chk">${checks.map((c) => `<li class="${c.ok ? 'ok' : 'no'}">${c.ok ? '✓' : '✗'} ${esc(c.label)}</li>`).join('')}</ul></details></section>`;
}

// ---------- put it together ----------
function testedMap() {
  const out = {};
  for (const l of testLifts(S.person.equipment)) {
    const t = S.tests[l.id];
    const w = Number(t?.[0]), r = Number(t?.[1]);
    if (w > 0 && Number.isInteger(r) && r >= 1 && r <= 10) out[l.id] = { weight: w, reps: r };
  }
  return out;
}

function render(keepFocus) {
  const out = $('#out');
  try {
    const tested = testedMap();
    const sr = traceStrength(tested, S.person);
    const program = makeProgram(S.person);
    const st = traceStarts(program, sr.rolesMap);
    const starts = Object.fromEntries(st.rows.map((r) => [r.ex.id, r.start]));
    const key = JSON.stringify([S.person, tested]);
    if (!S.log || S.logKey !== key) { S.log = defaultLog(program, starts); S.logKey = key; }
    const baselineRoles = Object.fromEntries(Object.entries(sr.rolesMap).map(([k, v]) => [k, Math.round(v * 10) / 10]));
    const w = traceWeek(S.person, program, baselineRoles, S.log, { today: S.today, weekNo: S.weekNo, weeksAgo: S.weeksAgo });
    const checks = [...sr.checks, ...st.checks, ...w.checks];
    $('#log').innerHTML = logHtml(program, S.log);
    out.innerHTML = summaryHtml(checks, w.flags) + strengthHtml(sr) + startsHtml(st) + weekHtml(w);
  } catch (e) {
    out.innerHTML = `<section class="card sum bad"><h2>Could not work this out</h2><p>${esc(e.message)}</p></section>`;
  }
}

function readForm() {
  const g = (id) => $(`#${id}`)?.value;
  const p = S.person;
  p.sex = g('sex'); p.kg = Math.max(30, Number(g('kg')) || 70); p.experience = g('experience'); p.goal = g('goal');
  p.equipment = g('equipment'); p.days = Number(g('days')); p.minutes = Number(g('minutes'));
  S.today = g('today') || today; S.weekNo = Math.max(2, Number(g('weekNo')) || 2); S.weeksAgo = Math.max(1, Number(g('weeksAgo')) || 1);
}

function mount() {
  $('#form').innerHTML = formHtml();
  render();
}

document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.matches('#form select, #form #kg, #form #today, #form #weekNo, #form #weeksAgo')) {
    const equip = S.person.equipment;
    readForm();
    if (S.person.equipment !== equip) S.tests = {};
    mount();
  } else if (t.dataset.t) {
    const cur = S.tests[t.dataset.t] || ['', ''];
    cur[Number(t.dataset.k)] = t.value;
    S.tests[t.dataset.t] = cur;
    render();
  } else if (t.dataset.lk) {
    S.log[t.dataset.lk].kg = Math.max(0, Number(t.value) || 0);
    render();
  } else if (t.dataset.lr) {
    const nums = t.value.split(/[,\s]+/).map(Number).filter((n) => Number.isFinite(n) && n >= 0);
    if (nums.length) S.log[t.dataset.lr].reps = nums;
    render();
  }
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-preset]');
  if (b) { const pr = PRESETS[b.dataset.preset]; S.person = { ...pr.person }; S.tests = Object.fromEntries(Object.entries(pr.tests)); S.log = null; mount(); }
  if (e.target.id === 'resetLog') { S.log = null; render(); }
});

mount();
