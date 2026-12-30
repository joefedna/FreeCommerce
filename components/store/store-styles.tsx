/** The styles that came with an uploaded theme. They were checked when it was uploaded, and are only on the pages of the store. */
export const StoreStyles = ({ hash }: { hash: string }) => (hash ? <link rel="stylesheet" href={`/theme-styles/${hash}.css`} precedence="theme" /> : null);
