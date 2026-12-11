import "@/lib/voice/ui-agent";
import React from "react";
import ReactDOM from "react-dom/client";
import { platform } from "@tauri-apps/plugin-os";
import { OpenUIWebStage } from "./features/openui/OpenUIWebStage";

const NativeHandyApp = React.lazy(() => import("./App"));
import { installCompatShims } from "./lib/compat";
import { isTauriRuntime } from "./lib/voice/runtime";
import {
  applyTheme,
  getStoredTheme,
  syncThemeFromSettings,
} from "./lib/utils/theme";

installCompatShims();

// Set platform before render so CSS can scope per-platform (e.g. scrollbar styles)
document.documentElement.dataset.platform = isTauriRuntime()
  ? platform()
  : "web";

// Apply the last-known theme synchronously before render to avoid a flash of
// the wrong palette, then reconcile with the persisted setting once it loads.
applyTheme(getStoredTheme());
if (isTauriRuntime()) {
  syncThemeFromSettings();
}

// Initialize i18n
import "./i18n";

if (isTauriRuntime()) {
  void Promise.all([
    import("./stores/modelStore"),
    import("./stores/noticeStore"),
    import("./stores/transcriptionJobsStore"),
  ]).then(([modelMod, noticeMod, jobsMod]) => {
    modelMod.useModelStore.getState().initialize();
    jobsMod.useTranscriptionJobsStore.getState().initialize();
    noticeMod.useNoticeStore.getState().initialize();
  });
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    {isTauriRuntime() ? (
      <React.Suspense fallback={null}>
        <NativeHandyApp />
      </React.Suspense>
    ) : (
      <OpenUIWebStage />
    )}
  </React.StrictMode>,
);
