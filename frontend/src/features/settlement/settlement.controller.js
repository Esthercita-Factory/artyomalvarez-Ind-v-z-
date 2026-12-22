import { calculateSplit } from "../../core/api.js";
import { copyText } from "../../core/clipboard.js";
import { formatMoney, minMax, transferKey } from "../../core/format.js";
import { getAlias, setAlias } from "../../domain/aliases.js";
import { renderCalcPreview, renderResults, resetResultsDom } from "./settlement.view.js";

/**
 * Formats the settlement summary message for WhatsApp sharing.
 */
export function buildWhatsappShareText({ result, eventData }) {
  if (!result) return "";

  const lines = ["*Resumen InDivizia*"];
  const { min: minimumShare, max: maximumShare } = minMax(
    result.people.map((person) => person.fairShare),
  );
  lines.push(`Total: ${formatMoney(result.total)}`);
  lines.push(
    minimumShare === maximumShare
      ? `Cuota: ${formatMoney(minimumShare)} por persona`
      : `Cuotas: entre ${formatMoney(minimumShare)} y ${formatMoney(maximumShare)}`,
  );
  lines.push("");
  result.transfers.forEach((transfer) => {
    const alias = getAlias(eventData, transfer.to);
    lines.push(
      `${transfer.from} le transfiere ${formatMoney(transfer.amount)} a ${transfer.to}${
        alias ? ` (llave/cuenta: ${alias})` : ""
      }`,
    );
  });

  return lines.join("\n");
}

/**
 * Keeps only paid transfer keys that still exist in the current calculation result.
 */
export function sanitizePaidTransfers(result, storedPaidTransfers = []) {
  const validKeys = new Set((result?.transfers ?? []).map(transferKey));
  return new Set((storedPaidTransfers ?? []).filter((key) => validKeys.has(key)));
}

/**
 * Initializes calculation, balances, transfer tracking, alias saving, and WhatsApp sharing.
 */
