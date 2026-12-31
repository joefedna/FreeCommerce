import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlignCenter, AlignLeft, AlignRight, ChevronDown, ChevronRight, LayoutTemplate, Monitor, Plus, Smartphone } from 'lucide-react';
import { Icon } from '@/components/store/icon';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { api, type Block, type Category, type HomeSection, type Look, type StorePage, type Storefront, type Style } from '@/lib/admin/api';
import { MOST_BLOCKS, emptyItem, hasLayouts, withColumns } from '@/lib/admin/design';
import type { Spot } from '@/lib/preview';
import { LAYOUT_NAMES, ROWS, layoutsOf, rowName } from '@/lib/elements';
import { collectionPath } from '@/lib/listing';
import { FONTS } from '@/lib/theme';
import { MORE_PHOTOS, WITHOUT_PHOTO as NO_PHOTO } from '@/src/lib/apply-theme';
import { ICONS, type Font, type IconName } from '@/src/lib/layouts';
import { contrast } from '@/src/lib/text';
import { categoryTree } from '../collections';
import { Sortable, moved } from '../sortable';
import { FooterCredit } from './footer-credit';
import { LinkField } from './link-field';
import { FooterMenus, TopMenu } from './menus';
import { Check, CheckList, CopyField, Field, ImagePicker, SearchField, SelectField, TextArea, TextField } from '../ui';

const Stack = ({ children }: { children: ReactNode }) => <div className="space-y-4">{children}</div>;

const Photo = ({ label, url, onChange }: { label: string; url: string; onChange: (url: string) => void }) => (
  <ImagePicker label={label} images={url ? [url] : []} onChange={([next]) => onChange(next ?? '')} />
);

type Props = { design: Storefront; change: (changes: Partial<Storefront>, what?: string) => void; collections: Category[] };

const FONT_NAMES: Record<Font, string> = {
  modern: 'Geist', body: 'Inter', instrument: 'Instrument Sans', figtree: 'Figtree', work: 'Work Sans', archivo: 'Archivo', manrope: 'Manrope', karla: 'Karla', nunito: 'Nunito',
  mukta: 'Mukta', bold: 'Bricolage Grotesque', syne: 'Syne', anton: 'Anton', baloo: 'Baloo', classic: 'Playfair Display', eczar: 'Eczar', rozha: 'Rozha One', cormorant: 'Cormorant Garamond',
  caslon: 'Libre Caslon', fraunces: 'Fraunces',
};
const FONT_GROUPS: [string, Font[]][] = [
  ['Plain', ['modern', 'body', 'instrument', 'figtree', 'work', 'archivo', 'manrope', 'karla', 'nunito', 'mukta']],
  ['With character', ['bold', 'syne', 'anton', 'baloo']],
  ['Classic', ['classic', 'eczar', 'rozha', 'cormorant', 'caslon', 'fraunces']],
];
const FontOptions = () =>
  FONT_GROUPS.map(([group, fonts]) => (
    <optgroup key={group} label={group}>
      {fonts.map((f) => (
        <option key={f} value={f} style={{ fontFamily: FONTS[f] }}>
          {FONT_NAMES[f]}
        </option>
      ))}
    </optgroup>
  ));
/** The letters themselves, because a name says little. */
const FontSample = ({ font, text }: { font: Font; text: string }) => (
  <p className="truncate rounded-md bg-muted px-3 py-2 text-xl" style={{ fontFamily: FONTS[font] }}>
    {text}
  </p>
);

const Pick = <T extends string>({ label, hint, value, options, onChange }: { label: string; hint?: string; value: T; options: Record<T, string>; onChange: (value: T) => void }) => (
  <SelectField label={label} hint={hint} value={value} onChange={(e) => onChange(e.target.value as T)}>
    {(Object.entries(options) as [T, string][]).map(([id, name]) => (
      <option key={id} value={id}>
        {name}
      </option>
    ))}
  </SelectField>
);
const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="space-y-4 border-t pt-5">
    <h3 className="font-medium">{title}</h3>
    {children}
  </section>
);

type Character = Storefront['character'];
const COLOURS: [keyof Storefront['colors'], string, light: string, dark: string][] = [
  ['background', 'Background', '#ffffff', '#0a0a0a'],
  ['surface', 'Soft sections and photos', '#f5f5f5', '#262626'],
  ['text', 'Text', '#0a0a0a', '#fafafa'],
  ['quiet', 'Text that matters less', '#666666', '#a3a3a3'],
  ['line', 'Lines', '#e5e5e5', '#333333'],
  ['second', 'Second colour', '#d9d9d9', '#404040'],
];

