const EVERY = 60_000;
/** Neon's free database sleeps after 5 minutes without a request, and its hours are limited. A forgotten tab must not keep it awake. */
const IN_USE = 5 * 60_000;
const PATIENCE = 10_000;

type Options = {
  /** The number from the server, or null when the login has ended. */
  load: (signal: AbortSignal) => Promise<number | null>;
  show: (count: number) => void;
  isVisible: () => boolean;
};

/** Decides when the number on the bell is asked for again. It starts right after the server gave a number. */
export function startBell({ load, show, isVisible }: Options) {
  let asked = Date.now();
  let used = asked;
  let ended = false;
  let next: ReturnType<typeof setTimeout> | undefined;
  let running: AbortController | undefined;

  function wait() {
    clearTimeout(next);
    // Without a new timer here, the bell rests until somebody uses the page or comes back to it.
    next = setTimeout(() => {
      if (isVisible() && Date.now() - used < IN_USE) void ask();
    }, EVERY);
  }

  async function ask() {
    if (running || ended) return;
    const request = (running = new AbortController());
    const limit = setTimeout(() => request.abort(), PATIENCE);
    asked = Date.now();
    wait();
    try {
      const count = await load(request.signal);
      if (request.signal.aborted) return;
      if (count !== null) return show(count);
      ended = true;
      clearTimeout(next);
    } catch {
      // No connection, or the server is busy. The old number stays, and the next minute tries again.
    } finally {
      clearTimeout(limit);
      if (running === request) running = undefined;
    }
  }

  wait();
  return {
    /** Somebody presses, types or scrolls. */
    used() {
      used = Date.now();
      if (isVisible() && used - asked >= EVERY) void ask();
    },
    /** The tab was hidden or shown. */
    seen() {
      if (!isVisible()) return;
      used = Date.now();
      void ask();
    },
    /** Another page of the app opened. That needs a login, so there is one again. */
    opened() {
      used = Date.now();
      ended = false;
      void ask();
    },
    stop() {
      ended = true;
      clearTimeout(next);
      running?.abort();
    },
  };
}
