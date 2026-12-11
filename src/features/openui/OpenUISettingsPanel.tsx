import React from "react";
import { useTranslation } from "react-i18next";
import { Cpu, Radio, Sliders, Wifi, WifiOff } from "lucide-react";
import { useOpenUIStore } from "@/stores/openuiStore";
import { BUILTIN_STT_MODELS } from "@/lib/voice/stt-provider";
import type {
  FreeLlmProviderId,
  VoiceEngineMode,
} from "@/lib/voice/openui-engine";

export const OpenUISettingsPanel: React.FC = () => {
  const { t } = useTranslation();
  const {
    sttConfig,
    engineConfig,
    openaiApiKey,
    openaiRealtimeModel,
    realtimeStatus,
    realtimeDetail,
    updateSttConfig,
    updateEngineConfig,
    updateRealtimeCredentials,
    connectRealtime,
    disconnectRealtime,
  } = useOpenUIStore();

  const isCustomStt = sttConfig.activeModelId === "huggingface-custom";

  return (
    <div className="handy-oui-drawer" data-testid="openui-settings-panel">
      <div className="handy-oui-settings-section">
        <span className="handy-oui-section-kicker">
          <Cpu size={11} />
          <span>{t("openui.settings.sttSection")}</span>
        </span>
        <div className="handy-oui-settings-grid">
          <div className="handy-oui-field">
            <label htmlFor="oui-stt-model">
              {t("openui.settings.sttModelLabel")}
            </label>
            <select
              id="oui-stt-model"
              value={sttConfig.activeModelId}
              onChange={(e) =>
                void updateSttConfig({ activeModelId: e.target.value })
              }
              data-testid="stt-model-select"
            >
              {BUILTIN_STT_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {`${m.label} · ${m.costLabel}`}
                </option>
              ))}
            </select>
          </div>

          {isCustomStt && (
            <>
              <div className="handy-oui-field">
                <label htmlFor="oui-hf-repo">
                  {t("openui.settings.hfRepoLabel")}
                </label>
                <input
                  id="oui-hf-repo"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={sttConfig.customHfRepoId}
                  onChange={(e) =>
                    void updateSttConfig({ customHfRepoId: e.target.value })
                  }
                  placeholder="org/custom-stt-gguf"
                />
              </div>
              <div className="handy-oui-field">
                <label htmlFor="oui-hf-local">
                  {t("openui.settings.hfLocalModelLabel")}
                </label>
                <input
                  id="oui-hf-local"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={sttConfig.customLocalModelId}
                  onChange={(e) =>
                    void updateSttConfig({ customLocalModelId: e.target.value })
                  }
                  placeholder="custom-model.gguf"
                />
              </div>
              <div className="handy-oui-field">
                <label htmlFor="oui-hf-endpoint">
                  {t("openui.settings.hfEndpointLabel")}
                </label>
                <input
                  id="oui-hf-endpoint"
                  type="url"
                  autoComplete="off"
                  spellCheck={false}
                  value={sttConfig.customEndpointUrl}
                  onChange={(e) =>
                    void updateSttConfig({ customEndpointUrl: e.target.value })
                  }
                  placeholder="https://api-inference.huggingface.co/models/…"
                />
              </div>
            </>
          )}
        </div>
      </div>

      <div className="handy-oui-settings-section">
        <span className="handy-oui-section-kicker">
          <Sliders size={11} />
          <span>{t("openui.settings.engineSection")}</span>
        </span>

        <div className="handy-oui-settings-grid">
          <div className="handy-oui-field">
            <label htmlFor="oui-engine-mode">
              {t("openui.settings.modeLabel")}
            </label>
            <select
              id="oui-engine-mode"
              value={engineConfig.mode}
              onChange={(e) =>
                updateEngineConfig({ mode: e.target.value as VoiceEngineMode })
              }
              data-testid="engine-mode-select"
            >
              <option value="free">{t("openui.settings.modes.free")}</option>
              <option value="demo">{t("openui.settings.modes.demo")}</option>
              <option value="realtime">
                {t("openui.settings.modes.realtime")}
              </option>
            </select>
          </div>

          {engineConfig.mode === "free" && (
            <>
              <div className="handy-oui-field">
                <label htmlFor="oui-free-provider">
                  {t("openui.settings.freeProviderLabel")}
                </label>
                <select
                  id="oui-free-provider"
                  value={engineConfig.freeProvider}
                  onChange={(e) =>
                    updateEngineConfig({
                      freeProvider: e.target.value as FreeLlmProviderId,
                    })
                  }
                  data-testid="free-provider-select"
                >
                  <option value="nebius">
                    {t("openui.settings.providers.nebius")}
                  </option>
                  <option value="openui-gateway">
                    {t("openui.settings.providers.openuiGateway")}
                  </option>
                  <option value="custom">
                    {t("openui.settings.providers.custom")}
                  </option>
                </select>
              </div>

              {engineConfig.freeProvider === "nebius" && (
                <>
                  <div className="handy-oui-field">
                    <label htmlFor="oui-nebius-key">
                      {t("openui.settings.apiKeyLabel")}
                    </label>
                    <input
                      id="oui-nebius-key"
                      type="password"
                      autoComplete="off"
                      data-1p-ignore="true"
                      value={engineConfig.nebiusApiKey}
                      onChange={(e) =>
                        updateEngineConfig({ nebiusApiKey: e.target.value })
                      }
                      placeholder="v1.nebius…"
                    />
                  </div>
                  <div className="handy-oui-field">
                    <label htmlFor="oui-nebius-model">
                      {t("openui.settings.modelLabel")}
                    </label>
                    <input
                      id="oui-nebius-model"
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      value={engineConfig.nebiusModel}
                      onChange={(e) =>
                        updateEngineConfig({ nebiusModel: e.target.value })
                      }
                    />
                  </div>
                </>
              )}

              {engineConfig.freeProvider === "openui-gateway" && (
                <>
                  <div className="handy-oui-field">
                    <label htmlFor="oui-gw-key">
                      {t("openui.settings.apiKeyLabel")}
                    </label>
                    <input
                      id="oui-gw-key"
                      type="password"
                      autoComplete="off"
                      data-1p-ignore="true"
                      value={engineConfig.openuiGatewayApiKey}
                      onChange={(e) =>
                        updateEngineConfig({
                          openuiGatewayApiKey: e.target.value,
                        })
                      }
                      placeholder="oui_…"
                    />
                  </div>
                  <div className="handy-oui-field">
                    <label htmlFor="oui-gw-model">
                      {t("openui.settings.modelLabel")}
                    </label>
                    <input
                      id="oui-gw-model"
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      value={engineConfig.openuiGatewayModel}
                      onChange={(e) =>
                        updateEngineConfig({
                          openuiGatewayModel: e.target.value,
                        })
                      }
                    />
                  </div>
                </>
              )}

              {engineConfig.freeProvider === "custom" && (
                <>
                  <div className="handy-oui-field">
                    <label htmlFor="oui-custom-url">
                      {t("openui.settings.baseUrlLabel")}
                    </label>
                    <input
                      id="oui-custom-url"
                      type="url"
                      autoComplete="off"
                      spellCheck={false}
                      value={engineConfig.customBaseUrl}
                      onChange={(e) =>
                        updateEngineConfig({ customBaseUrl: e.target.value })
                      }
                    />
                  </div>
                  <div className="handy-oui-field">
                    <label htmlFor="oui-custom-model">
                      {t("openui.settings.modelLabel")}
                    </label>
                    <input
                      id="oui-custom-model"
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      value={engineConfig.customModel}
                      onChange={(e) =>
                        updateEngineConfig({ customModel: e.target.value })
                      }
                    />
                  </div>
                </>
              )}
            </>
          )}

          {engineConfig.mode === "realtime" && (
            <>
              <div className="handy-oui-field">
                <label htmlFor="oui-openai-key">
                  {t("openui.settings.openaiKeyLabel")}
                </label>
                <input
                  id="oui-openai-key"
                  type="password"
                  autoComplete="off"
                  data-1p-ignore="true"
                  value={openaiApiKey}
                  onChange={(e) =>
                    updateRealtimeCredentials({ openaiApiKey: e.target.value })
                  }
                  placeholder="sk-…"
                />
              </div>
              <div className="handy-oui-field">
                <label htmlFor="oui-realtime-model">
                  {t("openui.settings.modelLabel")}
                </label>
                <input
                  id="oui-realtime-model"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={openaiRealtimeModel}
                  onChange={(e) =>
                    updateRealtimeCredentials({
                      openaiRealtimeModel: e.target.value,
                    })
                  }
                />
              </div>
              <div
                className="handy-oui-field"
                style={{ justifyContent: "flex-end" }}
              >
                <button
                  type="button"
                  onClick={() =>
                    realtimeStatus === "connected"
                      ? disconnectRealtime()
                      : void connectRealtime()
                  }
                  className="handy-oui-btn handy-oui-btn-primary"
                  disabled={
                    !openaiApiKey.trim() && realtimeStatus !== "connected"
                  }
                >
                  {realtimeStatus === "connected" ? (
                    <>
                      <WifiOff size={13} />
                      <span>{t("openui.settings.disconnectRealtime")}</span>
                    </>
                  ) : (
                    <>
                      <Wifi size={13} />
                      <span>{t("openui.settings.connectRealtime")}</span>
                    </>
                  )}
                </button>
              </div>
            </>
          )}
        </div>

        {realtimeDetail && (
          <p className="handy-oui-hint" style={{ margin: "2px 0 0" }}>
            <Radio size={11} className="handy-oui-inline-icon" />{" "}
            {realtimeDetail}
          </p>
        )}
      </div>
    </div>
  );
};
