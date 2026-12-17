/**
 * In-process job queue for product indexing: at most `concurrency` products are embedded at once,
 * each product is queued once however often it changes, and a product that changes while its
 * job runs is indexed once more afterwards (so the last edit always wins). Jobs never reject.
 */
export class IndexingQueue {
  private readonly waiting: string[] = [];
  private readonly queued = new Set<string>();
  private readonly running = new Set<string>();
  private readonly rerun = new Set<string>();
  private idleWaiters: (() => void)[] = [];

  constructor(
    private readonly work: (id: string) => Promise<unknown>,
    private readonly concurrency = 2,
  ) {}

  /** Number of jobs waiting or running. */
  get size(): number {
    return this.waiting.length + this.running.size;
  }

  enqueue(id: string): void {
    if (this.queued.has(id)) {
      return;
    }
    if (this.running.has(id)) {
      this.rerun.add(id);
      return;
    }
    this.queued.add(id);
    this.waiting.push(id);
    this.pump();
  }

  /** Resolves once nothing is waiting or running (immediately when the queue is empty). */
  onIdle(): Promise<void> {
    if (this.size === 0) {
      return Promise.resolve();
    }
    return new Promise((resolve) => this.idleWaiters.push(resolve));
  }

  private pump(): void {
    while (this.running.size < this.concurrency) {
      const id = this.waiting.shift();
      if (id === undefined) {
        break;
      }
      this.queued.delete(id);
      this.running.add(id);
      void this.run(id);
    }
  }

  private async run(id: string): Promise<void> {
    try {
      await this.work(id);
    } catch {
      // The work reports its own failures; a job must never take the queue down.
    } finally {
      this.running.delete(id);
      if (this.rerun.delete(id)) {
        this.enqueue(id);
      }
      this.pump();
      if (this.size === 0) {
        const waiters = this.idleWaiters;
        this.idleWaiters = [];
        for (const resolve of waiters) {
          resolve();
        }
      }
    }
  }
}
