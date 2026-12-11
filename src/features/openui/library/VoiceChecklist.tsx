import React, { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { defineComponent } from "@openuidev/react-lang";
import { z } from "zod/v4";
import { Button } from "@ui-sdk/react/button";
import { Checkbox, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ClipboardCheck,
  Send,
} from "lucide-react";
import { pasteIntoActiveApp } from "@/lib/voice/paste-bridge";

const ChecklistItemSchema = z.object({
  id: z.string(),
  label: z.string(),
  priority: z.enum(["high", "medium", "low"]).optional(),
  done: z.boolean().optional(),
  note: z.string().optional(),
});

const VoiceChecklistPropsSchema = z.object({
  title: z.string(),
  subtitle: z.string().optional(),
  items: z.array(ChecklistItemSchema),
  defaultFilter: z.enum(["all", "open", "high", "done"]).optional(),
});

type VoiceChecklistProps = z.infer<typeof VoiceChecklistPropsSchema>;
type FilterValue = "all" | "open" | "high" | "done";

interface LocalItem {
  id: string;
  label: string;
  priority: "high" | "medium" | "low";
  done: boolean;
  note?: string;
}

const PRIORITY_RANK: Record<LocalItem["priority"], number> = {
  high: 0,
  medium: 1,
  low: 2,
};

const VoiceChecklistView: React.FC<{ props: VoiceChecklistProps }> = ({
  props,
}) => {
  const { t } = useTranslation();
  const initialItems = useMemo<LocalItem[]>(
    () =>
      (Array.isArray(props.items) ? props.items : [])
        .filter((item): item is NonNullable<typeof item> =>
          Boolean(item && typeof item === "object"),
        )
        .map((item, idx) => ({
          id: item.id || `item-${idx + 1}`,
          label: item.label || "",
          priority: item.priority ?? "medium",
          done: Boolean(item.done),
          note: item.note,
        })),
    [props.items],
  );

  const [items, setItems] = useState<LocalItem[]>(initialItems);
  const [filter, setFilter] = useState<FilterValue>(
    props.defaultFilter ?? "all",
  );
  const [pastedNotice, setPastedNotice] = useState<string | null>(null);

  // Sync new streamed items when streaming appends items to the list.
  const propsSignature = (props.items ?? [])
    .map((i) => `${i.id}:${i.label}`)
    .join("|");
  React.useEffect(() => {
    setItems((prev) => {
      const doneById = new Map(prev.map((p) => [p.id, p.done]));
      return initialItems.map((item) => ({
        ...item,
        done: doneById.has(item.id)
          ? Boolean(doneById.get(item.id))
          : item.done,
      }));
    });
  }, [propsSignature, initialItems]);

  const completedCount = items.filter((item) => item.done).length;
  const progressPct =
    items.length > 0 ? Math.round((completedCount / items.length) * 100) : 0;

  const visibleItems = useMemo(() => {
    return items.filter((item) => {
      if (filter === "open") return !item.done;
      if (filter === "done") return item.done;
      if (filter === "high") return item.priority === "high";
      return true;
    });
  }, [items, filter]);

  const handleToggle = (id: string, checked: boolean) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, done: checked } : item)),
    );
  };

  const handleSortByPriority = () => {
    setItems((prev) =>
      [...prev].sort(
        (a, b) =>
          Number(a.done) - Number(b.done) ||
          PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority],
      ),
    );
  };

  const handleMove = (id: string, delta: -1 | 1) => {
    setItems((prev) => {
      const idx = prev.findIndex((i) => i.id === id);
      const nextIdx = idx + delta;
      if (idx < 0 || nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, moved);
      return copy;
    });
  };

  const handlePasteChecklist = async () => {
    const markdown = [
      `# ${props.title}`,
      ...items.map(
        (item) =>
          `- [${item.done ? "x" : " "}] [${item.priority.toUpperCase()}] ${item.label}${item.note ? ` — ${item.note}` : ""}`,
      ),
    ].join("\n");
    const result = await pasteIntoActiveApp(markdown);
    setPastedNotice(result.message);
    window.setTimeout(() => setPastedNotice(null), 2600);
  };

  return (
    <section
      className="handy-oui-card"
      data-testid="voice-checklist"
      aria-label={props.title}
    >
      <div className="handy-oui-card-header">
        <div>
          <h3 className="handy-oui-card-title">{props.title}</h3>
          {props.subtitle && (
            <p className="handy-oui-card-subtitle">{props.subtitle}</p>
          )}
        </div>
        <div className="handy-oui-pill-metric" data-testid="checklist-progress">
          {t("openui.checklist.progress", {
            done: completedCount,
            total: items.length,
          })}
        </div>
      </div>

      <div className="handy-oui-progress-track" aria-hidden="true">
        <div
          className="handy-oui-progress-fill"
          style={{ transform: `scaleX(${progressPct / 100})` }}
        />
      </div>

      <div className="handy-oui-toolbar">
        <SegmentedControl<FilterValue>
          aria-label={t("openui.checklist.filterLabel")}
          value={filter}
          onValueChange={(next) => {
            if (next) setFilter(next);
          }}
          className="handy-oui-segmented"
        >
          <SegmentedControlItem value="all" className="handy-oui-seg-item">
            {t("openui.checklist.filters.all")}
          </SegmentedControlItem>
          <SegmentedControlItem value="open" className="handy-oui-seg-item">
            {t("openui.checklist.filters.open")}
          </SegmentedControlItem>
          <SegmentedControlItem value="high" className="handy-oui-seg-item">
            {t("openui.checklist.filters.high")}
          </SegmentedControlItem>
          <SegmentedControlItem value="done" className="handy-oui-seg-item">
            {t("openui.checklist.filters.done")}
          </SegmentedControlItem>
        </SegmentedControl>

        <Button
          aria-label={t("openui.checklist.sortPriority")}
          onClick={handleSortByPriority}
          className="handy-oui-btn handy-oui-btn-ghost"
        >
          <ArrowUpDown size={13} />
          <span>{t("openui.checklist.sortPriority")}</span>
        </Button>
      </div>

      <ul className="handy-oui-checklist-list">
        {visibleItems.map((item, idx) => (
          <li
            key={item.id}
            className={`handy-oui-checklist-row ${item.done ? "is-done" : ""}`}
            data-testid={`checklist-item-${item.id}`}
            data-checked={item.done ? "true" : "false"}
          >
            <Checkbox
              aria-label={`Item ${idx + 1}: ${item.label}`}
              checked={item.done}
              onCheckedChange={(checked) =>
                handleToggle(item.id, checked === true)
              }
              className="handy-oui-checkbox"
            >
              <CheckboxIndicator className="handy-oui-checkbox-ind">
                <Check size={12} strokeWidth={2.8} />
              </CheckboxIndicator>
            </Checkbox>

            <div
              className="handy-oui-checklist-body"
              onClick={() => handleToggle(item.id, !item.done)}
            >
              <div className="handy-oui-checklist-line">
                <span className="handy-oui-checklist-label">{item.label}</span>
                <span
                  className={`handy-oui-priority-badge priority-${item.priority}`}
                >
                  {t(`openui.checklist.priority.${item.priority}`)}
                </span>
              </div>
              {item.note && (
                <p className="handy-oui-checklist-note">{item.note}</p>
              )}
            </div>

            <div className="handy-oui-reorder">
              <Button
                aria-label={`${t("openui.checklist.moveUp")} ${item.label}`}
                onClick={() => handleMove(item.id, -1)}
                className="handy-oui-icon-btn"
              >
                <ArrowUp size={12} />
              </Button>
              <Button
                aria-label={`${t("openui.checklist.moveDown")} ${item.label}`}
                onClick={() => handleMove(item.id, 1)}
                className="handy-oui-icon-btn"
              >
                <ArrowDown size={12} />
              </Button>
            </div>
          </li>
        ))}
      </ul>

      <div className="handy-oui-card-footer">
        <span className="handy-oui-hint">
          {pastedNotice ?? t("openui.checklist.voiceHint")}
        </span>
        <Button
          aria-label={t("openui.actions.pasteIntoActiveApp")}
          onClick={handlePasteChecklist}
          className="handy-oui-btn handy-oui-btn-primary"
          data-testid="checklist-paste-btn"
        >
          {pastedNotice ? <ClipboardCheck size={14} /> : <Send size={14} />}
          <span>{t("openui.checklist.pasteChecklist")}</span>
        </Button>
      </div>
    </section>
  );
};

export const VoiceChecklist = defineComponent({
  name: "VoiceChecklist",
  description:
    "Interactive prioritized checklist with voice-steerable checkboxes, priority filter, priority sorting, reordering, and one-click paste back into the active app.",
  props: VoiceChecklistPropsSchema,
  component: VoiceChecklistView,
});