/** Everything that gives the store its character. A theme sets all of it at once. */
export function StyleFields({ design, change }: Props) {
  const { character: k, colors } = design;
  const set = <K extends keyof Character>(key: K) => (value: Character[K]) => change({ character: { ...k, [key]: value } }, `character ${key}`);
  const colour = (key: keyof Storefront['colors']) => (value?: string) => {
    const { [key]: _, ...rest } = colors;
    change({ colors: value ? { ...rest, [key]: value } : rest }, `colour ${key}`);
  };
  const hard = [
    ['Text', design.colors.text, design.colors.background],
    ['Text that matters less', design.colors.quiet, design.colors.background],
  ].filter(([, words, behind]) => words && behind && contrast(words, behind) < 4.5);
  return (
    <div className="space-y-5">
      <Stack>
        <ColourField label="Brand colour" value={design.accent} start={design.accent} fixed onChange={(accent) => accent && change({ accent })} />
        <Pick label="Light or dark" value={design.theme} options={{ light: 'Light', dark: 'Dark' }} onChange={(theme) => change({ theme })} />
        {COLOURS.map(([key, label, light, dark]) => (
          <ColourField key={key} label={label} value={colors[key]} start={key === 'second' ? design.accent : design.theme === 'dark' ? dark : light} onChange={colour(key)} />
        ))}
        {hard.map(([name]) => (
          <p key={name} role="status" className="rounded-md bg-muted px-3 py-2">
            {name} is hard to read on this background. Make one of them lighter or darker.
          </p>
        ))}
      </Stack>
      <Group title="Letters">
        <SelectField label="Headings" value={design.heading_font} onChange={(e) => change({ heading_font: e.target.value as Font })}>
          {FontOptions()}
        </SelectField>
        <FontSample font={design.heading_font} text="New for the season" />
        <SelectField label="Text" value={k.body_font} onChange={(e) => set('body_font')(e.target.value as Font)}>
          {FontOptions()}
        </SelectField>
        <FontSample font={k.body_font} text="Made to be used every day" />
        <Pick label="Size of headings" value={k.heading_size} options={{ small: 'Small', normal: 'Normal', large: 'Large', huge: 'Very large' }} onChange={set('heading_size')} />
        <Pick label="Thickness of headings" value={k.heading_weight} options={{ light: 'Light', normal: 'Normal', medium: 'Medium', semibold: 'Half thick', bold: 'Thick', black: 'Very thick' }} onChange={set('heading_weight')} />
        <Pick label="Capitals in headings" value={k.heading_case} options={{ normal: 'As written', capitals: 'All capitals' }} onChange={set('heading_case')} />
        <Pick label="Space between letters" value={k.heading_spacing} options={{ tight: 'Tight', normal: 'Normal', wide: 'Wide' }} onChange={set('heading_spacing')} />
      </Group>
      <Group title="Shapes">
        <Pick label="Corners" value={design.corners} options={{ soft: 'Soft', round: 'Round', square: 'Square' }} onChange={(corners) => change({ corners })} />
        <Pick label="Buttons" value={k.buttons} options={{ same: 'Corners like everything else', pill: 'Fully round', square: 'Square', line: 'Only an outline', raised: 'With a hard shadow' }} onChange={set('buttons')} />
        <Pick label="Lines" value={k.lines} options={{ thin: 'Thin', thick: 'Thick' }} onChange={set('lines')} />
        <Pick label="Edge of the header and footer" value={k.edge} options={{ none: 'Plain', scallop: 'Scallops', zigzag: 'Zigzag', stitch: 'Stitches', double: 'Double line', checks: 'Checks' }} onChange={set('edge')} />
        <Pick label="Space between sections" value={k.space} options={{ compact: 'Little', normal: 'Normal', airy: 'A lot' }} onChange={set('space')} />
        <Pick label="Width of the page" value={k.width} options={{ narrow: 'Narrow', normal: 'Normal', wide: 'Wide' }} onChange={set('width')} />
      </Group>
      <Group title="Products">
        <Pick label="Products in lists" value={k.cards} options={{ plain: 'Plain', center: 'Centred', boxed: 'In a box', raised: 'Raised', line: 'With an outline', overlay: 'Name on the photo' }} onChange={set('cards')} />
        <Pick label="Shape of product photos" value={k.photos} options={{ square: 'Square', portrait: 'A little tall', tall: 'Tall', wide: 'Wide' }} onChange={set('photos')} />
        <Pick label="Photos on the product page" value={k.product} options={{ thumbs: 'Small ones below', left: 'Small ones on the left', stack: 'All large, one below the other', pairs: 'All large, two in a row' }} onChange={set('product')} />
        <Pick label="Details on the product page" value={k.details} options={{ open: 'Open', folded: 'Folded away' }} onChange={set('details')} />
      </Group>
    </div>
  );
}

const Size = ({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (value: number) => void }) => (
  <Field label={label}>
    {(field) => (
      <div className="flex items-center gap-3">
        <input {...field} type="range" min={min} max={max} value={value} onChange={(e) => onChange(e.target.valueAsNumber)} className="h-8 min-w-0 flex-1 cursor-pointer accent-primary pointer-coarse:h-11" />
        <output htmlFor={field.id} className="w-12 shrink-0 text-right text-sm text-muted-foreground tabular-nums">
          {value} px
        </output>
      </div>
    )}
  </Field>
);

export function LogoFields({ design, change }: Pick<Props, 'design' | 'change'>) {
  return (
    <Stack>
      <ImagePicker logo label="Logo" hint={design.logo_url ? undefined : 'SVG, or PNG with a see-through background. Without a logo, shoppers see the name of your store.'} images={design.logo_url ? [design.logo_url] : []} onChange={([logo_url]) => change({ logo_url: logo_url ?? '' })} />
      {design.logo_url && (
        <>
          <Size label="Height on computers" min={20} max={120} value={design.logo_size} onChange={(logo_size) => change({ logo_size })} />
          <Size label="Height on phones" min={20} max={72} value={design.logo_size_phone} onChange={(logo_size_phone) => change({ logo_size_phone })} />
          <Pick label="Colour" value={design.logo_tone} options={{ own: 'As uploaded', white: 'All white', black: 'All black' }} onChange={(logo_tone) => change({ logo_tone })} />
        </>
      )}
    </Stack>
  );
}

export function HeaderFields({ design, change, collections }: Props) {
  return (
    <Stack>
      <LogoFields design={design} change={change} />
      <TextField label="Announcement" maxLength={160} placeholder="Free delivery above ₹999" hint="A line at the top of every page." value={design.announcement} onChange={(e) => change({ announcement: e.target.value })} />
      <Pick
        label="Arrangement"
        value={design.character.header}
        options={{ search: 'Search field, menu below', inline: 'Everything in one line', center: 'Name in the middle', brand: 'In your brand colour' }}
        onChange={(header) => change({ character: { ...design.character, header } })}
      />
      <div className="border-t pt-4">
        <h3 className="mb-3 font-medium">Menu</h3>
        <TopMenu design={design} change={change} collections={collections} />
      </div>
    </Stack>
  );
}

