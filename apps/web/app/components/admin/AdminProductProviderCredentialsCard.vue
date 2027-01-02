<script setup lang="ts">
import {
  AI_PROVIDERS,
  makeKeyHint,
  supportsProviderCredentialTest,
  type ProductProviderCredentialSummary as ProductCredentialRow,
  type ProviderCredentialConfig as CredentialConfig,
  type ProviderCredentialStatus,
  type ProviderCredentialTestResult,
} from "@billing/contracts";
import type { DropdownMenuItem } from "@nuxt/ui";
import { errorMessageKey } from "~/utils/api-error";

const props = defineProps<{
  productId: string;
  rows: ProductCredentialRow[];
}>();

const { t } = useI18n();
const admin = useAdminStore();
const canWrite = computed(() => admin.can("integrations:write"));
const credentialsUrl = computed(
  () => `/api/v1/admin/products/${props.productId}/provider-credentials`,
);
const statusFilter = ref<ProviderCredentialStatus>("active");
const rowsByStatus = computed(() => ({
  active: props.rows.filter((row) => row.status === "active"),
  disabled: props.rows.filter((row) => row.status === "disabled"),
}));
const statusTabs = computed(() =>
  (
    [
      { value: "active", label: t("admin.lifecycle.activeIntegrations") },
      { value: "disabled", label: t("admin.lifecycle.disabledIntegrations") },
    ] as const
  ).map((tab) => ({
    ...tab,
    badge: {
      label: rowsByStatus.value[tab.value].length,
      variant: "subtle",
      size: "xs",
    } as const,
  })),
);
const visibleRows = computed(() => rowsByStatus.value[statusFilter.value]);

const isModalOpen = ref(false);
const editingRow = ref<ProductCredentialRow | null>(null);
const saving = ref(false);
const formError = ref<string | null>(null);
const actionFeedback = ref<{
  id: string;
  ok: boolean;
  message: string;
} | null>(null);
const testingId = ref<string | null>(null);
const testingForm = ref(false);
const formTestFeedback = ref<{ ok: boolean; message: string } | null>(null);
let formRevision = 0;
const deletingRow = ref<ProductCredentialRow | null>(null);
const deleting = ref(false);
const updatingStatus = ref(false);

const form = reactive({
  provider: AI_PROVIDERS[0] ?? "openai",
  apiKey: "",
  baseUrl: "",
  organizationId: "",
  region: "",
  status: "active" as ProviderCredentialStatus,
});

const providerOptions = computed(() =>
  AI_PROVIDERS.map((p) => ({ label: p, value: p })),
);

const formActive = computed({
  get: () => form.status === "active",
  set: (active) => {
    form.status = active ? "active" : "disabled";
  },
});
const formKeyHint = computed(() =>
  form.apiKey.trim() ? makeKeyHint(form.apiKey) : editingRow.value?.keyHint,
);
const canTestForm = computed(() =>
  supportsProviderCredentialTest(form.provider),
);

watch(
  [() => ({ ...form }), isModalOpen, credentialsUrl],
  () => {
    formRevision++;
    formTestFeedback.value = null;
  },
  { flush: "sync" },
);

function openAdd() {
  editingRow.value = null;
  form.provider = AI_PROVIDERS[0] ?? "openai";
  form.apiKey = "";
  form.baseUrl = "";
  form.organizationId = "";
  form.region = "";
  form.status = "active";
  formError.value = null;
  isModalOpen.value = true;
}

function openEdit(row: ProductCredentialRow) {
  editingRow.value = row;
  form.provider = row.provider;
  form.apiKey = "";
  form.baseUrl = row.config?.baseUrl ?? "";
  form.organizationId = row.config?.organizationId ?? "";
  form.region = row.config?.region ?? "";
  form.status = row.status;
  formError.value = null;
  isModalOpen.value = true;
}

function buildConfig(): CredentialConfig | null {
  const cfg: CredentialConfig = {};
  if (form.baseUrl.trim()) cfg.baseUrl = form.baseUrl.trim();
  if (form.organizationId.trim())
    cfg.organizationId = form.organizationId.trim();
  if (form.region.trim()) cfg.region = form.region.trim();
  return Object.keys(cfg).length > 0 ? cfg : null;
}

