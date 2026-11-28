import { queryOptions } from '@tanstack/vue-query';
import type { LocationQueryRaw } from 'vue-router';
import { api, responseData } from '@/api/client.ts';
import type { components } from '@/api/schema.ts';
import { queryFromSearch } from '@/search/search.ts';

export type Home = components['schemas']['Home'];
export type HomeTag = components['schemas']['HomeTag'];

/**
 * Everything home shows. Kept with the lists of recipes (`recipeListQuery`), so whatever forgets
 * or refreshes those, like deleting or rating a recipe, does the same to home.
 */
export const homeQuery = queryOptions({
  queryKey: ['recipe-list', 'home'],
  queryFn: async () => responseData(await api.GET('/home')),
});

/** Which search filter takes a tag of each type. */
const TAG_FILTERS = {
  cuisine: 'cuisine',
  meal_type: 'mealType',
  diet: 'diet',
  custom: 'tag',
} as const satisfies Record<HomeTag['type'], string>;

/** The address of a search for the recipes with `tag`. */
export const tagSearch = (tag: Pick<HomeTag, 'type' | 'name'>): LocationQueryRaw =>
  queryFromSearch({ [TAG_FILTERS[tag.type]]: [tag.name] });
