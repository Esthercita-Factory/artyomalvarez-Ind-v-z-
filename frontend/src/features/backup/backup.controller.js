import { parseBackup, serializeBackup } from "../../core/storage.js";
import { selectActiveEvent } from "../../core/store.js";

/**
 * Validates and applies a JSON backup payload into the store (after user confirmation).
 */
export function applyImportedBackup(
  store,
  rawText,
  {
    confirmFn = (msg) => window.confirm(msg),
    parseBackupFn = parseBackup,
  } = {},
) {
  const backup = parseBackupFn(rawText);
  const confirmed = confirmFn(
    `Se reemplazarán las vacas actuales por ${backup.events.length} ${
      backup.events.length === 1 ? "vaca" : "vacas"
    } del archivo. ¿Continuar?`,
  );
  if (!confirmed) {
    return { applied: false, cancelled: true, count: backup.events.length };
  }

  const nextActive = selectActiveEvent({
    events: backup.events,
    activeEventId: backup.activeEventId,
  });

  store.setState({
    events: backup.events,
    activeEventId: backup.activeEventId,
    statsScope: "all",
    selectedStatsCategory: "",
    expenses: nextActive.expenses,
    paidTransfers: new Set(nextActive.paidTransfers ?? []),
  });

  return {
    applied: true,
    cancelled: false,
    count: backup.events.length,
    activeEvent: nextActive,
  };
}

/**
 * Serializes store events and triggers browser download of the JSON backup file.
 */
export function exportBackupFile({
  store,
  toast,
  serializeBackupFn = serializeBackup,
  createObjectURLFn = (blob) => URL.createObjectURL(blob),
  revokeObjectURLFn = (url) => URL.revokeObjectURL(url),
  nowFn = () => new Date(),
}) {
  try {
    const { events, activeEventId } = store.getState();
    const json = serializeBackupFn(events, activeEventId);
    const blob = new Blob([json], { type: "application/json" });
    const url = createObjectURLFn(blob);
    const dateStamp = nowFn().toISOString().slice(0, 10);
    const link = document.createElement("a");
    link.href = url;
    link.download = `indivizia-backup-${dateStamp}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    revokeObjectURLFn(url);
    toast.showToast("Respaldo JSON descargado.");
  } catch (error) {
    console.error(error);
    toast.showToast("No se pudo exportar el respaldo.");
  }
}

/**
 * Binds export and import backup buttons to the store.
 */
export function initBackup({
  $,
  store,
  toast,
  saveState,
  invalidateResults,
  onAfterImport,
  confirmFn = (msg) => window.confirm(msg),
}) {
  const triggerExport = () => exportBackupFile({ store, toast });

  $("#btnExportarEventos")?.addEventListener("click", triggerExport);
  $("#btnStatsExportar")?.addEventListener("click", triggerExport);

  $("#btnImportarEventos")?.addEventListener("click", () => {
    $("#inputImportarEventos")?.click();
  });
  $("#btnStatsImportar")?.addEventListener("click", () => {
    $("#inputImportarEventos")?.click();
  });

  $("#inputImportarEventos")?.addEventListener("change", async (event) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;

    try {
      const text = await file.text();
      const outcome = applyImportedBackup(store, text, { confirmFn });
      if (!outcome.applied) return;

      invalidateResults({ clearPaidTransfers: false });
      onAfterImport?.(outcome.activeEvent);
      saveState();
      if ($("#eventDialog")?.open) $("#eventDialog").close();
      toast.showToast(
        `Importadas ${outcome.count} ${outcome.count === 1 ? "vaca" : "vacas"}.`,
      );
    } catch (error) {
      toast.showToast(error.message || "No se pudo importar el archivo.");
    }
  });
}
