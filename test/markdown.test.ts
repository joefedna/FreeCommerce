import { describe, expect, it } from 'vitest';
import { markdownBlocks, markdownHtml, markdownText, toFillIn } from '../src/lib/markdown';

describe('the text of pages', () => {
  it('turns Markdown into the tags that a page can have', () => {
    expect(markdownHtml('# Refunds\n\nWe **always** answer in *two* days.\nWrite to help@shop.in\n\n- One\n- Two\n  - Deep\n\n1. First\n2. Second\n\n> Said\n\n---\n\n[Shop](/products)')).toBe(
      '<h2>Refunds</h2><p>We <strong>always</strong> answer in <em>two</em> days.<br>Write to <a href="mailto:help@shop.in" rel="noopener">help@shop.in</a></p><ul><li>One</li><li>Two<ul><li>Deep</li></ul></li></ul><ol><li>First</li><li>Second</li></ol><blockquote><p>Said</p></blockquote><hr><p><a href="/products" rel="noopener">Shop</a></p>'
    );
  });

  it('keeps what was written as plain text', () => {
    expect(markdownHtml('1. Who we are\n\nA shop.\n\n2. What we sell\n\nTea & 5 * 3 = snake_case_name')).toBe('<p>1. Who we are</p><p>A shop.</p><p>2. What we sell</p><p>Tea &amp; 5 * 3 = snake_case_name</p>');
    expect(markdownBlocks('One\nline\n\nAnother')).toEqual([{ type: 'text', text: 'One\nline\n\nAnother' }]);
  });

  it('runs nothing that someone wrote', () => {
    const html = markdownHtml('<script>alert(1)</script> <img src=x onerror=alert(1)>\n\n[x](javascript:alert(1)) ![a" onerror="b](https://x.in/a.png) [y](https://x.in/"onclick="z)');
    expect(html).not.toMatch(/<script|<img src=x|href="javascript|" on\w+="/i);
  });

  it('does not take long for strange text', () => {
    const from = Date.now();
    for (const odd of ['*', '[', '**a', '_a ', '- ', '> ', '1. ', '~~', '[a](', 'a@', '`', 'a', '**a ', '![', 'https://']) markdownHtml(odd.repeat(50_000 / odd.length));
    expect(Date.now() - from).toBeLessThan(5000);
  });

  it('becomes blocks when the page is going to be designed', () => {
    expect(markdownBlocks('## Hello **you**\n\nSee [our shop](/products)\n\n- One\n- Two\n\n> Said\n\n---')).toEqual([
      { type: 'heading', text: 'Hello you' },
      { type: 'text', text: 'See our shop (/products)' },
      { type: 'list', text: 'One\nTwo' },
      { type: 'quote', text: 'Said' },
      { type: 'line' },
    ]);
  });

  it('finds what is still to fill in, and gives plain text', () => {
    expect(toFillIn('Ask [name of the officer] or [us](/pages/contact) or [name of the officer]')).toEqual(['name of the officer']);
    expect(toFillIn(`Then [${'a long rule '.repeat(15)}]`)).toHaveLength(1);
    expect(markdownText('## A\n\n**b**')).toMatch(/^A\s+b$/);
  });
});
