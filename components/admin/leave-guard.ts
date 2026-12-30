import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { ask } from './ask';

/** Asks before unsaved work is lost, by closing the page or by following a link. */
export function useLeaveGuard(dirty: boolean) {
  const router = useRouter();
  const allowed = useRef(false);
  useEffect(() => {
    allowed.current = false;
    if (!dirty) return;
    const close = (e: BeforeUnloadEvent) => !allowed.current && e.preventDefault();
    const click = async (e: MouseEvent) => {
      const link = (e.target as Element).closest?.('a[href]');
      if (!link || allowed.current || link.getAttribute('target') || e.metaKey || e.ctrlKey || link.closest('[contenteditable]')) return;
      e.preventDefault();
      e.stopPropagation();
      if (!(await ask({ title: 'Leave without saving?', text: 'Your changes will be lost.', action: 'Leave', danger: true }))) return;
      allowed.current = true;
      router.push(link.getAttribute('href')!);
    };
    window.addEventListener('beforeunload', close);
    document.addEventListener('click', click, true);
    return () => {
      window.removeEventListener('beforeunload', close);
      document.removeEventListener('click', click, true);
    };
  }, [dirty, router]);
  return allowed;
}
