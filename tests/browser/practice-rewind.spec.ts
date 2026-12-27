import { test, expect, type Page } from "@playwright/test";
import { CARD_MAP, type CardId } from "../../src/game/cards";
import { deployPracticeTroop } from "./practice-play";

test.use({
  storageState: { cookies: [], origins: [] },
  serviceWorkers: "block",
});
const key = "browser-royale.profile.v1";
const state = (page: Page) =>
  page.evaluate(() => (window as any).__arena.state);
const profile = (page: Page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), key);
const board = (s: any) => ({
  units: s.units,
  time: s.time,
  hand: s.hand,
  elixir: s.elixir,
  actions: s.actions,
  seed: s.seed,
});
async function active(page: Page) {
  await page.waitForFunction(
    () => {
      const s = (window as any).__arena?.state;
      return (
        s?.screen === "battle" && !s.paused && !s.intro.blocking && s.time > 0
      );
    },
    null,
    { timeout: 30000 },
  );
}
async function deploy(page: Page) {
  const current = await state(page);
  const slot = current.hand.findIndex(
    (id: CardId) =>
      CARD_MAP[id].kind === "troop" && CARD_MAP[id].cost <= current.elixir,
  );
  expect(slot).toBeGreaterThanOrEqual(0);
  await page.locator('#hand [data-slot="' + slot + '"]').click();
  const point = await page.evaluate(() =>
    (window as any).__arena.project(4, 22),
  );
  await page.mouse.click(point.x, point.y);
  await expect
    .poll(async () => (await state(page)).lastPlayed)
    .toBe(current.hand[slot]);
  return current.hand[slot];
}
test.beforeEach(async ({ page }, info) => {
  if (info.project.name !== "desktop")
    await page.setViewportSize({ width: 320, height: 740 });
  await page.addInitScript((key) => {
    Math.random = () => 0;
    localStorage.setItem(
      key,
      JSON.stringify({
        version: 1,
        seenTutorial: true,
        sound: false,
        music: false,
        trophies: 115,
        gold: 765,
        battles: 2,
        history: [],
      }),
    );
  }, key);
  await page.goto("/");
});
test("practice checkpoint restores the board, allows an undo and retains only the new line in the log", async ({
  page,
}, info) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.locator(".mode-select").click();
  await page.locator("#choose-practice-opponent").click();
  await page.locator("#practice-pace").selectOption("training");
  await page.locator("#start-practice").click();
  await active(page);
  await page.locator("#pause-button").click();
  const start = await state(page);
  const mark = page.locator("#practice-mark");
  const undo = page.locator("#practice-undo");
  const retry = page.locator("#practice-retry");
  await expect(undo).toBeDisabled();
  await mark.click();
  await expect(retry).toBeDisabled();
  await page.locator("#practice-speed").selectOption("0.5");
  await page.locator("#resume-button").click();
  const card = await deploy(page);
  // Exercise a live, moving unit and its effects before undoing the play.
  await page.waitForFunction(
    (card) =>
      (window as any).__arena.state.units.some(
        (unit: { team: string; card: string; y: number }) =>
          unit.team === "blue" && unit.card === card && unit.y < 21.5,
      ),
    card,
    { timeout: 20000 },
  );
  await page.screenshot({ path: info.outputPath("practice-play.png") });
  await page.locator("#pause-button").click();
  await expect(undo).toBeEnabled();
  await expect(retry).toBeEnabled();
  await expect(page.locator("#practice-rewind-note")).toContainText(
    CARD_MAP[card as CardId].name,
  );
  const noOverflow = await page
    .locator(".modal")
    .evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
  expect(noOverflow).toBe(true);
  for (const button of [undo, mark, retry]) {
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await page.screenshot({
    path: info.outputPath("rewind-menu.png"),
    animations: "disabled",
  });
  await undo.click();
  await expect(page.locator("#resume-button")).toBeFocused();
  const rewound = await state(page);
  expect(rewound.hand).toEqual(start.hand);
  expect(rewound.lastPlayed).toBeNull();
  expect(rewound.paused).toBe(true);
  await expect(undo).toBeDisabled();
  await page.locator("#resume-button").click();
  await deploy(page);
  await page.locator("#pause-button").click();
  await retry.click();
  const restored = await state(page);
  expect(board(restored)).toEqual(board(start));
  expect(restored.speed).toBe(0.5);
  await expect(retry).toBeDisabled();
  await expect(undo).toBeDisabled();
  await page.waitForTimeout(400);
  expect(board(await state(page))).toEqual(board(start));
  expect((await profile(page)).history).toEqual([]);
  await page.locator("#resume-button").click();
  await active(page);
  await page.screenshot({ path: info.outputPath("restored-game.png") });
  await page.locator("#pause-button").click();
  await page.locator("#surrender-button").click();
  await expect.poll(async () => (await profile(page)).history.length).toBe(1);
  const saved = await profile(page);
  expect(saved).toMatchObject({ gold: 765, trophies: 115, battles: 3 });
  expect(saved.history[0].practice).toBe(true);
  expect(
    saved.history[0].replay.actions.filter((a: any) => a.team === "blue"),
  ).toHaveLength(0);
  expect(errors).toEqual([]);
});
test("recent practice plays support direct rewind, keyboard undo and touch", async ({
  page,
}, info) => {
  test.setTimeout(150000);
  await page.locator(".mode-select").click();
  await page.locator("#choose-practice-opponent").click();
  await page.locator("#practice-pace").selectOption("seven");
  await page.locator("#start-practice").click();
  await active(page);
  const original = await state(page);
  await deployPracticeTroop(page);
  const first = (await state(page)).lastPlayed;
  for (let i = 0; i < 4; i++) await deployPracticeTroop(page);
  await page.locator("#pause-button").click();
  const choices = page.locator(".rewind-history button");
  await expect(choices).toHaveCount(5);
  await expect(choices.first()).toHaveAccessibleName(/Undo 5 plays/);
  await expect(choices.last()).toHaveAccessibleName(/Undo 1 play$/);
  for (const size of [
    page.viewportSize()!,
    { width: 320, height: 568 },
    { width: 520, height: 640 },
    { width: 568, height: 320 },
  ]) {
    await page.setViewportSize(size);
    await choices.last().scrollIntoViewIfNeeded();
    await expect(choices.first()).toBeInViewport({ ratio: 1 });
    await expect(choices.last()).toBeInViewport({ ratio: 1 });
    expect(
      await choices.evaluateAll((buttons) =>
        buttons.every((button) => {
          const rect = button.getBoundingClientRect();
          const panel = button.closest("fieldset")!.getBoundingClientRect();
          return (
            rect.width >= 44 &&
            rect.left >= panel.left &&
            rect.right <= panel.right
          );
        }),
      ),
    ).toBe(true);
    expect(
      await page
        .locator(".pause-scroll")
        .evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
    if (size.width !== 568)
      await page.screenshot({
        path: info.outputPath(`practice-plays-${size.width}.png`),
      });
  }
  await page.locator("#practice-mark").click();
  if (info.project.use.hasTouch) await choices.nth(1).tap();
  else await choices.nth(1).click();
  await expect(page.locator("#practice-rewind-note")).toContainText(
    "checkpoint was cleared",
  );
  await expect(choices).toHaveCount(0);
  await expect(page.locator("#resume-button")).toBeFocused();
  expect(await state(page)).toMatchObject({ lastPlayed: first, paused: true });
  await page.keyboard.press("Control+Shift+z");
  expect((await state(page)).lastPlayed).toBe(first);
  await page.keyboard.press("Control+z");
  await expect(page.locator("#practice-undo")).toBeDisabled();
  expect(await state(page)).toMatchObject({
    lastPlayed: null,
    hand: original.hand,
    paused: true,
  });
  await page.locator("#resume-button").click();
  await deployPracticeTroop(page);
  const retryFirst = (await state(page)).lastPlayed;
  await deployPracticeTroop(page);
  await page.keyboard.down("Control");
  await page.keyboard.down("z");
  await page.keyboard.down("z");
  await page.keyboard.up("z");
  await page.keyboard.up("Control");
  expect(await state(page)).toMatchObject({
    lastPlayed: retryFirst,
    paused: true,
  });
  await page.keyboard.press("Meta+z");
  expect(await state(page)).toMatchObject({
    lastPlayed: null,
    hand: original.hand,
    paused: true,
  });
  expect((await profile(page)).history).toEqual([]);
});

for (const variant of ["ranked", "daily"])
  test(variant + " battles do not expose rewind", async ({ page }) => {
    if (variant === "daily") {
      await page.locator(".mode-select").click();
      await page.locator("#choose-daily-practice").click();
      await page.locator("#start-daily-practice").click();
    } else await page.locator("#battle-button").click();
    await active(page);
    await page.keyboard.press("Control+z");
    expect((await state(page)).paused).toBe(false);
    await page.locator("#pause-button").click();
    await expect(page.locator("#resume-button")).toBeVisible();
    await expect(page.locator(".practice-rewind")).toHaveCount(0);
  });
