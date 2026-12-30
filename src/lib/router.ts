import { OpenAPIHono, z } from '@hono/zod-openapi';
import { ApiError, type HonoEnv } from '../types';

/** A router whose validation errors use the same format as every other error. */
export function createRouter() {
  return new OpenAPIHono<HonoEnv>({
    defaultHook: (result) => {
      if (result.success) return;
      const [issue] = result.error.issues;
      const field = issue.path.join('.');
      throw ApiError.invalidRequest(field ? `${field}: ${issue.message}` : issue.message, { field });
    },
  });
}

/** Shorthand for routes that answer with JSON. */
export const jsonOk = (description: string) => ({
  200: { content: { 'application/json': { schema: z.any() } }, description },
});
export const jsonBody = <T extends z.ZodTypeAny>(schema: T) => ({
  content: { 'application/json': { schema } },
  required: true as const,
});
export const pathParam = (name: string) =>
  z.object({ [name]: z.string().openapi({ param: { name, in: 'path' } }) }) as z.ZodObject<
    Record<string, z.ZodString>
  >;
export const secured = [{ bearerAuth: [] }];
