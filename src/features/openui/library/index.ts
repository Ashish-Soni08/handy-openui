import {
  library as intelligentUiLibrary,
  promptOptions as intelligentPromptOptions,
  additionalRules as intelligentAdditionalRules,
  examples as intelligentExamples,
} from "@openuidev/intelligent-ui-library";
import type { PromptOptions } from "@openuidev/react-lang";
import { VoiceChecklist } from "./VoiceChecklist";
import { ReplyDrafter } from "./ReplyDrafter";
import { OptionComparator } from "./OptionComparator";
import { FocusPlanner } from "./FocusPlanner";

/**
 * Extended OpenUI component library for Handy's floating Voice Canvas.
 * Keeps every component and @function from @openuidev/intelligent-ui-library
 * and adds 4 voice-optimized interactive widgets wired to @ui-sdk/react.
 */
export const handyOpenUiLibrary = intelligentUiLibrary.extend({
  components: {
    add: [VoiceChecklist, ReplyDrafter, OptionComparator, FocusPlanner],
  },
});

const VOICE_OVERLAY_EXAMPLES: string[] = [
  `root = Col([checklist])
checklist = VoiceChecklist("Launch Checklist", "Prioritized for today's demo", [{id: "1", label: "Verify global hotkey in Tauri overlay", priority: "high", done: false, note: "Test hold-to-talk and toggle modes"}, {id: "2", label: "Stream Nebius open-weights OpenUI response", priority: "high", done: false}, {id: "3", label: "Record 60-second demo video", priority: "medium", done: false}], "all")`,
  `root = Col([drafter])
drafter = ReplyDrafter("Reply to Sarah", "sarah@acme.dev", "Re: Q4 Launch Timeline", "warm", "Sounds great — Friday at 2 PM works. I'll send the checklist beforehand.", "Hi Sarah, thanks for the update! Friday at 2 PM works really well on my side. I'll share the final launch checklist ahead of our call so we can dive right in.", "Friday 2 PM works. I will send the launch checklist before we meet.")`,
  `root = Col([comparator])
comparator = OptionComparator("Compare Cloud GPU Tiers", "Filtered live by monthly budget", "$", [{id: "starter", name: "Starter Edge", priceMonthly: 29, badge: "Best Value", highlights: ["1x L4 GPU", "Zero cold starts", "500k tokens/mo"], tradeoff: "Shared burst queue", recommended: true}, {id: "pro", name: "Builder Pro", priceMonthly: 49, highlights: ["1x A10G dedicated", "Sub-200ms TTFT", "2M tokens/mo"], tradeoff: "Single region"}, {id: "scale", name: "Scale Cluster", priceMonthly: 129, highlights: ["2x H100 reserved", "99.95% SLA", "Unlimited throughput"], tradeoff: "Higher fixed spend"}])`,
  `root = Col([planner])
planner = FocusPlanner("25-Minute Deep Work Sprint", 25, "Ship floating OpenUI voice canvas", [{id: "m1", label: "Wire global shortcut to overlay", atMinute: 8, done: false}, {id: "m2", label: "Test voice follow-up steering", atMinute: 18, done: false}, {id: "m3", label: "Paste summary into active app", atMinute: 25, done: false}])`,
];

export const handyOpenUiPromptOptions: PromptOptions = {
  ...intelligentPromptOptions,
  preamble:
    "You generate compact, immediately actionable OpenUI Lang screens for Handy's floating voice overlay. Output ONLY valid OpenUI Lang statements with `root = Col([...])` and no Markdown code fences.",
  examples: [...VOICE_OVERLAY_EXAMPLES, ...(intelligentExamples ?? [])],
  additionalRules: [
    "Prefer VoiceChecklist for tasks/action items/checklists, ReplyDrafter for emails/messages/replies, OptionComparator for pricing/product/decision comparisons, and FocusPlanner for timers/sprints/study blocks.",
    "Keep every screen compact and scannable so it looks crisp inside a floating desktop glass overlay (~680px wide).",
    ...(intelligentAdditionalRules ?? []),
  ],
};

let cachedSystemPrompt: string | null = null;

export function getHandyOpenUiSystemPrompt(): string {
  if (!cachedSystemPrompt) {
    cachedSystemPrompt = handyOpenUiLibrary.prompt(handyOpenUiPromptOptions);
  }
  return cachedSystemPrompt;
}

export { VoiceChecklist, ReplyDrafter, OptionComparator, FocusPlanner };
