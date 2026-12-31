import { describe, expect, it } from 'vitest';
import { singleFlight } from './single-flight';

describe('singleFlight', () => {
  it('shares one run between callers that arrive while it is running', async () => {
    let runs = 0;
    const job = async () => {
      runs++;
      await new Promise((resolve) => setTimeout(resolve, 10));
      return runs;
    };

    const [a, b] = await Promise.all([
      singleFlight('k', job),
      singleFlight('k', job),
    ]);
    expect([a, b, runs]).toEqual([1, 1, 1]);

    // Once it has finished, the next call runs the job again.
    expect(await singleFlight('k', job)).toBe(2);
  });

  it('runs jobs with different keys side by side, and lets a failure through', async () => {
    const failing = singleFlight('a', async () => {
      throw new Error('boom');
    });
    const other = singleFlight('b', async () => 'ok');

    await expect(failing).rejects.toThrow('boom');
    expect(await other).toBe('ok');
    expect(await singleFlight('a', async () => 'retried')).toBe('retried');
  });
});
