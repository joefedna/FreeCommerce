# Changelog

## 0.3.0 (unreleased)

- The project is now called FreeCommerce. See the note on upgrading below
- The license is now the GNU Affero General Public License, version 3. Whoever offers a changed version over the internet has to offer its source. Copies released before stay under the MIT License
- Security: with a `SECRETS_KEY`, the keys of payment gateways, email, WhatsApp, couriers, the assistant and webhooks are encrypted in the database, also those saved before. See [SECURITY.md](SECURITY.md)
- New storefront, checkout and dashboard, made with Next.js and shadcn/ui, for phones, tablets and computers. They replace the separate `example/` and `admin/` projects. Old links keep working
- Storefront pages are rendered on the server, so search engines and link previews can read them
- Runs on Railway or your own server too, from a `Dockerfile`, on Cloudflare's open-source runtime. See the README for what is experimental about it
- Deploy to Cloudflare button. The storefront and dashboard now run from the same Worker as the API, at `/` and `/admin`
- New stores are set up in the browser at `/setup`: your account, your store, how you sell, and email. On Cloudflare this needs the `SETUP_CODE` secret, which also recovers a lost password. On Railway and your own server no code is needed during the first hour
- New stores start filled: a home page with slides, eight sample products in three collections, a footer with contact details, and pages about shipping, returns, privacy and terms. The dashboard lists what is left to do. Samples carry a badge on the Products, Collections and Build pages until you change them, and one button on each page removes the ones that are left. Stores that already run stay as they are
- Staff accounts with six roles, two of them only for the point of sale, a list of recent changes, and API keys that can be made and deleted
- Email through Cloudflare, connected when you deploy. Or for free through your own Gmail, without a domain. Or through Resend, Brevo, ZeptoMail, Amazon SES, SendGrid, Mailgun, Postmark or MailerSend. Stores that use Resend keep working
- A Notifications page, with a switch for each email that the store sends. Staff invitations are emailed, and staff who forgot their password can get a link for a new one
- The dashboard has a page for shipping rates and couriers, one for the assistant, and one for developers with the API keys and webhooks. Return settings are on the Returns page, locations are a tab of Inventory, and the sitemap and product feed are on Settings
- An Updates page, which shows how many updates your store is behind and how to get them
- API keys no longer open the dashboard or the point of sale. Without an account, use **Forgot password** and the setup code to make one
- Stores without email can send customers a sign-in link and order updates on WhatsApp by hand
- PhonePe and Paytm payment gateways
- UPI QR code payments without a gateway, which staff approve on the Orders page. Customers can add a screenshot of the payment
- The Orders page has tabs: waiting for you, to send, unpaid, shipped, delivered, canceled or refunded, and all. The API's list of orders takes several statuses at once, such as `status=paid,processing`
- Shipping rates by state, PIN code and weight, and courier booking through Shiprocket
- Send parcels yourself: choose the courier on the order and enter the tracking number, and the customer gets a link to follow it
- Automatic offers, buy X get Y, discounts per collection, and gift cards
- A full product editor: options with their variants, a price, photo, barcode, cost and weight for each variant, formatted descriptions, vendor, type, unit prices, scheduled publishing, and archived and unlisted products
- Products can be copied, and changed many at a time
- Stock has a history of every change, can be set aside, and can be ordered from suppliers
- Categories are now collections, at `/collections/...`. They can fill themselves by rules, keep the order you choose, and have texts for search engines. Old links lead to the new ones, and the API still calls them categories
- 40 themes with their own colours, fonts, shapes and pages, all shown with your own products. Three come with every store, and the others are in the theme store under Build, free for now. The one that a store already wears is added to it. You can upload your own, and copy a prompt that lets a coding agent such as Claude Code or Codex make one: see [docs/themes.md](docs/themes.md)
- A design assistant that makes a theme, writes a page or changes whatever you click on, with your own OpenRouter, OpenAI or Anthropic keys. Choose between three GPT and three Claude models, or let Optimal Model pick one for each request
- A Build page for themes, pages and menus. Over 100 ready-made elements, rows with up to six columns, and an editor for the menu at the top and the lists at the bottom. Product, collection, cart and account pages can be changed too
- Any colour behind a section, a column, a block or the banner at the top. Letters, cards and buttons on it get colours that can be read
- A logo as SVG or PNG, with its size on computers and phones
- The address of the store is found by itself, and no longer entered by hand
- An editor where you change your store on the page itself: type where the text stands, drag sections and blocks, build free-form sections with one to four columns, and give each element its own look on computers and phones. With undo, and a draft that shoppers do not see until you publish it. It replaces the Appearance page. New stores start with a clean, light page; stores that already run keep their look
- Your store is at the top of the dashboard's menu. It opens in a new tab
- The copyright notice at the bottom of every page can be changed or hidden, in the footer part of the editor
- Pages that are only text, such as policies, are written in Markdown with a toolbar and a preview, or by the assistant from what the store knows about itself. It marks what you still have to fill in. Pages from before keep their text
- Pages other than the home page can be designed in the same way, from a blank page or a ready About or landing page
- Size and colour options, digital downloads, and products that keep selling when out of stock
- A point of sale at `/pos`: scan or tap products, custom items, discounts, cash, UPI, card and split payments, printed bills, returns and exchanges, cash drawers, PINs, a screen for the customer, and selling without network
- Orders by phone, and payment links
- Every empty list says what belongs in it, with buttons for what to do next
- Cash on delivery is now turned on under Payments
- Returns, several stock locations, credit notes and GSTR-1 files
- Order updates by WhatsApp
- Light or dark storefront with your colour, logo and home page text
- Sitemap, Google product feed and share links with pictures

