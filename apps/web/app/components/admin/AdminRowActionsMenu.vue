<script setup lang="ts">
import type { DropdownMenuItem } from "@nuxt/ui";

defineProps<{
  items: DropdownMenuItem[];
  disabled?: boolean;
}>();

const { t } = useI18n();
</script>

<template>
  <UDropdownMenu v-if="items.length" :items="items" :content="{ align: 'end' }">
    <UButton
      color="neutral"
      variant="ghost"
      size="xs"
      icon="i-lucide-ellipsis-vertical"
      :aria-label="t('admin.moreActions')"
      :disabled="disabled"
    />
  </UDropdownMenu>
</template>
