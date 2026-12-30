/** What the design page and the store inside it say to each other.
    A part is "hero" or "section-2". An element in it is "title" or "columns.0.blocks.1". */
export type Spot = { part: string; el?: string; /** The text itself, when an element has more than one */ at?: string };

/** Where a block goes: a place in a column, or a new section of its own. */
export type BlockPlace = { section: number; column: number; index: number };
export type Place = BlockPlace | { index: number };

export type Action = 'up' | 'down' | 'copy' | 'remove' | 'settings' | 'style' | 'ask';

export type ToPreview =
  /** `typing` when only the text that is being typed on the page changed. */
  | { type: 'refresh'; typing: boolean; show?: Spot | null }
  | { type: 'show'; spot: Spot | null; scroll?: boolean };

export type FromPreview =
  | { type: 'ready' }
  | { type: 'chose'; spot: Spot | null }
  | { type: 'typed'; part: string; at: string; value: string }
  | { type: 'do'; action: Action; spot: Spot }
  | { type: 'moveSection'; from: number; to: number }
  | { type: 'moveBlock'; from: BlockPlace; to: BlockPlace }
  | { type: 'pickSection'; index: number }
  | { type: 'pickBlock'; to: BlockPlace }
  | { type: 'dropSection'; name: string; index: number }
  | { type: 'dropBlock'; name: string; to: Place }
  /** From the gallery of ready-made elements. */
  | { type: 'pickElement'; id: string }
  | { type: 'undo' }
  | { type: 'redo' };

/** What is dragged from the panel into the store. The type is readable while dragging, the name when it is dropped. */
export const DRAG = { section: 'application/x-store-section', block: 'application/x-store-block' };

export const sectionOf = (part?: string) => (part?.startsWith('section-') ? Number(part.slice(8)) : -1);
/** The column and the place in it of a block. */
export const blockOf = (el?: string) => {
  const found = el?.match(/^columns\.(\d+)\.blocks\.(\d+)$/);
  return found ? { column: Number(found[1]), index: Number(found[2]) } : null;
};
export const blockEl = (column: number, index: number) => `columns.${column}.blocks.${index}`;
