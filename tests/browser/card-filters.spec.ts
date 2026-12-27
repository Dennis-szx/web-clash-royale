import { test, expect } from "@playwright/test";
import { CARDS } from "../../src/game/cards";

test.use({ serviceWorkers: "block", viewport: { width: 320, height: 568 } });
const key = "browser-royale.profile.v1";
test.beforeEach(async ({ page }) => {
  await page.addInitScript(key => {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, JSON.stringify({
      version: 1, seenTutorial: true, sound: false, music: false, gold: 500,
      inventory: { bank: 0, gems: 100, prestige: 0, claimed: [], tower: {}, wins: {},
        copies: { knight: 1, archers: 1 }, levels: {}, wild: { Common: 1 }, shards: {} },
    }));
  }, key);
  await page.goto("/");
  await page.locator('[data-nav="cards"]').click();
});

test("combine filter choices, rotate, cancel and clear while retaining the same card art", async ({page}) => {
  const filter = page.locator("#card-filter");
  const bush = page.locator('[data-collection="suspicious-bush"]');
  const card = await bush.elementHandle();
  await page.locator("#find-card").click();
  await filter.click();
  await page.getByRole("button", {name:"Goblin", exact:true}).click();
  const apply = page.locator("#filter-apply");
  await expect(apply).toHaveText("Show 14 cards");
  for (const size of [{width:568,height:320}, {width:320,height:568}]) {
    await page.setViewportSize(size);
    for (const control of [apply, page.locator("#filter-reset"), page.locator("#filter-cancel")]) {
      await expect(control).toBeInViewport({ratio:1});
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await expect(page.locator('[data-choice="goblin"]')).toHaveAttribute("aria-pressed", "true");
  }
  await apply.click();
  await expect(page.locator("[data-collection]")).toHaveCount(14);
  await expect(page.locator("#active-card-filters")).toHaveText("Goblin");
  expect(await card!.evaluate(el => el.isConnected)).toBe(true);
  await filter.click();
  await page.locator('[data-choice="Champion"]').click();
  await expect(apply).toHaveText("Show 1 card");
  await page.keyboard.press("Escape");
  await expect(filter).toBeFocused();
  await expect(page.locator("[data-collection]")).toHaveCount(14);
  await filter.click();
  await page.locator('[data-choice="Champion"]').click();
  await apply.click();
  await expect(page.locator("[data-collection]")).toHaveAttribute("data-collection","goblinstein");
  await page.locator("#clear-collection-filters").click();
  await expect(page.locator("[data-collection]")).toHaveCount(CARDS.length);
  expect(await card!.evaluate(el => el.isConnected)).toBe(true);
  for (const [order, label] of [["arena","Arena 1"],["level","Owned Lv."],["evolution","Evolution"],["hero","Hero"]]) {
    await page.locator("#collection-order").selectOption(order);
    await expect(page.locator(".sort-label").first()).toContainText(label === "Hero" ? /Hero|Champion/ : label);
    expect(await card!.evaluate(el => el.isConnected)).toBe(true);
  }
  await page.locator("#collection-order").selectOption("name");
  await expect(page.locator(".sort-label")).toHaveCount(0);
});

test("spending the last Wild Card refreshes all upgrade matches on return", async ({page}) => {
  await page.locator("#card-filter").click();
  await page.locator('[data-choice="upgrade"]').click();
  await page.locator("#filter-apply").click();
  await expect(page.locator("[data-collection]")).toHaveCount(2);
  await page.locator('[data-collection="knight"]').click();
  await page.locator("#card-upgrade").click();
  await page.locator("#confirm-upgrade").click();
  await page.locator("#card-back").click();
  await expect(page.locator("[data-collection]")).toHaveCount(0);
  await expect(page.locator("#clear-collection-filters")).toBeFocused();
  await page.locator("#clear-collection-filters").click();
  await expect(page.locator("#copies-archers")).toHaveAttribute("data-ready","false");
  await page.locator("#collection-order").selectOption("level");
  await expect(page.locator('[data-collection="knight"] ~ .sort-label')).toHaveText("Owned Lv. 2");
});

test("deck edits retain collection artwork, input and scroll while updating hidden membership badges", async ({page}) => {
  // Compact portrait uses a single scrolling dialog. Wider layouts scroll
  // the collection separately, so exercise both layouts in the same edit.
  await page.setViewportSize({width:844,height:390});
  const grid = page.locator("#collection-grid");
  await expect(grid.locator(".native-card-ready")).toHaveCount(CARDS.length, {timeout:30000});
  const original = await grid.evaluateHandle(el => ({
    grid: el,
    search: document.querySelector("#card-search"),
    art: [...el.querySelectorAll(".native-card-art svg")],
  }));
  const scroll = await grid.evaluate(el => {
    el.scrollTop = 96;
    return el.scrollTop;
  });
  expect(scroll).toBeGreaterThan(0);
  const retained = async () => {
    expect(await original.evaluate(({grid,search,art}) =>
      grid.isConnected && search?.isConnected && art.length > 0 && art.every(svg => svg.isConnected),
    )).toBe(true);
    expect(await grid.evaluate(el => el.scrollTop)).toBe(scroll);
    const decks = await page.evaluate(() => {
      const ids = (query:string) => [...document.querySelectorAll<HTMLElement>(query)].map(el => el.dataset.nativeCard).sort();
      return [ids("[data-edit-slot]"), ids("[data-collection].in-deck")];
    });
    expect(decks[0]).toEqual(decks[1]);
  };
  await page.locator('[data-builder-deck="1"]').click();
  await retained();
  await page.locator('[data-edit-slot="0"]').press("Alt+ArrowRight");
  await retained();
  await page.locator("#deck-undo").click();
  await retained();
  await page.locator("#deck-redo").click();
  await retained();
  await page.setViewportSize({width:320,height:568});
  await page.locator("#card-search").fill("knight");
  await page.locator('[data-builder-deck="0"]').click();
  await page.locator('[data-edit-slot="0"]').click();
  await page.locator("#card-search").fill("freeze");
  await page.locator('[data-collection="freeze"]').click();
  await expect(page.locator('[data-edit-slot="0"]')).toBeFocused();
  await page.locator("#clear-collection-filters").click();
  await expect(page.locator('[data-collection="freeze"] ~ .collection-card-label b')).toHaveText("IN DECK");
  await expect(page.locator('[data-collection="knight"] ~ .collection-card-label b')).toHaveCount(0);
});

test("tower spending updates upgrade results without losing the builder", async ({page}) => {
  await page.evaluate(key => {
    const profile = JSON.parse(localStorage.getItem(key)!);
    profile.gold = 5;
    profile.inventory.tower = { Princess: 2 };
    localStorage.setItem(key, JSON.stringify(profile));
  }, key);
  await page.reload();
  await page.locator('[data-nav="cards"]').click();
  await page.locator("#card-filter").click();
  await page.locator('[data-choice="upgrade"]').click();
  await page.locator("#filter-apply").click();
  await expect(page.locator("[data-collection]")).toHaveCount(2);
  const tower = page.locator("#builder-tower");
  await tower.click();
  const purchase = page.locator('[data-tower-upgrade="princess"]');
  await purchase.click();
  await purchase.click();
  await page.locator("#tower-back").click();
  await expect(tower).toBeFocused();
  await expect(page.locator("[data-collection]")).toHaveCount(0);
  await page.locator("#clear-collection-filters").click();
  await expect(page.locator("#copies-knight")).toHaveAttribute("data-ready", "false");
});

test("a search jumps to matches and the keyboard follows the filtered grid after rotation", async ({page}) => {
  const search = page.locator("#card-search");
  const cards = page.locator("[data-collection]");
  const cost = page.locator("#collection-cost");
  await cost.selectOption("1");
  await expect(page.locator('[data-collection="mirror"]')).toHaveCount(0);
  await cost.selectOption("variable");
  await expect(cards).toHaveCount(2);
  await expect(page.locator('[data-collection="mirror"]')).toHaveAttribute("data-card-cost", "?");
  await expect(page.locator('[data-collection="spirit-empress"]')).toHaveAccessibleName(/3 or 6 elixir/);
  await search.fill("fire");
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expect(search).toHaveValue("fire");
  await expect(cost).toHaveValue("variable");
  await expect(page.locator("#clear-collection-filters")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(search).toBeFocused();
  await search.fill("goblin");
  await search.press("ArrowDown");
  await expect(cards.first()).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  await expect(cards.nth(5)).toBeFocused();
  await page.setViewportSize({width: 1024, height: 768});
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowDown");
  await expect(cards.nth(12)).toBeFocused();
  await expect(cards.nth(12)).toBeInViewport();
  await page.keyboard.press("Home");
  await expect(cards.first()).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("goblin");
});

test("cancel replacement in the collection keeps the search, scroll, artwork and saved deck", async ({page}, info) => {
  const saved = () => page.evaluate(key => localStorage.getItem(key), key);
  const before = await saved();
  const slot = page.locator('[data-edit-slot="0"]');
  const cancel = page.getByRole("button", {name: "Cancel replacement"});
  await slot.click();
  await page.locator("#find-card").click();
  const search = page.locator("#card-search");
  await search.fill("goblin");
  await search.press("Enter");
  await expect(page.locator("[data-collection]:not(.in-deck)").first()).toBeFocused();
  await page.keyboard.press("End");
  const last = page.locator("[data-collection]").last();
  await expect(last).toBeFocused();
  const card = await last.elementHandle();
  const top = (await last.boundingBox())!.y;
  await expect(cancel).toBeInViewport({ratio: 1});
  await page.screenshot({path: info.outputPath("cancel-replacement.png")});
  // Tap the pinned control directly. Locator clicks pre-scroll its parent.
  const {x, y, width, height} = (await cancel.boundingBox())!;
  expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
  if (info.project.use.hasTouch) await page.touchscreen.tap(x + width / 2, y + height / 2);
  else await page.mouse.click(x + width / 2, y + height / 2);
  await expect(cancel).toBeHidden();
  await expect(slot).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#find-card")).toBeFocused();
  await expect(search).toHaveValue("goblin");
  await expect(page.locator("#collection-grid")).toHaveAttribute("data-collection-mode", "inspect");
  expect(await card!.evaluate(el => el.isConnected)).toBe(true);
  expect((await last.boundingBox())!.y).toBeCloseTo(top, 0);
  await last.click();
  await expect(page.locator("#card-back")).toBeVisible();
  expect(await saved()).toBe(before);
});


test("variable prices stay consistent between filters, replacements and the deck curve", async ({page}, info) => {
  const cost = page.locator("#collection-cost");
  const empress = page.locator('[data-collection="spirit-empress"]');
  for (const value of ["3", "6", "variable"]) {
    await cost.selectOption(value);
    await expect(empress).toBeVisible();
  }
  await page.locator('[data-edit-slot="0"]').click();
  await empress.click();
  await expect(page.locator(".builder-top")).toContainText("3.5–3.9 average");
  await page.locator('[data-edit-slot="1"]').click();
  await page.locator('[data-collection="mirror"]').click();
  await expect(page.locator(".builder-top")).toContainText("3.5–4.4 average");
  await page.locator("#deck-elixir-curve summary").click();
  const curve = page.locator("#deck-elixir-curve");
  await expect(curve.locator('[data-deck-cost="variable"]')).toHaveAttribute("data-card-count", "2");
  await expect(curve).toContainText("Spirit Empress costs 3 or 6");
  await expect(curve).toContainText("Mirror costs one more");
  await expect(cost).toHaveValue("variable");
  await curve.scrollIntoViewIfNeeded();
  await page.screenshot({path: info.outputPath("variable-curve.png")});
});

test("applying filters in replacement mode reveals the first usable card above the footer", async ({page}) => {
  await page.setViewportSize({width: 640, height: 320});
  await page.locator('[data-edit-slot="0"]').click();
  await page.locator("#card-filter").click();
  await page.locator('[data-choice="Common"]').click();
  await page.locator("#filter-apply").press("Enter");
  const available = page.locator("[data-collection]:not(.in-deck)").first();
  await expect(available).toBeFocused();
  const visible = () => available.evaluate(card => {
    const row = card.parentElement!.getBoundingClientRect();
    const top = document.querySelector(".modal-heading")!.getBoundingClientRect().bottom;
    const bottom = document.querySelector(".builder-footer")!.getBoundingClientRect().top;
    return row.top >= top && row.bottom <= bottom;
  });
  await expect.poll(visible).toBe(true);
  await page.keyboard.press("End");
  await expect(page.locator("[data-collection]").last()).toBeFocused();
  await page.keyboard.press("Home");
  await expect(page.locator("[data-collection]").first()).toBeFocused();
});

test("clearing only the card name keeps filters, sort, selection and artwork", async ({page}) => {
  const slot = page.locator('[data-edit-slot="0"]');
  const search = page.locator("#card-search");
  const clear = page.getByRole("button", {name: "Clear card search"});
  const freeze = page.locator('[data-collection="freeze"]');
  const art = await freeze.elementHandle();
  await slot.click();
  await page.locator('[data-filter="spell"]').click();
  await page.locator("#collection-cost").selectOption("4");
  await page.locator("#collection-order").selectOption("name");
  await page.locator("#card-filter").click();
  await page.locator('[data-choice="Epic"]').click();
  await page.locator("#filter-apply").click();
  await search.fill("free");
  await expect(page.locator("[data-collection]")).toHaveCount(1);
  await clear.click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  await expect(clear).toBeHidden();
  await expect(page.locator("#active-card-filters")).toHaveText("Epic");
  await expect(page.locator('[data-filter="spell"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#collection-cost")).toHaveValue("4");
  await expect(page.locator("#collection-order")).toHaveValue("name");
  await expect(slot).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("[data-collection]")).toHaveCount(2);
  expect(await art!.evaluate(el => el.isConnected)).toBe(true);
});
