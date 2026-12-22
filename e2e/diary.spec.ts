import { test, expect, type Page } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// データは fetch-data の workflow が毎日更新するので、期待する値はその時点の content/ から作る
const CONTENT = join(import.meta.dirname, "..", "content");
interface Char {
  name: string;
  league: string;
  level: number;
  experience: number;
  class: string;
  ascendancy?: string;
}
const characters: Char[] = readdirSync(join(CONTENT, "characters"))
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(readFileSync(join(CONTENT, "characters", f), "utf8")) as Char);
const diaryDates = readdirSync(join(CONTENT, "diary"), { recursive: true })
  .map(String)
  .filter((f) => f.endsWith(".md"))
  .map((f) => {
    const raw = readFileSync(join(CONTENT, "diary", f), "utf8");
    return {
      date: raw.match(/^date:\s*(\S+)/m)![1]!,
      title: raw.match(/^title:\s*"(.*)"/m)![1]!,
    };
  })
  .sort((a, b) => b.date.localeCompare(a.date));

const tab = (page: Page, name: string) => page.locator("header nav button", { hasText: name });
const charCards = (page: Page) => page.locator("main button:has(h3)");

async function open(page: Page, hash = "") {
  await page.clock.setFixedTime(new Date("2026-12-16T10:00:00+09:00"));
  await page.goto(`./${hash}`);
}

test("ヘッダーのタブで各画面に行け、URL の hash が変わる。ブラウザの戻るで戻れる", async ({
  page,
}) => {
  await open(page);
  await expect(page.locator("h1")).toHaveText("PoE Diary");
  await tab(page, "Characters").click();
  await expect(page).toHaveURL(/#\/characters$/);
  await expect(page.getByRole("heading", { name: "Characters" })).toBeVisible();
  await tab(page, "Stats").click();
  await expect(page).toHaveURL(/#\/stats$/);
  await expect(page.getByRole("heading", { name: "Play Activity" })).toBeVisible();
  await tab(page, "Diary").click();
  await expect(page).toHaveURL(/#\/diary$/);
  await page.goBack();
  await expect(page).toHaveURL(/#\/stats$/);
  await expect(page.getByRole("heading", { name: "Play Activity" })).toBeVisible();
  await expect(tab(page, "Stats")).toHaveClass(/bg-accent/);
});

test("キャラクター一覧は全員が出て、レベル順の並びを切り替えられる", async ({ page }) => {
  await open(page, "#/characters");
  await expect(charCards(page)).toHaveCount(characters.length);
  // レベルも経験値も同じキャラがいると先頭は一意に決まらないので、同率の誰かが出ていればよい
  const byLevel = [...characters].sort((a, b) => a.level - b.level || a.experience - b.experience);
  const tiedWith = (c: Char) =>
    new RegExp(
      `^(${characters
        .filter((x) => x.level === c.level && x.experience === c.experience)
        .map((x) => x.name)
        .join("|")})$`,
    );
  await expect(charCards(page).first().locator("h3")).toHaveText(tiedWith(byLevel[0]!));
  await page.getByRole("button", { name: "Lv ↑" }).click();
  await expect(page.getByRole("button", { name: "Lv ↓" })).toBeVisible();
  await expect(charCards(page).first().locator("h3")).toHaveText(tiedWith(byLevel.at(-1)!));
});

test("サイドバーでリーグを選ぶと、そのリーグのキャラだけが出て URL に残る", async ({ page }) => {
  await open(page, "#/characters");
  const league = "Standard";
  const n = characters.filter((c) => c.league === league).length;
  expect(n).toBeGreaterThan(0);
  await page
    .locator("aside button", { hasText: new RegExp(`^${league}`) })
    .first()
    .click();
  await expect(page).toHaveURL(/\?league=Standard$/);
  await expect(charCards(page)).toHaveCount(n);
  await page.reload();
  await expect(charCards(page)).toHaveCount(n);
  await page.locator("aside button", { hasText: "All Leagues" }).click();
  await expect(charCards(page)).toHaveCount(characters.length);
});

test("日本語やアクセント記号の名前のキャラも、詳細を開いて再読み込みできる", async ({ page }) => {
  await open(page, "#/characters");
  for (const name of ["ぐらっときた", "Joséphin_Péladan"]) {
    expect(characters.some((c) => c.name === name)).toBe(true);
    await charCards(page)
      .filter({ has: page.locator("h3", { hasText: name }) })
      .click();
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`#/characters/${encodeURIComponent(name)}$`));
    await page.reload();
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
    await page.getByRole("button", { name: "← Back to characters" }).click();
    await expect(charCards(page)).toHaveCount(characters.length);
  }
});

test("存在しないキャラや壊れた URL でも落ちない", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await open(page, "#/characters/NoSuchCharacter");
  await expect(page.getByText('Character "NoSuchCharacter" not found.')).toBeVisible();
  await page.getByRole("button", { name: "Back to list" }).click();
  await expect(charCards(page)).toHaveCount(characters.length);

  await page.goto("./#/characters/%GG");
  await expect(charCards(page)).toHaveCount(characters.length);
  await page.goto("./#/unknown-tab");
  await expect(page.locator("header nav button.bg-accent")).toHaveText("Dashboard");
  expect(errors).toEqual([]);
});

test("日記の一覧から記事を開くと Markdown が表示され、URL を直接開いても出る", async ({ page }) => {
  await open(page, "#/diary");
  expect(diaryDates.length).toBeGreaterThan(0);
  const posts = page.locator("main button").filter({ hasText: /\d{4}-\d{2}-\d{2}/ });
  await expect(posts).toHaveCount(diaryDates.length);
  // 新しい順に並ぶ
  const newest = diaryDates[0]!;
  await posts.first().click();
  await expect(page).toHaveURL(new RegExp(`#/diary/${newest.date}$`));
  await expect(page.getByRole("heading", { level: 1, name: newest.title }).first()).toBeVisible();
  // 本文の Markdown（## の見出し）が HTML になる
  await expect(page.locator("main h2").first()).toBeVisible();
  await expect(page.locator("main")).not.toContainText("## ");

  const oldest = diaryDates.at(-1)!;
  await page.goto(`./#/diary/${oldest.date}`);
  await expect(page.getByRole("heading", { level: 1, name: oldest.title }).first()).toBeVisible();
  await page.goto("./#/diary/2000-01-01");
  await expect(page.getByText("Entry not found.")).toBeVisible();
});

test("統計の画面にヒートマップとクラス分布が出る", async ({ page }) => {
  await open(page, "#/stats");
  await expect(page.getByRole("heading", { name: "Play Activity" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Class Distribution" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Level Range" })).toBeVisible();
  await expect(page.locator("main svg").first()).toBeVisible();
});
