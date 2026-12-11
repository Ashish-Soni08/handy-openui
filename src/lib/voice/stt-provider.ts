import { isTauriRuntime, safeTauriInvoke } from "./runtime.ts";

export type SttProviderKind = "handy-local" | "huggingface-custom" | "browser-speech";

export interface SttModelDescriptor {
  id: string;
  label: string;
  providerKind: SttProviderKind;
  /** Matches Handy's internal ModelManager model id when providerKind === "handy-local". */
  handyModelId?: string;
  /** Hugging Face repo id (e.g. "openai/whisper-large-v3-turbo" or user's custom model). */
  hfRepoId: string;
  runtime: "offline-gguf" | "hf-endpoint" | "web-speech";
  costLabel: string;
  streaming: boolean;
  description: string;
}

export interface SttProviderConfig {
  activeModelId: string;
  /** Optional user-supplied Hugging Face repo id (e.g. "your-org/your-stt-model-gguf"). */
  customHfRepoId: string;
  /** Optional local filename dropped into Handy's models/ folder for offline GGUF/GGML inference. */
  customLocalModelId: string;
  /** Optional OpenAI-compatible / HF Inference HTTP transcription endpoint for remote custom weights. */
  customEndpointUrl: string;
  /** Optional bearer token for the custom Hugging Face / OpenAI-compatible STT endpoint. */
  customApiKey: string;
  language: string;
}

export interface SttTranscriptionResult {
  text: string;
  modelId: string;
  providerKind: SttProviderKind;
  latencyMs: number;
}

export interface SttProvider {
  readonly descriptor: SttModelDescriptor;
  /** True if the provider can transcribe audio in the current runtime. */
  isAvailable(): boolean;
  /** Activate this model in Handy's native ModelManager when running in Tauri. */
  activate?(config: SttProviderConfig): Promise<void>;
  /** Transcribe a recorded audio Blob (used by custom HF endpoint or web mic capture). */
  transcribeBlob?(
    audio: Blob,
    config: SttProviderConfig,
  ): Promise<SttTranscriptionResult>;
}

/**
 * Built-in pluggable STT model registry.
 * Handy's offline Parakeet V3 and Whisper models work out of the box at $0 cost,
 * and `huggingface-custom` lets users drop in any open-weights Hugging Face STT model
 * without modifying any UI code.
 */
export const BUILTIN_STT_MODELS: SttModelDescriptor[] = [
  {
    id: "handy-parakeet-v3",
    label: "Parakeet V3 (Local)",
    providerKind: "handy-local",
    handyModelId: "parakeet-tdt-0.6b-v3",
    hfRepoId: "nvidia/parakeet-tdt-0.6b-v3",
    runtime: "offline-gguf",
    costLabel: "$0 offline",
    streaming: true,
    description:
      "Handy's fast offline Parakeet V3 speech model (default zero-cost local pipeline).",
  },
  {
    id: "handy-whisper-turbo",
    label: "Whisper Large V3 Turbo (Local)",
    providerKind: "handy-local",
    handyModelId: "turbo",
    hfRepoId: "openai/whisper-large-v3-turbo",
    runtime: "offline-gguf",
    costLabel: "$0 offline",
    streaming: false,
    description:
      "Handy's balanced local Whisper Turbo model with broad multilingual accuracy.",
  },
  {
    id: "handy-whisper-small",
    label: "Whisper Small (Local)",
    providerKind: "handy-local",
    handyModelId: "small",
    hfRepoId: "openai/whisper-small",
    runtime: "offline-gguf",
    costLabel: "$0 offline",
    streaming: false,
    description:
      "Lightweight local Whisper model for low-RAM machines and fast cold loads.",
  },
  {
    id: "huggingface-custom",
    label: "Custom Hugging Face STT",
    providerKind: "huggingface-custom",
    hfRepoId: "custom/open-weights-stt",
    runtime: "hf-endpoint",
    costLabel: "Custom open-weights",
    streaming: false,
    description:
      "Drop in any custom Hugging Face open-weights STT model (local GGUF in Handy's models/ dir or HF/OpenAI-compatible transcription endpoint).",
  },
];

export const DEFAULT_STT_CONFIG: SttProviderConfig = {
  activeModelId: "handy-parakeet-v3",
  customHfRepoId: "",
  customLocalModelId: "",
  customEndpointUrl: "",
  customApiKey: "",
  language: "en",
};

class HandyLocalSttProvider implements SttProvider {
  readonly descriptor: SttModelDescriptor;
  constructor(descriptor: SttModelDescriptor) {
    this.descriptor = descriptor;
  }

  isAvailable(): boolean {
    return isTauriRuntime();
  }

  async activate(): Promise<void> {
    if (!isTauriRuntime() || !this.descriptor.handyModelId) return;
    await safeTauriInvoke("set_active_model", {
      modelId: this.descriptor.handyModelId,
    });
  }
}

class CustomHuggingFaceSttProvider implements SttProvider {
  readonly descriptor: SttModelDescriptor;
  constructor(descriptor: SttModelDescriptor) {
    this.descriptor = descriptor;
  }

