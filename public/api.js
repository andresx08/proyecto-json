export class HttpError extends Error {
  constructor(response, data) {
    super(data?.error || `Error HTTP ${response.status}`);
    this.status = response.status;
    this.field = data?.field;
  }
}

export async function requestJson(path, { method = "GET", body } = {}) {
  const response = await fetch(path, {
    method,
    headers: {
      Accept: "application/json",
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!response.ok) throw new HttpError(response, data);
  return { data, status: response.status };
}
