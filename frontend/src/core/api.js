const DEFAULT_API_URL =
  typeof import.meta !== "undefined" && import.meta.env?.VITE_API_URL
    ? import.meta.env.VITE_API_URL
    : "/api/split";

export function toExpensePayload(expenses) {
  return expenses.map((expense) => ({
    paidBy: expense.paidBy,
    description: expense.description,
    category: expense.category,
    amount: Math.round((Number(expense.amount) + Number.EPSILON) * 100) / 100,
  }));
}

export function extractApiError(body, status) {
  if (body && typeof body === "object") {
    if (typeof body.error === "string" && body.error.trim()) {
      return body.error;
    }
    if (typeof body.detail === "string" && body.detail.trim()) {
      return body.detail;
    }
    if (typeof body.title === "string" && body.title.trim()) {
      return body.title;
    }
    if (body.errors && typeof body.errors === "object") {
      const firstList = Object.values(body.errors).find(
        (list) => Array.isArray(list) && list.length > 0,
      );
      if (firstList) {
        return String(firstList[0]);
      }
    }
  }
  return `El servidor respondió ${status}.`;
}

export async function calculateSplit(expenses, { apiUrl = DEFAULT_API_URL, fetchImpl = fetch } = {}) {
  const response = await fetchImpl(apiUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(toExpensePayload(expenses)),
  });

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(extractApiError(body, response.status));
  }

  return body;
}
