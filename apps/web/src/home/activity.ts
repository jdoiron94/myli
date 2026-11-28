import { infiniteQueryOptions, queryOptions } from '@tanstack/vue-query';
import { api, responseData } from '@/api/client.ts';
import type { components } from '@/api/schema.ts';

export type ActivityItem = components['schemas']['ActivityItem'];
export type ActivityPage = components['schemas']['ActivityPage'];

/**
 * Recent activity, a page at a time (spec §3.4). Kept with the lists of recipes, like home, so
 * deleting or restoring a recipe, which takes its activity with it or brings it back, forgets or
 * refreshes this too.
 */
export const activityQuery = infiniteQueryOptions({
  queryKey: ['recipe-list', 'activity'],
  queryFn: async ({ pageParam }) =>
    responseData(await api.GET('/activity', { params: { query: { before: pageParam } } })),
  initialPageParam: undefined as string | undefined,
  getNextPageParam: (page) => page.nextBefore ?? undefined,
});

/** How many items home shows. */
export const RECENT_ACTIVITY_LENGTH = 5;

/** The latest few, for home. */
export const recentActivityQuery = queryOptions({
  queryKey: ['recipe-list', 'activity', 'recent'],
  queryFn: async () =>
    responseData(
      await api.GET('/activity', { params: { query: { limit: RECENT_ACTIVITY_LENGTH } } }),
    ),
});
