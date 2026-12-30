import type { Store } from '@/lib/shop-types';
import { templateSections, type Template } from '@/src/lib/layouts';
import { Sections, type PageParts } from './home-section';

/** One of the pages that every store has: its own part, with the sections that were put around it. */
export const TemplatePage = ({ id, store, parts }: { id: Template; store: Store; parts: PageParts }) => (
  <div className="sections">
    <Sections sections={templateSections(store.appearance.templates, id)} store={store} parts={parts} />
  </div>
);