export function HeroFields({ design, change, collections, onStyle }: Props & { onStyle: () => void }) {
  const more = MORE_PHOTOS[design.hero_layout] ?? 0;
  return (
    <Stack>
      <StyleButton name={LAYOUT_NAMES.banner[design.hero_layout]} onClick={onStyle} />
      <TextField label="Headline" maxLength={120} placeholder="The name of your store" value={design.hero_title} onChange={(e) => change({ hero_title: e.target.value })} />
      <TextArea label="Text" rows={3} maxLength={300} value={design.hero_text} onChange={(e) => change({ hero_text: e.target.value })} />
      <Photo label="Photo" url={design.hero_image_url} onChange={(hero_image_url) => change({ hero_image_url })} />
      {more > 0 && <ImagePicker label="Other photos" max={more} images={design.hero_more_images} onChange={(hero_more_images) => change({ hero_more_images })} />}
      <LinkField url={design.hero_button_url} none={design.hero_image_url ? 'All products (standard)' : 'No button'} collections={collections} onChange={(hero_button_url) => change({ hero_button_url })} />
      <TextField label="Text on the button" maxLength={40} placeholder="Shop all products" value={design.hero_button_text} onChange={(e) => change({ hero_button_text: e.target.value })} />
      {!['photo', 'center', 'middle', 'tall', 'frame'].includes(design.hero_layout) && (
        <ColourField label="Colour behind it" value={design.hero_styles.box?.all.background} start={design.accent} onChange={(own) => change({ hero_styles: behind(design.hero_styles, own) }, 'hero colour')} />
      )}
      <Check label="From one side of the screen to the other" checked={design.hero_wide} onChange={(hero_wide) => change({ hero_wide })} />
      <div className="border-t pt-4">
        <h3 className="mb-1 font-medium">More slides</h3>
        <p className="mb-3 text-xs text-muted-foreground">They follow the first one, and change every few seconds.</p>
        <Items
          items={design.hero_slides}
          name="slide"
          max={4}
          empty={{ title: '', text: '', image_url: '', button_text: '', button_url: '' }}
          onChange={(hero_slides) => change({ hero_slides })}
        >
          {(slide, set, n) => (
            <>
              <TextField label={`Headline of slide ${n + 1}`} maxLength={120} value={slide.title} onChange={(e) => set({ title: e.target.value })} />
              <TextArea label="Text" rows={2} maxLength={300} value={slide.text} onChange={(e) => set({ text: e.target.value })} />
              <Photo label="Photo" url={slide.image_url} onChange={(image_url) => set({ image_url })} />
              <LinkField url={slide.button_url} none={slide.image_url ? 'All products (standard)' : 'No button'} collections={collections} onChange={(button_url) => set({ button_url })} />
              <TextField label="Text on the button" maxLength={40} placeholder="Shop all products" value={slide.button_text} onChange={(e) => set({ button_text: e.target.value })} />
            </>
          )}
        </Items>
      </div>
    </Stack>
  );
}

export function FooterFields({ design, change, collections, spot }: Props & { /** What was pressed on the page */ spot: Spot | null }) {
  const last = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (spot?.el === 'copyright' || spot?.el === 'credit') last.current?.scrollIntoView({ block: 'center' });
  }, [spot]);
  return (
    <Stack>
      <Pick
        label="Arrangement"
        value={design.character.footer}
        options={{ columns: 'Columns', center: 'Centred', brand: 'In your brand colour', large: 'With a large name' }}
        onChange={(footer) => change({ character: { ...design.character, footer } })}
      />
      <TextArea label="Text" rows={3} maxLength={300} value={design.footer_text} onChange={(e) => change({ footer_text: e.target.value })} />
      <TextField label="Instagram username" placeholder="mystore" value={design.instagram} onChange={(e) => change({ instagram: e.target.value })} />
      <TextField label="WhatsApp number" inputMode="numeric" placeholder="919876543210" hint="With 91 in front, digits only." value={design.whatsapp} onChange={(e) => change({ whatsapp: e.target.value })} />
      <TextField label="Email" type="email" placeholder="hello@mystore.in" value={design.contact_email} onChange={(e) => change({ contact_email: e.target.value })} />
      <TextField label="Phone number" type="tel" value={design.contact_phone} onChange={(e) => change({ contact_phone: e.target.value })} />
      <TextArea label="Address" rows={3} maxLength={300} value={design.contact_address} onChange={(e) => change({ contact_address: e.target.value })} />
      <div className="border-t pt-4">
        <h3 className="mb-3 font-medium">Menus</h3>
        <FooterMenus design={design} change={change} collections={collections} />
      </div>
      <div ref={last} className="space-y-4 border-t pt-4">
        <h3 className="font-medium">Last line</h3>
        <Check label="Show a copyright notice" checked={design.copyright !== ''} onChange={(on) => change({ copyright: on ? null : '' })} />
        {design.copyright !== '' && (
          <TextField
            label="Copyright notice"
            maxLength={120}
            placeholder="© {year} and the name of your store"
            hint="{year} becomes the current year. Leave it empty for the standard notice."
            value={design.copyright ?? ''}
            onChange={(e) => change({ copyright: e.target.value.trim() ? e.target.value : null })}
          />
        )}
        <FooterCredit spot={spot} />
      </div>
    </Stack>
  );
}

/** What Google asks for. The addresses follow from where the store is. */
export function FoundFields() {
  const address = useQuery({ queryKey: ['settings'], queryFn: () => api.getSettings() }).data?.storefront.url;
  if (!address) return null;
  return (
    <Stack>
      <CopyField label="Sitemap" hint="Add it in Google Search Console, so that Google finds every product and page." value={`${address}/sitemap.xml`} />
      <CopyField label="Product feed" hint="Add it in Google Merchant Center to show your products on Google Shopping." value={`${address}/feeds/google.xml`} />
    </Stack>
  );
}

type ToneName = HomeSection['tone'];
/** One of the colours of the store, or any other one. */
const Tone = ({ label = 'Colour behind it', value, own, accent, onChange }: { label?: string; value: ToneName; own?: string; accent: string; onChange: (tone: ToneName, own?: string) => void }) => (
  <div className="space-y-2">
    <Pick
      label={label}
      value={own ? 'own' : value}
      options={{ none: 'None', soft: 'Soft colour', brand: 'Brand colour', second: 'Second colour', contrast: 'Turned around', own: 'Your own colour' }}
      onChange={(next) => (next === 'own' ? onChange('none', accent) : onChange(next))}
    />
    {own && <ColourInput label={`${label}: your own colour`} value={own} onChange={(colour) => onChange('none', colour)} />}
  </div>
);
/** The look of a section or banner with another colour behind it. A colour from the store also replaces the one for phones. */
function behind(styles: Storefront['hero_styles'], background?: string): Storefront['hero_styles'] {
  const { all, phone } = styles.box ?? { all: {}, phone: {} };
  const { background: _, ...rest } = all;
  const { background: __, ...small } = phone;
  return { ...styles, box: background ? { all: { ...rest, background }, phone } : { all: rest, phone: small } };
}

/** Opens the drawn examples of every arrangement. */
const StyleButton = ({ name, onClick }: { name: string; onClick: () => void }) => (
  <button type="button" onClick={onClick} className="flex min-h-14 w-full items-center gap-3 rounded-lg border p-3 text-left hover:bg-muted">
    <LayoutTemplate aria-hidden className="size-5 shrink-0" />
    <span className="min-w-0 flex-1">
      <span className="block font-medium">Change the style</span>
      <span className="block truncate text-muted-foreground">{name}</span>
    </span>
    <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
  </button>
);

