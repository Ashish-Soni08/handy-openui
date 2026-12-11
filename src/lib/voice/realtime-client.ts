import type { AgentStep } from "@ui-sdk/react/agent";
import { getUiSnapshot, executeUiSteps } from "./ui-agent";
import { pasteIntoActiveApp } from "./paste-bridge";

export type RealtimeConnectionStatus =
  | "disconnected"
  | "connecting"
  | "connected"
  | "error";

export interface RealtimeToolHandlers {
  onRenderUi: (openuiLang: string, summary?: string) => void;
  onTranscript?: (transcript: string, isFinal: boolean) => void;
  onStatusChange?: (status: RealtimeConnectionStatus, detail?: string) => void;
  onToolActivity?: (toolName: string, detail: string) => void;
}

export interface RealtimeConnectOptions {
  apiKey: string;
  model?: string;
  systemPrompt: string;
  endpointBaseUrl?: string;
  handlers: RealtimeToolHandlers;
}

const REALTIME_TOOLS = [
  {
    type: "function",
    name: "render_ui",
    description:
      "Render or replace the floating OpenUI Voice Canvas with an OpenUI Lang program tailored to the user's spoken request.",
    parameters: {
      type: "object",
      properties: {
        openui_lang: {
          type: "string",
          description:
            "Complete valid OpenUI Lang program using Col as root and the available components.",
        },
        summary: {
          type: "string",
          description: "Short 3-8 word summary of the rendered UI.",
        },
      },
      required: ["openui_lang"],
    },
  },
  {
    type: "function",
    name: "snapshot_ui",
    description:
      "Inspect every interactive @ui-sdk/react control currently mounted on the OpenUI canvas (refs, labels, values, checked states, and available actions).",
    parameters: {
      type: "object",
      properties: {},
    },
  },
  {
    type: "function",
    name: "act_ui",
    description:
      "Execute one or more actions on mounted @ui-sdk/react controls (e.g. setChecked, setValue, press) so the user can steer the floating UI hands-free.",
    parameters: {
      type: "object",
      properties: {
        steps: {
          type: "array",
          items: {
            type: "object",
            properties: {
              ref: { type: "string" },
              action: { type: "string" },
              args: { type: "array", items: {} },
            },
            required: ["ref", "action"],
          },
        },
      },
      required: ["steps"],
    },
  },
  {
    type: "function",
    name: "paste_result",
    description:
      "Send the finished text (draft reply, checklist summary, decision note) back to the user's active OS application via Handy's paste pipeline.",
    parameters: {
      type: "object",
      properties: {
        text: {
          type: "string",
          description: "Exact text to paste into the active app.",
        },
      },
      required: ["text"],
    },
  },
] as const;

interface RealtimeServerEvent {
  type?: string;
  name?: string;
  call_id?: string;
  arguments?: string;
  transcript?: string;
  delta?: string;
  error?: { message?: string };
}

/**
 * Optional OpenAI Realtime API WebRTC client for continuous hands-free voice steering.
 * Enabled only when the user supplies an OPENAI_API_KEY in OpenUI Settings.
 */
export class OpenAIRealtimeVoiceClient {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private localStream: MediaStream | null = null;
  private audioEl: HTMLAudioElement | null = null;
  private handlers: RealtimeToolHandlers | null = null;
  private status: RealtimeConnectionStatus = "disconnected";

  getStatus(): RealtimeConnectionStatus {
    return this.status;
  }

  private setStatus(status: RealtimeConnectionStatus, detail?: string): void {
    this.status = status;
    this.handlers?.onStatusChange?.(status, detail);
  }

