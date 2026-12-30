# Fields of a theme

Every section and block of a [theme](themes.md), with the values it can have. This page is written from the checks in the code, so it is always complete. A value that breaks a limit is refused. Unless a usual value is given, a field that you leave out is empty.

An address starts with `/` for a page of the store, such as `/products`, or with `https://`. The address of a photo or video always starts with `https://`. Leave the fields that end in `_id` or `_ids` empty, because every store has its own.

## Sections

All sections have a `type` and these:

- `title`: text, up to 80 letters
- `tone`: `none`, `soft`, `brand`, `second`, `contrast`, usually `"none"`. The colour behind it
- `wide`: `true` or `false`, usually `false`. From one side of the screen to the other
- `styles`: the look of its parts, see [Styles of one element](#styles-of-one-element)

### `collection`

- `collection_id`: text
- `limit`: whole number, 1 to 24, usually `8`
- `per_row`: whole number, 2 to 6, usually `4`
- `layout`: `grid`, `row`, `spotlight`, `list`, `side`, `uneven`, usually `"grid"`

### `collections`

- `collection_ids`: list of up to 24 texts. Empty shows the ones in the menu
- `per_row`: whole number, 2 to 6, usually `4`
- `layout`: `tiles`, `overlay`, `circles`, `names`, `mosaic`, `row`, `wide`, `pills`, `arches`, usually `"tiles"`

### `products`

- `per_row`: whole number, 2 to 6, usually `4`
- `layout`: `grid`, usually `"grid"`

### `banner`

- `text`: text, up to 300 letters
- `image_url`: address of a photo, or empty
- `more_images`: list of up to 2 addresses of photos. For the layouts with two or three photos
- `button_text`: text, up to 40 letters
- `button_url`: address
- `layout`: `photo`, `side`, `side-left`, `center`, `middle`, `card`, `overlap`, `halves`, `halves-left`, `arch`, `circle`, `duo`, `mosaic`, `poster`, `strip`, `frame`, `tall`, `plain`, `headline`, `boxed`, usually `"photo"`

### `story`

- `text`: text, up to 2000 letters
- `image_url`: address of a photo, or empty
- `image_side`: `left`, `right`, usually `"left"`
- `button_text`: text, up to 40 letters
- `button_url`: address
- `layout`: `side`, `overlap`, `panel`, `cover`, `stack`, `arch`, `wide`, `offset`, usually `"side"`

### `text`

- `text`: text, up to 2000 letters
- `align`: `left`, `center`, usually `"center"`
- `button_text`: text, up to 40 letters
- `button_url`: address
- `layout`: `plain`, `statement`, `columns`, `card`, `ruled`, `quote`, usually `"plain"`

### `points`

- `items`: list of up to 8, each with the fields below
  - `title`: text, up to 80 letters
  - `text`: text, up to 300 letters
  - `icon`: an icon, or empty
- `layout`: `columns`, `cards`, `icons`, `strip`, `side`, `big`, usually `"columns"`

### `questions`

- `items`: list of up to 20, each with the fields below
  - `question`: text, up to 200 letters
  - `answer`: text, up to 2000 letters
- `layout`: `lines`, `cards`, `side`, `open`, usually `"lines"`

### `photos`

- `images`: list of up to 12 addresses of photos
- `per_row`: whole number, 2 to 6, usually `3`
- `layout`: `grid`, `mosaic`, `row`, `masonry`, `strip`, `pair`, `arches`, usually `"grid"`

### `quotes`

- `from`: `own`, `reviews`, usually `"own"`. `reviews` shows the newest approved reviews with four or five stars
- `items`: list of up to 12, each with the fields below
  - `quote`: text, up to 600 letters
  - `name`: text, up to 80 letters
  - `image_url`: address of a photo, or empty
- `layout`: `cards`, `big`, `row`, `wall`, `side`, usually `"cards"`

### `numbers`

- `items`: list of up to 6, each with the fields below
  - `value`: text, up to 20 letters
  - `label`: text, up to 120 letters
- `layout`: `row`, `cards`, `big`, usually `"row"`

### `steps`

- `items`: list of up to 6, each with the fields below
  - `title`: text, up to 80 letters
  - `text`: text, up to 300 letters
- `layout`: `row`, `list`, `cards`, usually `"row"`

### `logos`

- `images`: list of up to 12 addresses of photos
- `layout`: `row`, `grid`, `boxes`, usually `"row"`

### `ticker`

- `items`: list of up to 8, each with the fields below
  - `text`: text, up to 120 letters
- `layout`: `line`, `large`, `outline`, usually `"line"`

### `countdown`

- `text`: text, up to 300 letters
- `ends_at`: a moment such as `2027-01-31T18:00:00+05:30`, or empty. The section is gone after this moment
- `image_url`: address of a photo, or empty
- `button_text`: text, up to 40 letters
- `button_url`: address
- `layout`: `bar`, `big`, `photo`, usually `"bar"`

### `contact`

- `text`: text, up to 2000 letters
- `image_url`: address of a photo, or empty
- `layout`: `columns`, `card`, `photo`, usually `"columns"`

### `video`

- `text`: text, up to 2000 letters
- `url`: address
- `button_text`: text, up to 40 letters
- `button_url`: address
- `layout`: `wide`, `side`, `frame`, usually `"wide"`

### `part`

- `name`: `product`, `reviews`, `related`, `intro`, `collection_products`, `all_products`, `all_collections`, `cart`, `account`, `track`, `wishlist`, `thanks`

### `free`

- `columns`: list of 1 to 6, each with the fields below. Next to each other on a computer, under each other on a phone. `span` is the width compared with the others
  - `span`: whole number, 1 to 12, usually `1`
  - `blocks`: list of up to 20 blocks
  - `tone`: `none`, `soft`, `brand`, `second`, `contrast`, usually `"none"`. The colour behind it
  - `background`: colour. A colour of its own behind the column, instead of `tone`
  - `center`: `true` or `false`, usually `false`. Puts everything in the column in its middle
- `middle`: `true` or `false`, usually `false`. Puts short columns halfway down the tall ones
- `gap`: `none`, `small`, `normal`, usually `"normal"`. The space between the columns
- `phone`: `stack`, `pairs`, `row`, usually `"stack"`. On a phone: under each other, two in a row, or a row that is pushed sideways

## Blocks

These go into the columns of a `free` section. All blocks have a `type`, and a `look` with `all` and `phone`, which are styles.

### `heading`

- `text`: text, up to 200 letters

### `text`

- `text`: text, up to 5000 letters

### `image`

- `url`: address
- `alt`: text, up to 200 letters
- `link`: address

### `button`

- `text`: text, up to 40 letters
- `url`: address
- `kind`: `solid`, `outline`, usually `"solid"`

### `video`

- `url`: address. On YouTube or Vimeo, or an .mp4 file

### `product`

- `product_id`: text, up to 100 letters

### `collection`

- `collection_id`: text, up to 100 letters

### `tile`

- `title`: text, up to 80 letters
- `text`: text, up to 300 letters
- `image_url`: address of a photo, or empty
- `button_text`: text, up to 40 letters
- `button_url`: address
- `place`: `on`, `under`, usually `"on"`. The words on the photo, or under it
- `shape`: `square`, `tall`, `wide`, usually `"tall"`

### `icon`

- `icon`: an icon, or empty
- `title`: text, up to 80 letters
- `text`: text, up to 300 letters

### `list`

- `text`: text, up to 2000 letters. One thing on each line
- `icon`: an icon, or empty

### `quote`

- `text`: text, up to 600 letters
- `name`: text, up to 80 letters

### `number`

- `value`: text, up to 20 letters
- `text`: text, up to 120 letters

### `photos`

- `images`: list of up to 12 addresses of photos

### `questions`

- `items`: list of up to 12, each with the fields below
  - `question`: text, up to 200 letters
  - `answer`: text, up to 2000 letters

### `social`

Links to the Instagram, WhatsApp, email and phone of the store.

No fields of its own.

### `line`

No fields of its own.

### `space`

- `height`: whole number, 4 to 300, usually `40`

## Styles of one element

```json
{ "styles": { "title": { "all": { "size": 48 }, "phone": { "size": 32 } } } }
```

The elements are `box`, `title`, `text`, `button`, `image`, `item_title`, `item_text`. `box` is the section itself. `phone` only needs what is different on a phone. A style can have:

- `size`: whole number, 8 to 200. Of the letters, in pixels
- `weight`: `normal`, `medium`, `bold`
- `font`: a font
- `color`: colour
- `background`: colour
- `align`: `left`, `center`, `right`
- `above`: whole number, 0 to 400. Space above, in pixels
- `below`: whole number, 0 to 400
- `width`: whole number, 5 to 100. Percent of the room there is

## Icons

`truck`, `shield`, `leaf`, `heart`, `star`, `gift`, `clock`, `refresh`, `wallet`, `phone`, `message`, `mail`, `pin`, `store`, `package`, `sparkles`, `hand`, `award`, `sun`, `flame`, `droplet`, `scissors`, `recycle`, `check`

## Fonts

`body`, `modern`, `classic`, `bold`, `instrument`, `figtree`, `work`, `archivo`, `manrope`, `karla`, `nunito`, `mukta`, `syne`, `anton`, `baloo`, `eczar`, `rozha`, `cormorant`, `caslon`, `fraunces`
