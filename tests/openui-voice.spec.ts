import { test, expect } from "@playwright/test";

test.describe("Handy OpenUI Voice Overlay", () => {
  test("renders voice-driven checklist, steers via @ui-sdk/react agent, and pastes back with zero console errors", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("pageerror", (err) => errors.push(err.message));

    await page.goto("/");
    await expect(page.getByTestId("openui-voice-canvas")).toBeVisible();
    await expect(page.getByTestId("active-stt-badge")).toContainText(
      "Parakeet V3",
    );

    // Spawn checklist via simulated voice command
    await page.getByTestId("preset-btn-checklist").click();
    await expect(page.getByTestId("voice-checklist")).toBeVisible();
    await expect(page.getByTestId("checklist-progress")).toContainText(
      "0 / 4 done",
    );

    // Voice-steer follow-up: check off item 2 through @ui-sdk/react createAgent()
    await page.getByTestId("voice-command-input").fill("Check off item 2");
    await page.getByTestId("voice-submit-btn").click();
    await expect(page.getByTestId("openui-steering-banner")).toContainText(
      "Checked",
    );
    await expect(page.getByTestId("checklist-item-c2")).toHaveAttribute(
      "data-checked",
      "true",
    );
    await expect(page.getByTestId("checklist-progress")).toContainText(
      "1 / 4 done",
    );

    // Voice-steer follow-up: filter to high priority only
    await page
      .getByTestId("voice-command-input")
      .fill("Show only high priority");
    await page.getByTestId("voice-submit-btn").click();
    await expect(page.getByTestId("checklist-item-c1")).toBeVisible();
    await expect(page.getByTestId("checklist-item-c3")).toHaveCount(0);

    // Open ui-sdk Agent Inspector, verify snapshot, and dismiss with Escape
    await page.getByTestId("toggle-inspector-btn").click();
    await expect(page.getByTestId("agent-snapshot-json")).toContainText(
      '"component": "checkbox"',
    );
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("agent-snapshot-json")).toHaveCount(0);

    // Voice-steer paste back into active app — HUD stays a single compact bar
    await page
      .getByTestId("voice-command-input")
      .fill("Paste checklist into active app");
    await page.getByTestId("voice-submit-btn").click();
    await expect(page.getByTestId("openui-hud-bar")).toHaveCount(1);
    await expect(page.getByTestId("openui-paste-banner")).toBeVisible();

    expect(errors).toEqual([]);
  });

  test("renders ReplyDrafter, switches tone by voice, and pastes draft", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("pageerror", (err) => errors.push(err.message));

    await page.goto("/");
    await page.getByTestId("preset-btn-reply").click();
    await expect(page.getByTestId("reply-drafter")).toBeVisible();
    await expect(page.getByTestId("reply-active-tone")).toContainText("Warm");

    // Voice follow-up: switch tone to concise
    await page
      .getByTestId("voice-command-input")
      .fill("Switch tone to concise");
    await page.getByTestId("voice-submit-btn").click();
    await expect(page.getByTestId("reply-active-tone")).toContainText(
      "Concise",
    );
    await expect(page.getByTestId("reply-textarea")).toHaveValue(
      /Friday at 2 PM works great/,
    );

    // Paste into active app via voice command
    await page.getByTestId("voice-command-input").fill("Paste into active app");
    await page.getByTestId("voice-submit-btn").click();
    await expect(page.getByTestId("openui-paste-banner")).toBeVisible();

    expect(errors).toEqual([]);
  });

  test("renders OptionComparator, filters under $50 by voice, and supports FocusPlanner timer + overlay route", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("pageerror", (err) => errors.push(err.message));

    await page.goto("/src/openui-overlay/index.html");
    await expect(page.getByTestId("openui-voice-canvas")).toBeVisible();

    // OptionComparator + voice budget filter
    await page.getByTestId("preset-btn-compare").click();
    await expect(page.getByTestId("option-comparator")).toBeVisible();
    await expect(page.getByTestId("comparator-count")).toContainText(
      "3 / 3 shown",
    );

    await page.getByTestId("voice-command-input").fill("Filter under $50");
    await page.getByTestId("voice-submit-btn").click();
    await expect(page.getByTestId("comparator-count")).toContainText(
      "2 / 3 shown",
    );
    await expect(page.getByTestId("option-card-scale")).toHaveCount(0);

    // FocusPlanner + voice timer control
    await page.getByTestId("preset-btn-focus").click();
    await expect(page.getByTestId("focus-planner")).toBeVisible();
    await expect(page.getByTestId("focus-timer-state")).toContainText("Paused");

    await page.getByTestId("voice-command-input").fill("Start timer");
    await page.getByTestId("voice-submit-btn").click();
    await expect(page.getByTestId("focus-timer-state")).toContainText(
      "Running",
    );

    // Pluggable STT Settings: swap to Custom Hugging Face STT
    await page.getByTestId("toggle-settings-btn").click();
    await expect(page.getByTestId("openui-settings-panel")).toBeVisible();
    await page
      .getByTestId("stt-model-select")
      .selectOption("huggingface-custom");
    await expect(page.locator("#oui-hf-repo")).toBeVisible();

    expect(errors).toEqual([]);
  });
});
