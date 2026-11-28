<script setup lang="ts">
import { can, QUICK_MINUTES } from '@myli/shared';
import { useQuery } from '@tanstack/vue-query';
import { computed, useId } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { useRetry } from '@/api/retry.ts';
import { sessionQuery } from '@/auth/session.ts';
import RetryableFailure from '@/components/RetryableFailure.vue';
import HomeRow from '@/home/HomeRow.vue';
import { homeQuery, tagSearch } from '@/home/home.ts';
import RecentActivity from '@/home/RecentActivity.vue';
import { pageNotice } from '@/lib/page-notice.ts';
import { queryFromSearch } from '@/search/search.ts';

/**
 * Rows of recipes (spec §3.4, Browsing), each linking to all of its kind, from the database rather
 * than search, so home works while search is unavailable, then recent activity and the tags. A row
 * with nothing in it isn't shown.
 */

const router = useRouter();
/** Taken once: what the page that sent someone here said happened. */
const notice = pageNotice(router);
const { data: user } = useQuery(sessionQuery);
const canCreate = computed(() => can(user.value ?? null, 'recipe.create'));
const query = useQuery(homeQuery);
const { failure, retrying, stillFailing, retry } = useRetry(query);
const home = computed(() => query.data.value);

const savedFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const recipesText = (count: number) => (count === 1 ? '1 recipe' : `${String(count)} recipes`);
const draftsHeadingId = useId();
const tagsHeadingId = useId();
</script>

<template>
  <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
    <h1 class="text-2xl font-semibold">
      Home
    </h1>
    <RouterLink
      :to="{ name: 'recipes' }"
      class="text-sm font-medium underline underline-offset-4"
    >
      All recipes
    </RouterLink>
  </div>
  <p
    role="status"
    class="mt-2 text-sm"
  >
    {{ notice }}
  </p>

  <RetryableFailure
    v-if="failure"
    class="mt-6"
    :error="failure"
    :retrying="retrying"
    :still-failing="stillFailing"
    @retry="retry"
  />
  <p
    v-else-if="!home"
    class="mt-6 text-sm text-muted-foreground"
  >
    Loading…
  </p>
  <template v-else>
    <section
      v-if="home.drafts.length > 0"
      class="mt-6"
      :aria-labelledby="draftsHeadingId"
    >
      <h2
        :id="draftsHeadingId"
        class="text-lg font-semibold"
      >
        Pick up where you left off
      </h2>
      <ul class="mt-3 flex flex-col gap-2">
        <li
          v-for="draft in home.drafts"
          :key="draft.recipeId"
          class="break-words"
        >
          <RouterLink
            :to="{ name: 'edit-recipe', params: { id: draft.recipeId } }"
            class="font-medium underline underline-offset-4"
          >
            {{ draft.title }}
          </RouterLink>
          <span class="text-sm text-muted-foreground">
            · Draft saved {{ savedFormat.format(new Date(draft.savedAt)) }}
          </span>
        </li>
      </ul>
    </section>

    <template v-if="home.recent.length === 0">
      <p class="mt-6 text-sm">
        No recipes yet.
      </p>
      <p
        v-if="canCreate"
        class="mt-4 text-sm"
      >
        <RouterLink
          :to="{ name: 'new-recipe' }"
          class="font-medium underline underline-offset-4"
        >
          Write the first one
        </RouterLink>
      </p>
    </template>
    <HomeRow
      v-else
      title="Recently added"
      :recipes="home.recent"
      :see-all="{ name: 'recipes' }"
      see-all-of="recipes"
    />
    <HomeRow
      v-if="home.topRated.length > 0"
      title="Top rated"
      :recipes="home.topRated"
      :see-all="{ name: 'search', query: queryFromSearch({ sort: 'rating' }) }"
      see-all-of="top rated recipes"
    />
    <HomeRow
      v-if="home.favorites.length > 0"
      title="Your favorites"
      :recipes="home.favorites"
      :see-all="{ name: 'favorites' }"
      see-all-of="your favorites"
    />
    <HomeRow
      v-if="home.quick.length > 0"
      title="Quick to make"
      :recipes="home.quick"
      :see-all="{ name: 'search', query: queryFromSearch({ maxMinutes: QUICK_MINUTES }) }"
      :see-all-of="`recipes that take ${String(QUICK_MINUTES)} minutes or less`"
    />


    <RecentActivity />

    <section
      v-if="home.tags.length > 0"
      class="mt-10"
      :aria-labelledby="tagsHeadingId"
    >
      <h2
        :id="tagsHeadingId"
        class="text-lg font-semibold"
      >
        Browse by tag
      </h2>
      <ul class="mt-3 flex flex-wrap gap-2">
        <li
          v-for="tag in home.tags"
          :key="tag.id"
        >
          <RouterLink
            :to="{ name: 'search', query: tagSearch(tag) }"
            class="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1 text-sm break-words text-secondary-foreground hover:bg-secondary/80"
          >
            <span>{{ tag.name }}<span class="sr-only">, {{ recipesText(tag.recipes) }}</span></span>
            <span
              class="font-semibold tabular-nums"
              aria-hidden="true"
            >{{ tag.recipes }}</span>
          </RouterLink>
        </li>
      </ul>
    </section>
  </template>
</template>
