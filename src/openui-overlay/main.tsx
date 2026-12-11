import "@/lib/voice/ui-agent";
import React from "react";
import ReactDOM from "react-dom/client";
import "@/styles/theme.css";
import "@/i18n";
import { OpenUIVoiceCanvas } from "@/features/openui/OpenUIVoiceCanvas";
import { safeTauriListen } from "@/lib/voice/runtime";
import { applyTheme, getStoredTheme } from "@/lib/utils/theme";
import type { Theme } from "@/bindings";

applyTheme(getStoredTheme());
void safeTauriListen<Theme>("theme-changed", (event) =>
  applyTheme(event.payload),
);

if (import.meta.env.PROD) {
  window.addEventListener("contextmenu", (e) => e.preventDefault());
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <OpenUIVoiceCanvas overlayMode />
  </React.StrictMode>,
);
