import { createContext, useContext, useState } from 'react';
import type { Category, StorePage } from '@/lib/admin/api';
import { collectionPath } from '@/lib/listing';
import { SelectField, TextField } from '../ui';

/** The other pages of the store, for links to them. */
export const StorePages = createContext<StorePage[]>([]);

/** The pages of the store that a link can open, with their names. */
export function useTargets(collections: Category[]): Record<string, string> {
  const pages = useContext(StorePages);
  return {
    '/products': 'All products',
    '/collections': 'All collections',
    ...Object.fromEntries(collections.map((c) => [collectionPath(c), c.name])),
    ...Object.fromEntries(pages.map((p) => [`/pages/${encodeURIComponent(p.slug)}`, p.title])),
  };
}
/** Pages that only make sense in a menu. */
export const MENU_TARGETS = { '/': 'Home page', '/track': 'Track an order', '/account': 'Account', '/wishlist': 'Wishlist', '/cart': 'Cart' };

/** Where a button goes: a page of the store that is picked, or an address that is typed. */
export function LinkField({ label = 'Button opens', url, none, collections, more, onChange }: { label?: string; url: string; none: string; collections: Category[]; more?: Record<string, string>; onChange: (url: string) => void }) {
  const [typing, setTyping] = useState(false);
  const targets = { ...useTargets(collections), ...more };
  const own = typing || (url !== '' && !(url in targets));
  return (
    <>
      <SelectField
        label={label}
        value={own ? 'own' : url}
        onChange={(e) => {
          setTyping(e.target.value === 'own');
          onChange(e.target.value === 'own' ? '' : e.target.value);
        }}
      >
        <option value="">{none}</option>
        {Object.entries(targets).map(([path, name]) => (
          <option key={path} value={path}>
            {name}
          </option>
        ))}
        <option value="own">Another address</option>
      </SelectField>
      {own && <TextField label="Address" placeholder="/pages/about or https://" value={url} onChange={(e) => onChange(e.target.value)} />}
    </>
  );
}
