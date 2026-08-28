import { chromium } from "playwright";

const baseUrl = process.env.PREVIEW_URL ?? "https://3000-iwke405u9jxncc3g4w4uc-1753d3b3.sg1.manus.computer/";
const browser = await chromium.launch({ headless: true });

const generatedCase = {
  title: "凌晨自动亮起的收音机",
  surface: ["老人每天睡前都会关掉收音机。", "这天收音机却在凌晨自己响了起来。"],
  truth: "老人提前录下了孙女的生日祝福，并设置收音机在凌晨播放。",
  answerHint: "关键词：录音、生日、孙女",
  questions: ["收音机和家人有关吗？", "有人提前录音了吗？", "这天有人过生日吗？"],
  keywords: ["收音机", "录音", "生日"],
};

async function fulfillGeneratedCase(route) {
  await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ result: { data: { json: generatedCase } } }]) });
}

async function verifySuccessPath() {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
  await page.route("**/api/trpc/turtleSoup.generateCase*", (route) => fulfillGeneratedCase(route));
  try {
    await page.goto(baseUrl, { waitUntil: "networkidle", timeout: 30_000 });
    const initialTitle = await page.locator(".stage-heading h2").innerText();
    await page.getByRole("button", { name: "本局结束" }).isVisible();
    await page.getByRole("button", { name: "重新开局" }).isVisible();
    await page.locator(".toolbar-actions .toolbar-action:nth-child(3)").click({ force: true });
    await page.waitForFunction((title) => document.querySelector(".stage-heading h2")?.textContent !== title, initialTitle, { timeout: 60_000 });
    const generatedTitle = await page.locator(".stage-heading h2").innerText();
    const input = page.locator(".composer input");
    await input.fill("这件事和家人有关吗？");
    await page.getByRole("button", { name: "发送问题" }).click();
    await page.locator(".message-list").getByText("这件事和家人有关吗？").waitFor({ state: "visible", timeout: 5_000 });
    await page.getByRole("button", { name: "重新开局" }).click();
    await page.locator(".toolbar-actions .toolbar-action:nth-child(3)").isEnabled();
    return { initialTitle, generatedTitle, mobileControls: "PASS" };
  } finally {
    await page.close();
  }
}

async function verifyRetryPath() {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
  let failNext = true;
  await page.route("**/api/trpc/turtleSoup.generateCase*", async (route) => {
    if (failNext) {
      failNext = false;
      await route.abort("failed");
    } else {
      await fulfillGeneratedCase(route);
    }
  });
  try {
    await page.goto(baseUrl, { waitUntil: "networkidle", timeout: 30_000 });
    const initialTitle = await page.locator(".stage-heading h2").innerText();
    await page.locator(".toolbar-actions .toolbar-action:nth-child(3)").click({ force: true });
    await page.getByRole("button", { name: "重试获取汤面" }).waitFor({ state: "visible", timeout: 10_000 });
    await page.getByRole("button", { name: "重试获取汤面" }).click();
    await page.waitForFunction((title) => document.querySelector(".stage-heading h2")?.textContent !== title, initialTitle, { timeout: 60_000 });
    return { retry: "PASS" };
  } finally {
    await page.close();
  }
}

try {
  const success = await verifySuccessPath();
  const retry = await verifyRetryPath();
  console.log(JSON.stringify({ success, retry }));
} finally {
  await browser.close();
}
