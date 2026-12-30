import type { StoreTheme } from '@/lib/admin/api';
import { STANDARD } from '@/src/lib/standard-colours';

type Palette = StoreTheme['palettes'][number];

/** The colours a theme comes in. */
export const Swatches = ({ palettes, chosen, onPick }: { palettes: Palette[]; chosen?: string; onPick: (palette: Palette) => void }) => (
  <div role="group" aria-label="Colours" className="flex flex-wrap gap-1.5">
    {palettes.map((p) => {
      const base = STANDARD[p.theme];
      const { background = base.background, second = p.accent } = p.colors;
      return (
        <button
          key={p.id}
          type="button"
          title={p.name}
          aria-label={p.name}
          aria-pressed={p.id === chosen}
          onClick={() => onPick(p)}
          className="grid size-11 place-items-center rounded-full border-2 border-transparent aria-pressed:border-foreground"
        >
          <span className="flex size-8 overflow-hidden rounded-full border" style={{ background }}>
            <span className="m-auto flex">
              <span className="size-3 rounded-l-full" style={{ background: p.accent }} />
              <span className="size-3 rounded-r-full" style={{ background: second }} />
            </span>
          </span>
        </button>
      );
    })}
  </div>
);
