import {
  createAgent,
  type AgentComponent,
  type AgentStep,
} from "@ui-sdk/react/agent";

/**
 * Singleton ui-sdk agent bridge.
 * Instantiated at module load so every @ui-sdk/react primitive rendered inside
 * the OpenUI Voice Canvas registers automatically for snapshot() and act().
 */
export const uiAgent = createAgent();

if (typeof window !== "undefined") {
  Object.assign(window, { __handyOpenUIAgent: uiAgent });
}

export interface VoiceSteeringPlan {
  matched: boolean;
  summary: string;
  steps: AgentStep[];
}

export interface VoiceSteeringExecution {
  ok: boolean;
  summary: string;
  stepsRun: AgentStep[];
  error?: string;
  snapshotAfter: AgentComponent[];
}

export function getUiSnapshot(): AgentComponent[] {
  return uiAgent.snapshot();
}

export async function executeUiSteps(
  steps: AgentStep[],
  summary = "Applied voice UI action",
): Promise<VoiceSteeringExecution> {
  if (steps.length === 0) {
    return {
      ok: false,
      summary: "No matching UI steps",
      stepsRun: [],
      error: "No steps provided",
      snapshotAfter: uiAgent.snapshot(),
    };
  }

  const result = await uiAgent.act({ steps });
  return {
    ok: result.ok,
    summary: result.ok
      ? summary
      : result.error?.message || "Voice action failed",
    stepsRun: steps,
    error: result.ok ? undefined : result.error?.message,
    snapshotAfter: uiAgent.snapshot(),
  };
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9$ ]+/g, " ").replace(/\s+/g, " ").trim();
}

function wordNumberToIndex(token: string): number | null {
  const map: Record<string, number> = {
    "1": 1,
    one: 1,
    first: 1,
    "2": 2,
    two: 2,
    second: 2,
    "3": 3,
    three: 3,
    third: 3,
    "4": 4,
    four: 4,
    fourth: 4,
    "5": 5,
    five: 5,
    fifth: 5,
    "6": 6,
    six: 6,
    sixth: 6,
  };
  return map[token.toLowerCase()] ?? null;
}

/**
 * Deterministic voice-to-ui-sdk steering planner.
 * Inspects the live `uiAgent.snapshot()` and translates spoken follow-up commands
 * ("check off item 2", "switch tone to concise", "filter under $50", "start timer",
 * "paste into active app", etc.) into exact `agent.act({ steps })` operations.
 */
