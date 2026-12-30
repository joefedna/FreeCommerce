import { escapeHtml } from './text';

// Descriptions can have simple formatting. Whatever staff paste or import is rebuilt from a short
// list of tags, so nothing else can reach the pages of the store.

const SAME = ['p', 'br', 'hr', 'strong', 'em', 'u', 's', 'sub', 'sup', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'a', 'img',
  'table', 'thead', 'tbody', 'tr', 'th', 'td'];
const ALLOWED = new Map([...SAME.map((t) => [t, t] as const), ['b', 'strong'], ['i', 'em'], ['div', 'p'], ['h1', 'h2'], ['h5', 'h4'], ['h6', 'h4'], ['strike', 's'], ['del', 's']]);
const EMPTY = new Set(['br', 'hr', 'img']);
const LINK = /^(https?:\/\/|mailto:|tel:|\/(?![/\\]))/i;

const decode = (text: string) =>
  text
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

function attribute(text: string, name: string): string {
  const found = text.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i'));
  return decode(found?.[1] ?? found?.[2] ?? found?.[3] ?? '').trim();
}

export function cleanHtml(html: string): string {
  const out: string[] = [];
  const open: string[] = [];
  const source = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|iframe|template|noscript|title|textarea|svg|math)\b[\s\S]*?<\/\1\s*>/gi, '');
  for (const [all, slash, name, rest] of source.matchAll(/<(\/?)([a-z][a-z0-9]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|[^<]+|</gi)) {
    if (!name) {
      out.push(all === '<' ? '&lt;' : all.replace(/&(?!#?\w+;)/g, '&amp;').replace(/>/g, '&gt;'));
      continue;
    }
    const tag = ALLOWED.get(name.toLowerCase());
    if (!tag) continue;
    if (slash) {
      if (!open.includes(tag)) continue;
      for (let last; last !== tag; ) out.push(`</${(last = open.pop())}>`);
    } else if (tag === 'a') {
      const href = attribute(rest, 'href');
      if (!LINK.test(href)) continue;
      out.push(`<a href="${escapeHtml(href)}" rel="noopener">`);
      open.push(tag);
    } else if (tag === 'img') {
      const src = attribute(rest, 'src');
      if (/^https?:\/\//i.test(src)) out.push(`<img src="${escapeHtml(src)}" alt="${escapeHtml(attribute(rest, 'alt'))}" loading="lazy">`);
    } else {
      out.push(`<${tag}>`);
      if (!EMPTY.has(tag)) open.push(tag);
    }
  }
  while (open.length) out.push(`</${open.pop()}>`);
  const clean = out.join('').trim();
  // An emptied editor leaves tags without anything in them.
  return plainText(clean) || /<(img|hr)\b/.test(clean) ? clean : '';
}

export const plainText = (html: string): string =>
  decode(html.replace(/<(br|\/p|\/li|\/h\d|\/div|\/tr)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ''))
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/** Both ways of storing a description. The plain one is for search, feeds and other programs. */
export function description(html: string | null): { description: string | null; description_html: string | null } {
  const clean = cleanHtml(html ?? '');
  return { description: plainText(clean) || null, description_html: clean || null };
}
