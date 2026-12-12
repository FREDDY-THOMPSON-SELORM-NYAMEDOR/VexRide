const FALLBACK_API_BASE_URL = 'https://vexride.onrender.com';

const rawBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL || FALLBACK_API_BASE_URL;
export const API_BASE_URL = String(rawBaseUrl).replace(/\/+$/, '');

async function parseResponseBody(response) {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch (_error) {
    return { success: false, message: response.ok ? 'Unexpected server response.' : `Server error (${response.status}).` };
  }
}

async function requestJson(path, options = {}) {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const response = await fetch(`${API_BASE_URL}${normalizedPath}`, options);
  const data = await parseResponseBody(response);
  if (!response.ok || !data.success) {
    const error = new Error(data.message || `Request failed (${response.status})`);
    error.status = response.status;
    error.code = data.code;
    error.activeRide = data.activeRide;
    throw error;
  }
  return data;
}

export async function postJson(path, body, accessToken) {
  return requestJson(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
    },
    body: JSON.stringify(body)
  });
}

export async function patchJson(path, body) {
  return requestJson(path, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

export async function deleteJson(path, body, accessToken) {
  return requestJson(path, {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
    },
    body: JSON.stringify(body)
  });
}

export async function getJson(path) {
  return requestJson(path, { method: 'GET' });
}
