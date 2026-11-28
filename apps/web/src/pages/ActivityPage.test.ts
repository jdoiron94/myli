import { screen, waitFor, within } from '@testing-library/vue';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import type { ActivityItem, ActivityPage } from '@/home/activity.ts';
import { apiServer, problemResponse, renderApp, testUsers } from '@/testing.ts';

const grace = { id: testUsers.admin.id, name: testUsers.admin.name, avatar: null };
const alan = { id: testUsers.viewer.id, name: testUsers.viewer.name, avatar: null };
const curry = { id: 'curry', title: 'Green Curry' };
const buns = { id: 'buns', title: 'Cardamom Buns' };

const changed: ActivityItem = {
  kind: 'changed',
  id: 'changed:7',
  actor: grace,
  recipe: curry,
  at: '2026-11-27T18:00:00Z',
  revision: 3,
  message: 'Less fish sauce',
  parts: ['title', 'ingredients'],
};
const commented: ActivityItem = {
  kind: 'commented',
  id: 'commented:c1',
  actor: alan,
  recipe: buns,
  at: '2026-11-27T12:00:00Z',
  excerpt: 'Made these twice, with orange zest…',
};
const added: ActivityItem = {
  kind: 'added',
  id: 'added:buns',
  actor: grace,
  recipe: buns,
  at: '2026-11-26T09:00:00Z',
};

/**
 * Answers the first page with `first` and the next with `next`, or while `failing.next` is set, with
 * a failure, however many times it's asked.
 */
function answerActivity(first: ActivityPage, next?: ActivityPage, failing = { next: false }) {
  apiServer.use(
    http.get('/api/v1/activity', ({ request }) => {
      if (new URL(request.url).searchParams.get('before') === null) {
        return HttpResponse.json(first);
      }
      return failing.next || !next ? problemResponse(503, 'Unavailable') : HttpResponse.json(next);
    }),
  );
}

/** Each item's lines, less when it happened, and its links. */
const told = (item: HTMLElement) => ({
  lines: [...item.querySelectorAll('p, blockquote')]
    .filter((line) => !line.querySelector('time'))
    .map((line) => line.textContent.replace(/\s+/g, ' ').trim()),
  links: within(item)
    .getAllByRole('link')
    .map((link) => [link.textContent.replace(/\s+/g, ' ').trim(), link.getAttribute('href')]),
});

describe('recent activity', () => {
  it('tells what others did, with links to it, and shows more below', async () => {
    answerActivity(
      { items: [changed, commented], nextBefore: 'next' },
      { items: [added], nextBefore: null },
    );
    const { user } = await renderApp('/activity');

    const list = await screen.findByRole('list', { name: 'Recent activity' });
    expect(within(list).getAllByRole('listitem').map(told)).toEqual([
      {
        lines: [
          'Grace Hopper changed Green Curry',
          'Less fish sauce',
          'Changed: Title, Ingredients · See what changed in Green Curry',
        ],
        links: [
          ['Green Curry', '/recipes/curry'],
          ['See what changed in Green Curry', '/recipes/curry/history/compare/2/3'],
        ],
      },
      {
        lines: ['Alan Turing commented on Cardamom Buns', 'Made these twice, with orange zest…'],
        links: [['Cardamom Buns', '/recipes/buns']],
      },
    ]);

    await user.click(screen.getByRole('button', { name: 'Show more' }));

    const items = await within(list).findAllByRole('listitem');
    await waitFor(() => {
      expect(document.activeElement).toBe(items[2]);
    });
    expect(items.map((item) => told(item).lines[0])).toEqual([
      'Grace Hopper changed Green Curry',
      'Alan Turing commented on Cardamom Buns',
      'Grace Hopper added Cardamom Buns',
    ]);
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('says why more couldn’t be shown, and tries again when asked', async () => {
    const failing = { next: true };
    answerActivity(
      { items: [changed], nextBefore: 'next' },
      { items: [commented], nextBefore: null },
      failing,
    );
    const { user } = await renderApp('/activity');

    await user.click(await screen.findByRole('button', { name: 'Show more' }));

    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toBe('Unavailable');
    });
    failing.next = false;
    await user.click(screen.getByRole('button', { name: 'Show more' }));
    await screen.findByText('Made these twice, with orange zest…');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('says when there’s nothing yet', async () => {
    answerActivity({ items: [], nextBefore: null });
    await renderApp('/activity');

    await screen.findByText(
      'Nothing yet. When others add recipes, change them or comment on them, it shows here.',
    );
  });
});
