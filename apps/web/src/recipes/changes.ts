import { changedRecipeParts, compareRecipes, type RecipePart } from '@myli/shared';
import type { Recipe } from './recipe.ts';

/** Each part of a recipe, named as the editor names it. */
export const PART_NAMES: Record<RecipePart, string> = {
  title: 'Title',
  description: 'Description',
  photos: 'Photos',
  servings: 'Servings',
  yield: 'What it makes',
  times: 'Times',
  ingredients: 'Ingredients',
  steps: 'Steps',
  tags: 'Tags',
  difficulty: 'Difficulty',
  source: 'Source',
  equipment: 'Equipment',
  nutrition: 'Nutrition',
};

/** The parts of a recipe that differ between two of its versions, by name, in the editor's order. */
export const changedParts = (before: Recipe, after: Recipe): string[] =>
  changedRecipeParts(compareRecipes(before, after)).map((part) => PART_NAMES[part]);
