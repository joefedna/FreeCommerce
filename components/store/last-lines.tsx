import { inPreview } from '@/lib/store';
import { Credit } from './credit';

/** What stands at the very bottom of every page of the store. */
export const LastLines = ({ name, copyright }: { name: string; copyright: string | null }) => (
  <div className="mt-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t pt-6 empty:hidden">
    {copyright !== '' && <p data-el={inPreview() ? 'copyright' : undefined} className="min-w-0 break-words">{(copyright ?? `© {year} ${name}`).replaceAll('{year}', String(new Date().getFullYear()))}</p>}
    <Credit />
  </div>
);
