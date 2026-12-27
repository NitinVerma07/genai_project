/**
 * api.js — Centralized fetch wrapper with Bearer JWT attachment.
 *
 * Token storage policy:
 *   - Guest trial tokens live ONLY in `sessionStorage` (wiped when tab closes).
 *   - Registered / Google tokens live in `localStorage` (persist across days).
 */

const TOKEN_KEY = "mentor_ai_token";
const STORAGE_MODE_KEY = "mentor_ai_storage_mode";

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/** Retrieve the active JWT from sessionStorage (guest) or localStorage (account). */
export function getToken() {
  return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY);
}

/** Return "session" for guest trials, "local" for persistent accounts, or null. */
export function getStorageMode() {
  if (sessionStorage.getItem(TOKEN_KEY)) return "session";
  if (localStorage.getItem(TOKEN_KEY)) return "local";
  return null;
}

/** Persist the JWT in the correct storage backend and clear the other one. */
export function saveToken(token, storageMode) {
  clearToken();
  const target = storageMode === "session" ? sessionStorage : localStorage;
  target.setItem(TOKEN_KEY, token);
  target.setItem(STORAGE_MODE_KEY, storageMode);
}

/** Remove auth tokens from both storages on logout or 401 expiry. */
export function clearToken() {
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(STORAGE_MODE_KEY);
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(STORAGE_MODE_KEY);
}

let unauthorizedHandler = null;

/** Register a callback invoked whenever an authenticated API call returns HTTP 401. */
export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

/** Extract a safe human-readable error message from FastAPI JSON responses. */
function parseErrorDetail(data, fallback) {
  if (!data) return fallback;
  if (typeof data.detail === "string") return data.detail;
  if (Array.isArray(data.detail) && data.detail.length > 0) {
    return data.detail.map((item) => item.msg || "Invalid input").join(" ");
  }
  return fallback;
}

/**
 * Execute an API request with optional JSON body and automatic Bearer JWT header.
 * @param {string} path - Relative API path, e.g. "/api/sessions"
 * @param {object} options - fetch options (`method`, `body`, `auth`)
 */
export async function apiRequest(path, { method = "GET", body = undefined, auth = true } = {}) {
  const headers = {};
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  if (auth) {
    const token = getToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  let response;
  try {
    response = await fetch(path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError("Network error. Confirm the FastAPI server is running.", 0);
  }

  // 204 No Content (e.g., DELETE /api/sessions/{id})
  if (response.status === 204) {
    return null;
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const message = parseErrorDetail(data, `Request failed (${response.status}).`);
    if (response.status === 401 && auth && typeof unauthorizedHandler === "function") {
      unauthorizedHandler(message);
    }
    throw new ApiError(message, response.status);
  }

  return data;
}

// ---------- Auth Endpoints ----------
export const fetchAuthConfig = () => apiRequest("/api/auth/config", { auth: false });
export const fetchCurrentUser = () => apiRequest("/api/auth/me");
export const guestSignIn = (payload) =>
  apiRequest("/api/auth/guest", { method: "POST", body: payload, auth: false });
export const registerAccount = (payload) =>
  apiRequest("/api/auth/register", { method: "POST", body: payload, auth: false });
export const loginAccount = (payload) =>
  apiRequest("/api/auth/login", { method: "POST", body: payload, auth: false });
export const googleSignIn = (payload) =>
  apiRequest("/api/auth/google", { method: "POST", body: payload, auth: false });

// ---------- Mentorship Session Endpoints ----------
export const createSession = (payload) =>
  apiRequest("/api/sessions", { method: "POST", body: payload });
export const listSessions = () => apiRequest("/api/sessions");
export const getSessionById = (sessionId) =>
  apiRequest(`/api/sessions/${encodeURIComponent(sessionId)}`);
export const sendFollowUp = (sessionId, payload) =>
  apiRequest(`/api/sessions/${encodeURIComponent(sessionId)}/message`, {
    method: "POST",
    body: payload,
  });
export const deleteSessionById = (sessionId) =>
  apiRequest(`/api/sessions/${encodeURIComponent(sessionId)}`, { method: "DELETE" });
