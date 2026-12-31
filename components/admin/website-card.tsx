import { Globe } from 'lucide-react';
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar';

/** The first letter of the store, its name and its address. */
export const StoreFace = ({ name, host }: { name: string; host: string }) => (
  <>
    <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-lg border bg-background text-sm font-medium">
      {name[0]?.toUpperCase()}
    </span>
    <span className="grid min-w-0 flex-1 text-left text-sm leading-tight">
      <span className="truncate font-medium">{name}</span>
      <span className="truncate text-xs text-muted-foreground">{host}</span>
    </span>
  </>
);

/** Opens the store in a new tab. */
export const WebsiteCard = ({ name, host }: { name: string; host: string }) => (
  <SidebarMenu>
    <SidebarMenuItem>
      <SidebarMenuButton asChild size="lg" tooltip="Open your website">
        <a href="/" target="_blank" rel="noopener" aria-label={`Open ${name} in a new tab`}>
          <StoreFace name={name} host={host} />
          <Globe className="ml-auto size-4 text-muted-foreground" />
        </a>
      </SidebarMenuButton>
    </SidebarMenuItem>
  </SidebarMenu>
);
