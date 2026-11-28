import { z } from 'zod';
import { RECIPE_PARTS } from './compare.ts';
import { personSchema } from './user.ts';

/** The most items one page of activity holds. */
export const ACTIVITY_PAGE_SIZE_MAX = 50;

/** How long a comment's excerpt is at most, in characters, before its ellipsis. */
export const ACTIVITY_EXCERPT_LENGTH = 140;

/** What someone did: added a recipe, published a change to one, or commented on one. */
export const ACTIVITY_KINDS = ['added', 'changed', 'commented'] as const;

/**
 * Where a page of activity starts, as `nextBefore` writes it: the time, kind and ID of the item
 * before, by which the list is ordered.
 */
const ACTIVITY_CURSOR = new RegExp(`^\\d{1,16}\\.(?:${ACTIVITY_KINDS.join('|')})\\.[\\w-]{1,64}$`);

/** What every item of activity has: who did what to which recipe, and when. */
const activityBase = {
  id: z.string().describe('Unique among items of activity, so a list can key them.'),
  actor: personSchema.describe('Who did it: never the reader.'),
  recipe: z.object({ id: z.string(), title: z.string().describe('Its title now.') }),
  at: z.iso.datetime(),
};

export const activityItemSchema = z
  .discriminatedUnion('kind', [
    z.object({ kind: z.literal('added'), ...activityBase }),
    z.object({
      kind: z.literal('changed'),
      ...activityBase,
      revision: z.int().min(2).describe('The revision it published.'),
      message: z.string().nullable().describe('What its author said changed, if they did.'),
      parts: z
        .array(z.enum(RECIPE_PARTS))
        .describe('The parts of the recipe it changed, from the revision before, in order.'),
    }),
    z.object({
      kind: z.literal('commented'),
      ...activityBase,
      excerpt: z
        .string()
        .describe(
          `The comment's start, as plain text, up to ${String(ACTIVITY_EXCERPT_LENGTH)} ` +
            'characters and an ellipsis.',
        ),
    }),
  ])
  .meta({ id: 'ActivityItem' });

export type ActivityItem = z.infer<typeof activityItemSchema>;

export const activityQuerySchema = z.object({
  before: z
    .string()
    .regex(ACTIVITY_CURSOR, 'Use the `nextBefore` of the page before.')
    .optional()
    .describe('Only items older than this: the `nextBefore` of the page before.'),
  limit: z.coerce.number().int().min(1).max(ACTIVITY_PAGE_SIZE_MAX).default(20),
});

export const activityPageSchema = z
  .object({
    items: z.array(activityItemSchema).describe('Newest first.'),
    nextBefore: z
      .string()
      .nullable()
      .describe('Where the next page starts, as `before`. `null` on the last page.'),
  })
  .meta({ id: 'ActivityPage' });

export type ActivityPage = z.infer<typeof activityPageSchema>;
