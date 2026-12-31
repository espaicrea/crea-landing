import assert from "node:assert/strict";
import type { Page } from "playwright";

export async function checkProjectDialog(
  page: Page,
  base: string,
  image: string,
) {
  const dialog = page.getByRole("dialog", { name: "Create a project" });
  const create = page.getByRole("button", {
    name: "Create a project",
    exact: true,
  });
  const next = dialog.getByRole("button", { name: "Next" });
  const back = dialog.getByRole("button", { name: "Back" });
  const title = dialog.locator('[name="title"]');
  const description = dialog.locator('[name="description"]');
  const banner = dialog.locator('[name="banner"]');
  const url = dialog.locator('[name="repo_url"]');

  await page.goto(base + "/dashboard#new-project");
  await dialog.waitFor();
  await dialog.getByRole("button", { name: "Close" }).click();
  await page.waitForURL(base + "/dashboard");
  await create.click();
  await next.click();
  assert.ok(await title.evaluate((input) => input === document.activeElement));
  await title.fill("Mobile project");
  await description.fill("   ");
  await next.click();
  assert.ok(await description.isVisible());
  await description.fill("A **working** draft");
  await next.click();
  const slug = dialog.locator('[name="slug"]');
  await slug.fill("not/a/path");
  await next.click();
  assert.ok(await slug.isVisible());
  await slug.fill("mobile-demo");
  await url.fill("ftp://example.org");
  await next.click();
  assert.ok(await url.isVisible());
  await url.fill("https://example.org/project");
  await banner.setInputFiles({
    name: "broken.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from("invalid image"),
  });
  await dialog.locator('[name="banner_alt"]').fill("First prototype");
  await dialog.locator('[name="writeup"]').fill("## Progress");
  await back.click();
  assert.equal(await title.inputValue(), "Mobile project");
  assert.equal(await description.inputValue(), "A **working** draft");
  await next.click();
  assert.equal(
    await dialog.locator('[name="banner_alt"]').inputValue(),
    "First prototype",
  );
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.ok(
    await create.evaluate((button) => button === document.activeElement),
  );
  await create.click();
  assert.equal(await url.inputValue(), "https://example.org/project");
  await next.click();
  assert.ok(await dialog.locator('[value="public"]').isChecked());
  await dialog.locator('[value="private"]').check();
  await dialog
    .locator(".project-summary strong")
    .filter({ hasText: "working" })
    .waitFor();
  await dialog.locator('[value="public"]').check();
  const finish = dialog.getByRole("button", { name: "Create a project" });
  await finish.click();
  await dialog
    .getByRole("alert")
    .filter({ hasText: "could not be processed" })
    .waitFor();
  await back.click();
  assert.equal(
    await dialog.locator('[name="writeup"]').inputValue(),
    "## Progress",
  );
  await banner.setInputFiles(image);
  await dialog.locator('[name="banner_alt"]').fill("First prototype");
  await next.click();
  assert.equal(await dialog.getByRole("alert").count(), 0);
  assert.ok(await dialog.locator('[value="public"]').isChecked());
  assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth));
  await finish.click();
  await page.waitForURL(base + "/projects/mobile-demo");
  await page
    .getByRole("heading", { name: "Mobile project", exact: true })
    .waitFor();
  await page.locator('main > img[alt="First prototype"]').waitFor();
  await page
    .locator(".project-writeup h4")
    .filter({ hasText: "Progress" })
    .waitFor();
  console.log(
    "New project dialog validation, draft, banner, visibility and submission passed.",
  );
}
