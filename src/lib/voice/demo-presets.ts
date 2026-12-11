export interface DemoPreset {
  id: "checklist" | "reply" | "compare" | "focus";
  label: string;
  transcript: string;
  followUps: string[];
  openuiLang: string;
}

export const DEMO_PRESETS: DemoPreset[] = [
  {
    id: "checklist",
    label: "Prioritized Checklist",
    transcript:
      "Turn my launch notes into a prioritized checklist for today's demo",
    followUps: [
      "Check off item 2",
      "Show only high priority",
      "Sort by priority",
      "Paste checklist into active app",
    ],
    openuiLang: `root = Col([checklist])
checklist = VoiceChecklist("Burn The Chat Launch Checklist", "Generated from voice · click or keep speaking to steer", [{id: "c1", label: "Verify global hotkey opens floating OpenUI canvas", priority: "high", done: false, note: "Parakeet V3 local offline STT"}, {id: "c2", label: "Test hands-free voice steering on checklist items", priority: "high", done: false, note: "Powered by @ui-sdk/react createAgent()"}, {id: "c3", label: "Compare Nebius Token Factory and OpenUI Gateway latency", priority: "medium", done: false}, {id: "c4", label: "Capture 60-second native desktop demo video", priority: "low", done: false}], "all")`,
  },
  {
    id: "reply",
    label: "Email Reply Drafts",
    transcript:
      "Draft 3 email replies to Maya confirming Friday's design review with a tone switcher",
    followUps: [
      "Switch tone to concise",
      "Switch tone to direct",
      "Paste into active app",
    ],
    openuiLang: `root = Col([drafter])
drafter = ReplyDrafter("Reply to Maya Chen", "maya@studio.dev", "Re: Friday Design Review", "warm", "Friday at 2 PM works great. I'll bring the latest floating overlay prototype and test notes.", "Hi Maya — thanks for putting this together! Friday at 2 PM works really well for me. I'll bring the updated floating OpenUI prototype along with our voice-steering test notes so we can walk through it live.", "Confirmed for Friday 2 PM. I will bring the floating OpenUI prototype and test notes.")`,
  },
  {
    id: "compare",
    label: "Compare Pricing",
    transcript:
      "Compare 3 cloud hosting options and let me filter by monthly budget",
    followUps: [
      "Filter under $50",
      "Filter under $100",
      "Paste decision into active app",
    ],
    openuiLang: `root = Col([comparator])
comparator = OptionComparator("Compare Voice App Hosting Tiers", "Say “filter under $50” or adjust max budget live", "$", [{id: "starter", name: "Edge Starter", priceMonthly: 19, badge: "Best Value", highlights: ["Global edge CDN", "1M requests/mo", "Zero cold start"], tradeoff: "10s worker limit", recommended: true}, {id: "pro", name: "Builder Pro", priceMonthly: 45, highlights: ["Dedicated inference proxy", "10M requests/mo", "WebSocket + WebRTC relay"], tradeoff: "Single region failover"}, {id: "scale", name: "Team Scale", priceMonthly: 119, highlights: ["Multi-region active-active", "SOC2 audit logs", "99.95% SLA"], tradeoff: "Higher monthly base"}])`,
  },
  {
    id: "focus",
    label: "25m Focus Timer",
    transcript:
      "Set a 25-minute focus timer with milestones to finish the OpenUI overlay",
    followUps: [
      "Start timer",
      "Check off milestone 1",
      "Pause timer",
      "Paste plan into active app",
    ],
    openuiLang: `root = Col([planner])
planner = FocusPlanner("25-Minute Deep Work Sprint", 25, "Finish voice-to-UI overlay polish", [{id: "m1", label: "Review streaming OpenUI Lang parser & theme", atMinute: 8, done: false}, {id: "m2", label: "Run headless Playwright voice-steering verification", atMinute: 17, done: false}, {id: "m3", label: "Paste release notes into PR description", atMinute: 25, done: false}])`,
  },
];

export function synthesizeDemoOpenUiLang(transcript: string): string {
  const lower = transcript.toLowerCase();

  if (/\b(reply|email|message|respond|tone|draft)\b/.test(lower)) {
    return DEMO_PRESETS.find((p) => p.id === "reply")!.openuiLang;
  }
  if (/\b(compare|pricing|option|tier|plan|budget|vs|versus)\b/.test(lower)) {
    return DEMO_PRESETS.find((p) => p.id === "compare")!.openuiLang;
  }
  if (/\b(timer|focus|pomodoro|sprint|minute|milestone|countdown)\b/.test(lower)) {
    const minsMatch = lower.match(/(\d+)\s*(?:m|min|minute)/);
    if (minsMatch) {
      const mins = Math.max(1, Math.min(120, Number(minsMatch[1])));
      return DEMO_PRESETS.find((p) => p.id === "focus")!.openuiLang.replace(
        ", 25, ",
        `, ${mins}, `,
      );
    }
    return DEMO_PRESETS.find((p) => p.id === "focus")!.openuiLang;
  }
  if (/\b(checklist|todo|task|list|action item|priorit)\b/.test(lower)) {
    return DEMO_PRESETS.find((p) => p.id === "checklist")!.openuiLang;
  }

  const safeTitle = transcript.replace(/"/g, "'").trim().slice(0, 64);
  return `root = Col([checklist])
checklist = VoiceChecklist("${safeTitle || "Voice Action Plan"}", "Generated in Simulated Demo Mode · add a free Nebius or OpenUI Gateway key for live LLM synthesis", [{id: "a1", label: "Clarify top deliverable for: ${safeTitle || "request"}", priority: "high", done: false}, {id: "a2", label: "Review key constraints and edge cases", priority: "medium", done: false}, {id: "a3", label: "Paste finished output into active app", priority: "low", done: false}], "all")`;
}
