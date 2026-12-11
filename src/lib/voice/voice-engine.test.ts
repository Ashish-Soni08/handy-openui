import assert from "node:assert/strict";
import test from "node:test";
import type { AgentComponent } from "@ui-sdk/react/agent";
import { planVoiceFollowUp } from "./ui-agent.ts";
import {
  BUILTIN_STT_MODELS,
  DEFAULT_STT_CONFIG,
  getSttModelDescriptor,
} from "./stt-provider.ts";
import {
  DEMO_PRESETS,
  synthesizeDemoOpenUiLang,
} from "./demo-presets.ts";

test("STT registry defaults to offline Parakeet V3 and supports custom HF swap", () => {
  const defaultModel = getSttModelDescriptor(DEFAULT_STT_CONFIG);
  assert.equal(defaultModel.id, "handy-parakeet-v3");
  assert.equal(defaultModel.runtime, "offline-gguf");
  assert.ok(BUILTIN_STT_MODELS.some((m) => m.id === "huggingface-custom"));

  const customModel = getSttModelDescriptor({
    ...DEFAULT_STT_CONFIG,
    activeModelId: "huggingface-custom",
    customHfRepoId: "ashish-soni/custom-indic-whisper-gguf",
    customLocalModelId: "custom-indic-whisper.gguf",
  });
  assert.equal(customModel.hfRepoId, "ashish-soni/custom-indic-whisper-gguf");
  assert.equal(customModel.runtime, "offline-gguf");
});

test("Demo OpenUI Lang synthesizer maps spoken intents to voice components", () => {
  assert.equal(DEMO_PRESETS.length, 4);
  assert.match(
    synthesizeDemoOpenUiLang("turn this into a prioritized checklist"),
    /VoiceChecklist/,
  );
  assert.match(
    synthesizeDemoOpenUiLang("draft 3 email replies with a tone switcher"),
    /ReplyDrafter/,
  );
  assert.match(
    synthesizeDemoOpenUiLang("compare 3 pricing options"),
    /OptionComparator/,
  );
  assert.match(
    synthesizeDemoOpenUiLang("set a 15 minute focus timer with milestones"),
    /FocusPlanner\([^)]*15/,
  );
});

test("Voice-steering planner translates spoken follow-ups into ui-sdk AgentSteps", () => {
  const mockSnapshot: AgentComponent[] = [
    {
      ref: "c1",
      component: "checkbox",
      label: "Item 1: Verify hotkey",
      checked: false,
      actions: ["setChecked"],
    },
    {
      ref: "c2",
      component: "checkbox",
      label: "Item 2: Test voice steering",
      checked: false,
      actions: ["setChecked"],
    },
    {
      ref: "c3",
      component: "segmented-control",
      label: "Reply tone",
      value: "warm",
      actions: ["setValue"],
    },
    {
      ref: "c4",
      component: "input",
      label: "Max budget",
      value: "",
      actions: ["setValue", "clear"],
    },
    {
      ref: "c5",
      component: "button",
      label: "Paste into active app",
      actions: ["press"],
    },
    {
      ref: "c6",
      component: "button",
      label: "Start timer",
      actions: ["press"],
    },
  ];

  const checkPlan = planVoiceFollowUp("check off item 2", mockSnapshot);
  assert.equal(checkPlan.matched, true);
  assert.deepEqual(checkPlan.steps, [
    { ref: "c2", action: "setChecked", args: [true] },
  ]);

  const tonePlan = planVoiceFollowUp("switch tone to concise", mockSnapshot);
  assert.equal(tonePlan.matched, true);
  assert.deepEqual(tonePlan.steps, [
    { ref: "c3", action: "setValue", args: ["concise"] },
  ]);

  const pricePlan = planVoiceFollowUp("filter under $50", mockSnapshot);
  assert.equal(pricePlan.matched, true);
  assert.deepEqual(pricePlan.steps, [
    { ref: "c4", action: "setValue", args: ["50"] },
  ]);

  const pastePlan = planVoiceFollowUp("paste into active app", mockSnapshot);
  assert.equal(pastePlan.matched, true);
  assert.deepEqual(pastePlan.steps, [{ ref: "c5", action: "press" }]);

  const timerPlan = planVoiceFollowUp("start the timer", mockSnapshot);
  assert.equal(timerPlan.matched, true);
  assert.deepEqual(timerPlan.steps, [{ ref: "c6", action: "press" }]);
});
