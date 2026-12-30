import { html } from 'hono/html';
import type { HtmlEscapedString } from 'hono/utils/html';

type Html = HtmlEscapedString | Promise<HtmlEscapedString>;

/** For the few pages that the API answers itself. They have no scripts and follow the theme of the device. */
export const renderPage = (title: string, content: Html) => html`<!doctype html>
  <html lang="en-IN">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <meta name="robots" content="noindex" />
      <title>${title}</title>
      <style>
        :root { color-scheme: light dark; --quiet: light-dark(#5f5f5f, #a8a8a8); --line: light-dark(#d4d4d4, #3f3f3f) }
        * { box-sizing: border-box }
        body { font: 16px/1.5 'Inter Variable', system-ui, sans-serif; margin: 0; display: grid; place-content: center; min-height: 100dvh; padding: 24px; background: light-dark(#fff, #0a0a0a); color: light-dark(#0a0a0a, #fafafa) }
        main { width: min(24rem, calc(100vw - 48px)) }
        h1 { font-size: 24px; line-height: 1.25; font-weight: 600; margin: 0; overflow-wrap: anywhere }
        p { color: var(--quiet); margin: 8px 0 24px; overflow-wrap: anywhere }
        ul { margin: 8px 0 24px; padding-left: 20px }
        a { color: inherit }
        label { display: block; font-size: 14px; font-weight: 500; margin-bottom: 6px }
        input, button { width: 100%; min-height: 44px; border-radius: 8px; font: inherit }
        input { padding: 8px 12px; border: 1px solid var(--line); background: transparent; color: inherit }
        button { margin: 16px 0 12px; border: 0; background: light-dark(#171717, #ebebeb); color: light-dark(#fafafa, #171717); font-weight: 500; cursor: pointer }
        :focus-visible { outline: 2px solid light-dark(#737373, #a3a3a3); outline-offset: 2px }
      </style>
    </head>
    <body>
      <main>${content}</main>
    </body>
  </html>`;

/** A short message for links such as an invoice that does not exist. */
export const renderMessagePage = (title: string, text: string, backUrl?: string) =>
  renderPage(
    title,
    html`<h1>${title}</h1>
      <p>${text}</p>
      ${backUrl ? html`<a href="${backUrl}">Go to the store</a>` : ''}`
  );
