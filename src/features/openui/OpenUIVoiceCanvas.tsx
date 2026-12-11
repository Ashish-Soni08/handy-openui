import React, { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ThemeProvider } from "@openuidev/intelligent-ui-library";
import { Renderer } from "@openuidev/react-lang";
import {
  Bot,
  Cpu,
  Mic,
  MicOff,
  Send,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import HandyHand from "@/components/icons/HandyHand";
import "./OpenUIVoiceCanvas.css";
import { handyOpenUiLibrary } from "./library";
import { OpenUISettingsPanel } from "./OpenUISettingsPanel";
import { useOpenUIStore } from "@/stores/openuiStore";
import { DEMO_PRESETS } from "@/lib/voice/openui-engine";
import {
  getSttModelDescriptor,
  startBrowserSpeechCapture,
} from "@/lib/voice/stt-provider";
import {
  isTauriRuntime,
  safeTauriInvoke,
  safeTauriListen,
} from "@/lib/voice/runtime";
import { pasteIntoActiveApp } from "@/lib/voice/paste-bridge";

interface OpenUIVoiceCanvasProps {
  overlayMode?: boolean;
}

export const OpenUIVoiceCanvas: React.FC<OpenUIVoiceCanvasProps> = ({
  overlayMode = false,
}) => {
  const { t } = useTranslation();
  const {
    sttConfig,
    engineConfig,
    status,
    activeTranscript,
    openuiCode,
    activePresetId,
    renderSource,
    lastLatencyMs,
    lastSteering,
    lastPaste,
    agentSnapshot,
    realtimeStatus,
    errorMessage,
    showInspector,
    showSettings,
    setListening,
    submitVoiceCommand,
    runPreset,
    refreshAgentSnapshot,
    toggleInspector,
    toggleSettings,
    clearCanvas,
  } = useOpenUIStore();

  const [commandText, setCommandText] = useState("");
  const stopSpeechRef = useRef<(() => void) | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const activeStt = useMemo(
    () => getSttModelDescriptor(sttConfig),
    [sttConfig],
  );

  const activePreset = useMemo(
    () => DEMO_PRESETS.find((p) => p.id === activePresetId) ?? null,
    [activePresetId],
  );

  const isLightTheme =
    typeof document !== "undefined" &&
    document.documentElement.dataset.theme === "light" &&
    !overlayMode;

  useEffect(() => {
    let cleanupTranscript: (() => void) | null = null;
    let cleanupRecording: (() => void) | null = null;

    void safeTauriListen<{ transcript: string }>(
      "openui-transcript",
      (event) => {
        const spoken = event.payload?.transcript?.trim();
        if (spoken) {
          setCommandText(spoken);
          void submitVoiceCommand(spoken);
        }
      },
    ).then((unlisten) => {
      cleanupTranscript = unlisten;
    });

    void safeTauriListen<{ recording: boolean }>(
      "openui-recording-state",
      (event) => {
        setListening(Boolean(event.payload?.recording));
      },
    ).then((unlisten) => {
      cleanupRecording = unlisten;
    });

    return () => {
      cleanupTranscript?.();
      cleanupRecording?.();
      stopSpeechRef.current?.();
    };
  }, [setListening, submitVoiceCommand]);

  // Escape dismisses open Settings/Inspector drawers and restores focus to the command bar.
  // Use capture phase so third-party UI libraries do not swallow Escape before drawers close.
  useEffect(() => {
    if (!showSettings && !showInspector) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (showSettings) {
        event.preventDefault();
        toggleSettings();
        inputRef.current?.focus();
      } else if (showInspector) {
        event.preventDefault();
        toggleInspector();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [showSettings, showInspector, toggleSettings, toggleInspector]);

  useEffect(() => {
    if (status === "ready" && openuiCode) {
      const id = window.setTimeout(() => refreshAgentSnapshot(), 50);
      return () => window.clearTimeout(id);
    }
  }, [status, openuiCode, refreshAgentSnapshot]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = commandText.trim();
    if (!cleaned) return;
    void submitVoiceCommand(cleaned);
    setCommandText("");
  };

  const handleToggleMic = () => {
    if (status === "listening") {
      stopSpeechRef.current?.();
      stopSpeechRef.current = null;
      setListening(false);
      return;
    }

    const stopFn = startBrowserSpeechCapture({
      language: sttConfig.language || "en-US",
      onInterim: (interim) => {
        setCommandText(interim);
        setListening(true, interim);
      },
      onFinal: (finalText) => {
        setCommandText(finalText);
        setListening(false, finalText);
        void submitVoiceCommand(finalText);
      },
      onError: () => {
        setListening(false);
      },
      onEnd: () => {
        stopSpeechRef.current = null;
      },
    });

    if (stopFn) {
      stopSpeechRef.current = stopFn;
      setListening(true);
    } else {
      const nextPreset =
        DEMO_PRESETS[
          (DEMO_PRESETS.findIndex((p) => p.id === activePresetId) + 1) %
            DEMO_PRESETS.length
        ];
      void runPreset(nextPreset.id);
    }
  };

  const handleCloseOverlay = () => {
    if (isTauriRuntime()) {
      void safeTauriInvoke("hide_openui_overlay");
    } else {
      clearCanvas();
    }
  };

  const engineModeBadge =
    engineConfig.mode === "realtime"
      ? realtimeStatus === "connected"
        ? t("openui.badges.realtimeLive")
        : t("openui.badges.realtimeReady")
      : engineConfig.mode === "demo"
        ? t("openui.badges.demoMode")
        : t("openui.badges.freeMode");

  // Unify error, paste confirmation, steering result, and live transcript into one compact HUD bar.
  const hudState = useMemo(() => {
    if (errorMessage) {
      return {
        tone: "is-error" as const,
        testId: "openui-error-banner",
        primary: errorMessage,
      };
    }
    if (lastPaste) {
      return {
        tone: "is-success" as const,
        testId: "openui-paste-banner",
        primary: lastPaste.message,
      };
    }
    if (lastSteering) {
      return {
        tone: lastSteering.ok ? ("is-success" as const) : ("is-error" as const),
        testId: "openui-steering-banner",
        primary: t("openui.status.steered", { summary: lastSteering.summary }),
      };
    }
    if (activeTranscript) {
      return {
        tone: "" as const,
        testId: "openui-transcript-banner",
        primary: t("openui.status.heard", { text: activeTranscript }),
      };
    }
    return null;
  }, [errorMessage, lastPaste, lastSteering, activeTranscript, t]);

  const showSecondaryTranscript = Boolean(
    hudState &&
    hudState.testId !== "openui-transcript-banner" &&
    activeTranscript,
  );

  return (
    <div
      className={`handy-oui-shell ${overlayMode ? "is-overlay" : "is-embedded"}`}
      data-testid="openui-voice-canvas"
    >
      <header
        className="handy-oui-header"
        data-tauri-drag-region={overlayMode ? "" : undefined}
      >
        <div className="handy-oui-brand">
          <div
            className={`handy-oui-mark ${
              status === "listening" || status === "streaming"
                ? "is-active"
                : ""
            }`}
          >
            <HandyHand width={16} height={16} />
          </div>
          <div className="handy-oui-brand-copy">
            <h2 className="handy-oui-brand-title">{t("openui.title")}</h2>
            <div className="handy-oui-meta-line">
              <span
                className="handy-oui-meta-item"
                data-testid="active-stt-badge"
              >
                <Cpu size={10} />
                <span>{activeStt.label}</span>
              </span>
              <span className="handy-oui-meta-dot" aria-hidden="true">
                ·
              </span>
              <span
                className={`handy-oui-meta-item ${
                  realtimeStatus === "connected" ? "is-live" : "is-accent"
                }`}
                data-testid="active-mode-badge"
              >
                <span>{engineModeBadge}</span>
              </span>
              {agentSnapshot.length > 0 && (
                <>
                  <span className="handy-oui-meta-dot" aria-hidden="true">
                    ·
                  </span>
                  <span
                    className="handy-oui-meta-item is-live"
                    data-testid="agent-control-count"
                  >
                    <span>
                      {t("openui.badges.controls", {
                        count: agentSnapshot.length,
                      })}
                    </span>
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="handy-oui-header-actions">
          <button
            type="button"
            onClick={toggleInspector}
            className={`handy-oui-icon-btn ${showInspector ? "is-active" : ""}`}
            aria-label={t("openui.actions.toggleInspector")}
            aria-pressed={showInspector}
            title={t("openui.actions.toggleInspector")}
            data-testid="toggle-inspector-btn"
          >
            <Bot size={14} />
          </button>
          <button
            type="button"
            onClick={toggleSettings}
            className={`handy-oui-icon-btn ${showSettings ? "is-active" : ""}`}
            aria-label={t("openui.actions.toggleSettings")}
            aria-pressed={showSettings}
            title={t("openui.actions.toggleSettings")}
            data-testid="toggle-settings-btn"
          >
            <Settings2 size={14} />
          </button>
          {openuiCode && (
            <button
              type="button"
              onClick={clearCanvas}
              className="handy-oui-icon-btn"
              aria-label={t("openui.actions.clearCanvas")}
              title={t("openui.actions.clearCanvas")}
              data-testid="clear-canvas-btn"
            >
              <Trash2 size={14} />
            </button>
          )}
          {overlayMode && (
            <button
              type="button"
              onClick={handleCloseOverlay}
              className="handy-oui-icon-btn"
              aria-label={t("openui.actions.closeOverlay")}
              title={t("openui.actions.closeOverlay")}
              data-testid="close-overlay-btn"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </header>

      <div className="handy-oui-command-bar">
        <form onSubmit={handleSubmit} className="handy-oui-input-row">
          <button
            type="button"
            onClick={handleToggleMic}
            className={`handy-oui-mic-btn ${status === "listening" ? "is-active" : ""}`}
            aria-label={
              status === "listening"
                ? t("openui.actions.stopListening")
                : t("openui.actions.startListening")
            }
            aria-pressed={status === "listening"}
            data-testid="voice-mic-btn"
          >
            {status === "listening" ? <MicOff size={16} /> : <Mic size={16} />}
          </button>

          <input
            ref={inputRef}
            type="text"
            value={commandText}
            onChange={(e) => setCommandText(e.target.value)}
            placeholder={
              openuiCode
                ? t("openui.placeholders.followUp")
                : t("openui.placeholders.speakOrType")
            }
            autoComplete="off"
            spellCheck={false}
            data-1p-ignore="true"
            className="handy-oui-command-input"
            aria-label={t("openui.placeholders.commandInputLabel")}
            data-testid="voice-command-input"
          />

          <button
            type="submit"
            disabled={status === "streaming"}
            className="handy-oui-btn handy-oui-btn-primary"
            data-testid="voice-submit-btn"
          >
            <Send size={13} />
            <span>{t("openui.actions.runCommand")}</span>
          </button>
        </form>

        <div className="handy-oui-subrow">
          <div className="handy-oui-preset-strip">
            {DEMO_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => void runPreset(preset.id)}
                className={`handy-oui-preset-btn ${
                  activePresetId === preset.id ? "is-active" : ""
                }`}
                aria-pressed={activePresetId === preset.id}
                data-testid={`preset-btn-${preset.id}`}
              >
                <span>{preset.label}</span>
              </button>
            ))}
          </div>
        </div>

        {openuiCode && activePreset && (
          <div
            className="handy-oui-followup-strip"
            data-testid="voice-followup-chips"
          >
            <span className="handy-oui-followup-label">
              {t("openui.status.sayNext")}
            </span>
            {activePreset.followUps.map((cmd, idx) => (
              <button
                key={cmd}
                type="button"
                onClick={() => void submitVoiceCommand(cmd)}
                className="handy-oui-followup-btn"
                data-testid={`followup-chip-${idx}`}
              >
                <Mic size={10} />
                <span>{cmd}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {showSettings && <OpenUISettingsPanel />}

      {hudState && (
        <div
          className={`handy-oui-hud-bar ${hudState.tone}`}
          role={hudState.tone === "is-error" ? "alert" : "status"}
          aria-live="polite"
          data-testid="openui-hud-bar"
        >
          <div className="handy-oui-hud-primary" data-testid={hudState.testId}>
            <span className="handy-oui-hud-dot" aria-hidden="true" />
            <span className="handy-oui-hud-status-text">
              {hudState.primary}
            </span>
          </div>
          <div className="handy-oui-hud-meta">
            {showSecondaryTranscript && (
              <span
                className="handy-oui-hud-transcript"
                title={activeTranscript}
              >
                {t("openui.status.heardShort", { text: activeTranscript })}
              </span>
            )}
            {renderSource && (
              <span className="handy-oui-hud-latency">
                {lastLatencyMs !== null
                  ? `${renderSource} · ${lastLatencyMs}ms`
                  : renderSource}
              </span>
            )}
          </div>
        </div>
      )}

      <div className="handy-oui-viewport">
        {openuiCode ? (
          <ThemeProvider mode={isLightTheme ? "light" : "dark"}>
            <Renderer
              response={openuiCode}
              isStreaming={status === "streaming"}
              library={handyOpenUiLibrary}
              onAction={(event) => {
                if (
                  event.type === "continue_conversation" &&
                  event.humanFriendlyMessage
                ) {
                  void submitVoiceCommand(event.humanFriendlyMessage);
                } else if (
                  event.humanFriendlyMessage &&
                  /\bpaste\b/i.test(event.humanFriendlyMessage)
                ) {
                  void pasteIntoActiveApp(event.humanFriendlyMessage);
                }
              }}
            />
          </ThemeProvider>
        ) : (
          <div
            className="handy-oui-empty-stage"
            data-testid="openui-empty-stage"
          >
            <div className="handy-oui-mark" style={{ width: 40, height: 40 }}>
              <HandyHand width={22} height={22} />
            </div>
            <h3 className="handy-oui-empty-title">{t("openui.empty.title")}</h3>
            <p className="handy-oui-empty-subtitle">
              {t("openui.empty.subtitle")}
            </p>
          </div>
        )}
      </div>

      {showInspector && (
        <div
          className="handy-oui-drawer is-bottom"
          data-testid="agent-inspector-drawer"
        >
          <div className="handy-oui-card-header">
            <span className="handy-oui-card-title">
              {t("openui.inspector.title")}
            </span>
            <button
              type="button"
              onClick={refreshAgentSnapshot}
              className="handy-oui-btn handy-oui-btn-ghost"
            >
              <span>{t("openui.inspector.refresh")}</span>
            </button>
          </div>
          <pre data-testid="agent-snapshot-json">
            {JSON.stringify(agentSnapshot, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
};

export default OpenUIVoiceCanvas;
