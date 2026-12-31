import type { Metadata } from 'next';
import { Sections } from '@/components/store/home-section';
import { getStore, inPreview, previewToken, read } from '@/lib/store';
import { markdownHtml, markdownText } from '@/src/lib/markdown';
import type { PageDesign } from '@/src/lib/sections';

type Props = { params: Promise<{ slug: string }> };
const find = async ({ params }: Props) => {
  const token = previewToken();
  const slug = encodeURIComponent(decodeURIComponent((await params).slug));
  return read<{ title: string; body: string; design: PageDesign | null }>(`/v1/pages/${slug}${token ? `?preview=${encodeURIComponent(token)}` : ''}`);
};

/** The first words that someone wrote on a designed page. */
const firstText = (design: PageDesign) =>
  design.sections
    .flatMap((s) => (s.type === 'free' ? s.columns.flatMap((c) => c.blocks.map((b) => (b.type === 'text' ? b.text : ''))) : 'text' in s ? [s.text] : []))
    .find(Boolean) ?? '';

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { title, body, design } = await find(props);
  return { title, description: (design ? firstText(design) : markdownText(body).replace(/\s+/g, ' ')).slice(0, 160) || undefined };
}

export default async function OtherPage(props: Props) {
  const { title, body, design } = await find(props);
  if (!design) {
    return (
      <article className="mx-auto max-w-2xl">
        <h1 className="type-mid mb-6 break-words">{title}</h1>
        <div className="rich-text" dangerouslySetInnerHTML={{ __html: markdownHtml(body) }} />
      </article>
    );
  }
  return (
    <>
      {/* Search engines and screen readers get the title even when it is not shown. */}
      <h1 data-part={design.show_title ? 'title' : undefined} className={design.show_title ? 'type-big mb-8 text-balance break-words' : 'sr-only'}>
        {title}
      </h1>
      <div className="sections">
        <Sections sections={design.sections} store={await getStore()} />
        {inPreview() && design.sections.length === 0 && (
          <button type="button" data-add="section" className="grid min-h-64 w-full place-items-center rounded-xl border border-dashed text-muted-foreground hover:text-foreground">
            Add the first section
          </button>
        )}
      </div>
    </>
  );
}
