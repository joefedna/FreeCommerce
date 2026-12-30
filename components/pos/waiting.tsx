'use client';

import { useState } from 'react';
import { ask } from '@/components/admin/ask';
import { Panel } from '@/components/admin/panel';
import { Notice } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { dateTime, money } from '@/lib/format';
import { usePos } from '@/lib/pos/use-pos';

/** Sales made without network, until the store has them. */
export function WaitingSales({ onSend }: { onSend: () => Promise<void> }) {
  const { waiting, setWaiting, online } = usePos();
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const failed = waiting.some((w) => w.error);
  return (
    <>
      {waiting.length > 0 && (
        <button type="button" onClick={() => setOpen(true)} className="border-b bg-muted px-4 py-2.5 text-left text-sm">
          <span role="status">
            {waiting.length === 1 ? '1 sale is' : `${waiting.length} sales are`} saved on this device{failed ? ' and need your attention.' : ' and will be sent when the network is back.'}
          </span>{' '}
          <span className="font-medium underline underline-offset-4">Show</span>
        </button>
      )}
      <Panel open={open && waiting.length > 0} onClose={() => setOpen(false)} title="Sales on this device">
        <ul className="divide-y">
          {waiting.map((w) => (
            <li key={w.sale.ref} className="py-3 first:pt-0">
              <div className="flex items-center justify-between gap-3">
                <span>
                  <span className="font-medium">{money(w.total_cents)}</span>
                  <span className="block text-muted-foreground">{w.sale.offline_at && dateTime(w.sale.offline_at)}</span>
                </span>
                {w.error && (
                  <Button
                    variant="outline"
                    onClick={async () => {
                      const text = 'It will not be in your orders, stock or GST. Write it down first, or add it again as a new sale.';
                      if (await ask({ title: `Delete this sale of ${money(w.total_cents)}?`, text, action: 'Delete', danger: true })) {
                        setWaiting(waiting.filter((x) => x.sale.ref !== w.sale.ref));
                      }
                    }}
                  >
                    Delete
                  </Button>
                )}
              </div>
              {w.error && <Notice tone="error">{w.error}</Notice>}
            </li>
          ))}
        </ul>
        <Button
          className="mt-4"
          disabled={!online || sending}
          onClick={async () => {
            setSending(true);
            await onSend();
            setSending(false);
          }}
        >
          {sending ? 'Sending...' : 'Send now'}
        </Button>
      </Panel>
    </>
  );
}
