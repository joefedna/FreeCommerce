import NextLink from 'next/link';
import type { ComponentProps } from 'react';

/** Pages are made for each visitor, so links are not loaded before they are clicked. */
export const Link = (props: ComponentProps<typeof NextLink>) => <NextLink prefetch={false} {...props} />;
