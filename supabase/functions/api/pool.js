// Database connections that can't get stuck. When all of them are busy, the `postgres` driver sends a query on
// one that still waits for an answer. Supabase's transaction pooler may have given that database session to
// someone else by then: the answer gets lost and the connection waits for ever. So never more than `limit`
// jobs run at once, on a driver that may open more connections than that: one is always free.
// A job is one query or one transaction.

/**
 * Settings for the `postgres` driver behind the pooler. fetch_types: on every new connection the driver would ask
 * for the array types, and if that fails nothing catches it and the server stops. We have no array columns.
 */
export const DRIVER = { prepare: false, fetch_types: false, idle_timeout: 20, connect_timeout: 10 };

/**
 * `open` makes a `postgres` pool with `max` well above `limit`. When the database does not answer a query within
 * `seconds`, the query fails and all connections are replaced. Only waiting for the database counts, not other
 * work inside a transaction. Never use the pool itself inside `begin`: use what `begin` passes in.
 */
export function createPool(open, { limit, seconds, log }) {
  let driver = open();
  let running = 0;
  const waiting = [];

  function inTime(work, from) {
    let timer;
    const late = new Promise((_, reject) => {
      timer = setTimeout(() => {
        if (driver === from) {
          log(`The database did not answer within ${seconds} seconds. Opening new connections.`);
          driver = open();
          from.end({ timeout: 0 }).catch(() => {}); // fails everything that still waits on the old ones
        }
        reject(new Error(`The database did not answer within ${seconds} seconds.`));
      }, seconds * 1000);
    });
    return Promise.race([work, late]).finally(() => clearTimeout(timer));
  }

  async function job(run) {
    if (running >= limit) await new Promise((resolve) => waiting.push(resolve)); // takes over the place of a finished job
    else running += 1;
    try {
      return await run(driver);
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running -= 1;
    }
  }

  return {
    unsafe: (text, values) => job((from) => inTime(from.unsafe(text, values), from)),
    begin: (fn) =>
      job(async (from) => {
        let started;
        let finished;
        const start = new Promise((resolve) => (started = resolve));
        const finish = new Promise((resolve) => (finished = resolve));
        const work = from.begin(async (t) => {
          started();
          try {
            return await fn({ unsafe: (text, values) => inTime(t.unsafe(text, values), from) });
          } finally {
            finished();
          }
        });
        work.catch(() => {}); // reported by the lines below
        await inTime(Promise.race([start, work]), from); // begin
        await Promise.race([finish, work]);
        return inTime(work, from); // commit or rollback
      }),
    end: () => driver.end({ timeout: 0 }),
  };
}
