import type { z } from '@hono/zod-openapi';
import { FONT_IDS, ICONS } from '../src/lib/layouts';
import { Block, ELEMENTS, HomeSection, Style } from '../src/lib/sections';

// Writes docs/theme-fields.md from the checks that an uploaded theme has to pass, so that the two always agree.
// test/themes.test.ts compares them. After a change to src/lib/sections.ts: npx vitest run test/themes.test.ts -u

type Def = { typeName: string; innerType?: z.ZodTypeAny; defaultValue?: () => unknown; schema?: z.ZodTypeAny; options?: z.ZodTypeAny[]; type?: z.ZodTypeAny; checks?: { kind: string; value?: number }[]; minLength?: { value: number } | null; maxLength?: { value: number } | null; openapi?: { metadata?: { description?: string } } };
const defOf = (type: z.ZodTypeAny) => type._def as unknown as Def;

/** One field in words: what it can be, its limits, what it is when left out, and what it is for. */
function describe(name: string, type: z.ZodTypeAny): string {
  let at = type;
  let usual: unknown;
  let note = '';
  for (;;) {
    const def = defOf(at);
    note ||= def.openapi?.metadata?.description ?? '';
    if (def.typeName === 'ZodDefault') usual = def.defaultValue!();
    if (!def.innerType) break;
    at = def.innerType;
  }
  const shown = usual === undefined || usual === '' || (typeof usual === 'object' && usual !== null) ? '' : `, usually \`${JSON.stringify(usual)}\``;
  const line = `\`${name}\`: ${kind(name, at)}${shown}${note ? `. ${note}` : ''}`;
  const item = defOf(at).type;
  return item && defOf(item).typeName === 'ZodObject' ? [line, ...fields(item).map((f) => `  - ${f}`)].join('\n') : line;
}

function kind(name: string, type: z.ZodTypeAny): string {
  const def = defOf(type);
  const limit = (check: string) => def.checks?.find((c) => c.kind === check)?.value;
  switch (def.typeName) {
    case 'ZodString':
      if (/^(url|link|button_url|image_url)$/.test(name)) return name === 'image_url' ? 'address of a photo, or empty' : 'address';
      return def.checks?.some((c) => c.kind === 'regex') ? (limit('max') ? 'address' : 'colour') : `text${limit('max') ? `, up to ${limit('max')} letters` : ''}`;
    case 'ZodNumber':
      return `whole number, ${limit('min')} to ${limit('max')}`;
    case 'ZodBoolean':
      return '`true` or `false`';
    case 'ZodEnum': {
      const values = (type as z.ZodEnum<[string, ...string[]]>).options;
      if (values.join() === FONT_IDS.join()) return 'a font';
      return values.map((v) => `\`${v}\``).join(', ');
    }
    case 'ZodUnion':
      // The other option is always an empty text.
      return `${name === 'icon' ? 'an icon' : 'a moment such as `2027-01-31T18:00:00+05:30`'}, or empty`;
    case 'ZodArray': {
      const item = def.type!;
      const range = `${def.minLength ? `${def.minLength.value} to` : 'up to'} ${def.maxLength!.value}`;
      if (defOf(item).typeName === 'ZodDiscriminatedUnion') return `list of ${range} blocks`;
      if (defOf(item).typeName === 'ZodObject') return `list of ${range}, each with the fields below`;
      return `list of ${range} ${name.includes('images') ? 'addresses of photos' : 'texts'}`;
    }
    default:
      throw new Error(`Say how to describe "${name}" (${def.typeName})`);
  }
}

const fields = (type: z.ZodTypeAny, skip: string[] = []) =>
  Object.entries((type as z.AnyZodObject).shape as z.ZodRawShape)
    .filter(([name]) => !skip.includes(name))
    .map(([name, field]) => describe(name, field));
const list = (lines: string[]) => lines.map((line) => `- ${line}`).join('\n');
const SHARED = ['title', 'tone', 'wide'];

export function themeFields(): string {
  const [first] = HomeSection.options;
  const shared = fields(first, Object.keys(first.shape).filter((k) => !SHARED.includes(k))).map((line) => line.replace(/\. Empty shows.*/, ''));
  const part = (o: z.AnyZodObject, skip: string[]) => {
    const lines = fields(o, skip);
    const note = defOf(o).openapi?.metadata?.description;
    return `### \`${o.shape.type.value}\`\n\n${[note && `${note}.`, lines.length ? list(lines) : 'No fields of its own.'].filter(Boolean).join('\n\n')}`;
  };
  return `# Fields of a theme

Every section and block of a [theme](themes.md), with the values it can have. This page is written from the checks in the code, so it is always complete. A value that breaks a limit is refused. Unless a usual value is given, a field that you leave out is empty.

An address starts with \`/\` for a page of the store, such as \`/products\`, or with \`https://\`. The address of a photo or video always starts with \`https://\`. Leave the fields that end in \`_id\` or \`_ids\` empty, because every store has its own.

## Sections

All sections have a \`type\` and these:

${list(shared)}
- \`styles\`: the look of its parts, see [Styles of one element](#styles-of-one-element)

${HomeSection.options.map((o) => part(o as unknown as z.AnyZodObject, ['type', ...SHARED, 'styles'])).join('\n\n')}

## Blocks

These go into the columns of a \`free\` section. All blocks have a \`type\`, and a \`look\` with \`all\` and \`phone\`, which are styles.

${Block.options.map((o) => part(o as unknown as z.AnyZodObject, ['type', 'look'])).join('\n\n')}

## Styles of one element

\`\`\`json
{ "styles": { "title": { "all": { "size": 48 }, "phone": { "size": 32 } } } }
\`\`\`

The elements are ${ELEMENTS.map((e) => `\`${e}\``).join(', ')}. \`box\` is the section itself. \`phone\` only needs what is different on a phone. A style can have:

${list(fields(Style))}

## Icons

${ICONS.map((i) => `\`${i}\``).join(', ')}

## Fonts

${FONT_IDS.map((f) => `\`${f}\``).join(', ')}
`;
}
