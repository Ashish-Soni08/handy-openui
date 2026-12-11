import React, { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { defineComponent } from "@openuidev/react-lang";
import { z } from "zod/v4";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { Check, ClipboardCheck, Send } from "lucide-react";
import { pasteIntoActiveApp } from "@/lib/voice/paste-bridge";

const OptionItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  priceMonthly: z.number(),
  badge: z.string().optional(),
  highlights: z.array(z.string()),
  tradeoff: z.string().optional(),
  recommended: z.boolean().optional(),
});

const OptionComparatorPropsSchema = z.object({
  title: z.string(),
  subtitle: z.string().optional(),
  currency: z.string().optional(),
  options: z.array(OptionItemSchema),
});

type OptionComparatorProps = z.infer<typeof OptionComparatorPropsSchema>;
type PricePreset = "all" | "under50" | "under100";

const OptionComparatorView: React.FC<{ props: OptionComparatorProps }> = ({
  props,
}) => {
  const { t } = useTranslation();
  const currency = props.currency || "$";
  const [pricePreset, setPricePreset] = useState<PricePreset>("all");
  const [maxBudgetInput, setMaxBudgetInput] = useState<string>("");
  const safeOptions = useMemo(
    () =>
      (Array.isArray(props.options) ? props.options : []).filter(
        (o): o is NonNullable<typeof o> => Boolean(o && typeof o === "object"),
      ),
    [props.options],
  );
  const [selectedId, setSelectedId] = useState<string>(
    safeOptions.find((o) => o.recommended)?.id ?? safeOptions[0]?.id ?? "",
  );
  const [pasteStatus, setPasteStatus] = useState<string | null>(null);

  const effectiveCap = useMemo<number | null>(() => {
    const parsed = Number(maxBudgetInput.trim());
    if (maxBudgetInput.trim() !== "" && Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
    if (pricePreset === "under50") return 50;
    if (pricePreset === "under100") return 100;
    return null;
  }, [maxBudgetInput, pricePreset]);

  const filteredOptions = useMemo(() => {
    return safeOptions.filter((opt) =>
      effectiveCap === null
        ? true
        : (opt.priceMonthly ?? Infinity) <= effectiveCap,
    );
  }, [safeOptions, effectiveCap]);

  const handlePresetChange = (next: PricePreset | null) => {
    if (!next) return;
    setPricePreset(next);
    if (next === "all") setMaxBudgetInput("");
    if (next === "under50") setMaxBudgetInput("50");
    if (next === "under100") setMaxBudgetInput("100");
  };

  const handleBudgetInputChange = (val: string) => {
    setMaxBudgetInput(val);
    const num = Number(val.trim());
    if (!val.trim()) {
      setPricePreset("all");
    } else if (Number.isFinite(num) && num <= 50) {
      setPricePreset("under50");
    } else if (Number.isFinite(num) && num <= 100) {
      setPricePreset("under100");
    } else {
      setPricePreset("all");
    }
  };

  const handlePasteSummary = async () => {
    const chosen =
      filteredOptions.find((o) => o.id === selectedId) ?? filteredOptions[0];
    const lines = [
      `${props.title}${effectiveCap ? ` (<= ${currency}${effectiveCap}/mo)` : ""}`,
      ...filteredOptions.map(
        (o) =>
          `- ${o.name} (${currency}${o.priceMonthly}/mo)${o.id === chosen?.id ? " [SELECTED]" : ""}: ${o.highlights.join(", ")}`,
      ),
    ];
    const res = await pasteIntoActiveApp(lines.join("\n"));
    setPasteStatus(res.message);
    window.setTimeout(() => setPasteStatus(null), 2600);
  };

  return (
    <section
      className="handy-oui-card"
      data-testid="option-comparator"
      aria-label={props.title}
    >
      <div className="handy-oui-card-header">
        <div>
          <h3 className="handy-oui-card-title">{props.title}</h3>
          {props.subtitle && (
            <p className="handy-oui-card-subtitle">{props.subtitle}</p>
          )}
        </div>
        <span className="handy-oui-pill-metric" data-testid="comparator-count">
          {t("openui.comparator.showing", {
            shown: filteredOptions.length,
            total: safeOptions.length,
          })}
        </span>
      </div>

      <div className="handy-oui-toolbar">
        <SegmentedControl<PricePreset>
          aria-label="Price filter"
          value={pricePreset}
          onValueChange={handlePresetChange}
          className="handy-oui-segmented"
        >
          <SegmentedControlItem value="all" className="handy-oui-seg-item">
            {t("openui.comparator.all")}
          </SegmentedControlItem>
          <SegmentedControlItem value="under50" className="handy-oui-seg-item">
            {t("openui.comparator.under50")}
          </SegmentedControlItem>
          <SegmentedControlItem value="under100" className="handy-oui-seg-item">
            {t("openui.comparator.under100")}
          </SegmentedControlItem>
        </SegmentedControl>

        <div className="handy-oui-budget-wrap">
          <span className="handy-oui-budget-prefix" aria-hidden="true">
            {currency}
          </span>
          <Input
            aria-label="Max budget"
            inputMode="numeric"
            autoComplete="off"
            spellCheck={false}
            data-1p-ignore="true"
            value={maxBudgetInput}
            onValueChange={handleBudgetInputChange}
            placeholder={t("openui.comparator.maxPlaceholder")}
            className="handy-oui-input-sm"
            data-testid="comparator-budget-input"
          />
        </div>
      </div>

      {filteredOptions.length === 0 ? (
        <div className="handy-oui-empty-box">
          {t("openui.comparator.noMatches")}
        </div>
      ) : (
        <div className="handy-oui-option-grid">
          {filteredOptions.map((opt, optIdx) => {
            const optId = opt.id || `opt-${optIdx}`;
            const isSelected = optId === selectedId;
            const highlights = Array.isArray(opt.highlights)
              ? opt.highlights
              : [];
            return (
              <div
                key={optId}
                className={`handy-oui-option-card ${isSelected ? "is-selected" : ""}`}
                data-testid={`option-card-${optId}`}
              >
                <div className="handy-oui-option-top">
                  <span className="handy-oui-option-name">
                    {opt.name || ""}
                  </span>
                  {(opt.badge || opt.recommended) && (
                    <span className="handy-oui-option-badge">
                      <span>{opt.badge || t("openui.comparator.topPick")}</span>
                    </span>
                  )}
                </div>
                <div className="handy-oui-option-price">
                  <strong>{`${currency}${opt.priceMonthly ?? 0}`}</strong>
                  <span>{t("openui.comparator.perMonth")}</span>
                </div>
                <ul className="handy-oui-option-highlights">
                  {highlights.map((h, i) => (
                    <li key={i}>
                      <Check size={12} />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
                {opt.tradeoff && (
                  <p className="handy-oui-option-tradeoff">{opt.tradeoff}</p>
                )}
                <Button
                  aria-label={`${t("openui.comparator.select")} ${opt.name}`}
                  onClick={() => setSelectedId(opt.id)}
                  className={`handy-oui-btn ${isSelected ? "handy-oui-btn-primary" : "handy-oui-btn-ghost"}`}
                >
                  <span>
                    {isSelected
                      ? t("openui.comparator.selected")
                      : t("openui.comparator.select")}
                  </span>
                </Button>
              </div>
            );
          })}
        </div>
      )}

      <div className="handy-oui-card-footer">
        <span className="handy-oui-hint">
          {pasteStatus ?? t("openui.comparator.voiceHint")}
        </span>
        <Button
          aria-label={t("openui.actions.pasteIntoActiveApp")}
          onClick={handlePasteSummary}
          className="handy-oui-btn handy-oui-btn-primary"
          data-testid="comparator-paste-btn"
        >
          {pasteStatus ? <ClipboardCheck size={14} /> : <Send size={14} />}
          <span>{t("openui.comparator.pasteDecision")}</span>
        </Button>
      </div>
    </section>
  );
};

export const OptionComparator = defineComponent({
  name: "OptionComparator",
  description:
    "Interactive side-by-side comparison matrix with voice-steerable price filter, max budget input, option selection, and paste summary.",
  props: OptionComparatorPropsSchema,
  component: OptionComparatorView,
});
