import { cleanHtml, plainText } from './rich-text';
import { escapeHtml } from './text';
import type { Block } from './sections';

// The text of pages is Markdown: what owners write with the toolbar, and what the assistant writes. A page that was
// written as plain text before stays as it was, with its line breaks, and with the numbers of its own headings.

type Part =
  | { type: 'heading'; level: number; text: string }
  | { type: 'text' | 'quote'; text: string }
  | { type: 'list'; ordered: boolean; items: { text: string; under: Part[] }[] }
  | { type: 'line' };

const HEADING = /^ {0,3}(#{1,6})\s+(.+?)\s*#*$/;
const LINE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE = /^ {0,3}>\s?/;
const ITEM = /^(\s*)(?:([-*+])|(\d{1,3})[.)])\s+(.*)$/;
const indent = (line: string) => line.match(/^\s*/)![0].length;

/** Where a list that starts at a line ends, or null when it is not one. "1. Who we are" above a paragraph is a heading that someone numbered. */
function listAt(lines: string[], from: number): { part: Part; next: number } | null {
  const first = lines[from].match(ITEM);
  if (!first) return null;
  const [deep, ordered] = [first[1].length, first[3] !== undefined];
  if (ordered && first[3] !== '1') return null;
  const items: { text: string; under: string[] }[] = [];
  let i = from;
  while (i < lines.length) {
    const line = lines[i];
    const item = line.match(ITEM);
    if (!line.trim()) {
      // A gap between two items belongs to the list.
      const after = lines[i + 1]?.match(ITEM);
      if (!after || (after[1].length <= deep + 1 && (after[3] !== undefined) !== ordered)) break;
    } else if (item && item[1].length <= deep + 1) {
      if ((item[3] !== undefined) !== ordered) break;
      items.push({ text: item[4], under: [] });
    } else if (indent(line) > deep + 1) items.at(-1)!.under.push(line.slice(deep + 2));
    else break;
    i++;
  }
  if (ordered && items.length < 2) return null;
  return { part: { type: 'list', ordered, items: items.map(({ text, under }) => ({ text, under: under.length ? partsOf(under.join('\n')) : [] })) }, next: i };
}

function partsOf(markdown: string): Part[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const parts: Part[] = [];
  let words: string[] = [];
  const close = () => {
    if (words.length) parts.push({ type: 'text', text: words.join('\n') });
    words = [];
  };
  for (let i = 0; i < lines.length; ) {
    const line = lines[i];
    const heading = line.match(HEADING);
    const list = heading || LINE.test(line) ? null : listAt(lines, i);
    if (list) {
      close();
      parts.push(list.part);
      i = list.next;
      continue;
    }
    if (heading) {
      close();
      parts.push({ type: 'heading', level: heading[1].length, text: heading[2] });
    } else if (LINE.test(line)) {
      close();
      parts.push({ type: 'line' });
    } else if (QUOTE.test(line)) {
      close();
      const quote: string[] = [];
      for (; i < lines.length && QUOTE.test(lines[i]); i++) quote.push(lines[i].replace(QUOTE, ''));
      parts.push({ type: 'quote', text: quote.join('\n').trim() });
      continue;
    } else if (!line.trim()) close();
    else words.push(line.trim());
    i++;
  }
  close();
  return parts;
}

// Every part has a longest length, so that text without an end mark does not take long.
const INLINE =
  /\\([\\`*_{}[\]()#+\-.!~>])|!\[([^\]\n]{0,300})\]\((https?:\/\/[^\s)]{1,2000})\)|\[([^\]\n]{1,300})\]\(([^\s()]{1,2000}(?:\([^\s()]{0,200}\)[^\s()]{0,200})?)\)|\*\*(?=\S)([\s\S]{0,1000}?\S)\*\*|(?<![\w*])\*(?=[^\s*])([^*\n]{0,1000}?[^\s*])\*(?![\w*])|(?<!\w)_(?=[^\s_])([^_\n]{0,1000}?[^\s_])_(?!\w)|~~(?=\S)([^\n]{0,1000}?\S)~~|(https?:\/\/[^\s<>"]{0,2000}[^\s<>".,;:!?)'\]])|(?<![\w.+-])([\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){1,5})/;

function inline(text: string): string {
  let out = '';
  for (let rest = text; rest; ) {
    const m = rest.match(INLINE);
    if (!m) return out + escapeHtml(rest);
    const [all, literal, alt, src, label, href, bold, star, bar, gone, url, email] = m;
    out += escapeHtml(rest.slice(0, m.index));
    if (literal) out += escapeHtml(literal);
    else if (src) out += `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}">`;
    else if (label) out += `<a href="${escapeHtml(href)}">${inline(label)}</a>`;
    else if (bold) out += `<strong>${inline(bold)}</strong>`;
    else if (star ?? bar) out += `<em>${inline(star ?? bar)}</em>`;
    else if (gone) out += `<s>${inline(gone)}</s>`;
    else if (url) out += `<a href="${escapeHtml(url)}">${escapeHtml(url)}</a>`;
    else out += `<a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a>`;
    rest = rest.slice(m.index! + all.length);
  }
  return out;
}
const lines = (text: string) => text.split('\n').map(inline).join('<br>');

