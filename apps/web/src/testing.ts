import {
  API_BASE_PATH,
  AUTH_BASE_PATH,
  PROBLEM_CONTENT_TYPE,
  type Role,
  type User,
} from '@myli/shared';
import userEvent from '@testing-library/user-event';
import { render, screen, waitFor, within } from '@testing-library/vue';
import axe from 'axe-core';
import { HttpHandler, HttpResponse, http } from 'msw';
import { expect, vi } from 'vitest';
import type { App as VueApp } from 'vue';
import { createMemoryHistory } from 'vue-router';
import App from './App.vue';
import { createAppQueryClient } from './api/query.ts';
import type { components } from './api/schema.ts';
import { installApp } from './app.ts';
import { apiServer } from './fake-api.ts';

export { apiServer };

/** An RFC 9457 problem response, as the API sends for an error. */
export function problemResponse(status: number, detail: string, extra: object = {}) {
  return HttpResponse.json(
    { type: 'about:blank', title: 'Error', status, detail, ...extra },
    { status, headers: { 'content-type': PROBLEM_CONTENT_TYPE } },
  );
}

/** A user with each role, as the session shows them. */
export const testUsers: Readonly<Record<Role, User>> = {
  admin: { id: 'user-admin', name: 'Grace Hopper', email: 'grace@example.com', role: 'admin' },
  editor: { id: 'user-editor', name: 'Ada Lovelace', email: 'ada@example.com', role: 'editor' },
  viewer: { id: 'user-viewer', name: 'Alan Turing', email: 'alan@example.com', role: 'viewer' },
};

/** Better Auth's answer to `GET /get-session`: `user` signed in, or `null` for no one. */
export function sessionResponse(user: User | null) {
  if (!user) return HttpResponse.json(null);
  const now = new Date().toISOString();
  return HttpResponse.json({
    session: {
      id: 'session-1',
      token: 'session-token',
      userId: user.id,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      createdAt: now,
      updatedAt: now,
      ipAddress: '127.0.0.1',
      userAgent: 'test',
    },
    user: {
      ...user,
      emailVerified: true,
      image: null,
      createdAt: now,
      updatedAt: now,
      banned: false,
      banReason: null,
      banExpires: null,
    },
  });
}

const SESSION_PATH = `${AUTH_BASE_PATH}/get-session`;
const SETUP_PATH = `${API_BASE_PATH}/setup`;

/** Answers `GET /api/auth/get-session` with `user` signed in, or `null` for no one. */
export function answerSession(user: User | null) {
  apiServer.use(http.get(SESSION_PATH, () => sessionResponse(user)));
}

/** Answers `GET /api/v1/setup`: whether first-run setup is needed. */
export function answerSetup(needed: boolean) {
  apiServer.use(http.get(SETUP_PATH, () => HttpResponse.json({ needed })));
}

const SEARCH_PATH = `${API_BASE_PATH}/search/recipes`;

/** What recipe search finds when there are no recipes. */
export const NO_SEARCH_RESULTS: components['schemas']['RecipeSearchResult'] = {
  hits: [],
  totalHits: 0,
  page: 1,
  totalPages: 0,
  facets: { cuisine: {}, mealType: {}, diet: {}, tag: {}, allergen: {}, difficulty: {} },
};

/** Answers recipe search with `result`, whatever it's asked: no recipes, unless given. */
export function answerSearch(result = NO_SEARCH_RESULTS) {
  apiServer.use(http.get(SEARCH_PATH, () => HttpResponse.json(result)));
}

const RECIPE_LIST_PATH = `${API_BASE_PATH}/recipes`;

/** What listing recipes gives when there are none. */
export const NO_RECIPES: components['schemas']['RecipeList'] = {
  recipes: [],
  total: 0,
  page: 1,
  totalPages: 0,
};

/** Answers `GET /recipes` with `list`, whatever page it's asked for: no recipes, unless given. */
export function answerRecipeList(list = NO_RECIPES) {
  apiServer.use(http.get(RECIPE_LIST_PATH, () => HttpResponse.json(list)));
}

const HOME_PATH = `${API_BASE_PATH}/home`;

/** What home shows when there are no recipes. */
export const NO_HOME: components['schemas']['Home'] = {
  drafts: [],
  recent: [],
  topRated: [],
  favorites: [],
  quick: [],
  tags: [],
};

/** Answers `GET /home` with `home`: nothing, unless given. */
export function answerHome(home = NO_HOME) {
  apiServer.use(http.get(HOME_PATH, () => HttpResponse.json(home)));
}

const ACTIVITY_PATH = `${API_BASE_PATH}/activity`;