To send email through Cloudflare from an existing store, `wrangler.jsonc` needs the new `send_email` entry.

To upgrade a live store that was set up from the command line, run `npm run build` before you deploy, and add a `SETUP_CODE` secret. Your keys keep working. Add a `SECRETS_KEY` too, or the keys of your payment gateway stay unencrypted: see [SECURITY.md](SECURITY.md). If you changed the files in `example/` or `admin/`, keep a copy: your changes have to be made again in `app/` and `components/`.

The new name changes three things that a store which already runs has to know about:

- `name` and `bucket_name` in `wrangler.jsonc` are now `freecommerce` and `freecommerce-files`. Keep your own names there, or Cloudflare makes a new store without your orders and photos.
- Webhooks that your store sends are signed in `X-FreeCommerce-Signature`, with `X-FreeCommerce-Timestamp` and `X-FreeCommerce-Delivery-Id`. These were `X-Merchant-...` before.
- `scripts/init.ts` reads `STORE_URL` instead of `MERCHANT_URL`. Everyone who is signed in has to sign in once more, and carts in customers' browsers start empty.

## 0.2.0 (2026-12-29)

- Categories, search, filters, sorting, photo galleries, tags, sale prices and product reviews
- Cash on delivery, free shipping above an amount, and GST rates and HSN codes per product
- Printable GST invoices with CGST and SGST or IGST
- Customer sign-in by email code, order history and order tracking
- Order emails and unfinished-checkout reminders through Resend
- Product import and export in Shopify's CSV format
- Admin pages for sales, categories, discounts, reviews and policy pages
- A complete example storefront. Its settings moved from `src/api.js` to `src/config.js`
- Canceled orders put their items back in stock
- Security: the platform sign-in link is emailed, and is no longer shown on the page of a live store
- Security: draft products can no longer be read with the public key

Existing stores are upgraded when they first run this version.

## 0.1.0 (2026-12-29)

First release.

- Payment gateways as separate modules, with Razorpay and Cashfree built in
- Admin pages to connect a gateway, set up its webhook, and set GST and shipping rates
- Hosted checkout page for Indian addresses, with prices in rupees
- Refunds through the gateway that took the payment
- Missed webhooks, late payments and duplicate payments handled automatically
