import type { CSSProperties, ReactNode } from 'react';
import { cn } from 'cn';
import { Link } from '@/components/link';
import type { Store } from '@/lib/shop-types';
import { standardFooter } from '@/src/lib/menus';
import { LastLines } from './last-lines';
import { Words } from './words';

const LINK = 'inline-block py-1 hover:text-foreground hover:underline underline-offset-4';
const Column = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="min-w-0">
    {title && <h2 className="mb-2 font-medium text-foreground">{title}</h2>}
    {children}
  </div>
);

export function StoreFooter({ store }: { store: Store }) {
  const layout = store.appearance.character.footer;
  const center = layout === 'center';
  const { footer_text, instagram, whatsapp, contact_email, contact_phone, contact_address } = store.appearance;
  const away = { target: '_blank', rel: 'noopener', className: LINK };
  const menus = store.appearance.footer_menus ?? standardFooter(store.categories, store.pages);
  const reachable = contact_email || contact_phone || whatsapp || instagram || contact_address;
  return (
    <footer data-part="footer" className={cn('store-footer relative mt-auto text-sm text-muted-foreground [--edge:var(--footer)]', layout === 'brand' ? 'tone-brand [--footer:var(--brand)]' : 'border-t-(length:--line,1px) bg-(--footer) [--footer:color-mix(in_oklab,var(--surface)_40%,var(--paper))]')}>
      <span aria-hidden className="edge edge-up" />
      <div className="page pt-12 pb-8">
        {layout === 'large' && (
          <p aria-hidden className="type-hero mb-12 truncate pb-2 text-foreground [--type:12vw]! sm:[--type:9vw]!">
            {store.name}
          </p>
        )}
        <div
          className={cn('grid gap-x-8 gap-y-10 sm:grid-cols-2', center ? 'text-center md:grid-cols-(--columns)' : 'lg:grid-cols-(--columns)')}
          style={{ '--columns': center ? `repeat(${Math.max(menus.length + (reachable ? 1 : 0), 1)}, minmax(0, 1fr))` : `1.6fr repeat(${menus.length}, minmax(0, 1fr))${reachable ? ' 1.3fr' : ''}`.replace('repeat(0, minmax(0, 1fr))', '') } as CSSProperties}
        >
          <div className={cn('min-w-0 max-w-sm space-y-3', center && 'mx-auto sm:col-span-full')}>
            <p className={cn('font-heading text-lg break-words text-foreground [font-weight:var(--heading-weight,600)]', center && 'text-2xl', layout === 'large' && 'sr-only')}>{store.name}</p>
            <Words text={footer_text} hint="Write something for the bottom of every page" at="footer_text" max={300} lines className="break-words whitespace-pre-line" />
          </div>
          {menus.map((menu, i) => (
            <nav key={i} aria-label={menu.title || `Links ${i + 1}`} className="contents">
              <Column title={menu.title}>
                <ul>
                  {menu.links.map((link) => (
                    <li key={`${link.url} ${link.label}`}>
                      <Link href={link.url} className={LINK}>
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </Column>
            </nav>
          ))}
          {reachable && (
            <Column title="Contact">
              <ul className="break-words">
                {contact_email && (
                  <li>
                    <a href={`mailto:${contact_email}`} className={LINK}>
                      {contact_email}
                    </a>
                  </li>
                )}
                {contact_phone && (
                  <li>
                    <a href={`tel:${contact_phone.replace(/[^\d+]/g, '')}`} className={LINK}>
                      {contact_phone}
                    </a>
                  </li>
                )}
                {whatsapp && (
                  <li>
                    <a href={`https://wa.me/${encodeURIComponent(whatsapp)}`} {...away}>
                      WhatsApp
                    </a>
                  </li>
                )}
                {instagram && (
                  <li>
                    <a href={`https://www.instagram.com/${encodeURIComponent(instagram)}/`} {...away}>
                      Instagram
                    </a>
                  </li>
                )}
                {contact_address && <li className="py-1 whitespace-pre-line">{contact_address}</li>}
              </ul>
            </Column>
          )}
        </div>
        <LastLines name={store.name} copyright={store.appearance.copyright} />
      </div>
    </footer>
  );
}