async function submit() {
  saving.value = true;
  formError.value = null;
  try {
    const config = buildConfig();
    if (editingRow.value) {
      const body: Record<string, unknown> = {
        config,
      };
      if (form.apiKey.trim()) body.apiKey = form.apiKey.trim();
      await $fetch(`${credentialsUrl.value}/${editingRow.value.id}/update`, {
        method: "POST",
        body,
        headers: admin.authHeaders(),
      });
    } else {
      await $fetch(credentialsUrl.value, {
        method: "POST",
        body: {
          provider: form.provider,
          apiKey: form.apiKey.trim(),
          config,
          status: form.status,
        },
        headers: admin.authHeaders(),
      });
    }
    await admin.load();
    isModalOpen.value = false;
  } catch (err) {
    formError.value = t(errorMessageKey(err));
  } finally {
    saving.value = false;
  }
}

async function testCredential(url: string, body?: Record<string, unknown>) {
  try {
    const res = await $fetch<ProviderCredentialTestResult>(url, {
      method: "POST",
      headers: admin.authHeaders(),
      body,
    });
    return {
      ok: res.valid && !res.skipped,
      message: res.skipped
        ? t("admin.providerCredentials.testSkipped")
        : res.valid
          ? t("admin.providerCredentials.testOk")
          : t(errorMessageKey({ data: { code: res.errorCode } })),
    };
  } catch (err) {
    return { ok: false, message: t(errorMessageKey(err)) };
  }
}

async function testRow(row: ProductCredentialRow) {
  testingId.value = row.id;
  actionFeedback.value = null;
  try {
    const result = await testCredential(
      `${credentialsUrl.value}/${row.id}/test`,
    );
    actionFeedback.value = { id: row.id, ...result };
  } finally {
    testingId.value = null;
  }
}

async function testForm() {
  if (!canTestForm.value || saving.value || testingForm.value) return;
  const apiKey = form.apiKey.trim();
  if (!editingRow.value && !apiKey) return;
  testingForm.value = true;
  formTestFeedback.value = null;
  const revision = formRevision;
  try {
    const result = await testCredential(
      editingRow.value
        ? `${credentialsUrl.value}/${editingRow.value.id}/test`
        : `${credentialsUrl.value}/test`,
      {
        ...(!editingRow.value ? { provider: form.provider } : {}),
        ...(apiKey ? { apiKey } : {}),
        config: buildConfig(),
      },
    );
    if (revision === formRevision) formTestFeedback.value = result;
  } finally {
    testingForm.value = false;
  }
}

async function toggleStatus(row: ProductCredentialRow) {
  updatingStatus.value = true;
  actionFeedback.value = null;
  try {
    await $fetch(`${credentialsUrl.value}/${row.id}/update`, {
      method: "POST",
      body: { status: row.status === "active" ? "disabled" : "active" },
      headers: admin.authHeaders(),
    });
    await admin.load();
  } catch (err) {
    actionFeedback.value = {
      id: row.id,
      ok: false,
      message: t(errorMessageKey(err)),
    };
  } finally {
    updatingStatus.value = false;
  }
}

function credentialMenuItems(row: ProductCredentialRow): DropdownMenuItem[] {
  const items: DropdownMenuItem[] = [
    {
      label:
        row.status === "active"
          ? t("admin.lifecycle.disable")
          : t("admin.lifecycle.enable"),
      icon: row.status === "active" ? "i-lucide-pause" : "i-lucide-play",
      onSelect: () => toggleStatus(row),
    },
  ];
  if (supportsProviderCredentialTest(row.provider)) {
    items.push({
      label: t("admin.providerCredentials.test"),
      icon: "i-lucide-activity",
      onSelect: () => testRow(row),
    });
  }
  items.push({
    label: t("common.delete"),
    icon: "i-lucide-trash-2",
    color: "error",
    onSelect: () => {
      deletingRow.value = row;
    },
  });
  return items;
}