/** Answers `GET /activity`, whatever page it's asked for, with `page`: nothing, unless given. */
export function answerActivity(page: components['schemas']['ActivityPage'] = NO_ACTIVITY) {
  apiServer.use(http.get(ACTIVITY_PATH, () => HttpResponse.json(page)));
}

/** Recent activity when no one else has done anything. */
export const NO_ACTIVITY: components['schemas']['ActivityPage'] = { items: [], nextBefore: null };

const FAVORITE_PATH = `${API_BASE_PATH}/recipes/:id/favorite`;

/** Answers whether any recipe is one of the signed-in user's favorites: not, unless given. */
export function answerFavorite(favorite = false) {
  apiServer.use(http.get(FAVORITE_PATH, () => HttpResponse.json({ favorite })));
}

const RATING_PATH = `${API_BASE_PATH}/recipes/:id/rating`;

/** Answers every recipe's ratings with `rating`: none, unless given. */
export function answerRating(
  rating: components['schemas']['RecipeRating'] = { average: null, count: 0, mine: null },
) {
  apiServer.use(http.get(RATING_PATH, () => HttpResponse.json(rating)));
}

const COMMENTS_PATH = `${API_BASE_PATH}/recipes/:id/comments`;

/** Answers every recipe's comments with `comments`: none, unless given. */
export function answerComments(comments: components['schemas']['Comment'][] = []) {
  apiServer.use(http.get(COMMENTS_PATH, () => HttpResponse.json({ comments })));
}

const COLLECTIONS_PATH = `${API_BASE_PATH}/collections`;
const HOLDING_PATH = `${API_BASE_PATH}/recipes/:id/collections`;

/**
 * Answers the signed-in user's collections with `collections`, and which hold each recipe with
 * `holding`: none, unless given.
 */
export function answerCollections(
  collections: components['schemas']['CollectionSummary'][] = [],
  holding: string[] = [],
) {
  apiServer.use(
    http.get(COLLECTIONS_PATH, () => HttpResponse.json({ collections })),
    http.get(HOLDING_PATH, () => HttpResponse.json({ collectionIds: holding })),
  );
}

const NOTE_PATH = `${API_BASE_PATH}/recipes/:id/note`;

/** Answers the signed-in user's note on every recipe with `note`: none, unless given. */
export function answerNote(note: components['schemas']['Note'] | null = null) {
  apiServer.use(http.get(NOTE_PATH, () => HttpResponse.json({ note })));
}

const PUBLIC_LINK_PATH = `${API_BASE_PATH}/recipes/:id/public-link`;

/** Answers every recipe's public link with `link`: none, unless given. */
export function answerPublicLink(link: components['schemas']['PublicLink'] | null = null) {
  apiServer.use(http.get(PUBLIC_LINK_PATH, () => HttpResponse.json({ publicLink: link })));
}

const DRAFT_PATH = `${API_BASE_PATH}/recipes/:id/draft`;

/** Answers every recipe's draft with `draft`: none, unless given. */
export function answerDraft(draft: components['schemas']['RecipeDraft'] | null = null) {
  apiServer.use(http.get(DRAFT_PATH, () => HttpResponse.json({ draft })));
}

const AVATAR_PATH = `${API_BASE_PATH}/me/avatar`;

/** Answers the reader's profile photo with `avatar`: none, unless given. */
export function answerAvatar(avatar: components['schemas']['Avatar'] | null = null) {
  apiServer.use(http.get(AVATAR_PATH, () => HttpResponse.json({ avatar })));
}

/** Whether the current test already answers `method path` itself. */
function answered(method: string, path: string) {
  return apiServer
    .listHandlers()
    .some(
      (handler) =>
        handler instanceof HttpHandler &&
        handler.info.method === method &&
        handler.info.path === path,
    );
}

export interface RenderAppOptions {
  /** The role of the signed-in user (`testUsers`), or `null` for no one. An editor by default. */
  signedInAs?: Role | null;
  /** Whether first-run setup is needed, which the router asks when no one is signed in. */
  setupNeeded?: boolean;
}

/**
 * Renders the whole app at `path`, once the page there has loaded. As in main.ts, the app mounts
 * while the router is still making its first navigation, which waits for the session and, when no
 * one is signed in, for whether setup is needed. It answers both from the options, home, the
 * recipe list and search with no recipes, recent activity with nothing, and every recipe as unrated and uncommented, no favorite, with
 * no note of the reader's, in none of their collections (they have none) and no draft, and the
 * reader with no profile photo, unless the test already answers them itself. Queries retry without waiting in between.
 */
