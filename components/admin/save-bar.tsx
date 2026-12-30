import type { Ref } from 'react';
import { Button } from '@/components/ui/button';
import { ask } from './ask';
import { Notice } from './ui';

/** Stays at the bottom of a long form. */
export function SaveBar({ ref, error, dirty, saving, saved, onDiscard }: {
  ref?: Ref<HTMLDivElement>;
  error?: string;
  dirty: boolean;
  saving: boolean;
  saved: boolean;
  onDiscard: () => void;
}) {
  return (
    <div ref={ref} className="sticky bottom-0 z-10 -mx-4 mt-6 border-t bg-background px-4 py-3 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex flex-wrap items-center justify-end gap-3 text-sm">
        <span role="status" className="mr-auto text-muted-foreground">
          {dirty ? 'Not saved yet' : saved ? 'Saved' : ''}
        </span>
        {dirty && (
          <Button
            type="button"
            variant="outline"
            onClick={async () => {
              if (await ask({ title: 'Discard your changes?', action: 'Discard', danger: true })) onDiscard();
            }}
          >
            Discard
          </Button>
        )}
        <Button type="submit" disabled={saving || !dirty}>
          {saving ? 'Saving...' : 'Save'}
        </Button>
      </div>
    </div>
  );
}
