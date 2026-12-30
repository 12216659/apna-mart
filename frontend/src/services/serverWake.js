// The API server sleeps when nobody has used it for a while (Render's free plan: 15 minutes), and its first
// answer can be an error. Before the first request after a pause, a harmless one is repeated until the server
// answers. The real request is then sent once, so nothing is ever ordered or paid for twice.

const IN_USE_MS = 10 * 60_000;
const GIVE_UP_MS = 60_000;
const PAUSE_MS = 2000;
const STILL_ASLEEP = new Set([502, 503, 504]);

/** `ping()` → HTTP status (throws when unreachable). → { ready(), answered() } */
export function createWaker({ ping, isOffline, now = Date.now, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }) {
  let lastAnswer = -Infinity;
  let waking = null;

  const answered = () => {
    lastAnswer = now();
  };

  async function wake() {
    const giveUpAt = now() + GIVE_UP_MS;
    while (now() < giveUpAt && !isOffline()) {
      try {
        if (!STILL_ASLEEP.has(await ping())) {
          answered();
          return;
        }
      } catch {
        // Browsers hide the sleeping server's error page, so it looks like a network failure.
      }
      await sleep(PAUSE_MS);
    }
  }

  /** Resolves when the server answers, or when waiting longer makes no sense. Never throws. */
  function ready() {
    if (now() - lastAnswer <= IN_USE_MS || isOffline()) return Promise.resolve();
    if (!waking) {
      waking = wake().finally(() => {
        waking = null;
      });
    }
    return waking;
  }

  return { ready, answered };
}
