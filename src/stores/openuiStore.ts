import { create } from "zustand";
import type { AgentComponent } from "@ui-sdk/react/agent";
import {
  DEFAULT_STT_CONFIG,
  resolveActiveSttProvider,
  type SttProviderConfig,
} from "@/lib/voice/stt-provider";
import {
  DEFAULT_ENGINE_CONFIG,
  DEMO_PRESETS,
  processVoiceTranscript,
  type DemoPreset,
  type OpenUiEngineConfig,
} from "@/lib/voice/openui-engine";
import {
  realtimeVoiceClient,
  type RealtimeConnectionStatus,
} from "@/lib/voice/realtime-client";
import { getHandyOpenUiSystemPrompt } from "@/features/openui/library";
import {
  getUiSnapshot,
  type VoiceSteeringExecution,
} from "@/lib/voice/ui-agent";
import {
  pasteIntoActiveApp,
  subscribePasteEvents,
  type PasteBridgeResult,
} from "@/lib/voice/paste-bridge";

const STORAGE_KEY = "handy-openui-config-v1";

interface PersistedOpenUiConfig {
  stt: SttProviderConfig;
  engine: OpenUiEngineConfig;
  openaiApiKey: string;
  openaiRealtimeModel: string;
}

function loadPersistedConfig(): PersistedOpenUiConfig {
  const defaults: PersistedOpenUiConfig = {
    stt: { ...DEFAULT_STT_CONFIG },
    engine: { ...DEFAULT_ENGINE_CONFIG },
    openaiApiKey: "",
    openaiRealtimeModel: "gpt-4o-realtime-preview",
  };
  if (typeof window === "undefined") return defaults;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistedOpenUiConfig>;
    return {
      stt: { ...defaults.stt, ...(parsed.stt ?? {}) },
      engine: { ...defaults.engine, ...(parsed.engine ?? {}) },
      openaiApiKey: parsed.openaiApiKey ?? "",
      openaiRealtimeModel:
        parsed.openaiRealtimeModel ?? defaults.openaiRealtimeModel,
    };
  } catch {
    return defaults;
  }
}

function savePersistedConfig(cfg: PersistedOpenUiConfig): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

export type CanvasStatus =
  "idle" | "listening" | "streaming" | "steering" | "ready" | "error";

export interface ActivityEntry {
  id: string;
  kind: "voice" | "steer" | "paste" | "realtime" | "error";
  label: string;
  detail?: string;
  timestamp: number;
}

interface OpenUIStoreState {
  sttConfig: SttProviderConfig;
  engineConfig: OpenUiEngineConfig;
  openaiApiKey: string;
  openaiRealtimeModel: string;

  status: CanvasStatus;
  activeTranscript: string;
  openuiCode: string;
  activePresetId: DemoPreset["id"] | null;
  renderSource:
    "nebius" | "openui-gateway" | "custom" | "demo" | "realtime" | null;
  lastLatencyMs: number | null;
  lastSteering: VoiceSteeringExecution | null;
  lastPaste: PasteBridgeResult | null;
  agentSnapshot: AgentComponent[];
  realtimeStatus: RealtimeConnectionStatus;
  realtimeDetail: string | null;
  errorMessage: string | null;
  activity: ActivityEntry[];
  showInspector: boolean;
  showSettings: boolean;

  updateSttConfig: (patch: Partial<SttProviderConfig>) => Promise<void>;
  updateEngineConfig: (patch: Partial<OpenUiEngineConfig>) => void;
  updateRealtimeCredentials: (patch: {
    openaiApiKey?: string;
    openaiRealtimeModel?: string;
  }) => void;
  setListening: (listening: boolean, interimTranscript?: string) => void;
  submitVoiceCommand: (
    transcript: string,
    forceRender?: boolean,
  ) => Promise<void>;
  runPreset: (presetId: DemoPreset["id"]) => Promise<void>;
  connectRealtime: () => Promise<void>;
  disconnectRealtime: () => void;
  pasteText: (text: string) => Promise<PasteBridgeResult>;
  refreshAgentSnapshot: () => void;
  toggleInspector: () => void;
  toggleSettings: () => void;
  clearCanvas: () => void;
}

