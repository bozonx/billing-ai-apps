<script setup lang="ts">
const model = defineModel<string>({ required: true });
const { t } = useI18n();
const isVisible = ref(false);
const toggleLabel = computed(() =>
  isVisible.value ? t("common.hideSecret") : t("common.showSecret"),
);
</script>

<template>
  <UInput
    v-model="model"
    :type="isVisible ? 'text' : 'password'"
    autocomplete="off"
    autocapitalize="off"
    :spellcheck="false"
  >
    <template #trailing>
      <UButton
        type="button"
        color="neutral"
        variant="link"
        size="sm"
        :icon="isVisible ? 'i-lucide-eye-off' : 'i-lucide-eye'"
        :aria-label="toggleLabel"
        :title="toggleLabel"
        @click="isVisible = !isVisible"
      />
    </template>
  </UInput>
</template>
