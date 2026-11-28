<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query';
import { computed, useId } from 'vue';
import { RouterLink } from 'vue-router';
import { useRetry } from '@/api/retry.ts';
import RetryableFailure from '@/components/RetryableFailure.vue';
import ActivityEntry from './ActivityEntry.vue';
import { recentActivityQuery } from './activity.ts';

/**
 * Home's few latest items of recent activity (spec §3.4), linking to the Activity page. A query of
 * its own, so home's rows show whether or not it does. Shown once there's something to show.
 */

const query = useQuery(recentActivityQuery);
const { failure, retrying, stillFailing, retry } = useRetry(query);
const items = computed(() => query.data.value?.items ?? []);
const headingId = useId();
</script>

<template>
  <section
    v-if="items.length > 0 || failure"
    class="mt-10"
    :aria-labelledby="headingId"
  >
    <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2
        :id="headingId"
        class="text-lg font-semibold"
      >
        Recent activity
      </h2>
      <RouterLink
        v-if="items.length > 0"
        :to="{ name: 'activity' }"
        class="text-sm font-medium underline underline-offset-4"
      >
        <!-- The space in the expression: Vue drops one alone at the start of an element. -->
        See all<span class="sr-only">{{ ' activity' }}</span>
      </RouterLink>
    </div>
    <ol
      v-if="items.length > 0"
      :aria-labelledby="headingId"
      class="mt-4 divide-y border-y"
    >
      <li
        v-for="item in items"
        :key="item.id"
        class="py-4"
      >
        <ActivityEntry :item="item" />
      </li>
    </ol>
    <RetryableFailure
      v-else-if="failure"
      class="mt-4"
      :error="failure"
      :retrying="retrying"
      :still-failing="stillFailing"
      @retry="retry"
    />
  </section>
</template>
