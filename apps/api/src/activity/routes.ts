import { createRoute, type OpenAPIHono } from '@hono/zod-openapi';
import { activityPageSchema, activityQuerySchema } from '@myli/shared';
import { requireSession } from '../auth/session.ts';
import type { AppEnv } from '../context.ts';
import type { Db } from '../db/database.ts';
import { errorResponses } from '../problems.ts';
import { listActivity, readCursor } from './activity.ts';

const getActivity = createRoute({
  method: 'get',
  path: '/activity',
  tags: ['Home'],
  summary: 'List what others did lately',
  description:
    'Anyone signed in. Recipes others added, changes they published and comments they wrote, ' +
    'on the recipes the caller may see now, newest first, a page at a time. Never what the ' +
    'caller did themselves.',
  middleware: [requireSession] as const,
  request: { query: activityQuerySchema },
  responses: {
    200: {
      description: 'One page of it.',
      content: { 'application/json': { schema: activityPageSchema } },
    },
    ...errorResponses,
  },
});

export function registerActivityRoutes(v1: OpenAPIHono<AppEnv>, deps: { db: Db }) {
  v1.openapi(getActivity, (c) => {
    const { before, limit } = c.req.valid('query');
    const cursor = before === undefined ? undefined : readCursor(before);
    return c.json(listActivity(deps.db, c.var.user, { before: cursor, limit }), 200);
  });
}