const ICON_NAMES: Record<IconName, string> = {
  truck: 'Truck', shield: 'Shield', leaf: 'Leaf', heart: 'Heart', star: 'Star', gift: 'Gift', clock: 'Clock', refresh: 'Two arrows', wallet: 'Wallet', phone: 'Phone', message: 'Message', mail: 'Letter',
  pin: 'Place', store: 'Shop', package: 'Parcel', sparkles: 'Sparkles', hand: 'Hand', award: 'Medal', sun: 'Sun', flame: 'Flame', droplet: 'Drop', scissors: 'Scissors', recycle: 'Recycling', check: 'Tick',
};
const IconField = ({ label = 'Icon', value, onChange }: { label?: string; value: IconName | ''; onChange: (icon: IconName | '') => void }) => (
  <Popover>
    <PopoverTrigger asChild>
      <Button type="button" variant="outline" className="w-full justify-between" aria-label={`${label}: ${value ? ICON_NAMES[value] : 'none'}`}>
        <span className="flex items-center gap-2">
          {value ? <Icon name={value} className="size-4" /> : null} {value ? ICON_NAMES[value] : 'No icon'}
        </span>
        <ChevronDown />
      </Button>
    </PopoverTrigger>
    <PopoverContent align="start" className="w-72">
      <div className="grid grid-cols-6 gap-1">
        {ICONS.map((name) => (
          <Button key={name} type="button" size="icon" variant={value === name ? 'default' : 'ghost'} title={ICON_NAMES[name]} aria-label={ICON_NAMES[name]} aria-pressed={value === name} onClick={() => onChange(name)}>
            <Icon name={name} className="size-5" />
          </Button>
        ))}
      </div>
      <Button type="button" variant="outline" className="mt-2 w-full" onClick={() => onChange('')}>
        No icon
      </Button>
    </PopoverContent>
  </Popover>
);

