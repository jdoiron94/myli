import { z } from 'zod';
import { recipeSummarySchema } from './recipe-list.ts';
import { tagSchema, tagTypeSchema } from './tags.ts';

/** How many recipes each of home's rows shows at most: one line of four on a wide screen. */
export const HOME_ROW_LENGTH = 4;

/** How many of the most used tags home offers to browse by. */
export const HOME_TAG_LIMIT = 12;

/** The longest a recipe in home's Quick to make row takes, in minutes in all, as search's range. */
export const QUICK_MINUTES = 30;

export const homeDraftSchema = z
  .object({
    recipeId: z.string(),
    title: z.string().describe('The title in the draft, which may differ from the published one.'),
    savedAt: z.iso.datetime(),
  })
  .meta({ id: 'HomeDraft' });

export const homeTagSchema = tagSchema
  .extend({
    type: tagTypeSchema.exclude(['allergen']),
    recipes: z.int().positive().describe('How many recipes the reader may see have it.'),
  })
  .meta({ id: 'HomeTag' });

const row = (description: string) =>
  z.array(recipeSummarySchema).max(HOME_ROW_LENGTH).describe(description);

export const homeSchema = z
  .object({
    drafts: z
      .array(homeDraftSchema)
      .describe(
        'The drafts the reader saved last, on recipes they may still edit, the latest first. ' +
          'Viewers have none.',
      ),
    recent: row('The newest recipes the reader may see, their own included.'),
    topRated: row(
      'Rated recipes, best first, by the Bayesian average that search sorts by rating with.',
    ),
    favorites: row('The reader’s favorites, the latest chosen first. Viewers keep none.'),
    quick: row(`Recipes that take ${String(QUICK_MINUTES)} minutes or less in all, newest first.`),
    tags: z
      .array(homeTagSchema)
      .max(HOME_TAG_LIMIT)
      .describe(
        'The tags of the most recipes the reader may see, most first, leaving out allergens, ' +
          'which search can only exclude.',
      ),
  })
  .meta({ id: 'Home' });

export type Home = z.infer<typeof homeSchema>;
export type HomeDraft = z.infer<typeof homeDraftSchema>;
export type HomeTag = z.infer<typeof homeTagSchema>;
