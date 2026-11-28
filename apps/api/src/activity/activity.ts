import {
  ACTIVITY_EXCERPT_LENGTH,
  ACTIVITY_KINDS,
  type ActivityItem,
  type ActivityPage,
  changedRecipeParts,
  compareRecipes,
  type PolicyUser,
  type RecipePart,
} from '@myli/shared';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db/database.ts';
import { comment, recipe, recipeRevision } from '../db/schema.ts';
import { markdownText } from '../export/recipe.ts';
import { readableBy } from '../recipes/list.ts';
import { loadRevision } from '../revisions/revisions.ts';
import { peopleById } from '../users/people.ts';

/** One item as the query finds it, before it's told. */
interface ActivityRow {
  kind: ActivityKind;
  /** The recipe's, the revision's or the comment's ID. */
  sourceId: string;
  actorId: string;
  recipeId: string;
  title: string;
  at: number;
  revision: number | null;
  message: string | null;
  body: string | null;
}

type ActivityKind = (typeof ACTIVITY_KINDS)[number];

/** Where a page starts: the item just after the last one on the page before, in the order. */
export interface ActivityCursor {
  at: number;
  kind: ActivityKind;
  sourceId: string;
}

const writeCursor = ({ at, kind, sourceId }: ActivityCursor) => `${String(at)}.${kind}.${sourceId}`;

/** The cursor in a `before` the query's schema has checked. */
export function readCursor(text: string): ActivityCursor {
  const [at, kind, sourceId] = text.split('.');
  return { at: Number(at), kind: z.enum(ACTIVITY_KINDS).parse(kind), sourceId: sourceId ?? '' };
}

/**
 * What others did lately on the recipes `user` may see now (spec §3.4, Recent activity), newest
 * first, a page at a time: recipes they added, changes they published and comments they wrote.
 * Never the reader's own, nor anything of a recipe they may not see, or in the trash.
 */
export function listActivity(
  db: Db,
  user: PolicyUser,
  { before, limit }: { before?: ActivityCursor; limit: number },
): ActivityPage {
  const readable = readableBy(user);
  const after = before
    ? sql`where ("at", "kind", "sourceId") < (${before.at}, ${before.kind}, ${before.sourceId})`
    : sql``;
  // A recipe's first revision is its adding, which `recipe.created_at` dates.
  const rows = db.all<ActivityRow>(sql`
    select * from (
      select 'added' as "kind", ${recipe.id} as "sourceId", ${recipe.ownerId} as "actorId",
        ${recipe.id} as "recipeId", ${recipe.title} as "title", ${recipe.createdAt} as "at",
        null as "revision", null as "message", null as "body"
      from ${recipe}
      where ${readable} and ${recipe.ownerId} <> ${user.id}
      union all
      select 'changed', cast(${recipeRevision.id} as text), ${recipeRevision.authorId},
        ${recipe.id}, ${recipe.title}, ${recipeRevision.createdAt},
        ${recipeRevision.number}, ${recipeRevision.message}, null
      from ${recipeRevision} join ${recipe} on ${recipe.id} = ${recipeRevision.recipeId}
      where ${readable} and ${recipeRevision.number} > 1 and ${recipeRevision.authorId} <> ${user.id}
      union all
      select 'commented', ${comment.id}, ${comment.authorId}, ${recipe.id}, ${recipe.title},
        ${comment.createdAt}, null, null, ${comment.bodyMd}
      from ${comment} join ${recipe} on ${recipe.id} = ${comment.recipeId}
      where ${readable} and ${comment.authorId} <> ${user.id}
    )
    ${after}
    order by "at" desc, "kind" desc, "sourceId" desc
    limit ${limit + 1}
  `);

  const page = rows.slice(0, limit);
  const person = peopleById(
    db,
    page.map(({ actorId }) => actorId),
  );
  const items = page.map((row): ActivityItem => {
    const base = {
      id: `${row.kind}:${row.sourceId}`,
      actor: person(row.actorId),
      recipe: { id: row.recipeId, title: row.title },
      at: new Date(row.at).toISOString(),
    };
    if (row.kind === 'changed' && row.revision !== null) {
      return {
        kind: 'changed',
        ...base,
        revision: row.revision,
        message: row.message,
        parts: partsChanged(db, row.recipeId, row.revision),
      };
    }
    if (row.kind === 'commented')
      return { kind: 'commented', ...base, excerpt: excerptOf(row.body ?? '') };
    return { kind: 'added', ...base };
  });
  const last = page.at(-1);
  return { items, nextBefore: rows.length > limit && last ? writeCursor(last) : null };
}

/** The parts of the recipe that revision `number` changed, from the one before. */
function partsChanged(db: Db, recipeId: string, number: number): RecipePart[] {
  const before = loadRevision(db, recipeId, number - 1);
  const after = loadRevision(db, recipeId, number);
  return before && after ? changedRecipeParts(compareRecipes(before.content, after.content)) : [];
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** A comment's start, as the plain text it shows, cut at a word with an ellipsis if it's long. */
export function excerptOf(markdown: string): string {
  const text = markdownText(markdown).replace(/\s+/g, ' ').trim();
  // By what reads as one character, so an emoji made of several (👨‍🍳) isn't cut apart.
  const characters = Array.from(graphemes.segment(text), ({ segment }) => segment);
  if (characters.length <= ACTIVITY_EXCERPT_LENGTH) return text;
  const cut = characters.slice(0, ACTIVITY_EXCERPT_LENGTH).join('');
  const space = cut.lastIndexOf(' ');
  return `${(space > 0 ? cut.slice(0, space) : cut).trimEnd()}…`;
}
