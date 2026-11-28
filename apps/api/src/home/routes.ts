import { createRoute, type OpenAPIHono } from '@hono/zod-openapi';
import { HOME_ROW_LENGTH, homeSchema } from '@myli/shared';
import { requireSession } from '../auth/session.ts';
import type { AppEnv } from '../context.ts';
import type { Db } from '../db/database.ts';
import { errorResponses } from '../problems.ts';
import { loadHome } from './home.ts';

const getHome = createRoute({
  method: 'get',
  path: '/home',
  tags: ['Home'],
  summary: 'Get what home shows',
  description:
    `Anyone signed in. Each row of home at once, up to ${String(HOME_ROW_LENGTH)} recipes each, ` +
    'with the reader’s drafts and the tags to browse by, all counting only recipes the reader ' +
    'may see. From the database, not search, so it answers while search is unavailable.',
  middleware: [requireSession] as const,
  responses: {
    200: {
      description: 'What home shows.',
      content: { 'application/json': { schema: homeSchema } },
    },
    ...errorResponses,
  },
});

export function registerHomeRoutes(v1: OpenAPIHono<AppEnv>, deps: { db: Db }) {
  v1.openapi(getHome, (c) => c.json(loadHome(deps.db, c.var.user), 200));
}
