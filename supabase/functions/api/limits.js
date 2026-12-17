// Abuse limits for public and costly actions, counted in the database so every function instance agrees.
import { Abort, fail, sha256 } from './lib.js';

/** Counts one use of `name` by `who`; stops the request once `max` is passed within `seconds`. */
export async function limit(db, name, who, max, seconds) {
  if (!who) return;
  const row = await db.one(
    `insert into app.rate_limits as r (key) values ($1)
     on conflict (key) do update set
       hits = case when r.window_start <= now() - make_interval(secs => $2::int) then 1 else r.hits + 1 end,
       window_start = case when r.window_start <= now() - make_interval(secs => $2::int) then now() else r.window_start end
     returning hits, ceil(extract(epoch from window_start + make_interval(secs => $2::int) - now()))::int as wait`,
    [`${name}:${await sha256(who)}`, seconds]
  );
  if (row.hits > max) throw new Abort(fail(429, 'RATE_LIMITED', 'Too many attempts. Please try again later.', { details: { retryAfter: Math.max(1, row.wait) } }));
}

/** Best effort: a whole mobile network can share one address, so limits per address must stay generous. */
export const callerAddress = (c) => c.headers['cf-connecting-ip'] || String(c.headers['x-forwarded-for'] || '').split(',')[0].trim() || null;

export const forgetOldLimits = (db) => db.q("delete from app.rate_limits where window_start < now() - interval '1 day'");