function prependActivity(
  prev: ActivityEntry[],
  entry: ActivityEntry,
): ActivityEntry[] {
  return [entry, ...prev].slice(0, 12);
}

let activeAbortController: AbortController | null = null;
const initialConfig = loadPersistedConfig();

export const useOpenUIStore = create<OpenUIStoreState>((set, get) => {
  // Listen for paste actions triggered inside any rendered OpenUI component.
  if (typeof window !== "undefined") {
    subscribePasteEvents((result) => {
      set((state) => ({
        lastPaste: result,
        activity: prependActivity(state.activity, {
          id: `paste-${Date.now()}`,
          kind: "paste",
          label: result.message,
          detail: result.text.slice(0, 80),
          timestamp: result.timestamp,
        }),
      }));
    });
  }

  const persist = () => {
    const s = get();
    savePersistedConfig({
      stt: s.sttConfig,
      engine: s.engineConfig,
      openaiApiKey: s.openaiApiKey,
      openaiRealtimeModel: s.openaiRealtimeModel,
    });
  };

  return {
    sttConfig: initialConfig.stt,
    engineConfig: initialConfig.engine,
    openaiApiKey: initialConfig.openaiApiKey,
    openaiRealtimeModel: initialConfig.openaiRealtimeModel,

    status: "idle",
    activeTranscript: "",
    openuiCode: "",
    activePresetId: null,
    renderSource: null,
    lastLatencyMs: null,
    lastSteering: null,
    lastPaste: null,
    agentSnapshot: [],
    realtimeStatus: "disconnected",
    realtimeDetail: null,
    errorMessage: null,
    activity: [],
    showInspector: false,
    showSettings: false,

    updateSttConfig: async (patch) => {
      const nextStt = { ...get().sttConfig, ...patch };
      set({ sttConfig: nextStt });
      persist();
      try {
        const provider = resolveActiveSttProvider(nextStt);
        await provider.activate?.(nextStt);
      } catch (err) {
        console.warn("Could not activate STT model in native backend:", err);
      }
    },

    updateEngineConfig: (patch) => {
      set({ engineConfig: { ...get().engineConfig, ...patch } });
      persist();
    },

    updateRealtimeCredentials: (patch) => {
      set({
        openaiApiKey: patch.openaiApiKey ?? get().openaiApiKey,
        openaiRealtimeModel:
          patch.openaiRealtimeModel ?? get().openaiRealtimeModel,
      });
      persist();
    },

    setListening: (listening, interimTranscript) => {
      set((state) => ({
        status: listening ? "listening" : state.openuiCode ? "ready" : "idle",
        activeTranscript:
          interimTranscript !== undefined
            ? interimTranscript
            : state.activeTranscript,
        errorMessage: null,
      }));
    },

    submitVoiceCommand: async (transcript, forceRender = false) => {
      const cleaned = transcript.trim();
      if (!cleaned) return;

      if (activeAbortController) {
        activeAbortController.abort();
      }
      const controller = new AbortController();
      activeAbortController = controller;

      const state = get();
      const hasMountedCanvas = !forceRender && Boolean(state.openuiCode.trim());

      // If Realtime WebRTC is actively connected, forward text commands through it.
      if (
        state.engineConfig.mode === "realtime" &&
        state.realtimeStatus === "connected"
      ) {
        set({
          activeTranscript: cleaned,
          errorMessage: null,
        });
        realtimeVoiceClient.sendUserText(cleaned);
        return;
      }

      set({
        activeTranscript: cleaned,
        status: hasMountedCanvas ? "steering" : "streaming",
        errorMessage: null,
      });

      try {
        const outcome = await processVoiceTranscript({
          transcript: cleaned,
          config: state.engineConfig,
          hasMountedCanvas,
          signal: controller.signal,
          onChunk: (accumulated) => {
            set({
              status: "streaming",
              openuiCode: accumulated,
            });
          },
        });

        if (outcome.kind === "steered") {
          const isPasteAction = /paste/i.test(outcome.execution.summary);
          set((prev) => ({
            status: "ready",
            lastSteering: outcome.execution,
            lastPaste: isPasteAction ? prev.lastPaste : null,
            agentSnapshot: outcome.execution.snapshotAfter,
            activity: prependActivity(prev.activity, {
              id: `steer-${Date.now()}`,
              kind: "steer",
              label: outcome.execution.summary,
              detail: cleaned,
              timestamp: Date.now(),
            }),
          }));
        } else {
          set((prev) => ({
            status: "ready",
            openuiCode: outcome.openuiLang,
            renderSource: outcome.source,
            lastLatencyMs: outcome.latencyMs,
            lastSteering: null,
            lastPaste: null,
            activity: prependActivity(prev.activity, {
              id: `voice-${Date.now()}`,
              kind: "voice",
              label: cleaned,
              detail: `${outcome.source} · ${outcome.latencyMs}ms`,
              timestamp: Date.now(),
            }),
          }));
          window.setTimeout(() => {
            get().refreshAgentSnapshot();
          }, 40);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : "Failed to generate OpenUI canvas";
        set((prev) => ({
          status: "error",
          errorMessage: message,
          activity: prependActivity(prev.activity, {
            id: `err-${Date.now()}`,
            kind: "error",
            label: message,
            timestamp: Date.now(),
          }),
        }));
      }
    },

    runPreset: async (presetId) => {
      const preset = DEMO_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      set({ activePresetId: preset.id });
      await get().submitVoiceCommand(preset.transcript, true);
    },

    connectRealtime: async () => {
      const { openaiApiKey, openaiRealtimeModel } = get();
      await realtimeVoiceClient.connect({
        apiKey: openaiApiKey,
        model: openaiRealtimeModel,
        systemPrompt: getHandyOpenUiSystemPrompt(),
        handlers: {
          onRenderUi: (openuiLang, summary) => {
            set((prev) => ({
              openuiCode: openuiLang,
              renderSource: "realtime",
              status: "ready",
              errorMessage: null,
              activity: prependActivity(prev.activity, {
                id: `rt-ui-${Date.now()}`,
                kind: "realtime",
                label: summary || "Rendered live UI",
                timestamp: Date.now(),
              }),
            }));
            window.setTimeout(() => get().refreshAgentSnapshot(), 40);
          },
          onTranscript: (transcript) => {
            set({ activeTranscript: transcript });
          },
          onStatusChange: (realtimeStatus, detail) => {
            set({
              realtimeStatus,
              realtimeDetail: detail ?? null,
              errorMessage:
                realtimeStatus === "error" ? (detail ?? null) : null,
            });
          },
          onToolActivity: (toolName, detail) => {
            set((prev) => ({
              agentSnapshot: getUiSnapshot(),
              activity: prependActivity(prev.activity, {
                id: `rt-tool-${Date.now()}`,
                kind: "realtime",
                label: `${toolName}: ${detail}`,
                timestamp: Date.now(),
              }),
            }));
          },
        },
      });
    },

    disconnectRealtime: () => {
      realtimeVoiceClient.disconnect();
      set({
        realtimeStatus: "disconnected",
        realtimeDetail: null,
      });
    },

    pasteText: async (text) => {
      return pasteIntoActiveApp(text);
    },

    refreshAgentSnapshot: () => {
      set({ agentSnapshot: getUiSnapshot() });
    },

    toggleInspector: () => {
      const next = !get().showInspector;
      set({
        showInspector: next,
        agentSnapshot: next ? getUiSnapshot() : get().agentSnapshot,
      });
    },

    toggleSettings: () => {
      set({ showSettings: !get().showSettings });
    },

    clearCanvas: () => {
      if (activeAbortController) {
        activeAbortController.abort();
      }
      set({
        status: "idle",
        activeTranscript: "",
        openuiCode: "",
        activePresetId: null,
        lastSteering: null,
        errorMessage: null,
        agentSnapshot: [],
      });
    },
  };
});
