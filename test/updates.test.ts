import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import list from '../lib/updates.json';
import { createStore, type Store } from './harness';

describe('updates', () => {
  let s: Store;
  beforeEach(async () => {
    s = await createStore();
  });
  afterEach(() => s.close());
  const fresh = { id: 'next', date: '2027-02-01', title: 'Next', text: 'Something new', security: true };
  const ask = async (again = true) => (await s.admin('GET', `/v1/updates${again ? '?again=1' : ''}`)).data;

  it('counts what the store does not have', async () => {
    s.gateways.updates = [fresh, { ...fresh, id: 'broken', date: 'soon' }, ...list];
    expect(await ask()).toMatchObject({ missing: [fresh], installed: list, checked_at: expect.any(String), runs_on: 'cloudflare' });
    // It is remembered, until someone asks again.
    s.gateways.updates = list;
    expect((await ask(false)).missing).toHaveLength(1);
    expect((await ask()).missing).toEqual([]);
  });

  it('says so when the list cannot be reached, and is only for admins', async () => {
    expect(await ask()).toMatchObject({ missing: null, checked_at: null, installed: list });
    expect((await s.shop('GET', '/v1/updates')).status).toBe(403);
  });

  it('has a list that stores can compare by', () => {
    expect(new Set(list.map((u) => u.id)).size).toBe(list.length);
    expect(list.map((u) => u.date)).toEqual(list.map((u) => u.date).sort().reverse());
    expect(list.every((u) => u.title && u.text && /^[a-z0-9-]{1,60}$/.test(u.id) && !/[—–]/.test(u.title + u.text))).toBe(true);
  });
});