export function planVoiceFollowUp(
  transcript: string,
  snapshot: AgentComponent[] = uiAgent.snapshot(),
): VoiceSteeringPlan {
  const raw = transcript.trim();
  const text = normalize(raw);

  const checkboxes = snapshot.filter((c) => c.component === "checkbox" && !c.offPage);
  const segmented = snapshot.filter(
    (c) => c.component === "segmented-control" && !c.offPage,
  );
  const buttons = snapshot.filter((c) => c.component === "button" && !c.offPage);
  const textareas = snapshot.filter((c) => c.component === "textarea" && !c.offPage);
  const inputs = snapshot.filter((c) => c.component === "input" && !c.offPage);

  // 1. Paste / copy back to active app
  if (
    /\b(paste|send back|insert into|copy)\b/.test(text) &&
    /\b(active app|app|draft|reply|checklist|summary|plan|result|clipboard|it|this)\b/.test(
      text,
    )
  ) {
    const pasteBtn =
      buttons.find((b) => /\bpaste\b/i.test(b.label ?? "")) ??
      buttons.find((b) => /\bcopy\b/i.test(b.label ?? ""));
    if (pasteBtn) {
      return {
        matched: true,
        summary: `Pressed "${pasteBtn.label}"`,
        steps: [{ ref: pasteBtn.ref, action: "press" }],
      };
    }
  }

  // 2. Check / uncheck / toggle checklist or milestone item by number or label
  const checkMatch = text.match(
    /\b(uncheck|check off|check|complete|finish|mark|toggle)\b(?:\s+(?:off|item|task|milestone|number|#))*\s*([a-z0-9]+)/,
  );
  if (checkMatch && checkboxes.length > 0) {
    const verb = checkMatch[1];
    const targetToken = checkMatch[2];
    const targetChecked = verb === "uncheck" ? false : true;
    const idx = wordNumberToIndex(targetToken);

    let targetBox: AgentComponent | undefined;
    if (idx !== null && idx >= 1 && idx <= checkboxes.length) {
      targetBox = checkboxes[idx - 1];
    } else {
      targetBox = checkboxes.find((c) =>
        normalize(c.label ?? "").includes(targetToken),
      );
    }

    if (targetBox) {
      const nextChecked =
        verb === "toggle" ? !Boolean(targetBox.checked) : targetChecked;
      return {
        matched: true,
        summary: `${nextChecked ? "Checked" : "Unchecked"} "${targetBox.label ?? targetBox.ref}"`,
        steps: [
          {
            ref: targetBox.ref,
            action: "setChecked",
            args: [nextChecked],
          },
        ],
      };
    }
  }

  // 3. Switch tone in ReplyDrafter ("switch tone to concise / warm / direct")
  const toneMatch = text.match(/\b(concise|warm|direct)\b/);
  if (toneMatch) {
    const toneControl = segmented.find((c) =>
      /\btone\b/i.test(c.label ?? ""),
    );
    if (toneControl) {
      const tone = toneMatch[1];
      return {
        matched: true,
        summary: `Switched reply tone to ${tone}`,
        steps: [{ ref: toneControl.ref, action: "setValue", args: [tone] }],
      };
    }
  }

  // 4. Filter by price / budget ("filter under $50", "under 100", "show all options")
  const priceMatch = text.match(/\b(?:under|below|max|less than)\s*\$?(\d+)\b/);
  if (priceMatch) {
    const amount = Number(priceMatch[1]);
    const priceControl = segmented.find((c) =>
      /\bprice\b|\bbudget\b/i.test(c.label ?? ""),
    );
    const budgetInput = inputs.find((c) =>
      /\bbudget\b|\bmax price\b/i.test(c.label ?? ""),
    );

    if (budgetInput) {
      return {
        matched: true,
        summary: `Filtered options under $${amount}`,
        steps: [
          { ref: budgetInput.ref, action: "setValue", args: [String(amount)] },
        ],
      };
    }
    if (priceControl) {
      const preset = amount <= 50 ? "under50" : amount <= 100 ? "under100" : "all";
      return {
        matched: true,
        summary: `Set price filter to ${preset === "under50" ? "Under $50" : preset === "under100" ? "Under $100" : "All"}`,
        steps: [{ ref: priceControl.ref, action: "setValue", args: [preset] }],
      };
    }
  }

  // 5. Checklist filter ("show high priority", "show open items", "show done", "show all")
  const filterMatch = text.match(
    /\b(?:filter|show|only)\b.*\b(high|open|done|completed|all)\b/,
  );
  if (filterMatch) {
    const bucket =
      filterMatch[1] === "completed" ? "done" : filterMatch[1];
    const filterControl = segmented.find((c) =>
      /\bfilter\b/i.test(c.label ?? ""),
    );
    if (filterControl) {
      return {
        matched: true,
        summary: `Filtered view to "${bucket}"`,
        steps: [{ ref: filterControl.ref, action: "setValue", args: [bucket] }],
      };
    }
  }

  // 6. Timer controls ("start timer", "pause timer", "reset timer")
  const timerMatch = text.match(/\b(start|resume|pause|stop|reset)\b.*\b(timer|focus|countdown)\b/);
  if (timerMatch) {
    const verb = timerMatch[1];
    const want =
      verb === "start" || verb === "resume"
        ? "start"
        : verb === "reset"
          ? "reset"
          : "pause";
    const timerBtn = buttons.find((b) =>
      normalize(b.label ?? "").includes(want),
    );
    if (timerBtn) {
      return {
        matched: true,
        summary: `Pressed "${timerBtn.label}"`,
        steps: [{ ref: timerBtn.ref, action: "press" }],
      };
    }
  }

  // 7. Sort by priority
  if (/\bsort\b.*\bpriority\b/.test(text)) {
    const sortBtn = buttons.find((b) =>
      /\bsort\b/i.test(b.label ?? ""),
    );
    if (sortBtn) {
      return {
        matched: true,
        summary: `Pressed "${sortBtn.label}"`,
        steps: [{ ref: sortBtn.ref, action: "press" }],
      };
    }
  }

  // 8. Append/update draft text ("append ... to draft")
  const appendMatch = raw.match(/^(?:append|add)\s+["']?(.+?)["']?\s+to\s+(?:the\s+)?draft$/i);
  if (appendMatch && textareas.length > 0) {
    const draftArea = textareas[0];
    const existing = typeof draftArea.value === "string" ? draftArea.value : "";
    const nextValue = existing
      ? `${existing.trimEnd()}\n\n${appendMatch[1].trim()}`
      : appendMatch[1].trim();
    return {
      matched: true,
      summary: "Updated draft message",
      steps: [{ ref: draftArea.ref, action: "setValue", args: [nextValue] }],
    };
  }

  return {
    matched: false,
    summary: "",
    steps: [],
  };
}