/** The clock of the person who designs the page, as a field for a date and time needs it. */
const toLocal = (iso: string) => {
  if (!iso) return '';
  const at = new Date(iso);
  return new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const Moment = ({ value, onChange }: { value: string; onChange: (iso: string) => void }) => (
  <TextField label="Ends at" hint="The section goes away after that." type="datetime-local" value={toLocal(value)} onChange={(e) => onChange(e.target.value ? new Date(e.target.value).toISOString() : '')} />
);
const PerRow = ({ value, onChange }: { value: number; onChange: (n: number) => void }) => (
  <SelectField label="In one row on a computer" value={value} onChange={(e) => onChange(Number(e.target.value))}>
    {[2, 3, 4, 5, 6].map((n) => (
      <option key={n}>{n}</option>
    ))}
  </SelectField>
);

/** The small forms inside a section, such as its questions. */
function Items<T>({ items, name, max, empty, onChange, children }: {
  items: T[];
  name: string;
  max: number;
  empty: T;
  onChange: (items: T[]) => void;
  children: (item: T, set: (changes: Partial<T>) => void, n: number) => ReactNode;
}) {
  return (
    <div className="space-y-3">
      {items.length > 0 && (
        <Sortable
          items={items}
          id={(_, i) => String(i)}
          name={(item) => `${name} ${items.indexOf(item) + 1}`}
          onMove={(from, to) => onChange(moved(items, from, to))}
          onRemove={(at) => onChange(items.filter((_, i) => i !== at))}
          stacked
        >
          {(item, i) => <div className="space-y-2">{children(item, (changes) => onChange(items.map((x, at) => (at === i ? { ...x, ...changes } : x))), i + 1)}</div>}
        </Sortable>
      )}
      {items.length < max && (
        <Button type="button" variant="outline" onClick={() => onChange([...items, empty])}>
          <Plus /> Add {name}
        </Button>
      )}
    </div>
  );
}

export function SectionFields({ section, collections, accent, onChange, onStyle }: { section: HomeSection; collections: Category[]; accent: string; onChange: (section: HomeSection) => void; onStyle: () => void }) {
  const set = (changes: Partial<HomeSection>) => onChange({ ...section, ...changes } as HomeSection);
  const tree = categoryTree(collections);
  const chosen = section.type === 'collection' ? collections.find((c) => c.id === section.collection_id) : undefined;
  const layout = 'layout' in section && hasLayouts(section.type) ? layoutsOf(section.type).find(([id]) => id === section.layout) : undefined;
  const photo = 'image_url' in section && !(section.type === 'banner' && NO_PHOTO.includes(section.layout)) && !(['contact', 'countdown'].includes(section.type) && section.layout !== 'photo');
  const more = section.type === 'banner' ? (MORE_PHOTOS[section.layout] ?? 0) : 0;
  const withButton = 'button_url' in section ? section : null;
  const always = section.type === 'banner' && Boolean(section.image_url);
  if (section.type === 'part') {
    return (
      <Stack>
        <p className="text-muted-foreground">Your store fills this in. You can move it, give it a colour, and put other sections above or below it.</p>
        {!['product', 'intro', 'collection_products', 'account'].includes(section.name) && <TextField label="Heading" maxLength={80} placeholder="Standard" value={section.title} onChange={(e) => set({ title: e.target.value })} />}
        <Tone value={section.tone} own={section.styles.box?.all.background} accent={accent} onChange={(tone, own) => set({ tone, styles: behind(section.styles, own) })} />
        <Check label="From one side of the screen to the other" checked={section.wide} onChange={(wide) => set({ wide })} />
      </Stack>
    );
  }
  const placeholder = { products: 'All products', collections: 'Shop by collection', collection: chosen?.name }[section.type as string];
  return (
    <Stack>
      {layout && <StyleButton name={layout[1]} onClick={onStyle} />}
      <Tone value={section.tone} own={section.styles.box?.all.background} accent={accent} onChange={(tone, own) => set({ tone, styles: behind(section.styles, own) })} />
      {section.type === 'collection' && (
        <>
          <SelectField label="Collection" value={chosen?.id ?? ''} onChange={(e) => set({ collection_id: e.target.value })}>
            {!chosen && <option value="">Choose a collection</option>}
            {tree.map(({ category: c, depth }) => (
              <option key={c.id} value={c.id}>
                {'\u00a0\u00a0'.repeat(depth)}
                {c.name}
              </option>
            ))}
          </SelectField>
          <SelectField label="Products to show" value={section.limit} onChange={(e) => set({ limit: Number(e.target.value) })}>
            {[...new Set([4, 8, 12, 16, 20, 24, section.limit])].sort((a, b) => a - b).map((n) => (
              <option key={n}>{n}</option>
            ))}
          </SelectField>
        </>
      )}
      {section.type === 'free' && <Columns accent={accent} section={section} onChange={onChange} />}
      {section.type !== 'free' && <TextField label="Heading" maxLength={80} placeholder={placeholder} value={section.title} onChange={(e) => set({ title: e.target.value })} />}
      {section.type === 'collections' && (
        <CheckList
          label="Collections"
          hint="Choose none to show the ones in the store menu."
          options={tree.map(({ category: c, depth }) => ({ value: c.id, label: c.name, depth }))}
          chosen={section.collection_ids}
          onChange={(collection_ids) => set({ collection_ids })}
        />
      )}
      {'text' in section && (
        <TextArea label="Text" rows={['banner', 'countdown'].includes(section.type) ? 3 : 6} maxLength={['banner', 'countdown'].includes(section.type) ? 300 : 2000} value={section.text} onChange={(e) => set({ text: e.target.value })} />
      )}
      {section.type === 'countdown' && <Moment value={section.ends_at} onChange={(ends_at) => set({ ends_at })} />}
      {section.type === 'video' && <TextField label="Address of the video" type="url" placeholder="https://www.youtube.com/watch?v=" hint="From YouTube or Vimeo, or an .mp4 file." value={section.url} onChange={(e) => set({ url: e.target.value })} />}
      {photo && <Photo label="Photo" url={(section as { image_url: string }).image_url} onChange={(image_url) => set({ image_url })} />}
      {more > 0 && section.type === 'banner' && <ImagePicker label="Other photos" max={more} images={section.more_images} onChange={(more_images) => set({ more_images })} />}
      {section.type === 'story' && section.image_url && (
        <SelectField label="Side of the photo" value={section.image_side} onChange={(e) => set({ image_side: e.target.value as 'left' | 'right' })}>
          <option value="left">Left</option>
          <option value="right">Right</option>
        </SelectField>
      )}
      {section.type === 'text' && ['plain', 'card', 'ruled'].includes(section.layout) && (
        <SelectField label="Place of the text" value={section.align} onChange={(e) => set({ align: e.target.value as 'left' | 'center' })}>
          <option value="center">Centre</option>
          <option value="left">Left</option>
        </SelectField>
      )}
      {section.type === 'points' && (
        <Items items={section.items} name="point" max={8} empty={emptyItem('points')} onChange={(items) => set({ items })}>
          {(p, edit, n) => (
            <>
              <IconField label={`Icon of point ${n}`} value={p.icon} onChange={(icon) => edit({ icon })} />
              <Input aria-label={`Point ${n}`} placeholder="Handwoven" maxLength={80} value={p.title} onChange={(e) => edit({ title: e.target.value })} />
              <Input aria-label={`Text of point ${n}`} placeholder="A line about it" maxLength={300} value={p.text} onChange={(e) => edit({ text: e.target.value })} />
            </>
          )}
        </Items>
      )}
      {section.type === 'questions' && (
        <Items items={section.items} name="question" max={20} empty={{ question: '', answer: '' }} onChange={(items) => set({ items })}>
          {(q, edit, n) => (
            <>
              <TextField label={`Question ${n}`} maxLength={200} placeholder="How long does delivery take?" value={q.question} onChange={(e) => edit({ question: e.target.value })} />
              <TextArea label="Answer" rows={3} maxLength={2000} value={q.answer} onChange={(e) => edit({ answer: e.target.value })} />
            </>
          )}
        </Items>
      )}
      {section.type === 'steps' && (
        <Items items={section.items} name="step" max={6} empty={emptyItem('steps')} onChange={(items) => set({ items })}>
          {(p, edit, n) => (
            <>
              <Input aria-label={`Step ${n}`} placeholder="Choose" maxLength={80} value={p.title} onChange={(e) => edit({ title: e.target.value })} />
              <Input aria-label={`Text of step ${n}`} placeholder="What happens" maxLength={300} value={p.text} onChange={(e) => edit({ text: e.target.value })} />
            </>
          )}
        </Items>
      )}
      {section.type === 'numbers' && (
        <Items items={section.items} name="number" max={6} empty={emptyItem('numbers')} onChange={(items) => set({ items })}>
          {(p, edit, n) => (
            <>
              <Input aria-label={`Number ${n}`} placeholder="1,200" maxLength={20} value={p.value} onChange={(e) => edit({ value: e.target.value })} />
              <Input aria-label={`What number ${n} counts`} placeholder="Orders sent" maxLength={120} value={p.label} onChange={(e) => edit({ label: e.target.value })} />
            </>
          )}
        </Items>
      )}
      {section.type === 'ticker' && (
        <Items items={section.items} name="text" max={8} empty={emptyItem('ticker')} onChange={(items) => set({ items })}>
          {(p, edit, n) => <Input aria-label={`Text ${n}`} placeholder="New in the store" maxLength={120} value={p.text} onChange={(e) => edit({ text: e.target.value })} />}
        </Items>
      )}
      {section.type === 'quotes' && (
        <>
          <Pick label="Where they come from" value={section.from} options={{ reviews: 'The newest reviews of your products', own: 'You write them' }} onChange={(from) => set({ from })} />
          {section.from === 'reviews' ? (
            <p className="text-xs text-muted-foreground">Approved reviews with four or five stars.</p>
          ) : (
            <Items items={section.items} name="quote" max={12} empty={emptyItem('quotes')} onChange={(items) => set({ items })}>
              {(p, edit, n) => (
                <>
                  <TextArea label={`Quote ${n}`} rows={3} maxLength={600} value={p.quote} onChange={(e) => edit({ quote: e.target.value })} />
                  <TextField label="Name" maxLength={80} value={p.name} onChange={(e) => edit({ name: e.target.value })} />
                  <Photo label="Photo" url={p.image_url} onChange={(image_url) => edit({ image_url })} />
                </>
              )}
            </Items>
          )}
        </>
      )}
      {(section.type === 'photos' || section.type === 'logos') && <ImagePicker label={section.type === 'logos' ? 'Logos' : 'Photos'} max={12} images={section.images} onChange={(images) => set({ images })} />}
      {'per_row' in section && (!('layout' in section) || ['grid', 'tiles', 'overlay', 'arches', 'circles'].includes(section.layout)) && <PerRow value={section.per_row} onChange={(per_row) => set({ per_row })} />}
      {section.type === 'contact' && <p className="text-xs text-muted-foreground">Your phone number, email and address come from the footer.</p>}
      {withButton && (
        <>
          <LinkField url={withButton.button_url} none={always ? 'All products (standard)' : 'No button'} collections={collections} onChange={(button_url) => set({ button_url })} />
          {(withButton.button_url || always) && (
            <TextField label="Text on the button" maxLength={40} placeholder={section.type === 'banner' ? 'Shop all products' : 'Read more'} value={withButton.button_text} onChange={(e) => set({ button_text: e.target.value })} />
          )}
        </>
      )}
      <Check label="From one side of the screen to the other" checked={section.wide} onChange={(wide) => set({ wide })} />
    </Stack>
  );
}

/** A drawing of a row: one bar for each column. */
export const RowShape = ({ spans }: { spans: number[] }) => (
  <span aria-hidden className="flex h-7 w-full gap-0.5">
    {spans.map((span, i) => (
      <span key={i} className="rounded-[3px] border border-current/40 bg-current/15" style={{ flex: span }} />
    ))}
  </span>
);
export const RowPicker = ({ current, disabled, onPick }: { current?: string; disabled?: (spans: number[]) => boolean; onPick: (spans: number[]) => void }) => (
  <div className="grid grid-cols-4 gap-2">
    {ROWS.map((spans) => (
      <button
        key={spans.join()}
        type="button"
        title={rowName(spans)}
        aria-label={rowName(spans)}
        aria-pressed={current === undefined ? undefined : current === spans.join()}
        disabled={disabled?.(spans)}
        onClick={() => onPick(spans)}
        className="grid min-h-11 place-items-center rounded-md border p-1.5 hover:bg-muted disabled:opacity-40 aria-pressed:border-foreground aria-pressed:bg-muted"
      >
        <RowShape spans={spans} />
      </button>
    ))}
  </div>
);

function Columns({ section, accent, onChange }: { section: Extract<HomeSection, { type: 'free' }>; accent: string; onChange: (section: HomeSection) => void }) {
  const count = section.columns.length;
  const fits = (spans: number[]) => withColumns(section, spans).columns.every((c) => c.blocks.length <= MOST_BLOCKS);
  const setColumn = (at: number, changes: Partial<(typeof section.columns)[number]>) => onChange({ ...section, columns: section.columns.map((c, i) => (i === at ? { ...c, ...changes } : c)) });
  return (
    <>
      <div>
        <h3 className="mb-2 font-medium">Columns</h3>
        <RowPicker current={section.columns.map((c) => c.span).join()} disabled={(spans) => !fits(spans)} onPick={(spans) => onChange(withColumns(section, spans))} />
      </div>
      {count > 1 && (
        <>
          <Pick label="Space between columns" value={section.gap} options={{ none: 'None', small: 'Little', normal: 'Normal' }} onChange={(gap) => onChange({ ...section, gap })} />
          <Pick label="On a phone" value={section.phone} options={{ stack: 'Below each other', pairs: 'Two in a row', row: 'A row to push sideways' }} onChange={(phone) => onChange({ ...section, phone })} />
          <Check label="Put short columns in the middle" checked={section.middle} onChange={(middle) => onChange({ ...section, middle })} />
        </>
      )}
      {section.columns.map((c, i) => (
        <div key={i} className="space-y-3 rounded-lg border p-3">
          <Tone label={count > 1 ? `Colour of column ${i + 1}` : 'Colour of the column'} value={c.tone} own={c.background} accent={accent} onChange={(tone, background) => setColumn(i, { tone, background })} />
          {count > 1 && <Check label="Everything in the middle of its height" checked={c.center} onChange={(center) => setColumn(i, { center })} />}
        </div>
      ))}
    </>
  );
}

export function BlockFields({ block, collections, onChange }: { block: Block; collections: Category[]; onChange: (block: Block) => void }) {
  const set = (changes: Partial<Block>) => onChange({ ...block, ...changes } as Block);
  switch (block.type) {
    case 'heading':
      return <TextField label="Text" maxLength={200} value={block.text} onChange={(e) => set({ text: e.target.value })} />;
    case 'text':
      return <TextArea label="Text" rows={8} maxLength={5000} value={block.text} onChange={(e) => set({ text: e.target.value })} />;
    case 'image':
      return (
        <Stack>
          <Photo label="Photo" url={block.url} onChange={(url) => set({ url })} />
          <TextField label="What the photo shows" hint="For people who cannot see it, and for search engines." maxLength={200} value={block.alt} onChange={(e) => set({ alt: e.target.value })} />
          <LinkField label="A click opens" url={block.link} none="Nothing" collections={collections} onChange={(link) => set({ link })} />
        </Stack>
      );
    case 'button':
      return (
        <Stack>
          <TextField label="Text on the button" maxLength={40} placeholder="Read more" value={block.text} onChange={(e) => set({ text: e.target.value })} />
          <LinkField url={block.url} none="Choose where it goes" collections={collections} onChange={(url) => set({ url })} />
          <SelectField label="Kind" value={block.kind} onChange={(e) => set({ kind: e.target.value as 'solid' | 'outline' })}>
            <option value="solid">Filled</option>
            <option value="outline">Outline</option>
          </SelectField>
        </Stack>
      );
    case 'video':
      return <TextField label="Address of the video" type="url" placeholder="https://www.youtube.com/watch?v=" hint="From YouTube or Vimeo, or an .mp4 file." value={block.url} onChange={(e) => set({ url: e.target.value })} />;
    case 'product':
      return <ProductField id={block.product_id} onChange={(product_id) => set({ product_id })} />;
    case 'collection':
      return (
        <SelectField label="Collection" value={block.collection_id} onChange={(e) => set({ collection_id: e.target.value })}>
          <option value="">Choose a collection</option>
          {collections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SelectField>
      );
    case 'tile':
      return (
        <Stack>
          <Photo label="Photo" url={block.image_url} onChange={(image_url) => set({ image_url })} />
          <TextField label="Heading" maxLength={80} value={block.title} onChange={(e) => set({ title: e.target.value })} />
          <TextArea label="Text" rows={3} maxLength={300} value={block.text} onChange={(e) => set({ text: e.target.value })} />
          <LinkField label="A click opens" url={block.button_url} none="Nothing" collections={collections} onChange={(button_url) => set({ button_url })} />
          <TextField label="Text on the link" maxLength={40} value={block.button_text} onChange={(e) => set({ button_text: e.target.value })} />
          <Pick label="Place of the words" value={block.place} options={{ on: 'On the photo', under: 'Under the photo' }} onChange={(place) => set({ place })} />
          <Pick label="Shape" value={block.shape} options={{ square: 'Square', tall: 'Tall', wide: 'Wide' }} onChange={(shape) => set({ shape })} />
        </Stack>
      );
    case 'icon':
      return (
        <Stack>
          <IconField value={block.icon} onChange={(icon) => set({ icon })} />
          <TextField label="Heading" maxLength={80} value={block.title} onChange={(e) => set({ title: e.target.value })} />
          <TextArea label="Text" rows={3} maxLength={300} value={block.text} onChange={(e) => set({ text: e.target.value })} />
        </Stack>
      );
    case 'list':
      return (
        <Stack>
          <TextArea label="List" hint="One thing on each line." rows={7} maxLength={2000} value={block.text} onChange={(e) => set({ text: e.target.value })} />
          <IconField label="Icon in front" value={block.icon} onChange={(icon) => set({ icon })} />
        </Stack>
      );
    case 'quote':
      return (
        <Stack>
          <TextArea label="Quote" rows={5} maxLength={600} value={block.text} onChange={(e) => set({ text: e.target.value })} />
          <TextField label="Name" maxLength={80} value={block.name} onChange={(e) => set({ name: e.target.value })} />
        </Stack>
      );
    case 'number':
      return (
        <Stack>
          <TextField label="Number" maxLength={20} placeholder="1,200" value={block.value} onChange={(e) => set({ value: e.target.value })} />
          <TextField label="What it counts" maxLength={120} value={block.text} onChange={(e) => set({ text: e.target.value })} />
        </Stack>
      );
    case 'photos':
      return <ImagePicker label="Photos" max={12} images={block.images} onChange={(images) => set({ images })} />;
    case 'questions':
      return (
        <Items items={block.items} name="question" max={12} empty={emptyItem('questions')} onChange={(items) => set({ items })}>
          {(q, edit, n) => (
            <>
              <TextField label={`Question ${n}`} maxLength={200} value={q.question} onChange={(e) => edit({ question: e.target.value })} />
              <TextArea label="Answer" rows={3} maxLength={2000} value={q.answer} onChange={(e) => edit({ answer: e.target.value })} />
            </>
          )}
        </Items>
      );
    case 'social':
      return <p className="text-muted-foreground">Shows the Instagram, WhatsApp, email and phone number from your footer.</p>;
    case 'space':
      return (
        <SelectField label="Height" value={block.height} onChange={(e) => set({ height: Number(e.target.value) })}>
          {[...new Set([8, 16, 24, 40, 64, 96, 140, 200, block.height])].sort((a, b) => a - b).map((n) => (
            <option key={n} value={n}>
              {n} px
            </option>
          ))}
        </SelectField>
      );
    case 'line':
      return null;
  }
}

function ProductField({ id, onChange }: { id: string; onChange: (id: string) => void }) {
  const [q, setQ] = useState('');
  const words = q.trim();
  const chosen = useQuery({ queryKey: ['product', id, 'name'], queryFn: () => api.getProduct(id), enabled: id !== '', retry: false });
  const { data, isFetching } = useQuery({
    queryKey: ['products', 'pick-active', words],
    queryFn: () => api.getProducts({ q: words, status: 'active', limit: 10 }),
  });
  return (
    <div className="space-y-2">
      {id && <p>{chosen.data ? <span className="font-medium">{chosen.data.title}</span> : chosen.error ? 'This product is not in the store any more.' : 'Loading'}</p>}
      <SearchField label="Search products" placeholder={id ? 'Search for another product' : 'Search products'} value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="max-h-72 divide-y overflow-y-auto rounded-md border">
        {data?.items.map((p) => (
          <li key={p.id}>
            <button type="button" aria-pressed={p.id === id} onClick={() => onChange(p.id)} className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-muted">
              <span className="min-w-0 break-words">{p.title}</span>
              {p.id === id && <span className="shrink-0 text-muted-foreground">Chosen</span>}
            </button>
          </li>
        ))}
        {!isFetching && data?.items.length === 0 && <li className="px-3 py-2">No products match.</li>}
      </ul>
    </div>
  );
}

export type Device = 'computer' | 'phone';
type Setting = keyof Style;
const WORDS: Setting[] = ['size', 'weight', 'font', 'color', 'align', 'above', 'below', 'width'];
const SHAPE: Setting[] = ['align', 'above', 'below', 'width'];

/** What can be set for a block of a row. A block of text can be a box, and the text of another section cannot. */
export const settingsOf = (block: Block): Setting[] => (block.type === 'text' ? ['background', ...WORDS] : SETTINGS[block.type]);

/** What can be set for each kind of element. */
export const SETTINGS: Record<string, Setting[]> = {
  box: ['background', 'color', 'align', 'above', 'below'],
  title: WORDS,
  text: WORDS,
  heading: ['background', ...WORDS],
  item_title: ['size', 'weight', 'font', 'color'],
  item_text: ['size', 'weight', 'font', 'color'],
  button: ['size', 'weight', 'font', 'background', 'color', 'align', 'above', 'below', 'width'],
  image: SHAPE,
  video: SHAPE,
  product: ['background', ...SHAPE],
  collection: ['background', ...SHAPE],
  photos: ['background', ...SHAPE],
  social: ['background', ...SHAPE],
  tile: ['background', ...SHAPE],
  icon: ['background', 'color', 'align', 'above', 'below', 'width'],
  list: ['size', 'weight', 'font', 'background', 'color', 'above', 'below', 'width'],
  quote: ['background', 'color', 'above', 'below', 'width'],
  number: ['background', 'color', 'align', 'above', 'below', 'width'],
  questions: ['background', 'color', 'above', 'below', 'width'],
  line: ['color', 'above', 'below', 'width'],
  space: [],
};

/** A number that is used once it is one that is allowed, so that typing "48" does not pass through "4". */
function NumberField({ label, unit, min, max, value, inherited, onChange }: { label: string; unit: string; min: number; max: number; value?: number; inherited?: number; onChange: (value?: number) => void }) {
  const [typed, setTyped] = useState(value === undefined ? '' : String(value));
  useEffect(() => setTyped((old) => (old !== '' && Number(old) === value ? old : value === undefined ? '' : String(value))), [value]);
  return (
    <TextField
      label={`${label} (${unit})`}
      type="number"
      min={min}
      max={max}
      placeholder={inherited === undefined ? 'Standard' : String(inherited)}
      value={typed}
      onChange={(e) => {
        const next = e.target.value;
        setTyped(next);
        const n = Math.round(Number(next));
        if (next === '') onChange(undefined);
        else if (n >= min && n <= max) onChange(n);
      }}
      onBlur={() => {
        if (typed === '') return;
        const n = Math.min(max, Math.max(min, Math.round(Number(typed)) || min));
        setTyped(String(n));
        if (n !== value) onChange(n);
      }}
    />
  );
}

/** A colour from the picker, or typed as #f5c747. */
function ColourInput({ label, value, id, onChange }: { label: string; value: string; id?: string; onChange: (value: string) => void }) {
  const [typed, setTyped] = useState(value);
  useEffect(() => setTyped((old) => (hex(old) === value.toLowerCase() ? old : value)), [value]);
  return (
    <div className="flex min-w-0 flex-1 gap-2">
      <Input id={id} aria-label={id ? undefined : label} type="color" value={value} onChange={(e) => onChange(e.target.value)} className="w-14 shrink-0 cursor-pointer p-1" />
      <Input
        aria-label={`${label}, as a code`}
        value={typed}
        maxLength={7}
        spellCheck={false}
        className="min-w-0 flex-1 font-mono"
        onChange={(e) => {
          const next = e.target.value.trim();
          setTyped(next);
          // Three letters may be on their way to six, so they count once the field is left.
          if (next.replace('#', '').length === 6 && hex(next)) onChange(hex(next)!);
        }}
        onBlur={() => {
          const next = hex(typed);
          setTyped(next ?? value);
          if (next && next !== value.toLowerCase()) onChange(next);
        }}
      />
    </div>
  );
}
/** "F5C747", "#f5c747" and "#fc4" as #rrggbb. */
function hex(typed: string) {
  const letters = typed.replace('#', '').toLowerCase();
  if (/^[0-9a-f]{6}$/.test(letters)) return `#${letters}`;
  return /^[0-9a-f]{3}$/.test(letters) ? `#${[...letters].map((l) => l + l).join('')}` : null;
}

function ColourField({ label, value, start, fixed, onChange }: { label: string; value?: string; start: string; /** There is always one */ fixed?: boolean; onChange: (value?: string) => void }) {
  return (
    <Field label={label}>
      {(field) => (
        <div className="flex gap-2">
          {value ? (
            <>
              <ColourInput id={field.id} label={label} value={value} onChange={onChange} />
              {!fixed && (
                <Button type="button" variant="outline" onClick={() => onChange(undefined)}>
                  Standard
                </Button>
              )}
            </>
          ) : (
            <Button {...field} type="button" variant="outline" className="w-full" onClick={() => onChange(start)}>
              Choose a colour
            </Button>
          )}
        </div>
      )}
    </Field>
  );
}

const ALIGN = [
  ['left', 'Left', AlignLeft],
  ['center', 'Centre', AlignCenter],
  ['right', 'Right', AlignRight],
] as const;

export function LookFields({ own, settings, device, accent, onDevice, onChange }: {
  own?: Look;
  settings: Setting[];
  device: Device;
  accent: string;
  onDevice: (device: Device) => void;
  onChange: (look: Look) => void;
}) {
  const look = own ?? { all: {}, phone: {} };
  const phone = device === 'phone';
  const style = phone ? look.phone : look.all;
  const wide: Style = phone ? look.all : {};
  const set = (changes: Style) => {
    // A setting that is cleared is left out, so that it follows the rest of the store again.
    const next = Object.fromEntries(Object.entries({ ...style, ...changes }).filter(([, v]) => v !== undefined && v !== ''));
    onChange(phone ? { ...look, phone: next } : { ...look, all: next });
  };
  const has = (setting: Setting) => settings.includes(setting);
  const [words, back] = [style.color ?? wide.color, style.background ?? wide.background];
  const hardToRead = words && back && contrast(words, back) < 4.5;
  const standard = phone ? 'Same as on a computer' : 'Standard';
  return (
    <Stack>
      <div className="space-y-1.5">
        <ToggleGroup type="single" variant="outline" aria-label="Where this look is for" className="w-full" value={device} onValueChange={(next) => next && onDevice(next as Device)}>
          <ToggleGroupItem value="computer" className="flex-1">
            <Monitor /> Computer
          </ToggleGroupItem>
          <ToggleGroupItem value="phone" className="flex-1">
            <Smartphone /> Phone
          </ToggleGroupItem>
        </ToggleGroup>
        <p className="text-xs text-muted-foreground">{phone ? 'Only what should be different on a phone.' : 'Also used on phones, unless you set something else there.'}</p>
      </div>
      {has('size') && <NumberField label="Size" unit="px" min={8} max={200} value={style.size} inherited={wide.size} onChange={(size) => set({ size })} />}
      {has('font') && (
        <SelectField label="Font" value={style.font ?? ''} onChange={(e) => set({ font: (e.target.value || undefined) as Style['font'] })}>
          <option value="">{standard}</option>
          {FontOptions()}
        </SelectField>
      )}
      {has('weight') && (
        <SelectField label="Thickness" value={style.weight ?? ''} onChange={(e) => set({ weight: (e.target.value || undefined) as Style['weight'] })}>
          <option value="">{standard}</option>
          <option value="normal">Normal</option>
          <option value="medium">Medium</option>
          <option value="bold">Thick</option>
        </SelectField>
      )}
      {has('background') && <ColourField label="Colour behind it" value={style.background} start={wide.background ?? accent} onChange={(background) => set({ background })} />}
      {has('color') && <ColourField label="Colour of the text" value={style.color} start={wide.color ?? accent} onChange={(color) => set({ color })} />}
      {has('background') && has('color') && hardToRead && (
        <p role="status" className="rounded-md bg-muted px-3 py-2">
          The text is hard to read on this colour. Make one of them lighter or darker.
        </p>
      )}
      {has('align') && (
        <Field label="Place">
          {(field) => (
            <ToggleGroup {...field} type="single" variant="outline" aria-label="Place" className="w-full" value={style.align ?? ''} onValueChange={(align) => set({ align: (align || undefined) as Style['align'] })}>
              {ALIGN.map(([value, label, Icon]) => (
                <ToggleGroupItem key={value} value={value} aria-label={label} className="flex-1">
                  <Icon />
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          )}
        </Field>
      )}
      <div className="grid grid-cols-2 gap-3">
        {has('above') && <NumberField label="Above" unit="px" min={0} max={400} value={style.above} inherited={wide.above} onChange={(above) => set({ above })} />}
        {has('below') && <NumberField label="Below" unit="px" min={0} max={400} value={style.below} inherited={wide.below} onChange={(below) => set({ below })} />}
        {has('width') && <NumberField label="Width" unit="%" min={5} max={100} value={style.width} inherited={wide.width} onChange={(width) => set({ width })} />}
      </div>
      {Object.keys(style).length > 0 && (
        <Button type="button" variant="outline" onClick={() => onChange(phone ? { ...look, phone: {} } : { ...look, all: {} })}>
          {phone ? 'Same as on a computer' : 'Back to standard'}
        </Button>
      )}
    </Stack>
  );
}
