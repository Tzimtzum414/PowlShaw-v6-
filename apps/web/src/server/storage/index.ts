import { LocalStorageProvider } from "./local-storage";
import { R2StorageProvider, r2ConfigFromEnv } from "./r2-storage";
import type { StorageProvider } from "./types";

export * from "./types";
export { LocalStorageProvider, DEFAULT_LOCAL_STORAGE_ROOT } from "./local-storage";
export { R2StorageProvider, r2ConfigFromEnv } from "./r2-storage";

let shared: StorageProvider | undefined;

/** 01 §3.2 — cloud when all R2 env vars exist, otherwise the local three-bucket mode. */
export function getStorageProvider(): StorageProvider {
  if (shared) return shared;
  const config = r2ConfigFromEnv();
  shared = config ? new R2StorageProvider(config) : new LocalStorageProvider();
  return shared;
}

export function setStorageProvider(provider: StorageProvider | undefined): void {
  shared = provider;
}
