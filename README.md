# FreeCommerce

**An open-source store backend for India. Choose your payment gateway, enter its keys, start selling.**

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/joefedna/FreeCommerce)
[![Deploy on Railway](https://railway.com/button.svg)](https://railway.com/deploy/freecommerce?utm_medium=integration&utm_source=button&utm_campaign=freecommerce)

> [!IMPORTANT]
> **On Cloudflare this requires the [Workers Paid plan](https://developers.cloudflare.com/workers/platform/pricing/), from $5 a month.** The free plan is only for trying it out. [Why](#put-your-store-online)
>
> It also runs on [Railway or your own server](#railway-or-your-own-server), without a Cloudflare account.

Storefront, checkout, orders, GST invoices and an admin dashboard, all in one Cloudflare Worker in your own account, or in one container. The pages are Next.js, React and shadcn/ui, and work on phones, tablets and computers. Razorpay, Cashfree, PhonePe, Paytm and a plain UPI QR code are built in. Each gateway is one file, so you can switch between them from the dashboard and add others without touching checkout.

- UPI, cards, netbanking and wallets through your own gateway account, and cash on delivery
- Prices in rupees with GST included, HSN codes, GST invoices, credit notes and GSTR-1 files
- Collections that you fill yourself or by rules (tag, price, type, stock and more), each with its own link, and a home page you put together from them
- Search, filters, sale prices and reviews
- Products with up to three options, a price, photo, barcode, cost and weight for each variant, vendor, type, formatted descriptions, and publishing at a set time
- Stock with a history of every change, units set aside, and orders to suppliers
- Shipping rates by state, PIN code and weight, and courier booking and labels through Shiprocket
- Discount codes, automatic offers, buy X get Y, and gift cards
- A point of sale at `/pos` for selling in a shop, with a barcode scanner, UPI QR codes, split payments, printed bills, exchanges and a cash drawer
- Digital downloads, orders by phone and payment links
- Returns, several stock locations, and staff accounts with six roles
- Customer accounts, order tracking, and order updates by email and WhatsApp
- Import from a Shopify CSV export, a sitemap and a Google product feed

One deployment is one store. For a second store, deploy the project again with another name.

[What it does not do](#what-it-does-not-do) compares it with Shopify and WooCommerce.

## Put your store online

You need:

- A Cloudflare account on the **[Workers Paid plan](https://developers.cloudflare.com/workers/platform/pricing/)**, from $5 a month. The store also deploys on the free plan, but only to try it out: that plan allows 10 ms of processing for a request, and many pages and signing in need more, so Cloudflare can show an error in their place. It also cannot email your customers
- [R2 turned on](https://dash.cloudflare.com/?to=/:account/r2) in that account, for photos and files. Cloudflare asks for a card, and the first 10 GB are free
- A GitHub or GitLab account

1. Press **Deploy to Cloudflare** above. It copies this project to your GitHub or GitLab account and creates the database and file storage.
2. For `SETUP_CODE`, make up a random text of at least 16 characters and save it somewhere safe. It proves the store is yours. For `SECRETS_KEY`, use another random text of at least 32 characters and save it too. It [encrypts the keys](SECURITY.md#encrypt-the-keys-in-your-database) of your payment gateway.
3. When it is deployed, open your new address. It takes you to `/setup`, which asks for the setup code, the name of your store, your email and password, and then how customers reach you and how you sell. After that the dashboard opens, and `/setup` leads there from then on.
4. Your store is already filled: a home page with slides, eight sample products in three collections, a footer, and pages about shipping, returns, privacy and terms. The dashboard lists what is left to do, and removes the sample products and collections with one button. Samples carry a badge until you change them. The Products, Collections and Build pages each have a button that removes theirs.
5. On **Payments**, choose a gateway, enter its keys and follow the webhook steps on the page.
6. On **Notifications**, set up [email](#email), so that customers get order updates and can sign in.

The sample pages about returns, privacy and terms follow what you enter at `/setup`. Read them before you open: they are a start, not legal advice. The sample photos were made for this project, and you may keep using them.

Your storefront is at `/` and the dashboard at `/admin`. To use your own domain, add it in Cloudflare under the Worker's **Settings > Domains & Routes**, then open the dashboard there and update the webhook address at your gateway. The store uses the new address in links and for search engines from then on.

If Cloudflare did not ask for `SETUP_CODE`, `/setup` shows how to add it. If you lose your password, **Forgot password** accepts the same code.

### From the command line

```bash
npx wrangler login
npm install && npm run build && npm run deploy
npx wrangler secret put SETUP_CODE
npx wrangler secret put SECRETS_KEY
```

### Updating

The **Updates** page of the dashboard shows how many updates your store is behind, what is in each one, and the steps for where it runs. The Dashboard page says so too. The list comes from freecommerce.in, which reads it from the newest push here. Your store asks for it when an admin opens the dashboard, and sends nothing about you or your store.

The button makes a copy that does not follow this project. To update, bring the new version into your repository, for example with `git pull --no-rebase --allow-unrelated-histories -X theirs https://github.com/joefedna/FreeCommerce main`, and push. Where you changed the same lines, this takes the new version, so check before you push that `name` and `bucket_name` in `wrangler.jsonc` are still the ones you had. With other names, Cloudflare makes a new, empty store. Cloudflare then deploys it. Your data is kept, and the database upgrades itself.

## Railway or your own server

The `Dockerfile` runs the same store on [workerd](https://github.com/cloudflare/workerd), the open-source runtime of Cloudflare Workers. The database, photos and files are kept in one folder, `/data`.

Know this before you choose it:

- Cloudflare calls the parts of workerd that keep files, serve the pages and run timed jobs **experimental**. An update can change them, so the version is fixed in `package.json`. Test a new one on a copy of your data
- The store runs in one place, on one volume. It is offline for some seconds during each deploy (about 7 in our test), and you cannot add replicas
- Cloudflare email only works on Cloudflare, so email goes through [another service](#email), such as your Gmail, Resend, ZeptoMail or Amazon SES. Set it up at `/setup` or later on the **Notifications** page. Until then you send order updates and sign-in links [yourself](#without-email)
- Backups are up to you. Turn them on before you take orders

### Railway

You need a paid plan, from $5 a month with $5 of use included. On the free plan the store sleeps when nobody visits, and timed jobs do not run. A quiet store used about 80 to 150 MB of memory in our test, which is $1 to $2 a month of that.

The quickest way is **Deploy on Railway** at the top. It sets up the volume, the health check and an address. When it runs, open that address: `/setup` asks for your email, a password and the name of your store. There is no code to copy.

To deploy your own copy instead:

1. Fork this project on GitHub. On Railway, make a new project from your fork. The first deploy fails, because the next steps are missing.
2. Add a volume to the service with the mount path `/data`.
3. On **Settings**, generate a domain under **Networking** and set the health check path to `/v1/setup`. Then deploy.
4. Open that address and set up your store.

Either way, turn on a daily backup on the **Backups** tab of the service, and add the variable [`SECRETS_KEY`](SECURITY.md#encrypt-the-keys-in-your-database), which encrypts the keys of your payment gateway.

Set your store up soon after the deploy. A store without an owner belongs to the first person who opens it, so it can only be set up during the first hour after it starts. Restart the service to get another hour. Once it has an owner, nobody can set it up again.

For your own domain, add it on Railway, set the variable `PUBLIC_URL` to it (`https://shop.example.in`), and update the webhook address at your gateway.

### Your own server

```bash
docker build -t freecommerce .
docker run -d --name store --restart unless-stopped \
  -p 127.0.0.1:8080:8080 -v store-data:/data \
  -e PUBLIC_URL=https://shop.example.in \
  -e SECRETS_KEY=... \
  freecommerce
```

Make the `SECRETS_KEY` with `openssl rand -hex 32`, and keep it somewhere other than the volume.

Then open that address and set up your store within an hour. After that, restart the container first. If you would rather have a code asked for, set `SETUP_CODE`.

Put a web server with HTTPS in front, such as Caddy, nginx or Traefik, and do not open port 8080 to the internet. The store counts requests by the last address in `X-Forwarded-For`, which that server has to add. If it uses another header, name it in `CLIENT_IP_HEADER`.

| Variable | |
| --- | --- |
| `SETUP_CODE` | At least 16 characters. **Forgot password** asks for it, so add it when you need that. If it is there from the start, `/setup` asks for it too, except on Railway during the first hour |
| `SECRETS_KEY` | At least 32 characters. [Encrypts the keys](SECURITY.md#encrypt-the-keys-in-your-database) of your payment gateway and other services |
| `PUBLIC_URL` | Needed, except on a Railway domain. The address customers open |
| `CLIENT_IP_HEADER` | `X-Forwarded-For`, or `X-Real-IP` on Railway |
| `PORT` | `8080` |

To back up, stop the container and copy the `store-data` volume. To update, pull the new version, build it and start it again with the same volume.

## Try it on your computer

You need Node.js 22 or later.

```bash
git clone https://github.com/joefedna/FreeCommerce
cd FreeCommerce && npm install
npm run dev
```

Open http://localhost:8787 and set up the store. No setup code is needed on your own computer.

For more demo products, and for orders, make an admin key under **Developer** and run `npx tsx scripts/seed.ts http://localhost:8787 sk_your_admin_key`.

## Payment gateways

| Gateway | Keys you need | Webhook |
| --- | --- | --- |
| Razorpay | Key ID, key secret, webhook secret | Add it in the Razorpay dashboard |
| Cashfree Payments | App ID, secret key, environment | Payment updates are automatic on https. Add it in the dashboard for refund updates |
| PhonePe Payment Gateway | Client ID, client version, client secret, environment | Add it in the PhonePe dashboard, with a username and password that you choose |
| Paytm Payment Gateway | Merchant ID, merchant key, environment | Add it in the Paytm dashboard |
| UPI QR code | Your UPI ID and the name on the account. No gateway account | None. You approve each payment |

See [docs/payment-gateways.md](docs/payment-gateways.md) for other Indian gateways that could be added.

Keys are checked with the gateway before they are saved, and secrets are never returned by the API. With a `SECRETS_KEY` they are [encrypted in the database](SECURITY.md#encrypt-the-keys-in-your-database). Without one they are saved as they are. Treat copies of the database as private either way.

One gateway is active at a time. After you switch, payments already in progress still finish on the old gateway, and refunds go through whichever gateway took the payment.

You can also connect a gateway through the API:

```bash
curl -X PUT http://localhost:8787/v1/payments/gateways/razorpay \
  -H "Authorization: Bearer sk_your_admin_key" \
  -H "Content-Type: application/json" \
  -d '{"credentials":{"key_id":"rzp_test_...","key_secret":"...","webhook_secret":"..."}}'

curl -X PUT http://localhost:8787/v1/payments/gateways/cashfree \
  -H "Authorization: Bearer sk_your_admin_key" \
  -H "Content-Type: application/json" \
  -d '{"credentials":{"environment":"test","app_id":"...","secret_key":"..."}}'
```

### Razorpay webhook

1. In the Razorpay dashboard, in the same mode as your keys, open **Account & Settings > Webhooks** and add a webhook.
2. URL: `https://your-domain/v1/webhooks/payments/razorpay`
3. Secret: the webhook secret you saved in the admin. This is not your key secret.
4. Events: `payment.captured`, `order.paid`, `refund.processed`, `refund.failed`

Test and live mode each need their own webhook.

### Cashfree webhook

On an https address, the store sends its webhook URL with every order, so payments need no setup. To receive refund updates, open **Payment Gateway > Developers**, add `https://your-domain/v1/webhooks/payments/cashfree`, and select the success payment, failed payment and refund events.

Before going live, whitelist the domain of this API with Cashfree. The checkout page is served from it.

### PhonePe webhook

1. In the PhonePe dashboard, in the same mode as your keys, open **Developer Settings > Webhook** and create one.
2. URL: `https://your-domain/v1/webhooks/payments/phonepe`
3. Username and password: the ones you saved in the admin.
4. Events: `checkout.order.completed`, `checkout.order.failed`, `pg.refund.completed`, `pg.refund.failed`

### Paytm webhook

In the Paytm dashboard, open the webhook settings under **Developer Settings** and add `https://your-domain/v1/webhooks/payments/paytm` for **Payment Status**. The store asks Paytm about refunds itself, every 15 minutes.

### UPI QR code

This needs no gateway account and has no gateway fee, but nobody confirms the payment for you:

1. Checkout shows a QR code with the amount and an order reference, and on phones, buttons that open a UPI app.
2. The customer pays, then enters the 12-digit UTR number from their app. They can add a screenshot, which only staff can see and which is deleted after you approve, or 30 days after you reject. The items stay reserved.
3. The payment appears on the **Orders** page, in the **Waiting for you** tab. **Look for the money in your bank or UPI app**, then approve it, which creates the order, or reject it with a note to the customer.

A UTR number or a screenshot from the customer does not prove a payment. Refunds are made by hand, from your own UPI app.

### Testing on your computer

Test payments work on localhost without a webhook, because the checkout page asks the gateway for the result when the payment window closes. To test webhooks, deploy the store or use an https tunnel and set `PUBLIC_URL` to its address. Razorpay blocks some tunnel domains, including ngrok.io, and suggests zrok.

### How an order gets confirmed

The browser and webhooks only prompt the store to check. The store then asks the gateway whether the order was paid, and creates one order however many times it is told. With the UPI QR code, a person on your staff answers that instead. A scheduled job runs every 15 minutes to catch missed webhooks and release stock from abandoned checkouts. If a customer pays twice for one checkout, the second payment is refunded automatically.

## GST and shipping

Set GST on the **Settings** page and rates on the **Shipping** page, or both with `PUT /v1/settings`:

```json
{
  "store_name": "My Store",
  "gst_rate_percent": 18,
  "shipping_rates": [
    { "id": "standard", "name": "Standard", "description": "5-7 days", "amount_cents": 4900, "free_above_cents": 99900 },
    { "id": "express", "name": "Express", "description": "1-2 days", "amount_cents": 14900 }
  ],
  "cod": { "enabled": true, "fee_cents": 4000, "max_order_cents": 500000 },
  "business": {
    "legal_name": "My Store Pvt Ltd",
    "gstin": "32AAAAA0000A1Z5",
    "address": "12 MG Road, Kochi 682016",
    "state": "Kerala",
    "invoice_prefix": "INV"
  },
  "abandoned_cart_emails": true
}
```

Prices and shipping include GST. The rate starts at 0, so **set it before you sell**. A product can have its own rate and HSN code, and the tax portion is saved on each order.

### GST invoices

An invoice is made when an order is marked shipped or delivered, or when you press the invoice button on an order. It splits CGST and SGST or IGST from your state and the delivery state. Invoice numbers run in order and restart each financial year. The seller's details are saved with each invoice, so later changes to your settings do not alter it.

Fill in your business details first. Without a GSTIN the document is not a tax invoice. **Have an accountant check your first invoices**, including the rates and HSN codes you entered. The store does not make e-invoices.

### Cash on delivery

Turn it on under **Payments**. The order is created unpaid, and marking it delivered records the payment. A cash order has no payment to refund through a gateway, so return the money yourself.

Fields ending in `_cents` hold **paise**: `79900` is ₹799.

## Email

Order updates, sign-in codes and checkout reminders are sent through [Cloudflare Email Service](https://developers.cloudflare.com/email-service/). Deploying connects it to your store, and there is no key to enter. Two things are left to do in Cloudflare:

1. **Choose the domain to send from.** Open **Compute > Email Service > Email Sending**, choose **Onboard Domain** and select your domain. It must use Cloudflare's DNS, and Cloudflare adds the records itself. From the command line: `npx wrangler email sending enable mystore.in`
2. **Change to the Workers Paid plan** to email customers. It includes 3,000 emails a month, then costs $0.35 per 1,000 ([pricing](https://developers.cloudflare.com/email-service/platform/pricing/)). The free plan only sends to addresses that you verified in your account.

Then open **Notifications > Email service**, enter an address on that domain, save, and send yourself a test. New Cloudflare accounts have a daily limit that grows with use.

You can choose another service on the same page, for example on the free plan. On Railway or your own server you need one of these.

**Without a domain, use your Gmail.** It is free and sends up to 100 emails a day, or 1,500 with Google Workspace ([Google's limits](https://developers.google.com/apps-script/guides/services/quotas)). An order can take several emails, so this is for small stores. The page shows a short script and the steps: you paste it into [Google Apps Script](https://script.google.com/home), deploy it as a web app that runs as you and that anyone can reach, and copy its address into the store. The script can send email as you, but not read any. Keep the address to yourself, because whoever has it can send email from your Gmail. To stop it, remove the deployment in Google.

**With a domain**, any of these:

| Service | What to enter |
| --- | --- |
| [Resend](https://resend.com) | API key |
| [Brevo](https://www.brevo.com) | API key |
| [ZeptoMail](https://www.zoho.com/zeptomail/) by Zoho | Send Mail token, and the country of your Zoho account |
| [Amazon SES](https://aws.amazon.com/ses/) | Access key of a user that has the permission `ses:SendEmail`, and the region |
| [SendGrid](https://sendgrid.com) | API key with the permission Mail Send |
| [Mailgun](https://www.mailgun.com) | API key, and the region of your domain |
| [Postmark](https://postmarkapp.com) | Server API token |
| [MailerSend](https://www.mailersend.com) | API token |

Verify your domain at the service first, and send yourself a test after you save. To add a service, describe it in `src/lib/mailers.ts` and `src/lib/mail-send.ts`.

### Choose what is sent

The **Notifications** page lists every email, and each has its own switch: staff invitations and password resets, customers' sign-in codes, each step of an order, refunds and returns, gift cards, bills, abandoned checkouts, and the news that goes to you. All of them stay off until you set up email. After that they are on, except the one about abandoned checkouts.

With email set up, **Forgot password** on the sign-in page of the dashboard sends a link that works for an hour. An invitation is emailed too, and you still see its link in case it does not arrive.

### Without email

The store works without email, and you send what matters yourself:

- **Staff**: inviting someone, and **Reset password** on the Staff page, make a link that you send them. If you forget your own password, use the setup code
- **Customers**: open the customer in the dashboard and press **Make a link** under **Sign-in link**. It works once, for 48 hours. Whoever opens it sees the orders and addresses of that customer, so only send it to a number or address you know is theirs. The number on an order can be typed by anyone. The account page of the store tells customers to ask you for a link, on WhatsApp if your store shows a number
- **Order updates**: an online order has a link that opens WhatsApp with the news typed in. Customers can also follow an order at `/track` with its number and their email address

Until email is set up none is sent. On localhost the sign-in code is shown on the page instead, and email sent through Cloudflare is only written to the terminal.

## Moving from Shopify or WooCommerce

On the **Products** page, choose **Import CSV** and pick a Shopify product export. Products are matched by handle, so importing again updates them. Photos keep pointing at their original address, so copy them over before you close the old store. A file can have up to 2,000 rows.

WooCommerce uses different columns, so rename them to match a file from **Export CSV** first.

## What it does not do

| Area | Missing |
| --- | --- |
| Admin | An app store |
| Products | Subscriptions, bundles, videos, Shopify's standard product categories |
| Selling | Other currencies and languages, SMS messages |
| Delivery | Booking and automatic updates from couriers other than Shiprocket |
| Point of sale | Card machines that take the amount from the till, cash drawers and printers without the print window of the browser, opening the page while there is no network |
| Tax | E-invoices. Businesses that must issue them need another tool |

## Collections and the home page

On **Collections**, add a group of products. Choose the products yourself, or set rules such as "tag is festive" and "price is less than ₹500", and products join and leave by themselves. Each collection has:

- A link to share, `/collections/its-name`. `/collections` lists them all, and links made for Shopify, such as `/collections/its-name/products/a-product`, work too
- An order: newest, best selling, price, name, or one you make by dragging
- An image, texts for search engines, a place in the menu, and collections inside it

## Designing the store

Everything is under **Build**: themes, pages and menus. **Open editor** shows your real store, and you change it right there. Changes are saved as a draft and can be undone. Shoppers see them when you press **Publish**.

**Themes.** A theme has colours, fonts, shapes, a home page and more pages, and every one is shown with your own products before you choose. What you wrote and your photos stay. Three come with every store: Plain, Gallery and Haveli.

**Theme store.** 37 more themes, in eight kinds: Indian, quiet, natural, luxury, bold, playful, vintage and practical. All of them are free for now, and the free ones are under the MIT License. **Add** copies one into your store, where it keeps working without the theme store. The list is hosted at freecommerce.in. Your store asks for it when you open the theme store or look at one of its themes, and sends nothing about you or your store. If a theme is sold, you buy it at freecommerce.in and enter the key that comes with it, and only that key is sent to check it. To use another list, set the variable `THEME_STORE_URL`. See `lib/theme-catalogue.ts` for what it has to answer.

**Your own theme.** Upload a file, or describe your store to the assistant. To get one made elsewhere, press **Make with a coding agent** and paste the prompt into Claude Code, Codex, Cursor or another agent. It has the whole [theme guide](docs/themes.md) in it.

**The editor**

- Click a heading, text or button and type
- Press **+** between two sections and choose from over 100 ready-made elements, each shown as a picture, or an empty row with one to six columns
- Drag sections and blocks, copy or remove them, or give a section another style and keep its words. This also works on a phone
- Give each element its own size, font, colour, place, space and width, and something else on phones where you need it
- Upload a logo as SVG or PNG, and set its size for computers and phones
- Make your own menu at the top, with links under links, and up to four lists of links at the bottom
- Change every page: the home page, product and collection pages, the cart, the account, and pages that you add

### The assistant

Say what you want, and the assistant changes the page. On a page that is only text, such as a policy, it writes the text or changes what is there, and you check it before you save. It can make a whole theme ("earthy tones and beige backgrounds for a modern furniture store"), write a page, or add and design a section with its words. Click anything on the page and press **Ask** to talk about that one thing, such as "use an editorial font here" and then "match this in the rest of the store". Press **+** and describe a section that is not there yet.

- It uses your own keys, which you enter under **Assistant**. One [OpenRouter](https://openrouter.ai/settings/keys) key gives you everything. Or connect [OpenAI](https://platform.openai.com/api-keys) and [Anthropic](https://platform.claude.com/settings/keys) separately, one or both
- Below each request you choose who does it: GPT-6.2 Sol, GPT-6.1 Terra or GPT-6 Luna, or Claude Opus 5.6, Sonnet 5.6 or Haiku 5.5. You can add any other model by its name
- Or let **Optimal Model** choose, within the models of OpenAI or of Claude. A small decision model, Jev, reads what you wrote: simple changes go to the cheapest model, parts of a page to the middle one, and design work to the best one. It comes with an OpenRouter key, or with a key of [TypeSafe](https://console.typesafe.ai/keys), who make Jev, next to your OpenAI or Anthropic key
- These companies charge you for what you use: in December 2026, about $0.02 for a theme with GPT-6.2 Sol, twice that with Claude Opus 5.6, and much less with Luna or Haiku
- Everything it does is one step in the draft that you can undo. It cannot publish
- It only does what the editor can do. It does not change products, prices, orders or settings, and it does not write code
- The design, what you write, and the names of products, collections and pages go to the company of the model, and to OpenRouter if you use it. When it writes a page of text, so do the name, address and contact details of your store, its delivery prices and its rules for returns and cash on delivery. With Optimal Model, what you write also goes to TypeSafe. Customers and orders do not

## Delivery and couriers

Under **Shipping**, each shipping rate can be limited to states or PIN codes and can grow with weight. You can also list PIN codes you do not deliver to. Where cash on delivery is off is set under **Payments**.

**To send parcels yourself**, open the order, choose the courier, enter the tracking number and press **Mark as shipped**. The list has Amazon Shipping, Blue Dart, Delhivery, DHL, DTDC, Ekart, FedEx, India Post, Professional Couriers, Shadowfax, Shree Maruti, Trackon and Xpressbees, and you can type any other. The customer gets the courier, the number and a link by email and on WhatsApp, and sees them in their account and at `/track`. Some couriers have no link to one parcel, so their page asks for the number. You mark the order as delivered yourself.

To book couriers from an order, connect Shiprocket under **Shipping > Courier settings** with the email and password of an **API user** (Shiprocket: Settings > API). The dashboard then shows prices, books the parcel and makes the label. Orders become shipped and delivered as the courier reports it.

## Point of sale

Open `/pos` on your store, on a computer, tablet or phone, and sign in with the email address and password of the dashboard. Every role but Catalog can sell. For people who only work in the shop there are two roles that open nothing else, **Store staff** and **Store manager**. See [Staff](#staff).

- **Sell**: tap products, search, or scan barcodes with a USB or Bluetooth scanner. Chrome can also read them with the camera on some devices. Add custom items with their own price and GST rate, change a price, give a discount, add a customer with a GSTIN, or send the items to an address
- **Take the payment** in cash with the change worked out, by UPI with a QR code that has the amount in it, by card or bank transfer, or with a gift card, and split it between them. The till cannot see UPI and card payments, so check them on your phone or card machine first
- **Bills** print on 58 or 80 mm paper through the print window of the browser, or go out by WhatsApp or email. They use the same invoice numbers as online orders
- **Orders**: find any order, also from online, take items back, and return the money or give store credit for an exchange. This needs the role Admin, Manager or Store manager
- **Register**: open the cash drawer with an amount, put cash in or take it out, count it at the end, and print the report
- **Several people** can share one till. Each chooses a PIN in the settings of the till, which opens the till and not the dashboard
- **Without network** an open till keeps selling for cash, UPI and card. The sales stay on the device and are sent when the network is back. Discount codes, gift cards and downloads need the network
- **A second screen** for the customer shows the cart and the QR code. Open it from the menu under your name

Each device has a register name, and a location if your store has more than one, so that stock is taken from the right place.

## Staff

Invite people on the **Staff** page and send them the link it makes. Each has a password and one of six roles:

| Role | Can do |
| --- | --- |
| Admin | Everything, including payments, settings and staff |
| Manager | Runs the shop and gives refunds |
| Orders | Orders, returns, shipping and customers, without refunds |
| Catalog | Products, collections and stock |
| Store manager | Only the point of sale: sells, changes prices, gives discounts, takes items back, sets up the bills and sees the sales of all registers |
| Store staff | Only the point of sale: sells at your prices, with your offers and discount codes, adds custom items, and opens and counts the cash drawer |

Store staff cannot take items back, change a price or give a discount of their own. When a customer needs one of these, a manager switches in at the same till with their PIN, and the sale stays where it is. If the manager lowers a price, they also take the payment.

## API reference

Every endpoint, including ones not listed below, is described at `/docs` on your store.

Send your key as `Authorization: Bearer <key>`. Interactive documentation is at `/docs` on your running API.

- `pk_...` → Public key. Can read active products, reviews and pages, create carts and check out.
- `sk_...` → Admin key. Full access to everything.

### Products

The public key can read active products. Everything else needs the admin key. Keys are for other software: the dashboard and the point of sale open only with an email address and a password. A store that has keys and no account yet gets one with the setup code, under **Forgot password**.

```bash
# Search and filter. Prices are in paise
GET /v1/products?q=tee&category=clothing&tag=cotton&min_price=10000&max_price=100000&in_stock=true&on_sale=true&sort=price_asc&limit=20&cursor=...
# sort: newest | price_asc | price_desc | title | best_selling | rating
# status=draft (admin only)

# Get one product by ID or slug
GET /v1/products/{id}

# Create product
POST /v1/products
{
  "title": "T-Shirt",
  "description_html": "<p>Premium <strong>cotton</strong> tee</p>",
  "vendor": "Kochi Cotton",
  "product_type": "T-shirt",
  "images": ["https://..."],
  "tags": ["cotton"],
  "category_ids": ["..."],
  "hsn_code": "6109",
  "gst_rate_percent": 5
}

# Update product
PATCH /v1/products/{id}
{"title": "Updated Title", "status": "draft"}

# Delete product (fails if variants have been ordered)
DELETE /v1/products/{id}

# Add variant
POST /v1/products/{id}/variants
{"sku": "TEE-BLK-M", "title": "Black / M", "price_cents": 79900, "compare_at_cents": 99900}

# Update variant
PATCH /v1/products/{id}/variants/{variantId}
{"price_cents": 89900}

# Delete variant (fails if ordered)
DELETE /v1/products/{id}/variants/{variantId}

# Copy a product
POST /v1/products/{id}/duplicate

# Change several products
POST /v1/products/bulk
{"ids": ["..."], "action": "add_tags", "value": "summer, sale"}
# action: active | draft | unlisted | archived | delete | add_tags | remove_tags | add_category | remove_category | vendor | type

# Shopify-format CSV
GET  /v1/products/export
POST /v1/products/import
```

### Collections, pages and reviews

In the API, collections are called categories.

```bash
GET    /v1/store                 # public: store name, collections, pages, cash on delivery
GET    /v1/categories            # public
POST   /v1/categories            {"name": "Hoodies", "parent_id": "...", "sort": "best_selling", "in_menu": true}
POST   /v1/categories            {"name": "Gifts under 500", "rules": {"match": "all", "conditions": [
                                   {"field": "tag", "op": "is", "value": "gifts"},
                                   {"field": "price", "op": "less_than", "value": "50000"}]}}
# field: tag | type | vendor | title | price | on_sale | in_stock
PATCH  /v1/categories/{id}
DELETE /v1/categories/{id}
GET    /v1/categories/{id}/products
PUT    /v1/categories/{id}/products   {"product_ids": ["..."]}   # which products, and their order

GET    /v1/pages                 # public
GET    /v1/pages/{slug}          # public
PUT    /v1/pages/{slug}          {"title": "Returns", "body": "## Refunds\n\nMarkdown"}
DELETE /v1/pages/{slug}

GET    /v1/reviews?product_id=   # public: approved reviews
POST   /v1/reviews               # signed-in customers who bought the product
PATCH  /v1/reviews/{id}          {"status": "approved"}
DELETE /v1/reviews/{id}
```

Reviews appear in the store only after you approve them.

### Customer accounts

```bash
POST  /v1/account/login          {"email": "buyer@example.com"}   # sends a 6-digit code
POST  /v1/account/verify         {"email": "...", "code": "123456"}   # returns a customer token
POST  /v1/account/link           {"code": "..."}   # the same, for a link from POST /v1/customers/{id}/sign-in-link
POST  /v1/account/track          {"number": "ORD-...", "email": "..."}   # no sign-in needed

# With the customer token as the Bearer key
GET   /v1/account/me
PATCH /v1/account/me
GET   /v1/account/orders
POST  /v1/account/logout
```

### Inventory (admin)

```bash
# List inventory (with pagination)
GET /v1/inventory?limit=100&cursor=...&low_stock=true

# Get single SKU
GET /v1/inventory?sku=TEE-BLK-M

# Adjust inventory
POST /v1/inventory/{sku}/adjust
{"delta": 100, "reason": "restock"}
# reason: restock | correction | damaged | return

# Change several SKUs. All of them change, or none
POST /v1/inventory/bulk
{"reason": "correction", "changes": [{"sku": "TEE-BLK-M", "delta": -2}]}

# Every change of a SKU
GET /v1/inventory/{sku}/history
```

Orders to suppliers are at `/v1/purchase-orders`.

**Query params:**

- `limit` — Max items per page (default 100, max 500)
- `cursor` — Pagination cursor (SKU of last item)
- `low_stock` — Filter items with ≤10 available

### Checkout (public)

```bash
# Create cart
POST /v1/carts
{"customer_email": "buyer@example.com"}

# Get cart
GET /v1/carts/{id}

# Add items to cart (replaces existing items)
POST /v1/carts/{id}/items
{"items": [{"sku": "TEE-BLK-M", "qty": 2}]}

# Discount code
POST /v1/carts/{id}/apply-discount
{"code": "WELCOME10"}
DELETE /v1/carts/{id}/discount

# Checkout: returns checkout_url, the hosted page to send the customer to
POST /v1/carts/{id}/checkout
{
  "success_url": "https://...",
  "cancel_url": "https://...",
  "collect_shipping": true
}
```

- `collect_shipping`: ask for an Indian delivery address and a shipping rate
- After payment, the customer returns to `success_url` with `?order=<order number>`

Stock is held for 60 minutes from the start of checkout.

### Customers (admin)

```bash
# List customers (with pagination and search)
GET /v1/customers?limit=20&cursor=...&search=john@example.com

# Get customer with addresses
GET /v1/customers/{id}

# Get customer's order history
GET /v1/customers/{id}/orders

# Update customer
PATCH /v1/customers/{id}
{"name": "John Doe", "phone": "+919876543210"}

# Add address
POST /v1/customers/{id}/addresses
{"line1": "12 MG Road", "city": "Kochi", "state": "Kerala", "postal_code": "682016"}

# Delete address
DELETE /v1/customers/{id}/addresses/{addressId}
```

Customers are created automatically from their email when an order is placed.

### Orders (admin)

```bash
# List orders (with pagination and filters)
GET /v1/orders?limit=20&cursor=...&status=shipped&email=customer@example.com

# Get order details
GET /v1/orders/{id}

# Update order status/tracking
PATCH /v1/orders/{id}
{"status": "shipped", "tracking_courier": "Blue Dart", "tracking_number": "12345678901"}  # add tracking_url for a courier the store does not know

# Refund order
POST /v1/orders/{id}/refund
{"amount_cents": 10000, "restock": true}  # both optional. Omit the amount for a full refund

# Make the invoice now
POST /v1/orders/{id}/invoice

# Create test order (no payment taken)
POST /v1/orders/test
{"customer_email": "test@example.com", "items": [{"sku": "TEE-BLK-M", "qty": 1}]}
```

**Order statuses:** `pending` → `paid` → `processing` → `shipped` → `delivered` | `refunded` | `canceled`

A cash on delivery order starts as `processing`, and `payment.paid` stays false until it is delivered. Canceling an order puts its items back in stock, and a canceled order cannot be reopened.

### Point of sale (admin)

```bash
GET    /v1/pos                       # store, locations, open drawer
GET    /v1/pos/products              # every product in short, with stock at a location
POST   /v1/pos/quote                 # check a discount code, or find an offer
POST   /v1/pos/sales                 # sell. Payments must add up to the total
{"ref": "<uuid>", "items": [{"sku": "TEE-BLK-M", "qty": 1}, {"custom": true, "title": "Gift wrap", "qty": 1, "price_cents": 5000}],
 "payments": [{"method": "cash", "amount_cents": 84900, "received_cents": 90000}]}
GET    /v1/pos/orders?q=...
POST   /v1/pos/orders/{id}/return    # money back, or store credit
GET    /v1/pos/shifts                # cash drawers. Also POST, /{id}/cash and /{id}/close
GET    /v1/pos/summary?from=...&to=...
```

Sending a sale again with the same `ref` does not sell twice.

### Images (admin)

```bash
# Upload image
POST /v1/images
Content-Type: multipart/form-data
file: <image file>
# Returns: {"url": "...", "key": "..."}

# Delete image
DELETE /v1/images/{key}
```

### Payments and settings (admin)

```bash
GET    /v1/payments/gateways                 # every gateway, its fields, guide and state
PUT    /v1/payments/gateways/{id}            # check and save keys, make active
POST   /v1/payments/gateways/{id}/activate   # switch to a connected gateway
DELETE /v1/payments/gateways/{id}            # remove its keys
GET    /v1/settings
PUT    /v1/settings
GET    /v1/settings/email
PUT    /v1/settings/email                    # Who sends email, their key, and the sender
PUT    /v1/settings/email/{id}               # {"on": false} turns one email off, such as order_shipped
POST   /v1/settings/email/test
GET    /v1/analytics?days=30                 # sales, orders and best sellers
```

### Outbound Webhooks (admin)

```bash
# List webhooks
GET /v1/webhooks

# Create webhook
POST /v1/webhooks
{"url": "https://your-server.com/webhook", "events": ["order.created", "order.shipped"]}

# Get webhook (includes recent deliveries)
GET /v1/webhooks/{id}

# Update webhook
PATCH /v1/webhooks/{id}
{"events": ["*"], "status": "disabled"}

# Rotate secret
POST /v1/webhooks/{id}/rotate-secret

# Delete webhook
DELETE /v1/webhooks/{id}
```

**Events:** `order.created`, `order.updated`, `order.shipped`, `order.refunded`, `inventory.low`

**Wildcards:** `order.*` or `*` for all events

Payloads are signed with HMAC-SHA256. Verify with the `X-FreeCommerce-Signature` header.

## UCP (Universal Commerce Protocol)

FreeCommerce implements the [Universal Commerce Protocol](https://ucp.dev) for AI agent-to-commerce interoperability. UCP enables AI agents to discover, browse, and transact with any UCP-compliant merchant through a standard protocol.

### UCP Discovery

```bash
# Get UCP profile with capabilities, services, and payment handlers
GET /.well-known/ucp
```

Response includes:
- **Capabilities**: `dev.ucp.shopping.checkout`, `dev.ucp.common.identity_linking`, `dev.ucp.shopping.order`
- **Services**: REST endpoints for shopping operations
- **Payment handlers**: the hosted checkout page (redirect)

### UCP Checkout Flow (for AI agents)

```bash
# 1. Create checkout session
POST /ucp/v1/checkout-sessions
{
  "currency": "INR",
  "line_items": [
    {"item": {"id": "TEE-BLK-M"}, "quantity": 2}
  ],
  "buyer": {"email": "buyer@example.com"}
}

# 2. Complete checkout (returns the hosted checkout URL)
POST /ucp/v1/checkout-sessions/{id}/complete
{
  "payment_data": {
    "handler_id": "razorpay_checkout",
    "success_url": "https://your-app.com/success",
    "cancel_url": "https://your-app.com/cancel"
  }
}

# 3. Agent presents continue_url to user for payment
```

### UCP Checkout Session Lifecycle

| Status | Description |
|--------|-------------|
| `incomplete` | Session created, items may have validation errors |
| `requires_escalation` | Human interaction needed (payment redirect) |
| `ready_for_complete` | Session can be completed |
| `complete_in_progress` | Payment processing |
| `completed` | Order created successfully |
| `canceled` | Session canceled |

### UCP Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/.well-known/ucp` | Profile discovery |
| POST | `/ucp/v1/checkout-sessions` | Create checkout |
| GET | `/ucp/v1/checkout-sessions/:id` | Get checkout |
| PUT | `/ucp/v1/checkout-sessions/:id` | Update checkout |
| POST | `/ucp/v1/checkout-sessions/:id/complete` | Complete checkout |
| DELETE | `/ucp/v1/checkout-sessions/:id` | Cancel checkout |

All UCP responses include a `ucp` envelope with version and active capabilities.

## OAuth 2.0 (for platforms)

FreeCommerce supports OAuth 2.0 for platforms to act on behalf of customers. On a live store, [set up email](#email) first, because customers sign in with an emailed link.

### Discovery

```bash
GET /.well-known/oauth-authorization-server
```

### Authorization Flow (PKCE required)

```bash
# 1. Redirect user to authorize
GET /oauth/authorize?
  client_id=your-app&
  redirect_uri=https://your-app.com/callback&
  response_type=code&
  scope=openid%20profile%20checkout&
  code_challenge=BASE64URL(SHA256(verifier))&
  code_challenge_method=S256&
  state=random-state

# 2. User authenticates via magic link (email)

# 3. Exchange code for tokens
POST /oauth/token
Content-Type: application/x-www-form-urlencoded

grant_type=authorization_code&
code=AUTH_CODE&
redirect_uri=https://your-app.com/callback&
client_id=your-app&
code_verifier=ORIGINAL_VERIFIER
```

### Scopes

| Scope | Access |
|-------|--------|
| `openid` | Verify identity |
| `profile` | Name and email |
| `checkout` | Create orders on behalf of user |
| `orders.read` | View order history |
| `orders.write` | Manage orders |
| `addresses.read` | Access saved addresses |
| `addresses.write` | Manage addresses |

### Using Access Tokens

```bash
curl https://your-store.com/v1/account/orders \
  -H "Authorization: Bearer ACCESS_TOKEN"
```

Tokens work alongside API keys — existing integrations are unaffected.

## Rate Limiting

All endpoints return rate limit headers:

- `X-RateLimit-Limit` — Requests allowed per window
- `X-RateLimit-Remaining` — Requests remaining
- `X-RateLimit-Reset` — Unix timestamp when window resets

Admin and OAuth requests are limited by key. Everyone else is limited by IP address. Limits are configurable in `src/config/rate-limits.ts`.

## Storefront and dashboard

All pages are one Next.js app in `app/`, with components from [shadcn/ui](https://ui.shadcn.com) in `components/ui/`. [vinext](https://github.com/cloudflare/vinext) builds it for Cloudflare Workers with Vite. `npm run dev` runs everything at http://localhost:8787 and shows your changes as you save.

| To change | Edit |
| --- | --- |
| Colours, corners and fonts | `app/globals.css`. Everything that an owner can change is on the **Build** page |
| Themes that every store has | `src/lib/themes/`. The format is in [docs/themes.md](docs/themes.md) |
| Where the theme store is | `lib/theme-catalogue.ts` |
| What is new, for the Updates page | `lib/updates.json` |
| Ready-made elements | `lib/elements.ts` |
| What the assistant can do | `src/lib/assistant-steps.ts` |
| Storefront pages | `app/(store)/` and `components/store/` |
| Checkout | `app/checkout/` and `components/checkout/` |
| Dashboard | `app/admin/` and `components/admin/` |
| Point of sale | `app/pos/`, `components/pos/` and `lib/pos/` |

Add more components with `npx shadcn@latest add <name>`.

Storefront pages are rendered on the server, with titles, share pictures and product data for search engines. They read the store through the same public API as everyone else, so you can also build a separate storefront or app with a public key from **Developer**. Addresses from the earlier HTML storefront, such as `/product.html?slug=...`, still work.

## Architecture

```
worker/                      # Entry point: sends requests to the pages or the API
app/                         # Pages: storefront, checkout and dashboard
components/                  # What the pages are made of
lib/                         # Helpers for pages
src/
├── index.ts                 # API routes and scheduled job
├── do.ts                    # Durable Object with SQLite and WebSocket
├── payments/
│   ├── types.ts             # The contract every gateway implements
│   ├── razorpay.ts          # One file per gateway
│   ├── cashfree.ts, phonepe.ts, paytm.ts
│   ├── upi.ts               # QR code, approved by staff
│   ├── registry.ts          # List of gateways
│   └── config.ts            # Saved keys and the active gateway
├── lib/
│   ├── checkout.ts          # Sessions, payment attempts, order creation, refunds
│   ├── manual-payments.ts   # UPI payments that staff approve
│   ├── catalog.ts           # Search, filters and product details
│   ├── tax.ts, invoices.ts  # GST per line and invoices
│   ├── email.ts             # Order emails and sign-in codes
│   ├── product-save.ts      # Creating and changing products with their variants
│   ├── product-csv.ts       # Import and export
│   ├── stock.ts             # Stock per location, and its history
│   ├── discounts.ts, gift-cards.ts, shipping.ts, gst-report.ts
│   └── settings.ts          # Store name, GST, shipping, cash on delivery, appearance
├── couriers/                # Shiprocket
└── routes/                  # HTTP endpoints
```

### Adding a gateway

1. Create `src/payments/<name>.ts` implementing `PaymentGateway` from [types.ts](src/payments/types.ts).
2. Add it to the list in [registry.ts](src/payments/registry.ts).

The admin form, setup guide, webhook route, checkout and refunds pick it up from there. Use [razorpay.ts](src/payments/razorpay.ts) as the model for a popup and [phonepe.ts](src/payments/phonepe.ts) for a redirect, and add a mock and tests in `test/`.

## Development

```bash
npm test            # builds the store and runs it against mock gateways
npm run typecheck
```

## Scaling

For most stores, a single Durable Object handles everything. If you outgrow it:

1. **Postgres migration**: `schema-postgres.sql` covers the first tables only. The code does not use it
2. **Multi-DO sharding**: Split by entity type (carts, orders, inventory)

## License and sources

Copyright (C) 2026 Fedna Research LLP. FreeCommerce is free software under the [GNU Affero General Public License, version 3](LICENSE).

- You may run it, change it and sell with it, also for your customers. A store that you run without changes asks nothing of you.
- If you change it and other people use your version over the internet, shoppers included, you have to offer them the source of your version under the same license. A link to your repository in the footer or on a page of the store does that.
- Your products, texts, photos and orders are yours. The license is only about the code.

This is a summary. What counts is the text of the license. Copies published under the MIT License, before the change, stay under it.

Built from [merchant](https://github.com/ygwyg/merchant) (merchant.dev), with the UPI flow based on [upipay](https://github.com/robinsaharaya/upipay). Both are MIT, and their notices are in [NOTICE.md](NOTICE.md).

The name and logo are not part of the license: see [TRADEMARKS.md](TRADEMARKS.md). To help, see [CONTRIBUTING.md](CONTRIBUTING.md). To report a security problem, see [SECURITY.md](SECURITY.md).
