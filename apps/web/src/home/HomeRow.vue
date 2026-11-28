<script setup lang="ts">
import { useId } from 'vue';
import { type RouteLocationRaw, RouterLink } from 'vue-router';
import { HOME_CARD_SIZES } from '@/recipes/photos.ts';
import RecipeCard from '@/recipes/RecipeCard.vue';
import type { RecipeSummary } from '@/recipes/recipe.ts';

/** One of home's rows: its heading, its recipes' cards, and a link to all of them. */
defineProps<{
  title: string;
  recipes: RecipeSummary[];
  /** Where all of them are. */
  seeAll: RouteLocationRaw;
  /** What they are, after "See all", for screen readers, since every row has the link. */
  seeAllOf: string;
}>();

const headingId = useId();
</script>

<template>
  <section
    class="mt-10"
    :aria-labelledby="headingId"
  >
    <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2
        :id="headingId"
        class="text-lg font-semibold"
      >
        {{ title }}
      </h2>
      <RouterLink
        :to="seeAll"
        class="text-sm font-medium underline underline-offset-4"
      >
        <!-- The space in the expression: Vue drops one alone at the start of an element. -->
        See all<span class="sr-only">{{ ` ${seeAllOf}` }}</span>
      </RouterLink>
    </div>
    <ul
      :aria-labelledby="headingId"
      class="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
    >
      <li
        v-for="recipe in recipes"
        :key="recipe.id"
      >
        <RecipeCard
          :recipe="recipe"
          :level="3"
          :sizes="HOME_CARD_SIZES"
        />
      </li>
    </ul>
  </section>
</template>
