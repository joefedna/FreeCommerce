# Security

## Report a problem

Write to **support@freecommerce.in** with "Security" in the subject. Please do not open a public issue. Tell us:

- what someone could do with it
- the steps to see it, on a store of your own
- the version or commit, and whether the store runs on Cloudflare, Railway or your own server

We usually answer within 2 working days. We tell you when it is fixed, and name you in the changelog if you like. There is no paid reward.

Try it only on a store that you run yourself. Do not open, change or keep the data of other people, and do not slow down a store that others use. Give us a reasonable time to fix it before you publish it.

Fixes are made for the newest version on the `main` branch. [Updating](README.md#updating) says how to get it.

## Encrypt the keys in your database

A store keeps the keys of the services it uses: payment gateways, email, WhatsApp, Shiprocket, the assistant, and the secrets that sign its own webhooks. With a `SECRETS_KEY` they are encrypted with AES-256-GCM, so that a copy of the database is not enough to read them. **Without one they are saved as they are.**

Make a key of at least 32 characters:

```bash
openssl rand -hex 32
```

Save it in your password manager first. Cloudflare does not show it again, and nobody can read the saved keys without it. Then give it to the store:

- **Cloudflare:** `npx wrangler secret put SECRETS_KEY`, or in the dashboard under the Worker's **Settings > Variables and Secrets**, as a secret
- **Railway:** a variable of the service
- **Your own server:** `-e SECRETS_KEY=...`. Do not keep it in the `/data` folder or its backups

Within 15 minutes the store encrypts what it had saved before. Older backups still have the keys as they were. This includes the ones that Cloudflare keeps for 30 days. If someone else may have seen the database, make new keys at your gateway too.

**To change it**, put the new key before the old one with a comma between them: `new,old`. After 15 minutes everything is encrypted with the new one, and you can remove the old one.

**If you lose it**, the store treats those services as not connected. Enter their keys again, and rotate the secrets of your webhooks. Orders, products and customers are not affected.

What this does not do: the running store has to use the keys, so someone who controls your Cloudflare account, your server or the code can still get them. Orders and the details of customers are not encrypted by the store itself. Protect the account with two-factor sign-in, and treat every copy of the database as private.

## What the store does already

- Passwords, PINs, secret API keys and sign-in tokens are only saved as hashes
- The API never returns a saved key of a gateway
- Payment updates are checked against the signature of the gateway, and prices are always worked out by the store
- Sign-in, checkout and the public API limit how often someone can ask
