const pending = new Set<Promise<void>>();

/**
 * Runs work after the response without making the caller wait for it.
 * Failures are logged, never thrown.
 */
export function runInBackground(label: string, work: () => Promise<unknown>): void {
  const task: Promise<void> = (async () => {
    try {
      await work();
    } catch (err) {
      console.error(`Background task failed: ${label}`, err);
    }
  })().finally(() => pending.delete(task));
  pending.add(task);
}

/** Waits for all background work, for a clean shutdown and for tests. */
export async function settleBackground(): Promise<void> {
  while (pending.size > 0) await Promise.all(pending);
}