const htmlOf = (parts: Part[]): string =>
  parts
    .map((p) => {
      switch (p.type) {
        case 'heading': {
          // The title of the page is the only h1.
          const tag = `h${Math.min(4, Math.max(2, p.level))}`;
          return `<${tag}>${inline(p.text)}</${tag}>`;
        }
        case 'text':
          return `<p>${lines(p.text)}</p>`;
        case 'quote':
          return `<blockquote><p>${lines(p.text)}</p></blockquote>`;
        case 'line':
          return '<hr>';
        case 'list': {
          const tag = p.ordered ? 'ol' : 'ul';
          return `<${tag}>${p.items.map((i) => `<li>${inline(i.text)}${htmlOf(i.under)}</li>`).join('')}</${tag}>`;
        }
      }
    })
    .join('');

/** Only the tags that descriptions can have, so that nothing that someone wrote runs. */
export const markdownHtml = (markdown: string) => cleanHtml(htmlOf(partsOf(markdown)));
export const markdownText = (markdown: string) => plainText(markdownHtml(markdown));

/** What someone still has to fill in, such as "[name of your grievance officer]". */
export const toFillIn = (markdown: string) => [...new Set([...markdown.matchAll(/(?<![\\!])\[([^\]\n]{2,400})\](?!\()/g)].map((m) => m[1]))];

// Words without marks, with the address of a link behind it, because the blocks of a designed page have no links in their text.
const bare = (text: string) =>
  plainText(inline(text).replace(/<a href="([^"]*)">([\s\S]*?)<\/a>/g, (_, href: string, label: string) => (label === href || href === `mailto:${label}` ? label : `${label} (${href})`)));
const bareLines = (text: string) => text.split('\n').map(bare).join('\n');

type Draft = { type: 'text'; text: string } | { type: 'heading'; text: string } | { type: 'list'; text: string } | { type: 'quote'; text: string } | { type: 'line' };
/** The same text as blocks, for a page that is going to be designed. */
export function markdownBlocks(markdown: string): Pick<Block, 'type'>[] {
  const blocks: Draft[] = [];
  const add = (text: string) => {
    const last = blocks.at(-1);
    if (last?.type === 'text' && last.text.length + text.length < 4990) last.text += `\n\n${text}`;
    else for (const piece of text.match(/[\s\S]{1,5000}/g) ?? []) blocks.push({ type: 'text', text: piece });
  };
  for (const p of partsOf(markdown)) {
    if (p.type === 'line') blocks.push({ type: 'line' });
    else if (p.type === 'heading') blocks.push({ type: 'heading', text: bare(p.text).slice(0, 200) });
    else if (p.type === 'list') {
      const items = p.items.flatMap((i, n) => [`${p.ordered ? `${n + 1}. ` : ''}${bare(i.text)}`, ...(i.under.length ? markdownText(htmlOf(i.under).replace(/<[^>]+>/g, '\n')).split('\n').filter((l) => l.trim()) : [])]);
      const text = items.join('\n');
      if (p.ordered || text.length > 2000) add(text);
      else blocks.push({ type: 'list', text });
    } else if (p.type === 'quote' && p.text.length <= 600) blocks.push({ type: 'quote', text: bareLines(p.text) });
    else add(bareLines(p.text));
  }
  return blocks;
}
