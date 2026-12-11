import { getHandyOpenUiSystemPrompt } from "@/features/openui/library";
import {
  executeUiSteps,
  getUiSnapshot,
  planVoiceFollowUp,
  type VoiceSteeringExecution,
} from "./ui-agent";

export type VoiceEngineMode = "free" | "realtime" | "demo";
export type FreeLlmProviderId = "nebius" | "openui-gateway" | "custom";

export interface OpenUiEngineConfig {
  mode: VoiceEngineMode;
  freeProvider: FreeLlmProviderId;
  nebiusBaseUrl: string;
  nebiusApiKey: string;
  nebiusModel: string;
  openuiGatewayBaseUrl: string;
  openuiGatewayApiKey: string;
  openuiGatewayModel: string;
  customBaseUrl: string;
  customApiKey: string;
  customModel: string;
}

import {
  DEMO_PRESETS,
  synthesizeDemoOpenUiLang,
  type DemoPreset,
} from "./demo-presets";
export { DEMO_PRESETS, synthesizeDemoOpenUiLang, type DemoPreset };

export const DEFAULT_ENGINE_CONFIG: OpenUiEngineConfig = {
  mode: "free",
  freeProvider: "nebius",
  nebiusBaseUrl: "https://api.tokenfactory.nebius.com/v1",
  nebiusApiKey: "",
  nebiusModel: "Qwen/Qwen3-235B-A22B-Instruct-2507",
  openuiGatewayBaseUrl: "https://api.openui.com/v1",
  openuiGatewayApiKey: "",
  openuiGatewayModel: "openui-free",
  customBaseUrl: "http://localhost:11434/v1",
  customApiKey: "",
  customModel: "qwen2.5:14b",
};

