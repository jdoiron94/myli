import {
  can,
  HOME_ROW_LENGTH,
  HOME_TAG_LIMIT,
  type Home,
  type HomeDraft,
  type HomeTag,
  type PolicyUser,
  QUICK_MINUTES,
} from '@myli/shared';
import { and, asc, count, desc, eq, ne, sql } from 'drizzle-orm';
import type { Db } from '../db/database.ts';
import { favorite, rating, recipe, recipeDraft, recipeTag, tag } from '../db/schema.ts';
import { readableBy, recipeSummaries, SUMMARY_COLUMNS } from '../recipes/list.ts';
import { RATING_PRIOR, RATING_WEIGHT } from '../search/document.ts';

/**
 * Everything home shows (spec §3.4, Home), from SQLite, so it works while search is unavailable.
 * Each row holds only recipes the reader may see, as every list does (`readableBy`).
 */
export function loadHome(db: Db, user: PolicyUser): Home {
  const readable = readableBy(user);
  const newest = [desc(recipe.createdAt), asc(recipe.id)];
  const cards = (rows: Parameters<typeof recipeSummaries>[2]) => recipeSummaries(db, user, rows);

  const recent = db
    .select(SUMMARY_COLUMNS)
    .from(recipe)
    .where(readable)
    .orderBy(...newest)
    .limit(HOME_ROW_LENGTH)
    .all();

  // Search's sort by rating (`ratingScore` in search/document.ts), restated in SQL, for recipes
  // someone has rated: one nobody has would rank above one rated poorly.
  const scores = db
    .select({
      recipeId: rating.recipeId,
      score:
        sql<number>`(sum(${rating.stars}) + ${RATING_PRIOR * RATING_WEIGHT}) * 1.0 / (count(*) + ${RATING_WEIGHT})`.as(
          'score',
        ),
    })
    .from(rating)
    .groupBy(rating.recipeId)
    .as('scores');
  const topRated = db
    .select(SUMMARY_COLUMNS)
    .from(recipe)
    .innerJoin(scores, eq(scores.recipeId, recipe.id))
    .where(readable)
    .orderBy(desc(scores.score), ...newest)
    .limit(HOME_ROW_LENGTH)
    .all();

  const favorites = can(user, 'personal.write')
    ? db
        .select(SUMMARY_COLUMNS)
        .from(favorite)
        .innerJoin(recipe, eq(recipe.id, favorite.recipeId))
        .where(and(eq(favorite.userId, user.id), readable))
        .orderBy(desc(favorite.createdAt), asc(recipe.id))
        .limit(HOME_ROW_LENGTH)
        .all()
    : [];

  // `recipeTotalMinutes()` restated in SQL: the total given, or else prep and cook added up.
  const totalMinutes = sql`coalesce(${recipe.totalMin}, ${recipe.prepMin} + ${recipe.cookMin}, ${recipe.prepMin}, ${recipe.cookMin})`;
  const quick = db
    .select(SUMMARY_COLUMNS)
    .from(recipe)
    .where(and(readable, sql`${totalMinutes} <= ${QUICK_MINUTES}`))
    .orderBy(...newest)
    .limit(HOME_ROW_LENGTH)
    .all();

  const tags = db
    .select({ id: tag.id, type: tag.type, name: tag.name, recipes: count() })
    .from(recipeTag)
    .innerJoin(recipe, eq(recipe.id, recipeTag.recipeId))
    .innerJoin(tag, eq(tag.id, recipeTag.tagId))
    .where(and(readable, ne(tag.type, 'allergen')))
    .groupBy(tag.id)
    .orderBy(desc(count()), asc(tag.nameKey))
    .limit(HOME_TAG_LIMIT)
    .all()
    // Left out above already: this tells TypeScript.
    .filter((row): row is HomeTag => row.type !== 'allergen');

  return {
    drafts: draftsOf(db, user),
    recent: cards(recent),
    topRated: cards(topRated),
    favorites: cards(favorites),
    quick: cards(quick),
    tags,
  };
}

/**
 * The drafts `user` saved last, on recipes they may still edit, the latest first: all of them,
 * since a draft is something they started, and there's no other list of them.
 */
function draftsOf(db: Db, user: PolicyUser): HomeDraft[] {
  return db
    .select({
      recipeId: recipe.id,
      title: sql<string>`json_extract(${recipeDraft.content}, '$.title')`,
      savedAt: recipeDraft.updatedAt,
      ownerId: recipe.ownerId,
      visibility: recipe.visibility,
    })
    .from(recipeDraft)
    .innerJoin(recipe, eq(recipe.id, recipeDraft.recipeId))
    .where(and(eq(recipeDraft.authorId, user.id), readableBy(user)))
    .orderBy(desc(recipeDraft.updatedAt), asc(recipe.id))
    .all()
    .filter((row) => can(user, 'recipe.edit', row))
    .map(({ recipeId, title, savedAt }) => ({
      recipeId,
      title,
      savedAt: savedAt.toISOString(),
    }));
}
