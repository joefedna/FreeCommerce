// How pages on the server read the store. They call the same API as everyone else, in the
// same Worker, so there is one set of rules about what the public can see.
import { notFound } from 'next/navigation';
import { cache } from 'react';
import api from '@/src/index';
import { PREVIEW_HEADER } from '@/src/lib/design';
import { storeRequest } from './request';
import type { Store } from './shop-types';

export function currentRequest() {
  const current = storeRequest.getStore();
  if (!current) throw new Error('Pages must be opened through worker/store.ts');
  return current;
}

export async function callApi(path: string, key?: string | null) {
  const { env, ctx, request } = currentRequest();
  const headers = new Headers();
  if (key) headers.set('Authorization', `Bearer ${key}`);
  // The limit on requests is per visitor.
  const ip = request.headers.get('CF-Connecting-IP');
  if (ip) headers.set('CF-Connecting-IP', ip);
  const token = previewToken();
  if (token) headers.set(PREVIEW_HEADER, token);
  return api.fetch(new Request(new URL(path, request.url), { headers }), env, ctx);
}

/** Reads the public API. Something that does not exist shows the "not found" page. */
export const read = cache(async <T,>(path: string): Promise<T> => {
  const res = await callApi(path, currentRequest().key);
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error(`${path} answered ${res.status}`);
  return res.json() as Promise<T>;
});

/** The token in the address of a preview, in which the look that is not published yet is shown. */
export const previewToken = () => new URL(currentRequest().request.url).searchParams.get('preview');

const asks = (name: string) => new URL(currentRequest().request.url).searchParams.has(name);
/** Someone looks at a theme that the store does not wear yet. They see what shoppers would see. */
export const inFitting = () => asks('preview') && asks('theme');
/** On the design page, where empty places say what goes in them. */
export const inPreview = () => asks('preview') && !asks('theme');

/** Something that may be gone, such as a product that was put on a page and deleted later. */
export const readIfThere = cache(async <T,>(path: string): Promise<T | null> => {
  const res = await callApi(path, currentRequest().key);
  return res.ok ? (res.json() as Promise<T>) : null;
});

export const getStore = () => {
  const asked = new URL(currentRequest().request.url).searchParams;
  const query = new URLSearchParams();
  // A theme can be looked at before it is used, by whoever has the token of a preview.
  if (asked.has('preview')) for (const name of ['preview', 'theme', 'palette']) if (asked.get(name)) query.set(name, asked.get(name)!);
  return read<Store>(`/v1/store${query.size ? `?${query}` : ''}`);
};
