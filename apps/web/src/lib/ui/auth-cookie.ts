"use client";

import { useSyncExternalStore } from "react";

function subscribeAuthCookie(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onChange = () => onStoreChange();
  window.addEventListener("focus", onChange);
  window.addEventListener("ps-auth-change", onChange);
  return () => {
    window.removeEventListener("focus", onChange);
    window.removeEventListener("ps-auth-change", onChange);
  };
}

function getIsLoggedInClient(): boolean {
  if (typeof document === "undefined") return false;
  return /(?:^|;\s*)ps_logged_in=1(?:;|$)/.test(document.cookie);
}

function getIsLoggedInServer(): boolean {
  return false;
}

/**
 * Hydration-safe read of the non-HttpOnly `ps_logged_in=1` presence cookie (`01 §4`, `03 §4`).
 */
export function useAuthCookie(): boolean {
  return useSyncExternalStore(subscribeAuthCookie, getIsLoggedInClient, getIsLoggedInServer);
}
