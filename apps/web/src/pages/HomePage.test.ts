import { screen, within } from '@testing-library/vue';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { cardParts, sampleSummary } from '@/recipes/testing.ts';
import {
  answerActivity,
  answerHome,
  apiServer,
  NO_HOME,
  problemResponse,
  renderApp,
  testUsers,
} from '@/testing.ts';

const curry = sampleSummary();
const buns = sampleSummary({ id: 'buns', title: 'Cardamom Buns' });
const salad = sampleSummary({ id: 'salad', title: 'Herb Salad' });

const added = {
  kind: 'added' as const,
  id: 'added:pho',
  actor: { id: testUsers.admin.id, name: testUsers.admin.name, avatar: null },
  recipe: { id: 'pho', title: 'Pho' },
  at: '2026-11-27T18:00:00Z',
};

const nameOf = (region: HTMLElement) =>
  within(region).getByRole('heading', { level: 2 }).textContent.trim();
/** What a screen reader says of an element: its text, less what's hidden from it. */
function spoken(element: HTMLElement) {
  const copy = element.cloneNode(true) as HTMLElement;
  for (const hidden of copy.querySelectorAll('[aria-hidden="true"]')) hidden.remove();
  return copy.textContent.replace(/\s+/g, ' ').trim();
}
const hrefs = (links: HTMLElement[]) =>
  links.map((link) => [spoken(link), link.getAttribute('href')]);

describe('home', () => {
  it('shows its rows, each linking to all of its kind, with the drafts and tags', async () => {
    answerHome({
      drafts: [
        { recipeId: 'buns', title: 'Cardamom Buns, less sugar', savedAt: '2026-11-20T12:00:00Z' },
      ],
      recent: [curry, buns],
      topRated: [buns],
      favorites: [curry],
      quick: [salad],
      tags: [
        { id: 1, type: 'cuisine', name: 'Thai', recipes: 3 },
        { id: 2, type: 'meal_type', name: 'Dinner', recipes: 1 },
        { id: 3, type: 'custom', name: 'Weeknight', recipes: 2 },
      ],
    });
    answerActivity({ items: [added], nextBefore: null });
    await renderApp('/');

    await screen.findByRole('region', { name: 'Recent activity' });
    const regions = screen.getAllByRole('region');
    expect(regions.map(nameOf)).toEqual([
      'Pick up where you left off',
      'Recently added',
      'Top rated',
      'Your favorites',
      'Quick to make',
      'Recent activity',
      'Browse by tag',
    ]);
    expect(
      Object.fromEntries(
        regions.map((region) => [
          nameOf(region),
          {
            recipes: within(region)
              .queryAllByRole('article')
              .map((card) => cardParts(card).title),
            links: hrefs(within(region).getAllByRole('link')).filter(
              ([, href]) => !href?.startsWith('/recipes/') || href.endsWith('/edit'),
            ),
          },
        ]),
      ),
    ).toEqual({
      'Pick up where you left off': {
        recipes: [],
        links: [['Cardamom Buns, less sugar', '/recipes/buns/edit']],
      },
      'Recently added': {
        recipes: ['Green Curry', 'Cardamom Buns'],
        links: [['See all recipes', '/recipes']],
      },
      'Top rated': {
        recipes: ['Cardamom Buns'],
        links: [['See all top rated recipes', '/search?sort=rating']],
      },
      'Your favorites': {
        recipes: ['Green Curry'],
        links: [['See all your favorites', '/favorites']],
      },
      'Quick to make': {
        recipes: ['Herb Salad'],
        links: [['See all recipes that take 30 minutes or less', '/search?maxMinutes=30']],
      },
      'Recent activity': {
        recipes: [],
        links: [['See all activity', '/activity']],
      },
      'Browse by tag': {
        recipes: [],
        links: [
          ['Thai, 3 recipes', '/search?cuisine=Thai'],
          ['Dinner, 1 recipe', '/search?mealType=Dinner'],
          ['Weeknight, 2 recipes', '/search?tag=Weeknight'],
        ],
      },
    });
    expect(screen.getByRole('link', { name: 'Thai, 3 recipes' })).toBeDefined();
  });

  it('shows no rows when there’s nothing in them, and offers editors to write the first recipe', async () => {
    await renderApp('/');

    await screen.findByText('No recipes yet.');
    expect(screen.queryAllByRole('region')).toEqual([]);
    expect(screen.getByRole('link', { name: 'Write the first one' }).getAttribute('href')).toBe(
      '/recipes/new',
    );
    expect(screen.getByRole('link', { name: 'All recipes' }).getAttribute('href')).toBe('/recipes');
  });

  it('doesn’t offer viewers to write one, since they can’t', async () => {
    await renderApp('/', { signedInAs: 'viewer' });

    await screen.findByText('No recipes yet.');
    expect(screen.queryByRole('link', { name: 'Write the first one' })).toBeNull();
  });

  it('says when home can’t be loaded, and tries again when asked', async () => {
    let failing = true;
    apiServer.use(
      http.get('/api/v1/home', () =>
        failing
          ? problemResponse(500, 'Boom.')
          : HttpResponse.json({ ...NO_HOME, recent: [curry] }),
      ),
    );
    const { user } = await renderApp('/');

    expect((await screen.findByRole('alert')).textContent.trim()).toBe(
      "Something went wrong on myli's server. Try again in a moment.",
    );
    failing = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    await screen.findByRole('region', { name: 'Recently added' });
  });

  it('shows its rows while recent activity can’t be loaded, and tries that again when asked', async () => {
    let failing = true;
    answerHome({ ...NO_HOME, recent: [curry] });
    apiServer.use(
      http.get('/api/v1/activity', () =>
        failing
          ? problemResponse(500, 'Boom.')
          : HttpResponse.json({ items: [added], nextBefore: null }),
      ),
    );
    const { user } = await renderApp('/');

    const activity = await screen.findByRole('region', { name: 'Recent activity' });
    await within(activity).findByRole('alert');
    expect(screen.getByRole('region', { name: 'Recently added' })).toBeDefined();
    failing = false;
    await user.click(within(activity).getByRole('button', { name: 'Try again' }));

    await within(activity).findByText('Pho');
  });

  it('opens the same page of All recipes from an old link to a page of home', async () => {
    const { router } = await renderApp('/?page=2');

    await screen.findByRole('heading', { level: 1, name: 'All recipes' });
    expect(router.currentRoute.value.fullPath).toBe('/recipes?page=2');
  });
});
