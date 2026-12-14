// POST /api/engine: Gainloop's training engine. The app sends numbers (dates, exercise ids, weights and reps)
// and gets back this week's loads, what to aim for on each exercise and your starting weights.
// The maths is in /server, outside the public folder, so it is never sent to anyone's phone.
// Nothing is stored here, and the app sends no name, age, measurements or health details.
import { run } from '../../server/engine.js';
import { BadInput } from '../../server/input.js';

const MAX_BODY = 200000;
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

export async function onRequestPost({ request }) {
  // Browsers always say where a POST comes from, so a request that doesn't is a script, not the app
  const origin = request.headers.get('origin');
  const site = request.headers.get('sec-fetch-site');
  if (origin ? origin !== new URL(request.url).origin : site !== 'same-origin') return json({ error: 'Not allowed.' }, 403);
  const len = Number(request.headers.get('content-length') || 0);
  if (len > MAX_BODY) return json({ error: 'Too much data.' }, 413);
  const raw = await request.text();
  if (raw.length > MAX_BODY) return json({ error: 'Too much data.' }, 413);
  let d;
  try {
    d = JSON.parse(raw);
  } catch {
    return json({ error: 'Bad request.' }, 400);
  }
  try {
    return json({ v: 1, ...run(d) });
  } catch (err) {
    if (err instanceof BadInput) return json({ error: 'Bad request.' }, 400);
    return json({ error: 'The engine couldn’t answer just now.' }, 500);
  }
}
