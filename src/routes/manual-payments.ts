import { createRoute, z } from '@hono/zod-openapi';
import { getDb } from '../db';
import { approveClaim, claimScreenshot, listClaims, rejectClaim } from '../lib/manual-payments';
import { createRouter, jsonBody, jsonOk, pathParam, secured } from '../lib/router';
import { adminOnly, authMiddleware } from '../middleware/auth';

const app = createRouter();
app.use('*', authMiddleware, adminOnly);

app.openapi(
  createRoute({
    method: 'get',
    path: '/',
    tags: ['Payments'],
    summary: 'List UPI payments to check',
    description:
      'Payments that customers say they made by QR code: the ones waiting for a decision, and the ones rejected in the last 30 days. Orders do not exist until a payment is approved.',
    security: secured,
    responses: jsonOk('Payments'),
  }),
  async (c) => c.json({ items: await listClaims(getDb(c.var.db)) }, 200)
);

app.openapi(
  createRoute({
    method: 'get',
    path: '/{id}/screenshot',
    tags: ['Payments'],
    summary: 'Get the screenshot that a customer sent with a UPI payment',
    description: 'A picture is easy to fake, so it does not prove a payment. It is deleted soon after the payment is approved, or 30 days after it is rejected.',
    security: secured,
    request: { params: pathParam('id') },
    responses: { 200: { description: 'The image' } },
  }),
  async (c) => {
    const object = await claimScreenshot(getDb(c.var.db), c.env.IMAGES, c.req.valid('param').id);
    return new Response(object.body, {
      headers: {
        'Content-Type': object.httpMetadata?.contentType ?? 'application/octet-stream',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    });
  }
);

app.openapi(
  createRoute({
    method: 'post',
    path: '/{id}/approve',
    tags: ['Payments'],
    summary: 'Approve a UPI payment and place its order',
    description:
      'Only approve after you have seen the money in the bank account. "duplicate" means that the checkout was already paid in another way, so no order was made and this money has to be sent back by hand.',
    security: secured,
    request: { params: pathParam('id') },
    responses: jsonOk('The order'),
  }),
  async (c) => c.json(await approveClaim(c.var.db, c.executionCtx, c.req.valid('param').id), 200)
);

app.openapi(
  createRoute({
    method: 'post',
    path: '/{id}/reject',
    tags: ['Payments'],
    summary: 'Reject a UPI payment and release its items',
    security: secured,
    request: {
      params: pathParam('id'),
      body: jsonBody(z.object({ note: z.string().trim().max(500).default('').openapi({ description: 'Emailed to the customer' }) })),
    },
    responses: jsonOk('Rejected'),
  }),
  async (c) => {
    await rejectClaim(c.var.db, c.executionCtx, c.req.valid('param').id, c.req.valid('json').note);
    return c.json({ ok: true as const }, 200);
  }
);

export { app as manualPayments };
