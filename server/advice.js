// Weight and rep advice for one exercise, from what you did last time. Runs only on the server
// (functions/api/engine.js): it is never part of the app that people download. No DOM here.
import { exerciseById } from '../public/js/data/exercises.js';
import { lcFirst } from '../public/js/util.js';

// Double progression: stay at a weight until you hit the top of the range on every set, then go up.
// week: load 'progress' as normal, 'hold' (a lighter week) keeps last time's weight.
// Once a full week of training has been recorded, the weekly load plan (load.js) sets the numbers instead.
export function advice(ex, history, fmtW, rr = ex.rr, stop = '2 or 3', week = null) {
  const last = history && history.length ? history[history.length - 1] : null;
  const [lo, hi] = rr;
  const mode = week?.load || 'progress';
  if (!last || !last.reps?.length) {
    if (ex.load === 'kg' && week?.start) return { kg: week.start, text: '' };
    if (ex.load === 'kg') return { kg: null, text: `First time: pick a weight you could lift about ${hi + 2} times, and finish each set with ${stop} good reps still in the tank.` };
    if (ex.load === 's') return { kg: null, text: `First time: hold for as long as you can with good form, up to ${hi} seconds.` };
    return { kg: null, text: `First time: do good reps and stop each set with ${stop} still in the tank.` };
  }
  const allTop = last.reps.every((r) => r >= hi);
  const anyLow = last.reps.some((r) => r < lo);

  if (ex.load === 'kg') {
    const w = last.kg ?? 0;
    if (mode === 'hold') {
      if (!w) return { kg: null, text: `Stay at bodyweight this week and finish each set with ${stop} good reps still in the tank.` };
      return { kg: w, text: allTop ? `You hit ${hi} on every set last time, but stay at ${fmtW(w)} this week, a lighter week, and go up next week.` : `Stay at ${fmtW(w)} this week and finish each set with ${stop} good reps still in the tank. No need to beat last time.` };
    }
    if (allTop) {
      if (!w) return { kg: null, text: `You hit ${hi} on every set with bodyweight. Add some load: dumbbells or a loaded backpack.` };
      return { kg: w + (ex.step || 2.5), text: `You hit ${hi} on every set last time, so go up to ${fmtW(w + (ex.step || 2.5))}, or the nearest weight up.` };
    }
    if (anyLow) return { kg: w || null, text: `Stay at ${w ? fmtW(w) : 'bodyweight'} and aim for at least ${lo} on every set. If you miss again next time, drop about 10%.` };
    return { kg: w || null, text: `Stay at ${w ? fmtW(w) : 'bodyweight'} and beat last time by a rep on at least one set.` };
  }
  if (ex.load === 's') {
    if (mode === 'hold') return { kg: null, text: 'Hold for about as long as last time. No need to beat it this week.' };
    if (allTop) return { kg: null, text: `You held ${hi} s on every set. Add 10 seconds or hold something heavier.` };
    return { kg: null, text: 'Aim to hold a few seconds longer than last time.' };
  }
  if (mode === 'hold') return { kg: null, text: `Aim for about what you did last time, finishing with ${stop} good reps still in the tank. No need to beat it this week.` };
  if (allTop) {
    const next = ex.next ? exerciseById(ex.next) : null;
    if (next) return { kg: null, text: `You hit ${hi} on every set. Try the harder version, ${lcFirst(next.name)}. Swap it in from the exercise menu.`, nextEx: next.id };
    return { kg: null, text: `You hit ${hi} on every set. Make it harder: lower for 3 seconds or add a pause at the bottom.` };
  }
  return { kg: null, text: 'Beat last time by a rep on at least one set.' };
}
