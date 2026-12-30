// The mark is one path, so that it works in any colour and as the icon of a browser tab.
const MARK =
  'M6 0h12a6 6 0 0 1 6 6v12a6 6 0 0 1-6 6H6a6 6 0 0 1-6-6V6a6 6 0 0 1 6-6Zm1 5.5v13h3.2v-5h5.3v-2.9h-5.3V8.4H17V5.5Zm9.4 9.6a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4Z';

export const Logo = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" aria-hidden>
    <path d={MARK} />
  </svg>
);

/** For `metadata.icons`. Shops do not use it: their pages are the shop's own. */
export const LOGO_ICON = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><style>path{fill:#111}@media(prefers-color-scheme:dark){path{fill:#fff}}</style><path fill-rule="evenodd" d="${MARK}"/></svg>`
)}`;