  async connect(options: RealtimeConnectOptions): Promise<void> {
    this.disconnect();
    this.handlers = options.handlers;

    const apiKey = options.apiKey.trim();
    if (!apiKey) {
      this.setStatus("error", "OPENAI_API_KEY is required for Live Voice mode.");
      throw new Error("OPENAI_API_KEY is required for Live Voice mode.");
    }

    if (
      typeof window === "undefined" ||
      typeof RTCPeerConnection === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      this.setStatus("error", "WebRTC microphone capture is unavailable in this environment.");
      throw new Error("WebRTC microphone capture is unavailable in this environment.");
    }

    this.setStatus("connecting", "Connecting to OpenAI Realtime over WebRTC...");

    try {
      const pc = new RTCPeerConnection();
      this.pc = pc;

      const audioEl = document.createElement("audio");
      audioEl.autoplay = true;
      this.audioEl = audioEl;

      pc.ontrack = (event) => {
        audioEl.srcObject = event.streams[0];
      };

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.localStream = stream;
      for (const track of stream.getTracks()) {
        pc.addTrack(track, stream);
      }

      const dc = pc.createDataChannel("oai-events");
      this.dc = dc;

      dc.onopen = () => {
        this.sendEvent({
          type: "session.update",
          session: {
            modalities: ["audio", "text"],
            instructions: `${options.systemPrompt}\n\nYou are controlling Handy's floating OpenUI Voice Canvas. Use render_ui to create a tailored interactive interface, snapshot_ui + act_ui to inspect and click/toggle/filter mounted controls hands-free, and paste_result to send finished output back into the user's active app. Keep spoken confirmations to one short sentence.`,
            input_audio_transcription: { model: "whisper-1" },
            turn_detection: { type: "server_vad" },
            tools: REALTIME_TOOLS,
            tool_choice: "auto",
          },
        });
        this.setStatus("connected", "Live Voice connected (WebRTC)");
      };

      dc.onmessage = (event) => {
        void this.handleServerMessage(String(event.data));
      };

      dc.onerror = () => {
        this.setStatus("error", "Realtime data channel error");
      };

      dc.onclose = () => {
        if (this.status === "connected") {
          this.setStatus("disconnected", "Realtime session closed");
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      const baseUrl = (
        options.endpointBaseUrl || "https://api.openai.com/v1/realtime"
      ).replace(/\/$/, "");
      const model = options.model || "gpt-4o-realtime-preview";

      const sdpResponse = await fetch(
        `${baseUrl}?model=${encodeURIComponent(model)}`,
        {
          method: "POST",
          body: offer.sdp,
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/sdp",
          },
        },
      );

      if (!sdpResponse.ok) {
        const errText = await sdpResponse
          .text()
          .catch(() => sdpResponse.statusText);
        throw new Error(
          `Realtime SDP handshake failed (${sdpResponse.status}): ${errText}`,
        );
      }

      const answerSdp = await sdpResponse.text();
      await pc.setRemoteDescription({ type: "answer", sdp: answerSdp });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to connect Realtime API";
      this.disconnect();
      this.setStatus("error", message);
      throw error;
    }
  }

  disconnect(): void {
    try {
      this.dc?.close();
    } catch {
      // Ignore close error
    }
    this.dc = null;

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }
      this.localStream = null;
    }

    try {
      this.pc?.close();
    } catch {
      // Ignore close error
    }
    this.pc = null;

    if (this.audioEl) {
      this.audioEl.srcObject = null;
      this.audioEl = null;
    }

    if (this.status !== "disconnected") {
      this.setStatus("disconnected");
    }
  }

  sendUserText(text: string): void {
    if (!this.dc || this.dc.readyState !== "open") return;
    this.sendEvent({
      type: "conversation.item.create",
      item: {
        type: "message",
        role: "user",
        content: [{ type: "input_text", text }],
      },
    });
    this.sendEvent({ type: "response.create" });
  }

  private sendEvent(payload: Record<string, unknown>): void {
    if (this.dc && this.dc.readyState === "open") {
      this.dc.send(JSON.stringify(payload));
    }
  }

  private async handleServerMessage(raw: string): Promise<void> {
    let event: RealtimeServerEvent;
    try {
      event = JSON.parse(raw) as RealtimeServerEvent;
    } catch {
      return;
    }

    if (
      event.type === "conversation.item.input_audio_transcription.completed" &&
      event.transcript
    ) {
      this.handlers?.onTranscript?.(event.transcript.trim(), true);
      return;
    }

    if (event.type === "error" && event.error?.message) {
      this.setStatus("error", event.error.message);
      return;
    }

    if (
      event.type === "response.function_call_arguments.done" &&
      event.name &&
      event.call_id
    ) {
      await this.dispatchToolCall(
        event.name,
        event.call_id,
        event.arguments || "{}",
      );
    }
  }

  private async dispatchToolCall(
    name: string,
    callId: string,
    rawArgs: string,
  ): Promise<void> {
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(rawArgs) as Record<string, unknown>;
    } catch {
      args = {};
    }

    let output: unknown;
    try {
      if (name === "render_ui") {
        const openuiLang = String(args.openui_lang ?? "");
        const summary =
          typeof args.summary === "string" ? args.summary : undefined;
        this.handlers?.onRenderUi(openuiLang, summary);
        this.handlers?.onToolActivity?.("render_ui", summary || "Rendered UI");
        output = { ok: true, rendered: true };
      } else if (name === "snapshot_ui") {
        const snapshot = getUiSnapshot();
        this.handlers?.onToolActivity?.(
          "snapshot_ui",
          `Inspected ${snapshot.length} mounted controls`,
        );
        output = { ok: true, components: snapshot };
      } else if (name === "act_ui") {
        const steps = Array.isArray(args.steps)
          ? (args.steps as AgentStep[])
          : [];
        const result = await executeUiSteps(steps, "Realtime voice action");
        this.handlers?.onToolActivity?.("act_ui", result.summary);
        output = result;
      } else if (name === "paste_result") {
        const text = String(args.text ?? "");
        const pasted = await pasteIntoActiveApp(text);
        this.handlers?.onToolActivity?.("paste_result", pasted.message);
        output = pasted;
      } else {
        output = { ok: false, error: `Unknown tool: ${name}` };
      }
    } catch (error) {
      output = {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }

    this.sendEvent({
      type: "conversation.item.create",
      item: {
        type: "function_call_output",
        call_id: callId,
        output: JSON.stringify(output),
      },
    });
    this.sendEvent({ type: "response.create" });
  }
}

export const realtimeVoiceClient = new OpenAIRealtimeVoiceClient();
