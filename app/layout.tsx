import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { currentRequest, getStore } from '@/lib/store';
import { storeTheme } from '@/lib/theme';
import './globals.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Store' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

/** Pages outside the storefront follow the device until someone picks a theme. Runs before anything is drawn. */
const dashboardTheme = `document.documentElement.classList.toggle('dark',(localStorage.getItem('freecommerce_theme')??(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'))==='dark')`;

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { key } = currentRequest();
  const theme = key ? storeTheme((await getStore()).appearance) : {};
  return (
    <html lang="en-IN" data-key={key ?? undefined} {...theme} suppressHydrationWarning>
      <head>{!key && <script dangerouslySetInnerHTML={{ __html: dashboardTheme }} />}</head>
      <body>
        <TooltipProvider>{children}</TooltipProvider>
      </body>
    </html>
  );
}
