import { invoke } from "@tauri-apps/api/core";
import { listen, type EventCallback, type UnlistenFn } from "@tauri-apps/api/event";

/**
 * Returns true when running inside a native Tauri 2 WebView.
 * Returns false in standalone Vite web dev/preview mode or headless browsers.
 */
export function isTauriRuntime(): boolean {
  if (typeof window === "undefined") return false;
  return (
    "__TAURI_INTERNALS__" in window ||
    "__TAURI__" in window
  );
}

/**
 * Invokes a Tauri command only when running inside Tauri; returns null in web mode.
 */
export async function safeTauriInvoke<T>(
  command: string,
  args?: Record<string, unknown>,
): Promise<T | null> {
  if (!isTauriRuntime()) return null;
  return invoke<T>(command, args);
}

/**
 * Subscribes to a Tauri event when in Tauri; returns a no-op unlisten in web mode.
 */
export async function safeTauriListen<T>(
  eventName: string,
  handler: EventCallback<T>,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return listen<T>(eventName, handler);
}
