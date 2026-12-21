// Cookie сессии управляется браузером и недоступна JavaScript.
localStorage.removeItem("pereplet-token");
localStorage.removeItem("pereplet-user");

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest(path, { method = "GET", body } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let response;
  try {
    response = await fetch(path, {
      method,
      headers,
      credentials: "same-origin",
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError("Нет связи с сервером. Проверьте подключение к интернету и обновите страницу.", 0);
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message = data && typeof data.detail === "string" ? data.detail : `Ошибка сервера (${response.status})`;
    throw new ApiError(message, response.status);
  }
  return data;
}
