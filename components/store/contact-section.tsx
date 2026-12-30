import type { ReactNode } from 'react';
import { cn } from 'cn';
import { isPainted } from '@/lib/look';
import type { HomeSection, Store } from '@/lib/shop-types';
import { inPreview } from '@/lib/store';
import type { IconName } from '@/src/lib/layouts';
import { Icon } from './icon';
import { Photo } from './photo';
import { Words } from './words';

const digits = (phone: string) => phone.replace(/[^\d+]/g, '');

/** The ways to reach the store that its owner filled in. */
export function waysToReach({ contact_email, contact_phone, whatsapp, instagram, contact_address }: Store['appearance']) {
  return (
    [
      contact_email && { icon: 'mail', name: 'Email', text: contact_email, href: `mailto:${contact_email}` },
      contact_phone && { icon: 'phone', name: 'Phone', text: contact_phone, href: `tel:${digits(contact_phone)}` },
      whatsapp && { icon: 'message', name: 'WhatsApp', text: `+${whatsapp}`, href: `https://wa.me/${encodeURIComponent(whatsapp)}`, away: true },
      instagram && { icon: 'heart', name: 'Instagram', text: `@${instagram}`, href: `https://www.instagram.com/${encodeURIComponent(instagram)}/`, away: true },
      contact_address && { icon: 'pin', name: 'Address', text: contact_address },
    ] as (false | '' | { icon: IconName; name: string; text: string; href?: string; away?: boolean })[]
  ).filter((way) => !!way);
}

export function ContactSection({ section: s, store, heading }: { section: Extract<HomeSection, { type: 'contact' }>; store: Store; heading: ReactNode }) {
  const ways = waysToReach(store.appearance);
  const card = s.layout === 'card';
  const list = ways.length ? (
    <dl className={cn('grid gap-6', s.layout === 'columns' && 'sm:grid-cols-2')}>
      {ways.map((way) => (
        <div key={way.name} className="flex min-w-0 gap-4">
          <Icon name={way.icon} className="size-5 shrink-0 translate-y-0.5 text-primary" />
          <div className="min-w-0">
            <dt className="text-sm text-muted-foreground">{way.name}</dt>
            <dd className="font-medium break-words whitespace-pre-line">
              {way.href ? (
                <a href={way.href} {...(way.away && { target: '_blank', rel: 'noopener' })} className="underline-offset-4 hover:underline">
                  {way.text}
                </a>
              ) : (
                way.text
              )}
            </dd>
          </div>
        </div>
      ))}
    </dl>
  ) : inPreview() ? (
    <p className="rounded-(--radius) border border-dashed border-current/40 p-4 text-sm">Your email address, phone number and address appear here. Fill them in under Footer.</p>
  ) : null;
  const words = (
    <div className="min-w-0">
      {heading}
      <Words text={s.text} hint="When you answer, and what to ask" at="text" el="text" max={2000} lines own={s.styles.text} className="mt-4 max-w-prose leading-relaxed break-words whitespace-pre-line" />
    </div>
  );
  if (s.layout === 'photo') {
    return (
      <div className="grid items-center gap-8 md:grid-cols-2 lg:gap-14">
        <Photo src={s.image_url} own={s.styles.image} className="aspect-[4/5] max-md:aspect-[4/3]" />
        <div className="min-w-0 space-y-8">
          {words}
          {list}
        </div>
      </div>
    );
  }
  return (
    <div className={cn('grid gap-x-14 gap-y-8 md:grid-cols-2', card && cn('mx-auto max-w-4xl rounded-[calc(var(--radius)*1.4)] p-6 sm:p-12', !isPainted(s) ? 'tone-soft' : 'border-(length:--line,1px)'))}>
      {words}
      {list}
    </div>
  );
}
