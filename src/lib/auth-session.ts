import type { QueryClient } from "@tanstack/react-query";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

type MaybeAuthError = {
  status?: number;
  statusCode?: number;
  code?: string;
  message?: string;
  name?: string;
};

const EXPIRY_BUFFER_SECONDS = 90;
let refreshPromise: Promise<Session | null> | null = null;
let logoutPromise: Promise<void> | null = null;
let fetchInterceptorInstalled = false;

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

function isBrowser() {
  return typeof window !== "undefined";
}

function clearAuthStorage() {
  if (!isBrowser()) return;
  for (const storage of [window.localStorage, window.sessionStorage]) {
    for (const key of Object.keys(storage)) {
      if (key.startsWith("sb-") && key.includes("auth-token")) {
        storage.removeItem(key);
      }
    }
  }
}

function toAuthError(error: unknown): MaybeAuthError {
  if (error && typeof error === "object") return error as MaybeAuthError;
  return { message: typeof error === "string" ? error : undefined };
}

export function isSessionFresh(session: Session | null | undefined) {
  if (!session?.access_token) return false;
  if (!session.expires_at) return true;
  return session.expires_at > nowSeconds() + EXPIRY_BUFFER_SECONDS;
}

export function isAuthFailure(error: unknown) {
  const authError = toAuthError(error);
  const message = `${authError.name ?? ""} ${authError.message ?? ""}`.toLowerCase();
  return (
    authError.status === 401 ||
    authError.statusCode === 401 ||
    authError.code === "PGRST301" ||
    authError.code === "PGRST303" ||
    message.includes("jwt expired") ||
    message.includes("invalid jwt") ||
    message.includes("authorization") ||
    message.includes("refresh token") ||
    message.includes("session_not_found")
  );
}

export async function refreshAuthSession() {
  if (!isBrowser()) return null;
  if (refreshPromise) return refreshPromise;

  refreshPromise = supabase.auth.refreshSession()
    .then(({ data, error }) => {
      if (error || !data.session) return null;
      return data.session;
    })
    .catch(() => null)
    .finally(() => {
      refreshPromise = null;
    });

  return refreshPromise;
}

function isRecoverableBackendRequest(input: RequestInfo | URL) {
  if (!isBrowser()) return false;
  const backendUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  if (!backendUrl) return false;

  const inputUrl = input instanceof Request ? input.url : String(input);
  const requestUrl = new URL(inputUrl, window.location.origin);
  const backendOrigin = new URL(backendUrl).origin;
  return requestUrl.origin === backendOrigin && !requestUrl.pathname.startsWith("/auth/v1");
}

function retryWithBearer(
  fetchFn: typeof window.fetch,
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  accessToken: string,
) {
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  headers.set("Authorization", `Bearer ${accessToken}`);

  if (input instanceof Request) {
    return fetchFn(new Request(input, { ...init, headers }));
  }
  return fetchFn(input, { ...init, headers });
}

export function installAuthFetchInterceptor(queryClient?: QueryClient) {
  if (!isBrowser() || fetchInterceptorInstalled) return;
  fetchInterceptorInstalled = true;

  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const retryInput = input instanceof Request ? input.clone() : input;
    const response = await originalFetch(input, init);
    if (response.status !== 401 || !isRecoverableBackendRequest(input)) return response;

    const session = await refreshAuthSession();
    if (!session?.access_token) {
      void forceAuthReset(queryClient);
      return response;
    }

    return retryWithBearer(originalFetch, retryInput, init, session.access_token);
  };
}

export async function getFreshSession() {
  if (!isBrowser()) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) return null;
  if (isSessionFresh(data.session)) return data.session;
  return refreshAuthSession();
}

export async function forceAuthReset(queryClient?: QueryClient) {
  if (!isBrowser()) return;
  if (logoutPromise) return logoutPromise;

  logoutPromise = (async () => {
    await queryClient?.cancelQueries();
    queryClient?.clear();
    await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
    clearAuthStorage();
    window.location.assign("/auth");
  })().finally(() => {
    logoutPromise = null;
  });

  return logoutPromise;
}

export async function recoverFromAuthFailure(error: unknown, queryClient?: QueryClient) {
  if (!isAuthFailure(error)) return false;
  const session = await refreshAuthSession();
  if (session) return true;
  await forceAuthReset(queryClient);
  return false;
}

export async function handleGlobalAuthError(error: unknown, options: { queryClient?: QueryClient } = {}) {
  return recoverFromAuthFailure(error, options.queryClient);
}

export async function runWithAuthRetry<T>(
  operation: () => PromiseLike<{ data: T | null; error: unknown | null }>,
  options: { queryClient?: QueryClient } = {},
) {
  let result = await Promise.resolve(operation());
  if (!result.error || !isAuthFailure(result.error)) return result;

  const recovered = await recoverFromAuthFailure(result.error, options.queryClient);
  if (!recovered) return result;

  result = await Promise.resolve(operation());
  if (result.error && isAuthFailure(result.error)) {
    await forceAuthReset(options.queryClient);
  }
  return result;
}

export function authErrorMessage(error: unknown, fallback: string) {
  const authError = toAuthError(error);
  if (isAuthFailure(error)) {
    return "Your session expired. We tried to refresh it — please sign in again if this continues.";
  }
  return authError.message || fallback;
}