// The storefront used to be plain HTML files. Links to them are in emails, search results
// and bookmarks, so they keep working.
const MOVED: Record<string, string> = {
  '/index.html': '/',
  '/cart.html': '/cart',
  '/wishlist.html': '/wishlist',
  '/account.html': '/account',
  '/track.html': '/track',
  '/success.html': '/order-confirmed',
};
const LISTS = ['q', 'tag', 'min', 'max', 'in_stock', 'on_sale', 'sort'];

/** The new address of an old one, or null. */
export function newAddress(url: URL): string | null {
  const next = new URLSearchParams(url.search);
  const withQuery = (path: string) => path + (next.size ? `?${next}` : '');
  const named = (folder: string, name: string) => {
    const value = next.get(name);
    next.delete(name);
    return withQuery(value ? `/${folder}/${encodeURIComponent(value)}` : '/');
  };
  if (url.pathname === '/product.html') return named('product', 'slug');
  if (url.pathname === '/page.html') return named('pages', 'slug');
  if (url.pathname === '/' && next.get('category')) return named('collections', 'category');
  if (url.pathname === '/' && LISTS.some((name) => next.has(name))) return withQuery('/products');
  // Links from when collections were called categories, and links of a store that was on Shopify.
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts[0] === 'category' && parts[1]) return withQuery(`/collections/${parts[1]}`);
  if (parts[0] === 'collections' && parts[1] === 'all' && !parts[2]) return withQuery('/products');
  if (parts[0] === 'collections' && parts[2] === 'products' && parts[3]) return withQuery(`/product/${parts[3]}`);
  if (parts[0] === 'products' && parts[1]) return withQuery(`/product/${parts[1]}`);
  if (parts[0] === 'admin' && parts[1] === 'categories') return '/admin/collections';
  if (parts[0] === 'admin' && parts[1] === 'appearance') return '/admin/build/editor';
  if (parts[0] === 'admin' && parts[1] === 'design') return withQuery('/admin/build/editor');
  if (parts[0] === 'admin' && parts[1] === 'pages') return '/admin/build';
  if (parts[0] === 'admin' && parts[1] === 'webhooks') return '/admin/developer?show=webhooks';
  if (parts[0] === 'admin' && parts[1] === 'locations') return '/admin/inventory?show=locations';
  return url.pathname in MOVED ? withQuery(MOVED[url.pathname]) : null;
}
