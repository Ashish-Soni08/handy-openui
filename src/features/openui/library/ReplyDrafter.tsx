import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { defineComponent } from "@openuidev/react-lang";
import { z } from "zod/v4";
import { Button } from "@ui-sdk/react/button";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { Textarea } from "@ui-sdk/react/textarea";
import { ClipboardCheck, Copy, Mail, Send } from "lucide-react";
import { pasteIntoActiveApp } from "@/lib/voice/paste-bridge";

const ReplyDrafterPropsSchema = z.object({
  title: z.string(),
  recipient: z.string().optional(),
  subject: z.string().optional(),
  defaultTone: z.enum(["concise", "warm", "direct"]).optional(),
  conciseDraft: z.string(),
  warmDraft: z.string(),
  directDraft: z.string(),
});

type ReplyDrafterProps = z.infer<typeof ReplyDrafterPropsSchema>;
type Tone = "concise" | "warm" | "direct";

const ReplyDrafterView: React.FC<{ props: ReplyDrafterProps }> = ({
  props,
}) => {
  const { t } = useTranslation();
  const [tone, setTone] = useState<Tone>(props.defaultTone ?? "warm");
  const [drafts, setDrafts] = useState<Record<Tone, string>>({
    concise: props.conciseDraft || "",
    warm: props.warmDraft || "",
    direct: props.directDraft || "",
  });
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    setDrafts({
      concise: props.conciseDraft || "",
      warm: props.warmDraft || "",
      direct: props.directDraft || "",
    });
  }, [props.conciseDraft, props.warmDraft, props.directDraft]);

  const activeText = drafts[tone] ?? "";
  const isMac =
    typeof navigator !== "undefined" &&
    /mac/i.test(navigator.platform || navigator.userAgent);
  const pasteShortcutLabel = isMac ? "⌘+Enter" : "Ctrl+Enter";

  const handleDraftChange = (nextValue: string) => {
    setDrafts((prev) => ({ ...prev, [tone]: nextValue }));
  };

  const handlePaste = async () => {
    const result = await pasteIntoActiveApp(activeText);
    setStatusMessage(result.message);
    window.setTimeout(() => setStatusMessage(null), 2800);
  };

  const handleCopy = async () => {
    const result = await pasteIntoActiveApp(activeText);
    setStatusMessage(result.ok ? t("openui.reply.copied") : result.message);
    window.setTimeout(() => setStatusMessage(null), 2400);
  };

  return (
    <section
      className="handy-oui-card"
      data-testid="reply-drafter"
      aria-label={props.title}
    >
      <div className="handy-oui-card-header">
        <div>
          <h3 className="handy-oui-card-title">{props.title}</h3>
          {(props.recipient || props.subject) && (
            <p className="handy-oui-card-subtitle">
              <Mail size={12} className="handy-oui-inline-icon" />
              <span>
                {[props.recipient, props.subject].filter(Boolean).join(" · ")}
              </span>
            </p>
          )}
        </div>
        <span className="handy-oui-pill-metric" data-testid="reply-active-tone">
          {t(`openui.reply.tones.${tone}`)}
        </span>
      </div>

      <div className="handy-oui-toolbar">
        <SegmentedControl<Tone>
          aria-label="Reply tone"
          value={tone}
          onValueChange={(next) => {
            if (next) setTone(next);
          }}
          className="handy-oui-segmented"
        >
          <SegmentedControlItem value="concise" className="handy-oui-seg-item">
            {t("openui.reply.tones.concise")}
          </SegmentedControlItem>
          <SegmentedControlItem value="warm" className="handy-oui-seg-item">
            {t("openui.reply.tones.warm")}
          </SegmentedControlItem>
          <SegmentedControlItem value="direct" className="handy-oui-seg-item">
            {t("openui.reply.tones.direct")}
          </SegmentedControlItem>
        </SegmentedControl>
      </div>

      <Textarea
        aria-label="Draft message"
        value={activeText}
        onValueChange={handleDraftChange}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
            e.preventDefault();
            void handlePaste();
          }
        }}
        rows={5}
        className="handy-oui-textarea"
        data-testid="reply-textarea"
      />

      <div className="handy-oui-card-footer">
        <span className="handy-oui-hint" data-testid="reply-status">
          {statusMessage ??
            t("openui.reply.voiceHint", { shortcut: pasteShortcutLabel })}
        </span>
        <div className="handy-oui-btn-row">
          <Button
            aria-label={t("openui.reply.copyDraft")}
            onClick={handleCopy}
            className="handy-oui-btn handy-oui-btn-ghost"
          >
            <Copy size={13} />
            <span>{t("openui.reply.copyDraft")}</span>
          </Button>
          <Button
            aria-label="Paste into active app"
            onClick={handlePaste}
            className="handy-oui-btn handy-oui-btn-primary"
            data-testid="reply-paste-btn"
          >
            {statusMessage ? <ClipboardCheck size={14} /> : <Send size={14} />}
            <span>{t("openui.actions.pasteIntoActiveApp")}</span>
          </Button>
        </div>
      </div>
    </section>
  );
};

export const ReplyDrafter = defineComponent({
  name: "ReplyDrafter",
  description:
    "Multi-tone reply composer (Concise, Warm, Direct) with live editable draft and one-click/voice Paste into Active App.",
  props: ReplyDrafterPropsSchema,
  component: ReplyDrafterView,
});