export function initSettlement({
  $,
  store,
  toast,
  saveState,
  calculateSplitFn = calculateSplit,
  copyTextFn = copyText,
  onRenameGuest,
  confirmFn = (msg) => window.confirm(msg),
  openUrlFn = (url) => window.open(url, "_blank", "noopener"),
  setTimeoutFn = (fn, ms) => window.setTimeout(fn, ms),
}) {
  function redrawResults({ scroll = false } = {}) {
    const state = store.getState();
    const result = state.resultadoActual;
    if (!result) return;
    renderResults({
      $,
      eventData: store.getActiveEvent(),
      expenses: state.expenses,
      result,
      paidTransfers: state.paidTransfers,
      scroll,
    });
  }

  function clearQuotas({
    confirm = true,
    silent = false,
    markPending = false,
    clearPaidTransfers = true,
  } = {}) {
    const state = store.getState();
    const resultsEl = $("#resultados");
    const hadResults = Boolean(state.resultadoActual) || (resultsEl ? !resultsEl.hidden : false);
    if (hadResults && confirm && !confirmFn("¿Deseas limpiar las cuotas y transferencias?")) {
      return;
    }

    if (clearPaidTransfers) {
      const nextPaid = new Set();
      const active = store.getActiveEvent();
      if (active) active.paidTransfers = [];
      store.setState({ paidTransfers: nextPaid });
      saveState();
    }

    if (!hadResults) {
      if (!silent) toast.showToast("No hay cuotas calculadas para limpiar.");
      return;
    }

    store.setState({
      resultadoActual: null,
      hasPendingChanges: markPending && hadResults,
    });
    resetResultsDom($);

    if (!silent) toast.showToast("Cuotas limpiadas. Los gastos siguen cargados.");
  }

  function invalidateResults({ markPending = true, clearPaidTransfers = true } = {}) {
    clearQuotas({ confirm: false, silent: true, markPending, clearPaidTransfers });
  }

  $("#btnCalcular")?.addEventListener("click", async () => {
    const { expenses } = store.getState();
    if (expenses.length === 0) {
      toast.showToast("Agrega al menos un gasto primero.");
      return;
    }

    const button = $("#btnCalcular");
    const labelEl = $("#btnCalcularTexto");
    button.disabled = true;
    if (labelEl) labelEl.textContent = "Calculando...";

    try {
      const result = await calculateSplitFn(expenses);
      const nextPaid = sanitizePaidTransfers(result, store.getActiveEvent()?.paidTransfers);
      store.setState({
        resultadoActual: result,
        paidTransfers: nextPaid,
        hasPendingChanges: false,
      });
      saveState();
      renderCalcPreview({
        $,
        expenses: store.getState().expenses,
        hasPendingChanges: false,
      });
      redrawResults({ scroll: true });
    } catch (error) {
      console.error(error);
      const message =
        error instanceof TypeError
          ? "No se pudo conectar con el servidor. Verifica que el backend esté ejecutándose."
          : error.message;
      toast.showToast(`No se pudo calcular: ${message}`);
    } finally {
      button.disabled = false;
      if (labelEl) labelEl.textContent = "Calcular la vaca";
    }
  });

  $("#balancesList")?.addEventListener("click", (event) => {
    const button = event.target.closest(".save-guest-name-btn");
    if (!button) return;

    const row = button.closest(".balance-item");
    const input = row?.querySelector(".guest-name-input");
    onRenameGuest?.(button.dataset.person, input?.value ?? "");
  });

  $("#balancesList")?.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    const input = event.target.closest(".guest-name-input");
    if (!input) return;

    event.preventDefault();
    onRenameGuest?.(input.dataset.person, input.value);
  });

  $("#transfersList")?.addEventListener("click", async (event) => {
    const paidButton = event.target.closest(".transfer-paid-btn");
    if (paidButton) {
      const key = paidButton.dataset.transferKey;
      const { paidTransfers, resultadoActual } = store.getState();
      const nextPaid = new Set(paidTransfers);
      if (nextPaid.has(key)) {
        nextPaid.delete(key);
      } else {
        nextPaid.add(key);
        if (resultadoActual && nextPaid.size === resultadoActual.transfers.length) {
          toast.showToast("¡Listo! Todas las transferencias quedaron marcadas como pagadas.");
        }
      }
      store.setState({ paidTransfers: nextPaid });
      saveState();
      redrawResults({ scroll: false });
      return;
    }

    const aliasButton = event.target.closest(".save-alias-btn");
    if (aliasButton) {
      const row = aliasButton.closest(".transfer-item");
      const input = row?.querySelector(".alias-input");
      setAlias(store.getActiveEvent(), aliasButton.dataset.person, input?.value ?? "");
      saveState();
      aliasButton.textContent = "Guardado";
      setTimeoutFn(() => {
        aliasButton.textContent = "Guardar llave";
      }, 1500);
      return;
    }

    const button = event.target.closest(".copy-btn");
    if (!button) return;

    try {
      const recipient = button.dataset.recipient;
      const alias = getAlias(store.getActiveEvent(), recipient);
      const text = `${button.dataset.from} le transfiere ${button.dataset.amount} a ${recipient}${
        alias ? `. Llave o cuenta: ${alias}` : ""
      }`;
      await copyTextFn(text);
      button.textContent = "¡Copiado!";
      setTimeoutFn(() => {
        button.textContent = "Copiar detalle";
      }, 1500);
    } catch {
      toast.showToast("No se pudo copiar el detalle.");
    }
  });

  $("#btnWhatsapp")?.addEventListener("click", () => {
    const { resultadoActual } = store.getState();
    if (!resultadoActual) return;

    const text = buildWhatsappShareText({
      result: resultadoActual,
      eventData: store.getActiveEvent(),
    });
    openUrlFn(`https://wa.me/?text=${encodeURIComponent(text)}`);
  });

  $("#btnLimpiarCuotas")?.addEventListener("click", () => clearQuotas());

  return {
    clearQuotas,
    invalidateResults,
    redrawResults,
  };
}
