import { isTauriRuntime, safeTauriInvoke } from "./runtime";

export interface PasteBridgeResult {
  ok: boolean;
  method: "tauri" | "clipboard" | "memory";
  text: string;
  timestamp: number;
  message: string;
}

let lastPastedRecord: PasteBridgeResult | null = null;

export function getLastPastedRecord(): PasteBridgeResult | null {
  return lastPastedRecord;
}

type PasteListener = (result: PasteBridgeResult) => void;
const pasteListeners = new Set<PasteListener>();

export function subscribePasteEvents(listener: PasteListener): () => void {
  pasteListeners.add(listener);
  return () => {
    pasteListeners.delete(listener);
  };
}

function emitPaste(result: PasteBridgeResult): PasteBridgeResult {
  lastPastedRecord = result;
  pasteListeners.forEach((fn) => fn(result));
  return result;
}

/**
 * Sends output back to the user's active OS app via Handy's native Tauri
 * clipboard/paste pipeline when running in Tauri, or copies to the browser
 * clipboard in standalone Vite web preview mode.
 */
export async function pasteIntoActiveApp(
  text: string,
): Promise<PasteBridgeResult> {
  const cleaned = text.trim();
  if (!cleaned) {
    return {
      ok: false,
      method: "memory",
      text: "",
      timestamp: Date.now(),
      message: "Nothing to paste",
    };
  }

  if (isTauriRuntime()) {
    try {
      await safeTauriInvoke("paste_openui_text", { text: cleaned });
      const record: PasteBridgeResult = {
        ok: true,
        method: "tauri",
        text: cleaned,
        timestamp: Date.now(),
        message: "Pasted into active app via Handy",
      };
      return emitPaste(record);
    } catch (error) {
      console.warn(
        "Native paste_openui_text failed, falling back to clipboard:",
        error,
      );
    }
  }

  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(cleaned);
      const record: PasteBridgeResult = {
        ok: true,
        method: "clipboard",
        text: cleaned,
        timestamp: Date.now(),
        message: "Copied to clipboard (ready to paste into active app)",
      };
      return emitPaste(record);
    } catch {
      // Headless browsers without clipboard-write permission fall through cleanly.
    }
  }

  const record: PasteBridgeResult = {
    ok: true,
    method: "memory",
    text: cleaned,
    timestamp: Date.now(),
    message: "Captured output for active app paste",
  };
  return emitPaste(record);
}
