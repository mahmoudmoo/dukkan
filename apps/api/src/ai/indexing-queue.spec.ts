import { IndexingQueue } from './indexing-queue';

/** A job the test finishes by hand. */
function deferredWork() {
  const pending = new Map<string, () => void>();
  const started: string[] = [];
  const work = jest.fn(
    (id: string) =>
      new Promise<void>((resolve) => {
        started.push(id);
        pending.set(id, () => {
          pending.delete(id);
          resolve();
        });
      }),
  );
  const finish = async (id: string) => {
    pending.get(id)?.();
    // Let the queue's finally block run.
    await new Promise((resolve) => setImmediate(resolve));
  };
  return { work, started, finish };
}

describe('IndexingQueue', () => {
  it('runs at most two jobs at once, in order', async () => {
    const { work, started, finish } = deferredWork();
    const queue = new IndexingQueue(work, 2);

    queue.enqueue('a');
    queue.enqueue('b');
    queue.enqueue('c');

    expect(started).toEqual(['a', 'b']);
    expect(queue.size).toBe(3);
    await finish('a');
    expect(started).toEqual(['a', 'b', 'c']);
    await finish('b');
    await finish('c');
    expect(queue.size).toBe(0);
  });

  it('queues a product once, however often it changes before it starts', async () => {
    const { work, finish } = deferredWork();
    const queue = new IndexingQueue(work, 1);

    queue.enqueue('a');
    queue.enqueue('b');
    queue.enqueue('b');
    await finish('a');
    await finish('b');

    expect(work.mock.calls.map(([id]) => id)).toEqual(['a', 'b']);
  });

  it('indexes a product once more when it changes while its job runs', async () => {
    const { work, finish } = deferredWork();
    const queue = new IndexingQueue(work, 2);

    queue.enqueue('a');
    queue.enqueue('a');
    queue.enqueue('a');
    await finish('a');
    await finish('a');

    expect(work).toHaveBeenCalledTimes(2);
    expect(queue.size).toBe(0);
  });

  it('resolves onIdle at once when empty, and after the last job otherwise', async () => {
    const { work, finish } = deferredWork();
    const queue = new IndexingQueue(work, 2);
    await expect(queue.onIdle()).resolves.toBeUndefined();

    queue.enqueue('a');
    let idle = false;
    void queue.onIdle().then(() => {
      idle = true;
    });
    await new Promise((resolve) => setImmediate(resolve));
    expect(idle).toBe(false);
    await finish('a');
    expect(idle).toBe(true);
  });

  it('keeps going when a job rejects', async () => {
    const work = jest.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValue(undefined);
    const queue = new IndexingQueue(work, 1);

    queue.enqueue('a');
    queue.enqueue('b');
    await queue.onIdle();

    expect(work).toHaveBeenCalledTimes(2);
  });
});
