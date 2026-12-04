/**
 * In-process single-flight resource lock for preventing overlapping cron or
 * manual sync runs on the same resource key within the MVP single-worker process.
 */
export class InProcessResourceLock {
  private readonly activeKeys = new Set<string>();

  isLocked(key: string): boolean {
    return this.activeKeys.has(key);
  }

  async runExclusive<T>(
    key: string,
    task: () => Promise<T>,
  ): Promise<{ acquired: true; value: T } | { acquired: false }> {
    if (this.activeKeys.has(key)) {
      return { acquired: false };
    }
    this.activeKeys.add(key);
    try {
      const value = await task();
      return { acquired: true, value };
    } finally {
      this.activeKeys.delete(key);
    }
  }
}

export const ingestionResourceLock = new InProcessResourceLock();
