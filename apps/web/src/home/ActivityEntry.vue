<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import UserAvatar from '@/components/UserAvatar.vue';
import { PART_NAMES } from '@/recipes/changes.ts';
import type { ActivityItem } from './activity.ts';

/** One thing someone did: who, what, to which recipe and when. */
const { item } = defineProps<{ item: ActivityItem }>();

const VERBS = { added: 'added', changed: 'changed', commented: 'commented on' } as const;

const parts = computed(() =>
  item.kind === 'changed' ? item.parts.map((part) => PART_NAMES[part]).join(', ') : '',
);

const atFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
</script>

<template>
  <div class="flex gap-3">
    <UserAvatar
      size="md"
      :person="item.actor"
    />
    <div class="min-w-0 flex-1 space-y-1">
      <p class="break-words">
        <span class="font-medium">{{ item.actor.name }}</span>
        {{ VERBS[item.kind] }}
        <RouterLink
          :to="{ name: 'recipe', params: { id: item.recipe.id } }"
          class="font-medium underline underline-offset-2"
        >
          {{ item.recipe.title }}
        </RouterLink>
      </p>
      <template v-if="item.kind === 'changed'">
        <p
          v-if="item.message"
          class="break-words"
        >
          {{ item.message }}
        </p>
        <p class="text-sm text-muted-foreground">
          <template v-if="parts">
            Changed: {{ parts }} ·
          </template>
          <RouterLink
            :to="{
              name: 'compare-revisions',
              params: { id: item.recipe.id, from: item.revision - 1, to: item.revision },
            }"
            class="underline underline-offset-2"
          >
            See what changed<span class="sr-only">{{ ` in ${item.recipe.title}` }}</span>
          </RouterLink>
        </p>
      </template>
      <blockquote
        v-else-if="item.kind === 'commented'"
        class="border-l-2 pl-3 text-sm break-words"
      >
        {{ item.excerpt }}
      </blockquote>
      <p class="text-sm text-muted-foreground">
        <time :datetime="item.at">{{ atFormat.format(new Date(item.at)) }}</time>
      </p>
    </div>
  </div>
</template>
