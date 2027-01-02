type LifecycleValue = string | boolean;

export function useCatalogLifecycle() {
  const admin = useAdminStore();
  const { t } = useI18n();
  const toast = useToast();

  async function apply(
    id: string,
    action: string,
    field: string,
    current: LifecycleValue,
    next: LifecycleValue,
    allowUndo = true,
    undoOf?: string,
  ) {
    const fields =
      field === "deprecated"
        ? ["id", field]
        : ["id", field, "expectedLifecycleValue"];
    let auditId: string | undefined;
    const ok = await admin.executeAction(
      action,
      [...fields, ...(undoOf ? ["undoOf"] : [])],
      { id, [field]: next, expectedLifecycleValue: current, undoOf },
      (value) => {
        auditId = value;
      },
    );
    if (!ok) {
      toast.add({ title: t(admin.error), color: "error" });
      return false;
    }
    toast.add({
      title: t("admin.lifecycle.stateSaved"),
      actions:
        allowUndo && auditId
          ? [
              {
                label: t("admin.lifecycle.undo"),
                onClick: () =>
                  void apply(id, action, field, next, current, false, auditId),
              },
            ]
          : [],
    });
    return true;
  }

  return { apply };
}
