export function prefersReducedMotion() {
  return Boolean(
    typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
  );
}

export function createToastController($) {
  let toastActionCallback = null;
  let timeoutId = null;
  let storageWarningShown = false;

  function showToast(message, { actionLabel = "", onAction = null, duration = 3400 } = {}) {
    const toast = $("#toast");
    const textEl = $("#toastText");
    const actionBtn = $("#toastAction");
    if (!toast) return;

    if (textEl) {
      textEl.textContent = message;
    } else {
      toast.textContent = message;
    }

    toastActionCallback = typeof onAction === "function" ? onAction : null;
    if (actionBtn) {
      actionBtn.hidden = !toastActionCallback || !actionLabel;
      actionBtn.textContent = actionLabel || "Deshacer";
    }

    toast.classList.add("visible");
    window.clearTimeout(timeoutId);
    timeoutId = window.setTimeout(() => {
      toast.classList.remove("visible");
      toastActionCallback = null;
      if (actionBtn) actionBtn.hidden = true;
    }, duration);
  }

  function showStorageWarning() {
    if (storageWarningShown) return;
    showToast("No se pudo guardar en este navegador. Exporta un respaldo para no perder los cambios.", {
      duration: 7000,
    });
    storageWarningShown = true;
  }

  function resetStorageWarning() {
    storageWarningShown = false;
  }

  $("#toastAction")?.addEventListener("click", () => {
    const cb = toastActionCallback;
    toastActionCallback = null;
    window.clearTimeout(timeoutId);
    $("#toast")?.classList.remove("visible");
    const actionBtn = $("#toastAction");
    if (actionBtn) actionBtn.hidden = true;
    if (typeof cb === "function") cb();
  });

  return {
    showToast,
    showStorageWarning,
    resetStorageWarning,
  };
}
