import type { z } from '@hono/zod-openapi';
import type { FooterMenu, MenuItem } from './settings';

// The menu at the top of the store and the ones at the bottom. A store that made none of its own shows its
// collections and pages by itself, and these lists are also what its owner starts from.

type Item = z.infer<typeof MenuItem>;
type Menu = z.infer<typeof FooterMenu>;
type Collection = { slug: string; name: string; in_menu: boolean; parent_id: string | null; product_count: number };
type Page = { slug: string; title: string };

const shown = (all: Collection[]) => all.filter((c) => c.in_menu && !c.parent_id && c.product_count > 0);
const toCollection = (c: Collection) => ({ label: c.name, url: `/collections/${encodeURIComponent(c.slug)}` });
const EVERYTHING = { label: 'All products', url: '/products' };

export const standardMenu = (collections: Collection[]): Item[] => [EVERYTHING, ...shown(collections).map(toCollection)].map((link) => ({ ...link, links: [] }));

export const standardFooter = (collections: Collection[], pages: Page[]): Menu[] => [
  { title: 'Shop', links: [EVERYTHING, ...shown(collections).slice(0, 6).map(toCollection)] },
  { title: 'Help', links: [{ label: 'Track an order', url: '/track' }, ...pages.map((p) => ({ label: p.title, url: `/pages/${encodeURIComponent(p.slug)}` }))] },
];

/** Without links that have no name yet, and without the ones to collections and pages that are gone. */
export function workingMenus<T extends { header_menu: Item[] | null; footer_menus: Menu[] | null }>(look: T, collections: { slug: string }[], pages: string[]): T {
  const there = new Set([...collections.map((c) => `/collections/${encodeURIComponent(c.slug)}`), ...pages.map((slug) => `/pages/${encodeURIComponent(slug)}`)]);
  const works = ({ label, url }: { label: string; url: string }) => {
    if (!label || !url) return false;
    const [path] = url.split(/[?#]/);
    return !/^\/(collections|pages)\/./.test(path) || there.has(path);
  };
  return {
    ...look,
    header_menu:
      look.header_menu?.flatMap((item) => {
        const links = item.links.filter(works);
        // A name without an address can still open the links under it.
        return works(item) ? [{ ...item, links }] : item.label && links.length ? [{ ...item, url: '', links }] : [];
      }) ?? null,
    footer_menus: look.footer_menus?.map((m) => ({ ...m, links: m.links.filter(works) })).filter((m) => m.links.length) ?? null,
  };
}
