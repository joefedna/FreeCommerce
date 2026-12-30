# Themes

A theme gives a store its character: colours, fonts, shapes, a home page and more pages. It is one JSON file. Anyone can make one, upload it to their store and share it.

A theme cannot run code. The store draws everything itself from values that it checks, and refuses styles that could send visitors to another website. That makes it safe to try a theme that somebody else made.

## Start

The quickest way is with a coding agent, such as Claude Code, Codex or Cursor:

1. In the dashboard, open **Build > Themes** and press **Make with a coding agent**. Say what you want, and copy the prompt. It has this whole guide in it.
2. Paste it into your agent. It writes one file.
3. Press **Upload theme**. If something is wrong, the store says what and where. Give that message to your agent.
4. Look at the preview, and put it on. Upload it again with the same `id` to replace it.

To write one by hand, start from [monsoon.theme.json](examples/monsoon.theme.json), a complete example, and give it a new `id`.

## The file

```json
{
  "format": "freecommerce-theme",
  "version": 1,
  "id": "my-theme",
  "name": "My theme",
  "palettes": [{ "id": "day", "name": "Day", "accent": "#1f4b43" }]
}
```

This is already a theme. Everything else is optional, and what you leave out looks like a plain store. A file can have up to 600 KB.

| Field | |
| --- | --- |
| `format`, `version` | Always `"freecommerce-theme"` and `1` |
| `id` | Small letters, numbers and hyphens. A store has one theme with each `id`, and the ones that come with the store cannot be replaced: `plain`, `gallery`, `haveli`, `khadi`, `almanac`, `varsity`, `mithai`, `atelier`, `circuit`, `commune`, `linen`, `north`, `mono`, `toolbox`, `pantry`, `clinic`, `kanjivaram`, `phulkari`, `backwater`, `bandhani`, `chowk`, `utsav`, `botanica`, `harvest`, `vaidya`, `tide`, `noir`, `solitaire`, `maison`, `oud`, `matinee`, `roastery`, `slab`, `neon`, `pulse`, `pop`, `crayon`, `nimbus`, `fetch`, `confetti` |
| `name`, `description` | What people see when they choose. Up to 60 and 300 letters |
| `author`, `website`, `license`, `release` | Who made it, and your own number for the version, such as `1.2.0`. Up to 80 letters, an address, 60 and 20 letters |
| `palettes` | One to eight sets of colours. The first is the one it starts with |
| `look` | Fonts and shapes |
| `css` | Extra styles |
| `home` | The home page |
| `templates` | Product pages, collection pages and the others that every store has |
| `pages` | Pages to add, such as "Our story" |

Fields that are not in this list are refused, so that a typing mistake does not go unnoticed.

## Colours

```json
{
  "id": "slate",
  "name": "Slate",
  "theme": "light",
  "accent": "#1f4b43",
  "colors": { "background": "#eef2f3", "surface": "#dde5e7", "text": "#16242a", "quiet": "#4a5c63", "line": "#bccacd", "second": "#f4c22b" }
}
```

Write colours as `#rrggbb`.

| | |
| --- | --- |
| `theme` | `light` or `dark`, to match the background. Browsers draw fields and scroll bars to match |
| `accent` | Buttons and brand sections. The letters on it become black or white by themselves |
| `background` | The page |
| `surface` | Behind photos, soft sections and the footer |
| `text`, `quiet` | Text, and text that matters less |
| `line` | Borders |
| `second` | Sections in a second colour |

Text has to be easy to read, or the theme is refused: `text` needs a contrast of 4.5 on `background` and `surface`, and `quiet` needs 4.5 on `background` and 4 on `surface`. You do not have to check the letters on `accent` and `second`, because the store makes them black or white.

## Look

```json
{ "heading_font": "fraunces", "corners": "soft", "character": { "body_font": "figtree", "buttons": "pill" } }
```

`corners` is `round`, `soft` or `square`. `character` has these, with the usual value first:

