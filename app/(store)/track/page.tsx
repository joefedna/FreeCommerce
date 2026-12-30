import type { Metadata } from 'next';
import { Heading, type PagePart } from '@/components/store/home-section';
import { TemplatePage } from '@/components/store/template-page';
import { TrackOrder } from '@/components/store/track-order';
import { getStore } from '@/lib/store';

export const metadata: Metadata = { title: 'Track an order' };

export default async function TrackPage({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const { order } = await searchParams;
  const track: PagePart = (section) => (
    <div className="mx-auto max-w-md">
      <Heading as="h1" section={section} instead="Track an order" className="mb-6" />
      <TrackOrder number={typeof order === 'string' ? order : ''} />
    </div>
  );
  return <TemplatePage id="track" store={await getStore()} parts={{ track }} />;
}
