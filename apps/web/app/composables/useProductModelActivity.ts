import type { DropdownMenuItem } from "@nuxt/ui";

export function useProductModelActivity() {
  const { t } = useI18n();
  const admin = useAdminStore();
  const toast = useToast();

  function activityItem(
    productId: string,
    modelId: string,
    isActive: boolean,
  ): DropdownMenuItem {
    return {
      label: isActive
        ? t("admin.lifecycle.disable")
        : t("admin.lifecycle.enable"),
      icon: isActive ? "i-lucide-pause" : "i-lucide-play",
      onSelect: async () => {
        const ok = await admin.updateEntity(
          "productAiModel",
          "",
          ["isActive"],
          { isActive: !isActive },
          { productId, modelId },
        );
        if (!ok) toast.add({ title: t(admin.error), color: "error" });
      },
    };
  }

  return { activityItem };
}
