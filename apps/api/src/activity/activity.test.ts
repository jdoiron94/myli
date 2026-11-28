import { type ActivityItem, type ActivityPage, activityPageSchema } from '@myli/shared';
import { and, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { addComment } from '../comments/comments.ts';
import { comment, recipe, recipeRevision, user } from '../db/schema.ts';
import { createRecipe, updateRecipe } from '../recipes/recipes.ts';
import { sampleRecipeContent, sampleRecipeRequest } from '../recipes/testing.ts';
import { latestRevision } from '../revisions/snapshot.ts';
import { createTestApp, signedInAs, type TestApp } from '../testing.ts';
import { excerptOf } from './activity.ts';

// One clock for the whole file, so items given the same time are at the same millisecond.
const NOW = Date.now();
const ago = (minutes: number) => new Date(NOW - minutes * 60_000);

/** A recipe of `ownerId`'s, added `minutesAgo` minutes ago. */
function added(
  t: TestApp,
  ownerId: string,
  title: string,
  minutesAgo: number,
  visibility: 'private' | 'shared' = 'shared',
) {
  const saved = createRecipe(t.db, ownerId, sampleRecipeRequest({ title, visibility }));
  if (!saved.ok) throw new Error('the recipe could not be saved');
  t.db
    .update(recipe)
    .set({ createdAt: ago(minutesAgo) })
    .where(eq(recipe.id, saved.id))
    .run();
  return saved.id;
}

/** `editorId` publishes `content` as the recipe's next revision, `minutesAgo` minutes ago. */
function changed(
  t: TestApp,
  recipeId: string,
  editorId: string,
  content: Parameters<typeof sampleRecipeContent>[0],
  minutesAgo: number,
  message: string | null = null,
) {
  const version =
    t.db.select({ version: recipe.version }).from(recipe).where(eq(recipe.id, recipeId)).get()
      ?.version ?? 0;
  const saved = updateRecipe(t.db, recipeId, sampleRecipeContent(content), editorId, version, {
    message,
  });
  if (!saved.ok) throw new Error('the change could not be published');
  t.db
    .update(recipeRevision)
    .set({ createdAt: ago(minutesAgo) })
    .where(
      and(
        eq(recipeRevision.recipeId, recipeId),
        eq(recipeRevision.number, latestRevision(t.db, recipeId)),
      ),
    )
    .run();
}

function commented(t: TestApp, recipeId: string, authorId: string, body: string, minutesAgo = 0) {
  const { id } = addComment(t.db, recipeId, authorId, body);
  t.db
    .update(comment)
    .set({ createdAt: ago(minutesAgo) })
    .where(eq(comment.id, id))
    .run();
}

/** Someone signed in with `role`, named `name`, so each line says who it is. */
async function person(t: TestApp, role: 'viewer' | 'editor' | 'admin', name: string) {
  const signedIn = await signedInAs(t, role);
  t.db.update(user).set({ name }).where(eq(user.id, signedIn.user.id)).run();
  return { ...signedIn, user: { ...signedIn.user, name } };
}

async function activityOf(t: TestApp, cookie: string, query = ''): Promise<ActivityPage> {
  const res = await t.app.request(`/api/v1/activity${query}`, { headers: { cookie } });
  expect(res.status).toBe(200);
  return activityPageSchema.parse(await res.json());
}

/** Each item as a line: who did what to which recipe, and what each kind adds. */
const told = (items: ActivityItem[]) =>
  items.map((item) => {
    const line = `${item.actor.name} ${item.kind} ${item.recipe.title}`;
    if (item.kind === 'changed') return { line, message: item.message, parts: item.parts };
    if (item.kind === 'commented') return { line, excerpt: item.excerpt };
    return { line };
  });

describe('GET /activity', () => {
  it('tells what others did on the recipes the reader may see, newest first', async () => {
    const t = createTestApp();
    const reader = await person(t, 'editor', 'Reader');
    const { user: sam } = await person(t, 'editor', 'Sam');
    const { user: admin } = await person(t, 'admin', 'Alex');

    const chili = added(t, sam.id, 'Chili', 60);
    changed(t, chili, sam.id, { title: 'Chili con carne', servings: 6 }, 50, 'More beans');
    const toast = added(t, reader.user.id, 'Toast', 45);
    changed(t, toast, reader.user.id, { title: 'Toast', servings: 2 }, 40);
    commented(t, toast, sam.id, 'Lovely with **butter**.\n\nAnd jam.', 30);
    commented(t, toast, reader.user.id, 'Thanks!', 25);
    changed(
      t,
      chili,
      admin.id,
      { title: 'Chili con carne', servings: 6, ingredientGroups: [] },
      20,
    );
    // None of these: a private recipe of someone else's, and one in the trash.
    const secret = added(t, sam.id, 'Secret', 15, 'private');
    changed(t, secret, sam.id, { title: 'Secret', servings: 1 }, 14);
    commented(t, secret, sam.id, 'Shh.', 13);
    const trashed = added(t, sam.id, 'Trashed', 12);
    commented(t, trashed, sam.id, 'Gone soon.', 11);
    t.db.update(recipe).set({ deletedAt: new Date() }).where(eq(recipe.id, trashed)).run();

    const { items, nextBefore } = await activityOf(t, reader.cookie);

    expect(told(items)).toEqual([
      {
        line: `${admin.name} changed Chili con carne`,
        message: null,
        parts: ['ingredients'],
      },
      { line: `${sam.name} commented Toast`, excerpt: 'Lovely with butter. And jam.' },
      {
        line: `${sam.name} changed Chili con carne`,
        message: 'More beans',
        parts: ['title', 'servings'],
      },
      { line: `${sam.name} added Chili con carne` },
    ]);
    expect(nextBefore).toBeNull();
  });

  it('pages through everything once, items at the same moment included', async () => {
    const t = createTestApp();
    const reader = await signedInAs(t, 'viewer');
    const { user: sam } = await signedInAs(t, 'editor');
    const ids = ['A', 'B', 'C'].map((title) => added(t, sam.id, title, 5));
    for (const id of ids) commented(t, id, sam.id, 'Same moment.', 5);
    changed(t, ids[0] ?? '', sam.id, { title: 'A', servings: 3 }, 5);

    const all = await activityOf(t, reader.cookie);
    const paged: string[] = [];
    let before: string | null = null;
    do {
      const page: ActivityPage = await activityOf(
        t,
        reader.cookie,
        `?limit=2${before === null ? '' : `&before=${before}`}`,
      );
      paged.push(...page.items.map(({ id }) => id));
      before = page.nextBefore;
    } while (before !== null);

    expect(all.items).toHaveLength(7);
    expect(paged).toEqual(all.items.map(({ id }) => id));
  });

  it('refuses a `before` it didn’t give', async () => {
    const t = createTestApp();
    const { cookie } = await signedInAs(t, 'viewer');

    const res = await t.app.request('/api/v1/activity?before=yesterday', { headers: { cookie } });

    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ errors: [{ in: 'query', pointer: '#/before' }] });
  });
});

describe('a comment’s excerpt', () => {
  it('is its plain text, cut at a word past 140 characters', () => {
    const exactly = 'a'.repeat(140);
    const inputs = [
      '*Lovely* with `butter`.\n\n- and jam',
      exactly,
      'cumin '.repeat(30),
      'a'.repeat(200),
      '👨‍🍳'.repeat(150),
    ];

    expect(Object.fromEntries(inputs.map((input) => [input, excerptOf(input)]))).toEqual({
      '*Lovely* with `butter`.\n\n- and jam': 'Lovely with butter. - and jam',
      [exactly]: exactly,
      ['cumin '.repeat(30)]: `${Array(23).fill('cumin').join(' ')}…`,
      ['a'.repeat(200)]: `${'a'.repeat(140)}…`,
      ['👨‍🍳'.repeat(150)]: `${'👨‍🍳'.repeat(140)}…`,
    });
  });
});
