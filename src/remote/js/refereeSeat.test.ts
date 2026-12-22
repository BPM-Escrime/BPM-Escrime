import { describe, it, expect } from 'vitest';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { createIdleWatch, IDLE_MS } = require('./refereeSeat.js');

describe('inactivité de la tablette (#2921)', () => {
  it('expire après 5 minutes sans action ; action ou chrono en marche relancent', () => {
    let now = 0;
    let busy = false;
    const watch = createIdleWatch(
      () => now,
      () => busy
    );
    expect(IDLE_MS).toBe(5 * 60 * 1000);
    now = IDLE_MS - 1;
    expect(watch.expired()).toBe(false);
    watch.activity();
    now += IDLE_MS - 1;
    expect(watch.expired()).toBe(false);
    busy = true;
    now += IDLE_MS;
    expect(watch.expired()).toBe(false);
    busy = false;
    now += IDLE_MS;
    expect(watch.expired()).toBe(true);
  });
});
