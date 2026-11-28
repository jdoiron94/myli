import { type CreateRecipeRequest, type Home, homeSchema } from '@myli/shared';
import { and, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { favorite, recipe, tag, user as userTable } from '../db/schema.ts';
import { saveDraft } from '../drafts/drafts.ts';
import { setFavorite } from '../favorites/favorites.ts';
import { setRating } from '../ratings/ratings.ts';
import { createRecipe } from '../recipes/recipes.ts';
import { sampleRecipeContent, sampleRecipeRequest } from '../recipes/testing.ts';
import { createTestApp, signedInAs, type TestApp } from '../testing.ts';

/** A recipe of `ownerId`'s, created `minutesAgo` minutes ago, so the order of each row is known. */
function recipeOf(
  t: TestApp,
  ownerId: string,
  title: string,
  { minutesAgo = 0, ...request }: Partial<CreateRecipeRequest> & { minutesAgo?: number } = {},
) {
  const saved = createRecipe(t.db, ownerId, sampleRecipeRequest({ title, ...request }));
  if (!saved.ok) throw new Error('the recipe could not be saved');
  t.db
    .update(recipe)
    .set({ createdAt: new Date(Date.now() - minutesAgo * 60_000) })
    .where(eq(recipe.id, saved.id))
    .run();
  return saved.id;
}

function draftOf(t: TestApp, recipeId: string, editorId: string, title: string) {
  const row = t.db.select({ version: recipe.version }).from(recipe).where(eq(recipe.id, recipeId));
  const saved = saveDraft(
    t.db,
    recipeId,
    sampleRecipeContent({ title }),
    editorId,
    row.get()?.version ?? 0,
  );
  if (!saved.ok) throw new Error('the draft could not be saved');
}

const tagOf = (t: TestApp, type: 'cuisine' | 'custom', name: string) =>
  t.db.insert(tag).values({ type, name, nameKey: name.toLowerCase() }).returning().get().id;

const allergen = (t: TestApp, name: string) =>
  t.db
    .select({ id: tag.id })
    .from(tag)
    .where(and(eq(tag.type, 'allergen'), eq(tag.name, name)))
    .get()?.id ?? 0;

async function homeOf(t: TestApp, cookie: string): Promise<Home> {
  const res = await t.app.request('/api/v1/home', { headers: { cookie } });
  expect(res.status).toBe(200);
  return homeSchema.parse(await res.json());
}

/** Each row by its recipes' titles, and the tags by name and count. */
const titles = (home: Home) => ({
  drafts: home.drafts.map(({ title }) => title),
  fromOthers: home.fromOthers.map(({ title }) => title),
  topRated: home.topRated.map(({ title }) => title),
  favorites: home.favorites.map(({ title }) => title),
  quick: home.quick.map(({ title }) => title),
  tags: home.tags.map(({ name, recipes }) => ({ name, recipes })),
});

const times = (prepMinutes: number | null, cookMinutes: number | null, totalMinutes = null) => ({
  prepMinutes,
  cookMinutes,
  totalMinutes,
});

describe('GET /home', () => {
  it('fills each row with what the reader may see, and nothing of anyone else’s private', async () => {
    const t = createTestApp();
    const reader = await signedInAs(t, 'editor');
    const { user: sam } = await signedInAs(t, 'editor');
    const { user: alex } = await signedInAs(t, 'editor');
    const weeknight = tagOf(t, 'custom', 'Weeknight');
    const vietnamese = tagOf(t, 'cuisine', 'Vietnamese');
    const secretTag = tagOf(t, 'custom', 'Secret');

    const chili = recipeOf(t, sam.id, 'Chili', { minutesAgo: 10, tagIds: [weeknight] });
    const pho = recipeOf(t, sam.id, 'Pho', {
      minutesAgo: 5,
      ...times(5, 15),
      tagIds: [weeknight, vietnamese],
    });
    const secret = recipeOf(t, sam.id, 'Secret', {
      visibility: 'private',
      minutesAgo: 4,
      ...times(5, 5),
      tagIds: [weeknight, secretTag],
    });
    const stew = recipeOf(t, sam.id, 'Stew', { minutesAgo: 3, ...times(5, 5) });
    const deleted = recipeOf(t, sam.id, 'Deleted', { minutesAgo: 2, ...times(5, 5) });
    t.db.update(recipe).set({ deletedAt: new Date() }).where(eq(recipe.id, deleted)).run();
    const toast = recipeOf(t, reader.user.id, 'Toast', {
      visibility: 'private',
      minutesAgo: 1,
      ...times(2, 3),
      tagIds: [allergen(t, 'wheat')],
    });

    // One 5 doesn't outrank 5, 5 and 4.
    setRating(t.db, reader.user.id, pho, 5);
    for (const [who, stars] of [
      [sam.id, 5],
      [reader.user.id, 5],
      [alex.id, 4],
    ] as const) {
      setRating(t.db, who, chili, stars);
    }
    setRating(t.db, sam.id, secret, 5);
    setFavorite(t.db, reader.user.id, pho, true);
    setFavorite(t.db, reader.user.id, toast, true);
    // Chosen a minute apart, not in the same millisecond.
    t.db
      .update(favorite)
      .set({ createdAt: new Date(Date.now() - 60_000) })
      .where(eq(favorite.recipeId, pho))
      .run();
    // Theirs to write in again, now: the latest save is whose draft it is.
    draftOf(t, pho, reader.user.id, 'Pho, mine');
    draftOf(t, pho, sam.id, 'Pho, theirs');
    draftOf(t, chili, reader.user.id, 'Chili, less cumin');
    // Kept, but on a recipe the reader may no longer see, so its title mustn't show.
    draftOf(t, stew, reader.user.id, 'Stew, more salt');
    t.db.update(recipe).set({ visibility: 'private' }).where(eq(recipe.id, stew)).run();

    expect(titles(await homeOf(t, reader.cookie))).toEqual({
      drafts: ['Chili, less cumin'],
      fromOthers: ['Pho', 'Chili'],
      topRated: ['Chili', 'Pho'],
      favorites: ['Toast', 'Pho'],
      quick: ['Toast', 'Pho'],
      tags: [
        { name: 'Weeknight', recipes: 2 },
        { name: 'Vietnamese', recipes: 1 },
      ],
    });
  });

  it('counts a recipe’s total time for Quick to make as its card does', async () => {
    const t = createTestApp();
    const reader = await signedInAs(t, 'viewer');
    const { user: owner } = await signedInAs(t, 'editor');
    const cases = {
      'a total of 30, over prep and cook': { ...times(20, 20), totalMinutes: 30 },
      'a total of 40, over prep and cook': { ...times(5, 5), totalMinutes: 40 },
      'prep and cook adding up to 25': times(10, 15),
      'prep and cook adding up to 35': times(20, 15),
      'only prep, 20': times(20, null),
      'only cook, 45': times(null, 45),
      'no times': times(null, null),
    };
    for (const [title, request] of Object.entries(cases)) recipeOf(t, owner.id, title, request);

    const { quick } = await homeOf(t, reader.cookie);

    const quickTitles = quick.map(({ title }) => title);
    expect(
      Object.fromEntries(Object.keys(cases).map((title) => [title, quickTitles.includes(title)])),
    ).toEqual({
      'a total of 30, over prep and cook': true,
      'a total of 40, over prep and cook': false,
      'prep and cook adding up to 25': true,
      'prep and cook adding up to 35': false,
      'only prep, 20': true,
      'only cook, 45': false,
      'no times': false,
    });
  });

  it('gives a viewer no drafts or favorites, though they kept some as an editor', async () => {
    const t = createTestApp();
    const reader = await signedInAs(t, 'editor');
    const { user: owner } = await signedInAs(t, 'editor');
    const id = recipeOf(t, owner.id, 'Pho');
    setFavorite(t.db, reader.user.id, id, true);
    draftOf(t, id, reader.user.id, 'Pho, mine');
    t.db.update(userTable).set({ role: 'viewer' }).where(eq(userTable.id, reader.user.id)).run();

    expect(titles(await homeOf(t, reader.cookie))).toMatchObject({
      drafts: [],
      favorites: [],
      fromOthers: ['Pho'],
    });
  });
});
