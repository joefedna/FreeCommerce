'use client';

import { useEffect, useState } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

type Question = {
  title: string;
  text?: string;
  /** What the button does, in a word or two. */
  action: string;
  /** For things that cannot be taken back. */
  danger?: boolean;
  /** Nothing to decide, only something to know. */
  info?: boolean;
};
type Asked = Question & { answer: (yes: boolean) => void };

let show: ((asked: Asked) => void) | null = null;

/** Asks before something important happens. */
export const ask = (question: Question) =>
  new Promise<boolean>((answer) => (show ? show({ ...question, answer }) : answer(false)));

/** Says something that the person must have seen. */
export const tell = (title: string, text?: string) => ask({ title, text, action: 'OK', info: true });

/** Shows the questions. There is one of these in the dashboard. */
export function Questions() {
  const [asked, setAsked] = useState<Asked | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    show = (next) => {
      setAsked(next);
      setOpen(true);
    };
    return () => {
      show = null;
    };
  }, []);
  const answer = (yes: boolean) => {
    setOpen(false);
    asked?.answer(yes);
  };
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && answer(false)}>
      <AlertDialogContent {...(!asked?.text && { 'aria-describedby': undefined })}>
        <AlertDialogHeader>
          <AlertDialogTitle>{asked?.title}</AlertDialogTitle>
          {asked?.text && <AlertDialogDescription className="whitespace-pre-line">{asked.text}</AlertDialogDescription>}
        </AlertDialogHeader>
        <AlertDialogFooter>
          {!asked?.info && <AlertDialogCancel>Cancel</AlertDialogCancel>}
          <AlertDialogAction variant={asked?.danger ? 'destructive' : 'default'} onClick={() => answer(true)}>
            {asked?.action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