| | |
| --- | --- |
| `body_font` | A font, `body` |
| `heading_weight` | `semibold`, `light`, `normal`, `medium`, `bold`, `black` |
| `heading_size` | `normal`, `small`, `large`, `huge` |
| `heading_case` | `normal`, `capitals` |
| `heading_spacing` | `tight`, `normal`, `wide` |
| `buttons` | `same` (as `corners`), `pill`, `square`, `line`, `raised` |
| `photos` | The shape of product photos: `square`, `portrait`, `tall`, `wide` |
| `cards` | How products are shown: `plain`, `center`, `boxed`, `raised`, `line`, `overlay` |
| `lines` | `thin`, `thick` |
| `space` | `normal`, `compact`, `airy` |
| `width` | `normal`, `narrow`, `wide` |
| `edge` | Along the header and footer: `none`, `scallop`, `zigzag`, `stitch`, `double`, `checks` |
| `header` | `search`, `inline`, `center`, `brand` |
| `footer` | `columns`, `center`, `brand`, `large` |
| `product` | The photos on a product page: `thumbs`, `left`, `stack`, `pairs` |
| `details` | The description of a product: `open`, `folded` |

Fonts: `body`, `modern`, `instrument`, `figtree`, `work`, `manrope`, `karla` and `nunito` are plain. `archivo`, `bold`, `anton` and `syne` are strong. `baloo` is round. `classic`, `cormorant`, `caslon`, `fraunces`, `eczar` and `rozha` have serifs. `mukta`, `baloo`, `eczar` and `rozha` also draw Hindi. You can bring another font in `css`.

## Pages

A page is a list of sections, up to 30. Each has a `type`, and most have a `layout`:

| `type` | | `layout`, the usual one first |
| --- | --- | --- |
| `banner` | A photo with words | `photo`, `side`, `side-left`, `center`, `middle`, `card`, `overlap`, `halves`, `halves-left`, `arch`, `circle`, `duo`, `mosaic`, `poster`, `strip`, `frame`, `tall`, `plain`, `headline`, `boxed` |
| `collection` | Products of one collection | `grid`, `row`, `spotlight`, `list`, `side`, `uneven` |
| `products` | All products | `grid` |
| `collections` | The collections | `tiles`, `overlay`, `circles`, `names`, `mosaic`, `row`, `wide`, `pills`, `arches` |
| `story` | Photo and text | `side`, `overlap`, `panel`, `cover`, `stack`, `arch`, `wide`, `offset` |
| `text` | Text | `plain`, `statement`, `columns`, `card`, `ruled`, `quote` |
| `points` | Short points with icons | `columns`, `cards`, `icons`, `strip`, `side`, `big` |
| `questions` | Questions and answers | `lines`, `cards`, `side`, `open` |
| `photos` | Photos | `grid`, `mosaic`, `row`, `masonry`, `strip`, `pair`, `arches` |
| `quotes` | What customers say, or the newest good reviews with `"from": "reviews"` | `cards`, `big`, `row`, `wall`, `side` |
| `numbers` | Numbers | `row`, `cards`, `big` |
| `steps` | Steps | `row`, `list`, `cards` |
| `logos` | Logos | `row`, `grid`, `boxes` |
| `ticker` | A line that moves | `line`, `large`, `outline` |
| `countdown` | Time until a moment | `bar`, `big`, `photo` |
| `contact` | Contact details of the store | `columns`, `card`, `photo` |
| `video` | A video | `wide`, `side`, `frame` |

Every section can have a `title`, a `tone` for the colour behind it (`none`, `soft`, `brand`, `second`, `contrast`) and `"wide": true` to reach both sides of the screen. `brand` is the accent, and `contrast` is the colour of the text with letters in the colour of the page. For any other colour, use `"styles": { "box": { "all": { "background": "#f3e3d3" } } }` in place of a `tone`: letters, cards and buttons on it stay readable. Such a colour does not change with the palette. Shoppers do not see a section that has nothing to show, such as reviews in a store without any.

`free` is a row of up to six columns, each with a `span` for its width, an optional `tone` or `background`, and a list of `blocks`: `heading`, `text`, `image`, `button`, `video`, `product`, `collection`, `tile`, `icon`, `list`, `quote`, `number`, `photos`, `questions`, `social`, `line`, `space`.