export type VoiceCommandOutcome =
  | {
      kind: "steered";
      execution: VoiceSteeringExecution;
    }
  | {
      kind: "rendered";
      openuiLang: string;
      source: "nebius" | "openui-gateway" | "custom" | "demo";
      latencyMs: number;
    };

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:[a-zA-Z0-9_-]+)?\s*\n([\s\S]*?)(?:\n```)?$/);
  return fenced ? fenced[1].trim() : trimmed;
}

function resolveFreeEndpoint(config: OpenUiEngineConfig): {
  source: "nebius" | "openui-gateway" | "custom";
  baseUrl: string;
  apiKey: string;
  model: string;
} {
  if (config.freeProvider === "openui-gateway") {
    return {
      source: "openui-gateway",
      baseUrl: config.openuiGatewayBaseUrl.trim(),
      apiKey: config.openuiGatewayApiKey.trim(),
      model: config.openuiGatewayModel.trim() || "openui-free",
    };
  }
  if (config.freeProvider === "custom") {
    return {
      source: "custom",
      baseUrl: config.customBaseUrl.trim(),
      apiKey: config.customApiKey.trim(),
      model: config.customModel.trim() || "qwen2.5:14b",
    };
  }
  return {
    source: "nebius",
    baseUrl: config.nebiusBaseUrl.trim(),
    apiKey: config.nebiusApiKey.trim(),
    model: config.nebiusModel.trim() || "Qwen/Qwen3-235B-A22B-Instruct-2507",
  };
}

async function streamSimulatedOpenUi(
  fullCode: string,
  onChunk: (accumulated: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const lines = fullCode.split("\n");
  let acc = "";
  for (let i = 0; i < lines.length; i += 1) {
    if (signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    const line = lines[i];
    const stepSize = Math.max(24, Math.ceil(line.length / 5));
    for (let pos = 0; pos < line.length; pos += stepSize) {
      if (signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      acc += line.slice(pos, pos + stepSize);
      onChunk(acc);
      await new Promise((r) => window.setTimeout(r, 16));
    }
    if (i < lines.length - 1) {
      acc += "\n";
      onChunk(acc);
    }
  }
  return fullCode;
}

async function streamOpenAiCompatibleOpenUi(
  endpoint: { baseUrl: string; apiKey: string; model: string },
  transcript: string,
  onChunk: (accumulated: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const url = `${endpoint.baseUrl.replace(/\/$/, "")}/chat/completions`;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (endpoint.apiKey) {
    headers.Authorization = `Bearer ${endpoint.apiKey}`;
  }

  const response = await fetch(url, {
    method: "POST",
    headers,
    signal,
    body: JSON.stringify({
      model: endpoint.model,
      stream: true,
      temperature: 0.2,
      messages: [
        { role: "system", content: getHandyOpenUiSystemPrompt() },
        {
          role: "user",
          content: `User voice request: ${transcript}\n\nRespond with ONLY valid OpenUI Lang starting with root = Col([...]).`,
        },
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => response.statusText);
    throw new Error(`OpenUI LLM request failed (${response.status}): ${errText}`);
  }

  const contentType = response.headers.get("content-type") || "";
  if (!response.body || !contentType.includes("text/event-stream")) {
    const json = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = stripCodeFences(json.choices?.[0]?.message?.content ?? "");
    onChunk(content);
    return content;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let accumulated = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      try {
        const parsed = JSON.parse(data) as {
          choices?: Array<{ delta?: { content?: string } }>;
        };
        const delta = parsed.choices?.[0]?.delta?.content;
        if (delta) {
          accumulated += delta;
          onChunk(stripCodeFences(accumulated));
        }
      } catch {
        // Ignore partial SSE JSON chunks.
      }
    }
  }

  const finalCode = stripCodeFences(accumulated);
  onChunk(finalCode);
  return finalCode;
}

/**
 * Main entry point for handling a spoken transcript against the OpenUI Voice Canvas:
 * 1. If a UI is already mounted and the transcript is a follow-up steering command,
 *    inspects `uiAgent.snapshot()` and drives mounted @ui-sdk/react controls via `uiAgent.act()`.
 * 2. Otherwise, streams fresh OpenUI Lang from the configured Free/Open-Weights endpoint
 *    (Nebius Token Factory, OpenUI Gateway, or Custom OpenAI-compatible server),
 *    gracefully using Demo streaming when mode === "demo" or no API key is configured.
 */
export async function processVoiceTranscript(options: {
  transcript: string;
  config: OpenUiEngineConfig;
  hasMountedCanvas: boolean;
  onChunk: (accumulatedCode: string) => void;
  signal?: AbortSignal;
}): Promise<VoiceCommandOutcome> {
  const { transcript, config, hasMountedCanvas, onChunk, signal } = options;

  // Step 1: Check for hands-free voice steering against mounted @ui-sdk/react controls.
  if (hasMountedCanvas) {
    const snapshot = getUiSnapshot();
    const plan = planVoiceFollowUp(transcript, snapshot);
    if (plan.matched) {
      const execution = await executeUiSteps(plan.steps, plan.summary);
      return { kind: "steered", execution };
    }
  }

  // Step 2: Generate & stream OpenUI Lang.
  const startedAt = performance.now();
  const endpoint = resolveFreeEndpoint(config);

  const shouldUseLiveEndpoint =
    config.mode === "free" &&
    Boolean(endpoint.baseUrl) &&
    (endpoint.source === "custom" || Boolean(endpoint.apiKey));

  if (shouldUseLiveEndpoint) {
    const code = await streamOpenAiCompatibleOpenUi(
      endpoint,
      transcript,
      onChunk,
      signal,
    );
    return {
      kind: "rendered",
      openuiLang: code,
      source: endpoint.source,
      latencyMs: Math.round(performance.now() - startedAt),
    };
  }

  // Zero-key / Demo mode streams realistic OpenUI Lang so every flow works out of the box.
  const demoCode = synthesizeDemoOpenUiLang(transcript);
  await streamSimulatedOpenUi(demoCode, onChunk, signal);
  return {
    kind: "rendered",
    openuiLang: demoCode,
    source: "demo",
    latencyMs: Math.round(performance.now() - startedAt),
  };
}