async function confirmDelete() {
  if (!deletingRow.value) return;
  deleting.value = true;
  try {
    await $fetch(`${credentialsUrl.value}/${deletingRow.value.id}/delete`, {
      method: "POST",
      headers: admin.authHeaders(),
    });
    deletingRow.value = null;
    await admin.load();
  } catch (err) {
    actionFeedback.value = {
      id: deletingRow.value?.id ?? "",
      ok: false,
      message: t(errorMessageKey(err)),
    };
  } finally {
    deleting.value = false;
  }
}
</script>

<template>
  <AppSection
    :title="t('admin.providerCredentials.title')"
    :description="t('admin.providerCredentials.description')"
  >
    <template v-if="canWrite" #actions>
      <UButton
        color="primary"
        variant="soft"
        size="xs"
        icon="i-lucide-plus"
        @click="openAdd"
      >
        {{ t("admin.providerCredentials.add") }}
      </UButton>
    </template>

    <UTabs
      v-model="statusFilter"
      :items="statusTabs"
      :content="false"
      :aria-label="t('admin.providerCredentials.status')"
      class="w-fit max-w-full"
      size="xs"
    />

    <div
      v-if="visibleRows.length === 0"
      class="text-sm text-muted py-4 text-center"
    >
      {{
        rows.length === 0
          ? t("admin.providerCredentials.empty")
          : t("common.noData")
      }}
    </div>

    <div v-else class="overflow-x-auto">
      <table class="w-full text-left text-sm">
        <thead class="border-b border-default text-xs text-muted">
          <tr>
            <th scope="col" class="px-4 py-3 font-medium">
              {{ t("admin.providerCredentials.provider") }}
            </th>
            <th scope="col" class="px-4 py-3 font-medium">
              {{ t("admin.providerCredentials.apiKey") }}
            </th>
            <th scope="col" class="px-4 py-3 font-medium">
              {{ t("admin.providerCredentials.status") }}
            </th>
            <th scope="col" class="px-4 py-3 font-medium whitespace-nowrap">
              {{ t("admin.fields.lastUsedAt") }}
            </th>
            <th v-if="canWrite" scope="col" class="sr-only">
              {{ t("admin.actionsColumn") }}
            </th>
          </tr>
        </thead>
        <tbody class="divide-y divide-default">
          <tr v-for="row in visibleRows" :key="row.id">
            <td class="px-4 py-3">
              <span class="font-medium">{{ row.provider }}</span>
              <p v-if="row.config?.baseUrl" class="text-xs text-muted">
                {{ row.config.baseUrl }}
              </p>
              <p
                v-if="actionFeedback?.id === row.id"
                class="text-xs"
                :class="actionFeedback.ok ? 'text-success' : 'text-error'"
                role="status"
              >
                {{ actionFeedback.message }}
              </p>
            </td>
            <td class="px-4 py-3 whitespace-nowrap">
              <code
                class="rounded bg-muted/50 px-1.5 py-0.5 text-xs text-muted"
                >{{ row.keyHint }}</code
              >
            </td>
            <td class="px-4 py-3">
              <UBadge
                :color="row.status === 'active' ? 'success' : 'neutral'"
                variant="subtle"
                size="xs"
              >
                {{ t(localeKeyFor(adminValues, row.status)) }}
              </UBadge>
            </td>
            <td class="px-4 py-3 whitespace-nowrap">
              <AppDateTime v-if="row.lastUsedAt" :value="row.lastUsedAt" />
              <span v-else class="text-muted">—</span>
            </td>
            <td v-if="canWrite" class="px-4 py-3 text-right whitespace-nowrap">
              <UButton
                color="neutral"
                variant="ghost"
                size="xs"
                icon="i-lucide-pencil"
                :title="t('common.edit')"
                :aria-label="t('common.edit')"
                @click="openEdit(row)"
              />
              <AdminRowActionsMenu
                :items="credentialMenuItems(row)"
                :disabled="testingId !== null || updatingStatus"
              />
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <UModal
      v-model:open="isModalOpen"
      :title="
        editingRow
          ? t('admin.providerCredentials.editTitle', {
              provider: editingRow.provider,
            })
          : t('admin.providerCredentials.addTitle')
      "
    >
      <template #body>
        <form
          id="product-provider-credential-form"
          class="space-y-4"
          @submit.prevent="submit"
        >
          <UAlert
            v-if="formError"
            color="error"
            variant="subtle"
            :title="formError"
            icon="i-lucide-alert-circle"
          />
          <UFormField
            v-if="!editingRow"
            :label="t('admin.providerCredentials.provider')"
            required
          >
            <USelect
              v-model="form.provider"
              :items="providerOptions"
              class="w-full"
            />
          </UFormField>
          <UFormField
            :label="t('admin.providerCredentials.apiKey')"
            :hint="
              editingRow
                ? t('admin.providerCredentials.apiKeyRotateHint')
                : undefined
            "
            :required="!editingRow"
          >
            <AppSecretInput v-model="form.apiKey" class="w-full" />
            <code
              v-if="formKeyHint"
              class="mt-2 inline-block rounded bg-muted/50 px-1.5 py-0.5 text-xs text-muted"
              >{{ formKeyHint }}</code
            >
          </UFormField>
          <UFormField
            v-if="editingRow"
            :label="t('admin.providerCredentials.baseUrl')"
          >
            <UInput
              v-model="form.baseUrl"
              type="url"
              placeholder="https://api.openai.com/v1"
              class="w-full"
            />
          </UFormField>
          <div class="grid gap-4 sm:grid-cols-2">
            <UFormField :label="t('admin.providerCredentials.organizationId')">
              <UInput v-model="form.organizationId" class="w-full" />
            </UFormField>
            <UFormField :label="t('admin.providerCredentials.region')">
              <UInput v-model="form.region" class="w-full" />
            </UFormField>
          </div>
          <UFormField
            v-if="!editingRow"
            :label="t('admin.providerCredentials.status')"
          >
            <USwitch
              v-model="formActive"
              :label="t(localeKeyFor(adminValues, form.status))"
            />
          </UFormField>
          <div v-if="canTestForm" class="space-y-2">
            <UButton
              type="button"
              color="neutral"
              variant="soft"
              icon="i-lucide-activity"
              :loading="testingForm"
              :disabled="saving || (!editingRow && !form.apiKey.trim())"
              @click="testForm"
            >
              {{ t("admin.providerCredentials.test") }}
            </UButton>
            <UAlert
              v-if="formTestFeedback"
              :color="formTestFeedback.ok ? 'success' : 'error'"
              variant="subtle"
              :title="formTestFeedback.message"
              role="status"
            />
          </div>
        </form>
      </template>
      <template #footer>
        <div class="flex w-full items-center justify-end gap-2">
          <div class="flex items-center gap-2">
            <UButton
              color="neutral"
              variant="ghost"
              @click="isModalOpen = false"
            >
              {{ t("common.cancel") }}
            </UButton>
            <UButton
              type="submit"
              form="product-provider-credential-form"
              color="primary"
              :loading="saving"
              :disabled="testingForm || (!editingRow && !form.apiKey.trim())"
            >
              {{ t("common.save") }}
            </UButton>
          </div>
        </div>
      </template>
    </UModal>

    <UModal
      :open="Boolean(deletingRow)"
      :title="t('admin.providerCredentials.deleteTitle')"
      @update:open="
        (open) => {
          if (!open) deletingRow = null;
        }
      "
    >
      <template #body>
        <p class="text-sm text-muted">
          {{
            t("admin.providerCredentials.deleteConfirm", {
              provider: deletingRow?.provider ?? "",
            })
          }}
        </p>
      </template>
      <template #footer>
        <div class="flex justify-end gap-2">
          <UButton color="neutral" variant="ghost" @click="deletingRow = null">
            {{ t("common.cancel") }}
          </UButton>
          <UButton color="error" :loading="deleting" @click="confirmDelete">
            {{ t("common.delete") }}
          </UButton>
        </div>
      </template>
    </UModal>
  </AppSection>
</template>
