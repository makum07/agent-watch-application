// Runs at most one instance of an async job per key: a caller that arrives
// while the job is running gets the same promise instead of starting a second
// copy. Used where two requests could otherwise interleave a multi-step write,
// such as indexing the same session twice (delete, then insert).
//
// Kept on `globalThis`, because server.ts and the Next.js route handlers load
// separate copies of this module (see job-control.ts).

const GLOBAL_KEY = '__awInFlight';

function inFlight(): Map<string, Promise<unknown>> {
  const g = globalThis as Record<string, unknown>;
  if (!(g[GLOBAL_KEY] instanceof Map)) {
    g[GLOBAL_KEY] = new Map<string, Promise<unknown>>();
  }
  return g[GLOBAL_KEY] as Map<string, Promise<unknown>>;
}

export function singleFlight<T>(
  key: string,
  run: () => Promise<T>,
): Promise<T> {
  const jobs = inFlight();
  const running = jobs.get(key);
  if (running) return running as Promise<T>;
  const job = run().finally(() => jobs.delete(key));
  jobs.set(key, job);
  return job;
}
