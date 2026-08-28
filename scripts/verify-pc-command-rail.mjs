import { chromium } from "playwright";

const baseUrl = process.env.PREVIEW_URL ?? "https://3000-iwke405u9jxncc3g4w4uc-1753d3b3.sg1.manus.computer/";
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const generatedCase = { title: "凌晨自动亮起的收音机", surface: ["老人每天睡前都会关掉收音机。", "这天收音机却在凌晨自己响了起来。"], truth: "老人提前录下了孙女的生日祝福，并设置收音机在凌晨播放。", answerHint: "关键词：录音、生日、孙女", questions: [], keywords: ["收音机", "录音", "生日"] };
try {
  await page.route("**/api/trpc/turtleSoup.generateCase*", async (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ result: { data: { json: generatedCase } } }]) }));
  await page.goto(baseUrl, { waitUntil: "networkidle", timeout: 30_000 });
  const rail = page.locator(".profile-rail");
  if (!await rail.isVisible()) throw new Error("profile rail is hidden on desktop");
  const actions = page.locator(".toolbar-actions .toolbar-action");
  if (await actions.count() !== 3) throw new Error("desktop command rail markup is missing for responsive hiding");
  if (await page.locator(".toolbar-actions").isVisible()) throw new Error("mobile command rail is visible on desktop");
  for (const label of ["本局结束", "重新开局", "更换面汤"]) {
    if (!await rail.getByRole("button", { name: label }).isVisible()) throw new Error(`${label} is not visible in desktop profile rail`);
  }
  const geometry = await page.evaluate(() => {
    const toolbar = document.querySelector(".history-toolbar");
    const allRecords = [...document.querySelectorAll("button")].find((button) => button.textContent?.includes("全部记录"));
    const actions = document.querySelector(".toolbar-actions");
    const toolbarRect = toolbar?.getBoundingClientRect();
    const actionsRect = actions?.getBoundingClientRect();
    const recordsRect = allRecords?.getBoundingClientRect();
    return { width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth, toolbarRight: toolbarRect?.right ?? 0, actionsRight: actionsRect?.right ?? 0, recordsLeft: recordsRect?.left ?? 0 };
  });
  if (geometry.scrollWidth > geometry.width) throw new Error("desktop command rail overflows horizontally");
  if (geometry.actionsRight !== 0) throw new Error("hidden desktop command rail occupies layout space");
  const initialTitle = await page.locator(".stage-heading h2").innerText();
  const changeButton = rail.getByRole("button", { name: "更换面汤" });
  await changeButton.click({ force: true });
  await page.getByText("Agnes 出题中…").waitFor({ state: "hidden", timeout: 10_000 }).catch(() => {});
  await page.waitForFunction((title) => document.querySelector(".stage-heading h2")?.textContent !== title, initialTitle, { timeout: 10_000 });
  if (await page.locator(".stage-heading h2").innerText() !== generatedCase.title) throw new Error("desktop change-case did not update the title");
  await page.getByRole("button", { name: "重新开局" }).click({ force: true });
  await page.waitForFunction(() => document.querySelectorAll(".message-list .message-row").length >= 2, null, { timeout: 5_000 });
  await page.getByRole("button", { name: "本局结束" }).click({ force: true });
  await page.locator(".roast-modal").waitFor({ state: "visible", timeout: 10_000 });
  console.log(JSON.stringify({ desktopCommandRail: "PASS", geometry, changedCase: generatedCase.title }));
} finally {
  await browser.close();
}
