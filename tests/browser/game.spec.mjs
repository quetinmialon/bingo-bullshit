import { test, expect } from "@playwright/test";

test("starts with 25 cells and no external requests or script errors", async ({
  page,
}) => {
  const external = [];
  const errors = [];
  page.on("request", (request) => {
    if (new URL(request.url()).origin !== "http://127.0.0.1:5173")
      external.push(request.url());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page.locator(".cell")).toHaveCount(25);
  await expect(page.locator("#marked-count")).toHaveText("00");
  await expect(page.locator("#save-status")).toContainText("sauvegardée");
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("persists exact board and marked cells after reload and reopening", async ({
  page,
  context,
}) => {
  await page.goto("/");
  const words = await page.locator(".cell").allTextContents();
  await page.locator(".cell").nth(0).click();
  await page.locator(".cell").nth(7).click();
  await page.reload();
  expect(await page.locator(".cell").allTextContents()).toEqual(words);
  await expect(page.locator(".cell[aria-pressed=true]")).toHaveCount(2);
  await expect(page.locator("#marked-count")).toHaveText("02");
  const reopened = await context.newPage();
  await reopened.goto("/");
  await expect(reopened.locator(".cell[aria-pressed=true]")).toHaveCount(2);
  await reopened.close();
});

test("3×3 diagonal bingo is celebrated once, highlights cells and can be undone", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "3 × 3", exact: true }).click();
  await expect(page.locator(".cell")).toHaveCount(9);
  for (const index of [0, 4, 8]) await page.locator(".cell").nth(index).click();
  await expect(page.locator("#win-dialog")).toBeVisible();
  await expect(page.locator("#bingo-count")).toHaveText("1");
  await expect(page.locator(".cell.winning")).toHaveCount(3);
  await page
    .getByRole("button", { name: "Continuer à créer de la valeur" })
    .click();
  await page.locator(".cell").nth(1).click();
  await expect(page.locator("#win-dialog")).not.toBeVisible();
  await page.locator(".cell").nth(4).click();
  await expect(page.locator("#bingo-count")).toHaveText("0");
  await expect(page.locator(".cell.winning")).toHaveCount(0);
});

test("changing a marked board asks for confirmation and cancel preserves progress", async ({
  page,
}) => {
  await page.goto("/");
  const word = await page.locator(".cell").first().textContent();
  await page.locator(".cell").first().click();
  await page.getByRole("button", { name: "3 × 3", exact: true }).click();
  await expect(page.locator("#confirm-dialog")).toBeVisible();
  await page.getByRole("button", { name: "Garder ma grille" }).click();
  await expect(page.locator(".cell")).toHaveCount(25);
  await expect(page.locator(".cell").first()).toHaveText(word);
  await expect(page.locator("#marked-count")).toHaveText("01");
  await page
    .getByRole("button", { name: "Tout décocher", exact: true })
    .click();
  await page.locator("#confirm-action").click();
  await expect(page.locator("#marked-count")).toHaveText("00");
  await expect(page.locator(".cell").first()).toHaveText(word);
});

test("ITIL selection and free center generate an appropriate board", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#theme").selectOption("itil");
  await expect(page.locator("#board-theme")).toHaveText("Spécial ITIL");
  await page.locator("#free-center").check();
  await expect(page.locator(".cell.joker")).toBeDisabled();
  await expect(page.locator(".cell.joker")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator("#total-count")).toHaveText("24");
  await expect(page.locator("#marked-count")).toHaveText("00");
  await page.reload();
  await expect(page.locator("#free-center")).toBeChecked();
  await expect(page.locator("#theme")).toHaveValue("itil");
});

test("custom list validates duplicates and renders user markup as text", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "3 × 3", exact: true }).click();
  await page.getByRole("button", { name: "Personnaliser les mots" }).click();
  await page.locator("#custom-words").fill("Même\nmême\nAutre");
  await page.getByRole("button", { name: "Jouer avec ces mots" }).click();
  await expect(page.locator("#words-error")).toContainText("Encore 7");
  const terms = [
    "<img src=x onerror=alert(1)>",
    ...Array.from({ length: 8 }, (_, i) => `Terme ${i}`),
  ];
  await page.locator("#custom-words").fill(terms.join("\n"));
  await page.getByRole("button", { name: "Jouer avec ces mots" }).click();
  await expect(page.locator("#words-dialog")).not.toBeVisible();
  await expect(page.locator("#theme")).toHaveValue("custom");
  await expect(page.locator(".cell img")).toHaveCount(0);
  await expect(page.locator("#board")).toContainText(terms[0]);
  await page.reload();
  await expect(page.locator("#theme")).toHaveValue("custom");
  await page.getByRole("button", { name: "Personnaliser les mots" }).click();
  await expect(page.locator("#custom-words")).toHaveValue(terms.join("\n"));
});

test("sharing transfers the same board without marks; reopening preserves recipient progress", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await page.locator(".cell").first().click();
  const words = await page.locator(".cell").allTextContents();
  await page.getByRole("button", { name: "Partager la grille" }).click();
  const url = await page.locator("#share-url").inputValue();
  const recipientContext = await browser.newContext();
  const recipient = await recipientContext.newPage();
  await recipient.goto(url);
  expect(await recipient.locator(".cell").allTextContents()).toEqual(words);
  await expect(recipient.locator("#marked-count")).toHaveText("00");
  await recipient.locator(".cell").nth(2).click();
  await recipient.reload();
  await expect(recipient.locator("#marked-count")).toHaveText("01");
  await expect(recipient.locator(".cell").nth(2)).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await recipientContext.close();
});

test("storage failure keeps the app playable and announces the limitation", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Denied", "SecurityError");
      },
    }),
  );
  await page.goto("/");
  await expect(page.locator("#save-status")).toContainText("indisponible");
  await page.locator(".cell").first().click();
  await expect(page.locator("#marked-count")).toHaveText("01");
});

test("corrupt local saves and invalid shared links recover without a blank screen", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(() =>
    localStorage.setItem("bingo-bullshit:v1", "{broken"),
  );
  await page.goto("/#g=invalid");
  await expect(page.locator(".cell")).toHaveCount(25);
  await expect(page.locator("#toast")).toContainText("invalide");
});

test("the board supports keyboard activation and dialogs close with Escape", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".cell").first().focus();
  await page.keyboard.press("Space");
  await expect(page.locator(".cell").first()).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Les règles" }).click();
  await expect(page.locator("#help-dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#help-dialog")).not.toBeVisible();
});
