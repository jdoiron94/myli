<script setup lang="ts">
import { useInfiniteQuery } from '@tanstack/vue-query';
import { computed, nextTick, useTemplateRef } from 'vue';
import { failureMessage } from '@/api/failure.ts';
import { useRetry } from '@/api/retry.ts';
import RetryableFailure from '@/components/RetryableFailure.vue';
import { Button } from '@/components/ui/button';
import ActivityEntry from '@/home/ActivityEntry.vue';
import { activityQuery } from '@/home/activity.ts';

/**
 * What others did lately on the recipes the reader may see (spec §3.4, Recent activity), newest
 * first, a page at a time.
 */

const query = useInfiniteQuery(activityQuery);
const { failure, retrying, stillFailing, retry } = useRetry(query);
const items = computed(() => query.data.value?.pages.flatMap(({ items }) => items));

const list = useTemplateRef('list');

/** The next page goes below, and focus to its first item, where reading goes on. */
async function showMore() {
  if (query.isFetchingNextPage.value) return;
  const shown = items.value?.length ?? 0;
  const { isError } = await query.fetchNextPage();
  if (isError) return;
  await nextTick();
  const first = list.value?.children[shown];
  if (first instanceof HTMLElement) first.focus();
}
</script>

<template>
  <h1 class="text-2xl font-semibold">
    Recent activity
  </h1>

  <template v-if="items">
    <p
      v-if="items.length === 0"
      class="mt-6 text-muted-foreground"
    >
      Nothing yet. When others add recipes, change them or comment on them, it shows here.
    </p>
    <ol
      v-else
      ref="list"
      aria-label="Recent activity"
      class="mt-6 max-w-prose divide-y border-y"
    >
      <li
        v-for="item in items"
        :key="item.id"
        tabindex="-1"
        class="py-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ActivityEntry :item="item" />
      </li>
    </ol>
    <div
      v-if="query.hasNextPage.value"
      class="mt-4 space-y-2"
    >
      <Button
        variant="outline"
        :aria-disabled="query.isFetchingNextPage.value || undefined"
        @click="showMore"
      >
        {{ query.isFetchingNextPage.value ? 'Loading…' : 'Show more' }}
      </Button>
      <p
        role="status"
        class="text-sm text-destructive"
      >
        {{ query.isFetchNextPageError.value ? failureMessage(query.error.value) : '' }}
      </p>
    </div>
  </template>
  <RetryableFailure
    v-else-if="failure"
    class="mt-6"
    :error="failure"
    :retrying="retrying"
    :still-failing="stillFailing"
    @retry="retry"
  />
  <p
    v-else
    class="mt-6 text-muted-foreground"
  >
    Loading…
  </p>
</template>