export async function renderApp(
  path: string,
  { signedInAs = 'editor', setupNeeded = false }: RenderAppOptions = {},
) {
  if (!answered('GET', SESSION_PATH)) answerSession(signedInAs ? testUsers[signedInAs] : null);
  if (!answered('GET', SETUP_PATH)) answerSetup(setupNeeded);
  // Home shows rows of recipes and recent activity, All recipes lists them, and search searches
  // for them.
  if (!answered('GET', HOME_PATH)) answerHome();
  if (!answered('GET', ACTIVITY_PATH)) answerActivity();
  if (!answered('GET', RECIPE_LIST_PATH)) answerRecipeList();
  if (!answered('GET', SEARCH_PATH)) answerSearch();
  // A recipe's page asks for its ratings, its comments, whether it's a favorite, the reader's note
  // and collections, and its editor whether it has a draft.
  if (!answered('GET', RATING_PATH)) answerRating();
  if (!answered('GET', COMMENTS_PATH)) answerComments();
  if (!answered('GET', FAVORITE_PATH)) answerFavorite();
  if (!answered('GET', NOTE_PATH)) answerNote();
  if (!answered('GET', COLLECTIONS_PATH)) answerCollections();
  if (!answered('GET', DRAFT_PATH)) answerDraft();
  if (!answered('GET', PUBLIC_LINK_PATH)) answerPublicLink();
  // The header's account menu shows the reader's profile photo.
  if (!answered('GET', AVATAR_PATH)) answerAvatar();
  // As index.html does: jsdom's blank document has no language.
  document.documentElement.lang = 'en';
  const history = createMemoryHistory();
  history.replace(path);
  const queryClient = createAppQueryClient();
  queryClient.setDefaultOptions({
    ...queryClient.getDefaultOptions(),
    queries: { ...queryClient.getDefaultOptions().queries, retryDelay: 0 },
  });
  const started = Promise.withResolvers<ReturnType<typeof installApp>>();
  const plugin = {
    install(app: VueApp) {
      started.resolve(installApp(app, history, queryClient));
    },
  };
  render(App, { global: { plugins: [plugin] } });
  const { router } = await started.promise;
  await router.isReady();
  await screen.findByRole('heading', { level: 1 });
  return { router, queryClient, user: userEvent.setup() };
}

/**
 * Stands in for the device's light or dark setting, which jsdom doesn't have. `change` switches it
 * the way the device would, telling every listener.
 */
export function fakeDeviceScheme(initial: 'light' | 'dark') {
  const query = '(prefers-color-scheme: dark)';
  let dark = initial === 'dark';
  const listeners = new Set<(event: { matches: boolean }) => void>();
  vi.stubGlobal('matchMedia', (media: string) => ({
    media,
    get matches() {
      return media === query && dark;
    },
    addEventListener: (_type: 'change', listener: (event: { matches: boolean }) => void) => {
      listeners.add(listener);
    },
    removeEventListener: (_type: 'change', listener: (event: { matches: boolean }) => void) => {
      listeners.delete(listener);
    },
  }));
  return {
    change(scheme: 'light' | 'dark') {
      dark = scheme === 'dark';
      for (const listener of listeners) listener({ matches: dark });
    },
  };
}

/** The classes on `<html>`, where the theme is applied. */
export const htmlClasses = () => [...document.documentElement.classList];

/**
 * What axe finds wrong with the page as it is now: each rule broken, with the elements breaking it.
 * Pass rule IDs in `skip` to leave them out, with a reason where it's called.
 */
export async function accessibilityViolations({ skip = [] }: { skip?: string[] } = {}) {
  const { violations } = await axe.run(document, {
    rules: Object.fromEntries(
      // jsdom has no layout, so color contrast can't be measured here. The end-to-end tests
      // check it.
      ['color-contrast', ...skip].map((id) => [id, { enabled: false }]),
    ),
  });
  return violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }));
}

/** The elements an input points to with `aria-describedby`. */
export function describedElements(input: HTMLElement) {
  return (input.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter(Boolean)
    .map((id) => {
      const element = document.getElementById(id);
      if (!element) throw new Error(`aria-describedby points to a missing #${id}`);
      return element;
    });
}

/** The text of the messages an input points to with `aria-describedby`, one per element. */
export const describedBy = (input: HTMLElement) =>
  describedElements(input).map((element) => element.textContent.replace(/\s+/g, ' ').trim());

/** The text of each item of the list in `element`. */
export function listItems(element: HTMLElement | undefined) {
  if (!element) throw new Error('no element to look for a list in');
  return within(element)
    .getAllByRole('listitem')
    .map((item) => item.textContent.trim());
}

/**
 * A markdown field's editor (`MarkdownField`), once it has taken the rendered markdown's place and
 * has focus, which happens a moment after it's there.
 */
export const focusedMarkdownEditor = async (name: string) =>
  waitFor(() => {
    const editor = screen.getByRole('textbox', { name });
    expect(editor.getAttribute('contenteditable')).toBe('true');
    expect(document.activeElement).toBe(editor);
    return editor;
  });
