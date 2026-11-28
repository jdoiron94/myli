<script setup lang="ts">
import { LockIcon, StarIcon, TriangleAlertIcon } from '@lucide/vue';
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import UserAvatar from '@/components/UserAvatar.vue';
import { DIFFICULTY_LABELS, formatMinutes } from '@/recipes/format.ts';
import { CARD_SIZES } from './photos.ts';
import RecipePhoto from './RecipePhoto.vue';
import { averageText } from './ratings.ts';
import type { RecipeSummary } from './recipe.ts';

/**
 * One recipe in a list or in search results. The whole card goes to the recipe, through its title's link,
 * so the link's name is just the title.
 */
const props = withDefaults(
  defineProps<{
    recipe: RecipeSummary;
    /** Its title's heading level: 3 under a heading of its own, as in home's rows. */
    level?: 2 | 3;
    /** How wide its cover shows, from the layout it's in (`photos.ts`). */
    sizes?: string;
  }>(),
  { level: 2, sizes: CARD_SIZES },
);

const facts = computed(() =>
  [
    props.recipe.totalMinutes === null ? undefined : formatMinutes(props.recipe.totalMinutes),
    props.recipe.difficulty === null ? undefined : DIFFICULTY_LABELS[props.recipe.difficulty],
  ].filter((fact) => fact !== undefined),
);
const tags = computed(() => [
  ...props.recipe.cuisine,
  ...props.recipe.mealType,
  ...props.recipe.diet,
  ...props.recipe.tags,
]);
</script>

<template>
  <article
    class="relative flex h-full flex-col overflow-hidden rounded-lg border transition-colors has-[a:hover]:border-foreground/40 has-[a:focus-visible]:ring-3 has-[a:focus-visible]:ring-ring/50"
  >
    <RecipePhoto
      v-if="recipe.cover"
      :image="recipe.cover"
      :sizes="sizes"
      class="aspect-[3/2] w-full object-cover"
    />
    <div class="flex flex-1 flex-col gap-2 p-4">
      <component
        :is="level === 3 ? 'h3' : 'h2'"
        class="font-semibold break-words"
      >
        <!-- Its box covers the card, so anywhere on it opens the recipe. -->
        <RouterLink
          :to="{ name: 'recipe', params: { id: recipe.id } }"
          class="outline-none after:absolute after:inset-0 after:rounded-lg"
        >
          {{ recipe.title }}
        </RouterLink>
      </component>
      <div class="flex items-center gap-2 text-sm text-muted-foreground">
        <UserAvatar
          :person="recipe.owner"
          size="sm"
        />
        <span class="min-w-0 break-words"><span class="sr-only">By </span>{{ recipe.owner.name }}</span>
      </div>
      <p
        v-if="facts.length > 0 || recipe.rating.average !== null || recipe.visibility === 'private'"
        class="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground"
      >
        <span v-if="facts.length > 0">{{ facts.join(' · ') }}</span>
        <span
          v-if="recipe.rating.average !== null"
          class="inline-flex items-center gap-1 print:hidden"
        >
          <StarIcon
            class="size-3.5 fill-current"
            aria-hidden="true"
          />
          {{ averageText(recipe.rating.average) }}
        </span>
        <span
          v-if="recipe.visibility === 'private'"
          class="inline-flex items-center gap-1"
        >
          <LockIcon
            class="size-3.5"
            aria-hidden="true"
          />
          Private
        </span>
      </p>
      <ul
        v-if="recipe.allergens.length > 0 || tags.length > 0"
        aria-label="Tags"
        class="mt-auto flex flex-wrap gap-1.5 pt-1"
      >
        <li
          v-if="recipe.allergens.length > 0"
          class="inline-flex items-center gap-1 rounded-full bg-caution px-2 py-0.5 text-xs font-medium break-words text-caution-foreground"
        >
          <TriangleAlertIcon
            class="size-3 shrink-0"
            aria-hidden="true"
          />
          Contains {{ recipe.allergens.join(', ') }}
        </li>
        <li
          v-for="tag in tags"
          :key="tag"
          class="rounded-full bg-secondary px-2 py-0.5 text-xs break-words text-secondary-foreground"
        >
          {{ tag }}
        </li>
      </ul>
    </div>
  </article>
</template>
