import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { CSSProperties, ReactNode } from 'react';
import { ElementButton } from '@/components/store/element-button';
import { Hero } from '@/components/store/hero';
import { HomeSection } from '@/components/store/home-section';
import { StoreStyles } from '@/components/store/store-styles';
import { KINDS, LAYOUT_NAMES, elementSection, elementsOf, inLayout, layoutsOf, type Kind } from '@/lib/elements';
import { currentRequest, getStore, previewToken, read } from '@/lib/store';
import { storeAttributes } from '@/lib/theme';
import { getDb } from '@/src/db';
import { TEMPLATE_IDS, make, templateSections, type Template } from '@/src/lib/layouts';
import { isPreview } from '@/src/lib/design';
import type { HomeSection as Section, PageDesign } from '@/src/lib/sections';
import { storeOf } from '@/src/lib/store-of';
import { stockOf } from '@/src/lib/theme-store';

export const metadata: Metadata = { title: 'Ready-made elements', robots: { index: false } };

/** Stands in for the photos of a store that has none yet. */
const NO_PHOTOS = ['c9d2c4', 'd8c7b4', 'b9c6d1', 'd3bfc6'].map(
  (colour) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800" preserveAspectRatio="xMidYMid slice"><rect width="800" height="800" fill="#${colour}"/><circle cx="560" cy="250" r="90" fill="#fff" opacity=".6"/><path d="M0 800 280 420l180 220 110-120 230 280z" fill="#000" opacity=".16"/></svg>`)}`
);

type Example = { id: string; name: string; now?: boolean; view: ReactNode };

/** The ready-made elements of one kind, or one section of a page in each arrangement, drawn with the look and photos of this store. */
export default async function Elements({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { kind, page, template, at } = await searchParams;
  const db = getDb(storeOf(currentRequest().env));
  const token = previewToken();
  if (!token || !(await isPreview(db, token))) notFound();
  const store = await getStore();
  const look = store.appearance;
  const saved = await stockOf(db, look);
  const stock = { ...saved, photos: saved.photos.length ? saved.photos : NO_PHOTOS };
  const draw = (section: Section) => <HomeSection section={section} store={store} part="example" />;

  let examples: Example[] = [];
  if (kind && Object.hasOwn(KINDS, kind)) {
    examples = elementsOf(kind as Kind).map((e) => ({ id: e.id, name: e.name, view: draw(elementSection(e, stock)) }));
  } else if (at === 'hero') {
    examples = layoutsOf('banner').map(([layout, name]) => {
      const filled = inLayout(make('banner', { image_url: look.hero_image_url, more_images: look.hero_more_images }), layout, stock) as Extract<Section, { type: 'banner' }>;
      const given = { title: look.hero_title, text: look.hero_text, photo: filled.image_url, more: filled.more_images, button: { text: look.hero_button_text, url: look.hero_button_url } };
      return { id: layout, name, now: layout === look.hero_layout, view: <Hero {...given} name={store.name} styles={look.hero_styles} layout={layout as keyof typeof LAYOUT_NAMES.banner} /> };
    });
  } else {
    const sections = page
      ? ((await read<{ design: PageDesign | null }>(`/v1/pages/${encodeURIComponent(page)}?preview=${encodeURIComponent(token)}`)).design?.sections ?? [])
      : template && TEMPLATE_IDS.includes(template as Template)
        ? templateSections(look.templates, template as Template)
        : look.home_sections;
    const section = sections[Number(at)] ?? notFound();
    examples = layoutsOf(section.type).map(([layout, name]) => ({ id: layout, name, now: 'layout' in section && section.layout === layout, view: draw(inLayout(section, layout, stock)) }));
  }

  return (
    <div {...storeAttributes(look)} className="store min-h-dvh overflow-x-clip bg-background">
      <StoreStyles hash={look.theme_css} />
      <ul className="examples grid gap-x-16 gap-y-20 p-10 min-[1900px]:grid-cols-2">
        {examples.map((e) => (
          <li key={e.id} className="min-w-0">
            <p className="mb-5 flex items-center gap-5 font-sans text-[2rem] leading-tight font-medium">
              {e.name}
              {e.now && <span className="rounded-full bg-chart-1 px-5 py-1 text-[1.5rem] text-white dark:text-black">Now</span>}
            </p>
            {/* As wide as a computer, so that a section from side to side ends at the edges of its example. */}
            <div className="relative" style={{ '--screen': 'calc(100% + 3rem)' } as CSSProperties}>
              <div inert className="overflow-hidden rounded-[1.5rem] border p-6">
                <div className="[--page:76rem]">{e.view}</div>
              </div>
              <ElementButton id={e.id} name={e.name} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