  isAvailable(): boolean {
    return true;
  }

  async activate(config: SttProviderConfig): Promise<void> {
    // If the user dropped a custom GGUF/GGML file into Handy's models directory,
    // activate it directly via Handy's local ModelManager with zero UI rework.
    if (isTauriRuntime() && config.customLocalModelId.trim()) {
      await safeTauriInvoke("rescan_local_models");
      await safeTauriInvoke("set_active_model", {
        modelId: config.customLocalModelId.trim(),
      });
    }
  }

  async transcribeBlob(
    audio: Blob,
    config: SttProviderConfig,
  ): Promise<SttTranscriptionResult> {
    const start = performance.now();
    const endpoint = config.customEndpointUrl.trim();
    if (!endpoint) {
      throw new Error(
        "Configure a Custom STT Endpoint URL or drop a local GGUF model into Handy's models/ folder.",
      );
    }

    const headers: Record<string, string> = {};
    if (config.customApiKey.trim()) {
      headers.Authorization = `Bearer ${config.customApiKey.trim()}`;
    }

    // Support both OpenAI-compatible /audio/transcriptions (multipart) and raw HF Inference endpoints.
    const isOpenAiAudio = /\/audio\/transcriptions\/?$/.test(endpoint);
    let response: Response;

    if (isOpenAiAudio) {
      const form = new FormData();
      form.append("file", audio, "recording.webm");
      form.append(
        "model",
        config.customHfRepoId.trim() || "whisper-large-v3-turbo",
      );
      if (config.language) {
        form.append("language", config.language);
      }
      response = await fetch(endpoint, {
        method: "POST",
        headers,
        body: form,
      });
    } else {
      headers["Content-Type"] = audio.type || "audio/webm";
      response = await fetch(endpoint, {
        method: "POST",
        headers,
        body: audio,
      });
    }

    if (!response.ok) {
      const detail = await response.text().catch(() => response.statusText);
      throw new Error(`Custom STT request failed (${response.status}): ${detail}`);
    }

    const payload = (await response.json()) as { text?: string };
    return {
      text: (payload.text ?? "").trim(),
      modelId: config.customHfRepoId.trim() || this.descriptor.id,
      providerKind: "huggingface-custom",
      latencyMs: Math.round(performance.now() - start),
    };
  }
}

export function getSttModelDescriptor(
  config: SttProviderConfig,
): SttModelDescriptor {
  const base =
    BUILTIN_STT_MODELS.find((m) => m.id === config.activeModelId) ??
    BUILTIN_STT_MODELS[0];

  if (base.id === "huggingface-custom" && config.customHfRepoId.trim()) {
    return {
      ...base,
      label: config.customHfRepoId.trim(),
      hfRepoId: config.customHfRepoId.trim(),
      runtime: config.customLocalModelId.trim() ? "offline-gguf" : "hf-endpoint",
    };
  }
  return base;
}

export function resolveActiveSttProvider(
  config: SttProviderConfig,
): SttProvider {
  const descriptor = getSttModelDescriptor(config);
  if (descriptor.providerKind === "huggingface-custom") {
    return new CustomHuggingFaceSttProvider(descriptor);
  }
  return new HandyLocalSttProvider(descriptor);
}

/**
 * Browser SpeechRecognition helper for standalone Vite web preview mode.
 * Returns null if the current browser does not expose SpeechRecognition.
 */
export function startBrowserSpeechCapture(options: {
  language?: string;
  onInterim?: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (message: string) => void;
  onEnd?: () => void;
}): (() => void) | null {
  if (typeof window === "undefined") return null;

  const SpeechRecognitionCtor =
    (
      window as unknown as {
        SpeechRecognition?: new () => BrowserSpeechRecognition;
        webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
      }
    ).SpeechRecognition ??
    (
      window as unknown as {
        webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
      }
    ).webkitSpeechRecognition;

  if (!SpeechRecognitionCtor) return null;

  const recognition = new SpeechRecognitionCtor();
  recognition.lang = options.language || "en-US";
  recognition.interimResults = true;
  recognition.continuous = false;

  let finalTranscript = "";

  recognition.onresult = (event) => {
    let interim = "";
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i];
      const chunk = result[0]?.transcript ?? "";
      if (result.isFinal) {
        finalTranscript += chunk;
      } else {
        interim += chunk;
      }
    }
    if (interim) options.onInterim?.((finalTranscript + " " + interim).trim());
  };

  recognition.onerror = (event) => {
    options.onError(event.error || "Speech recognition error");
  };

  recognition.onend = () => {
    const cleaned = finalTranscript.trim();
    if (cleaned) {
      options.onFinal(cleaned);
    }
    options.onEnd?.();
  };

  recognition.start();
  return () => {
    try {
      recognition.stop();
    } catch {
      // Ignore stop calls after recognition already ended.
    }
  };
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: {
    resultIndex: number;
    results: ArrayLike<{
      isFinal: boolean;
      0?: { transcript?: string };
    }>;
  }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