All fields of every section and block, with their limits, are in [Fields of a theme](theme-fields.md).

`home` has a `hero`, which is the banner at the top, and up to 30 `sections`. The hero has a `layout` of the type `banner`, `wide`, a `title` (up to 120 letters), a `text` (300), a `button_text` (40) and a `button_url`. It has no other fields:

```json
{ "hero": { "layout": "overlap", "title": "Made for the wet months" }, "sections": [{ "type": "collection", "limit": 4 }] }
```

There can be up to 20 `pages`. Each has a `slug`, a `title` (up to 120 letters), a `text` that says what the page is for (120), `sections`, and `"show_title": false` when a section shows the title already. The owner chooses whether to add them. You can link to them with `/pages/` and the slug: in a store without that page, the link is left out.

These pages are in every store, so you can always link to them: `/products`, `/collections`, `/cart`, `/account`, `/track` and `/wishlist`.

`templates` changes the pages that every store has. What the store draws itself on them is a section of the type `part`. Put other sections around it:

```json
{ "product": [{ "type": "part", "name": "product" }, { "type": "quotes", "from": "reviews" }, { "type": "part", "name": "related" }] }
```

The first part of each page is always there, even if you leave it out. The others are up to you.

| Page | Parts |
| --- | --- |
| `product` | `product`, `reviews`, `related` |
| `collection` | `collection_products`, `intro` |
| `products` | `all_products` |
| `collections` | `all_collections` |
| `cart` | `cart` |
| `confirmed` | `thanks` |
| `account` | `account` |
| `track` | `track` |
| `wishlist` | `wishlist` |

### What stays with the store

A theme is for many stores, so write text that any owner can keep or replace. Leave these empty, and the store fills them:

- **Photos.** The store puts its own there. You can give the `https://` address of a photo, but it has to stay online
- **`collection_id`, `collection_ids` and `product_id`.** The store uses its own collections
- **What the owner wrote.** Their own words and photos stay when they put on a theme, where the new page has a place for them

## Styles

`css` is for what the fields above cannot do, up to 200 KB. It is used on the pages of the store, and never in the checkout or the dashboard.

| Use | |
| --- | --- |
| `.store-header`, `.store-name`, `.store-announcement`, `.store-main`, `.store-footer` | The frame of the store |
| `[data-section="story"]` | Every section of a type. The banner at the top of the home page is `banner`. Photos in a section are `img` |
| `[data-section="story"][data-layout="arch"]` | With one layout |
| `var(--background)`, `var(--foreground)`, `var(--surface)`, `var(--second)`, `var(--brand)`, `var(--border)` | The colours that are on now. Use these, so that all palettes work |

Other class names can change with any version. Do not build on them.

These are refused:

- `@import`, `@namespace` and `@charset`
- `url()` with anything but `data:image/...`, `data:font/...` or `#id`
- `image-set()`, `src()`, `expression()` and `behavior`
- HTML, such as `</style>`

To bring a font, put it into the file:

```css
@font-face { font-family: "Mine"; src: url(data:font/woff2;base64,...) format("woff2"); font-display: swap; }
.store-main h1, .store-main h2 { font-family: "Mine", serif; }
```

## Through the API

With an admin key:

```bash
curl -X POST https://your-store.com/v1/themes -H "Authorization: Bearer sk_..." -H "Content-Type: application/json" --data @my.theme.json
```

`GET /v1/themes` lists the themes, and `DELETE /v1/themes/{id}` deletes one that was uploaded. A store that wears it keeps its look.

## Before you share it

- Try every palette, on a phone and a computer
- Look at the product page, a collection and the cart, not only the home page
- Try it in a store with three products and with thirty
- Add `author` and `license`. The license is your choice, also when you started from the example

## Versions of the format

A theme for version 1 keeps working. New fields can be added to version 1, and older stores refuse a theme that uses them. If something has to work in another way, the number becomes 2, and stores read both.

To add a theme to the ones that come with FreeCommerce, open a pull request that adds it in `src/lib/themes/`.
