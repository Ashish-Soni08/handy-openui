import React, { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { defineComponent } from "@openuidev/react-lang";
import { z } from "zod/v4";
import { Button } from "@ui-sdk/react/button";
import { Checkbox, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import {
  Check,
  ClipboardCheck,
  Pause,
  Play,
  RotateCcw,
  Send,
} from "lucide-react";
import { pasteIntoActiveApp } from "@/lib/voice/paste-bridge";

const MilestoneSchema = z.object({
  id: z.string(),
  label: z.string(),
  atMinute: z.number(),
  done: z.boolean().optional(),
});

const FocusPlannerPropsSchema = z.object({
  title: z.string(),
  durationMinutes: z.number(),
  goal: z.string().optional(),
  milestones: z.array(MilestoneSchema),
});

type FocusPlannerProps = z.infer<typeof FocusPlannerPropsSchema>;

const FocusPlannerView: React.FC<{ props: FocusPlannerProps }> = ({
  props,
}) => {
  const { t } = useTranslation();
  const totalSeconds = Math.max(
    60,
    Math.round((props.durationMinutes || 25) * 60),
  );
  const [remainingSeconds, setRemainingSeconds] = useState(totalSeconds);
  const [running, setRunning] = useState(false);
  const incomingMilestones = useMemo(
    () =>
      (Array.isArray(props.milestones) ? props.milestones : [])
        .filter((m): m is NonNullable<typeof m> =>
          Boolean(m && typeof m === "object"),
        )
        .map((m, idx) => ({
          id: m.id || `m-${idx + 1}`,
          label: m.label || "",
          atMinute: m.atMinute ?? 0,
          done: Boolean(m.done),
        })),
    [props.milestones],
  );
  const [milestones, setMilestones] = useState(incomingMilestones);
  const milestonesSig = incomingMilestones
    .map((m) => `${m.id}:${m.label}`)
    .join("|");
  useEffect(() => {
    setMilestones((prev) => {
      const doneMap = new Map(prev.map((p) => [p.id, p.done]));
      return incomingMilestones.map((m) => ({
        ...m,
        done: doneMap.has(m.id) ? Boolean(doneMap.get(m.id)) : m.done,
      }));
    });
  }, [milestonesSig, incomingMilestones]);
  const [pasteStatus, setPasteStatus] = useState<string | null>(null);

  useEffect(() => {
    setRemainingSeconds(totalSeconds);
    setRunning(false);
  }, [totalSeconds]);

  useEffect(() => {
    if (!running) return;
    const tick = () => {
      if (document.hidden) return;
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          setRunning(false);
          return 0;
        }
        return prev - 1;
      });
    };
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [running]);

  const formattedClock = useMemo(() => {
    const mins = Math.floor(remainingSeconds / 60);
    const secs = remainingSeconds % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }, [remainingSeconds]);

  const progress = 1 - remainingSeconds / totalSeconds;
  const ringRadius = 38;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const dashOffset =
    ringCircumference * (1 - Math.min(1, Math.max(0, progress)));

  const handleToggleMilestone = (id: string, checked: boolean) => {
    setMilestones((prev) =>
      prev.map((m) => (m.id === id ? { ...m, done: checked } : m)),
    );
  };

  const handlePastePlan = async () => {
    const summary = [
      `${props.title} (${props.durationMinutes}m)`,
      props.goal ? `Goal: ${props.goal}` : null,
      ...milestones.map(
        (m) => `- [${m.done ? "x" : " "}] @${m.atMinute}m: ${m.label}`,
      ),
    ]
      .filter(Boolean)
      .join("\n");
    const res = await pasteIntoActiveApp(summary);
    setPasteStatus(res.message);
    window.setTimeout(() => setPasteStatus(null), 2600);
  };

  return (
    <section
      className="handy-oui-card"
      data-testid="focus-planner"
      aria-label={props.title}
    >
      <div className="handy-oui-card-header">
        <div>
          <h3 className="handy-oui-card-title">{props.title}</h3>
          {props.goal && (
            <p className="handy-oui-card-subtitle">{props.goal}</p>
          )}
        </div>
        <span
          className={`handy-oui-pill-metric ${running ? "is-live" : ""}`}
          data-testid="focus-timer-state"
        >
          {running ? t("openui.focus.running") : t("openui.focus.paused")}
        </span>
      </div>

      <div className="handy-oui-focus-hero">
        <div className="handy-oui-ring-wrap">
          <svg
            viewBox="0 0 96 96"
            className="handy-oui-ring"
            aria-hidden="true"
          >
            <circle
              cx="48"
              cy="48"
              r={ringRadius}
              className="handy-oui-ring-bg"
            />
            <circle
              cx="48"
              cy="48"
              r={ringRadius}
              className="handy-oui-ring-fg"
              strokeDasharray={ringCircumference}
              strokeDashoffset={dashOffset}
            />
          </svg>
          <span className="handy-oui-clock" data-testid="focus-clock">
            {formattedClock}
          </span>
        </div>

        <div className="handy-oui-focus-controls">
          <Button
            aria-label={running ? "Pause timer" : "Start timer"}
            onClick={() => setRunning((r) => !r)}
            className="handy-oui-btn handy-oui-btn-primary"
            data-testid="focus-toggle-btn"
          >
            {running ? (
              <Pause size={14} />
            ) : (
              <Play size={14} className="handy-oui-play-icon" />
            )}
            <span>
              {running ? t("openui.focus.pause") : t("openui.focus.start")}
            </span>
          </Button>
          <Button
            aria-label="Reset timer"
            onClick={() => {
              setRunning(false);
              setRemainingSeconds(totalSeconds);
            }}
            className="handy-oui-btn handy-oui-btn-ghost"
            data-testid="focus-reset-btn"
          >
            <RotateCcw size={13} />
            <span>{t("openui.focus.reset")}</span>
          </Button>
        </div>
      </div>

      <ul className="handy-oui-checklist-list">
        {milestones.map((m, idx) => (
          <li
            key={m.id}
            className={`handy-oui-checklist-row ${m.done ? "is-done" : ""}`}
          >
            <Checkbox
              aria-label={`Milestone ${idx + 1}: ${m.label}`}
              checked={m.done}
              onCheckedChange={(checked) =>
                handleToggleMilestone(m.id, checked === true)
              }
              className="handy-oui-checkbox"
            >
              <CheckboxIndicator className="handy-oui-checkbox-ind">
                <Check size={12} strokeWidth={2.8} />
              </CheckboxIndicator>
            </Checkbox>
            <div
              className="handy-oui-checklist-body"
              onClick={() => handleToggleMilestone(m.id, !m.done)}
            >
              <div className="handy-oui-checklist-line">
                <span className="handy-oui-checklist-label">{m.label}</span>
                <span className="handy-oui-priority-badge priority-medium">
                  {t("openui.focus.atMinute", { minute: m.atMinute })}
                </span>
              </div>
            </div>
          </li>
        ))}
      </ul>

      <div className="handy-oui-card-footer">
        <span className="handy-oui-hint">
          {pasteStatus ?? t("openui.focus.voiceHint")}
        </span>
        <Button
          aria-label={t("openui.actions.pasteIntoActiveApp")}
          onClick={handlePastePlan}
          className="handy-oui-btn handy-oui-btn-primary"
          data-testid="focus-paste-btn"
        >
          {pasteStatus ? <ClipboardCheck size={14} /> : <Send size={14} />}
          <span>{t("openui.focus.pastePlan")}</span>
        </Button>
      </div>
    </section>
  );
};

export const FocusPlanner = defineComponent({
  name: "FocusPlanner",
  description:
    "Interactive countdown focus timer with circular progress ring, voice-steerable Start/Pause/Reset controls, and checkable milestones.",
  props: FocusPlannerPropsSchema,
  component: FocusPlannerView,
});
