import { chromium } from "playwright";

const baseUrl = process.env.PREVIEW_URL ?? "https://3000-iwke405u9jxncc3g4w4uc-1753d3b3.sg1.manus.computer/";
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
await page.route("**/api/trpc/turtleSoup.judgeQuestion*", async (route) => {
  await route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify([{ result: { data: { json: { answer: "是", explanation: "这件事确实和家人有关。", clue: "已确认：与家人有关" } } } }]),
  });
});
try {
  await page.goto(baseUrl, { waitUntil: "networkidle", timeout: 30_000 });
  const before = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
    keyboardOpen: document.querySelector(".game-shell")?.classList.contains("keyboard-open"),
  }));
  const pageScroll = await page.evaluate(async () => {
    const scroller = document.scrollingElement ?? document.documentElement;
    const root = document.documentElement;
    const previousBehavior = root.style.scrollBehavior;
    root.style.scrollBehavior = "auto";
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    scroller.scrollTo({ top: maxScroll, behavior: "auto" });
    await new Promise((resolve) => setTimeout(resolve, 80));
    const bottom = scroller.scrollTop;
    scroller.scrollTo({ top: 0, behavior: "auto" });
    await new Promise((resolve) => setTimeout(resolve, 80));
    const top = scroller.scrollTop;
    root.style.scrollBehavior = previousBehavior;
    return { maxScroll, bottom, top };
  });
  if (pageScroll.maxScroll <= 0 || pageScroll.bottom < pageScroll.maxScroll - 1 || pageScroll.top !== 0) throw new Error(`page vertical touch scrolling is unavailable: ${JSON.stringify(pageScroll)}`);
  const cdp = await page.context().newCDPSession(page);
  const swipe = async (fromY, toY) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 195, y: fromY, radiusX: 2, radiusY: 2, force: 1 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 195, y: toY, radiusX: 2, radiusY: 2, force: 1 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await new Promise((resolve) => setTimeout(resolve, 120));
  };
  await swipe(700, 180);
  const afterTouchDown = await page.evaluate(() => (document.scrollingElement ?? document.documentElement).scrollTop);
  await swipe(180, 700);
  const afterTouchUp = await page.evaluate(() => (document.scrollingElement ?? document.documentElement).scrollTop);
  await swipe(700, 180);
  const afterReturnSwipe = await page.evaluate(() => (document.scrollingElement ?? document.documentElement).scrollTop);
  if (afterTouchDown <= 0 || afterTouchUp !== 0 || afterReturnSwipe <= 0) throw new Error(`touch swipe scroll failed: ${JSON.stringify({ afterTouchDown, afterTouchUp, afterReturnSwipe })}`);
  await page.locator(".composer input").focus();
  await page.evaluate(() => {
    const viewport = window.visualViewport;
    if (!viewport) throw new Error("VisualViewport API is unavailable");
    const originalHeight = viewport.height;
    Object.defineProperty(viewport, "height", { configurable: true, get: () => originalHeight - 390 });
    viewport.dispatchEvent(new Event("resize"));
  });
  await page.locator(".game-shell.keyboard-open").waitFor({ state: "attached", timeout: 5_000 });
  await page.locator(".composer input").fill("这件事和家人有关吗？");
  await page.locator(".composer input").press("Enter");
  await page.waitForFunction(() => document.querySelectorAll(".message-list .message-row").length >= 3, null, { timeout: 10_000 });
  await page.waitForFunction(() => document.querySelector(".message-list")?.textContent?.includes("这件事和家人有关吗？") === true, null, { timeout: 10_000 });
  await page.evaluate(() => document.querySelector(".message-list .message-row:last-of-type")?.scrollIntoView({ block: "center", behavior: "auto" }));
  await page.waitForTimeout(450);
  const keyboardState = await page.evaluate(() => {
    const composer = document.querySelector(".composer");
    const rows = document.querySelectorAll(".message-list .message-row");
    const lastMessage = rows[rows.length - 1];
    const composerRect = composer?.getBoundingClientRect();
    const lastRect = lastMessage?.getBoundingClientRect();
    return {
      composerPosition: composer ? getComputedStyle(composer).position : "missing",
      composerBottom: composerRect?.bottom ?? Infinity,
      lastMessageBottom: lastRect?.bottom ?? Infinity,
      composerTop: composerRect?.top ?? -Infinity,
      viewportHeight: window.innerHeight,
      width: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      inputVisible: Boolean(composerRect && composerRect.top >= 0 && composerRect.bottom <= window.innerHeight),
      profileRailHidden: getComputedStyle(document.querySelector(".profile-rail")).display === "none",
      lastMessageAboveComposer: Boolean(lastRect && composerRect && lastRect.bottom <= composerRect.top + 1),
    };
  });
  if (keyboardState.composerPosition !== "fixed") throw new Error("keyboard composer is not fixed");
  if (keyboardState.composerBottom > keyboardState.viewportHeight + 1) throw new Error("composer extends below viewport");
  if (!keyboardState.inputVisible) throw new Error("input is outside viewport");
  if (!keyboardState.profileRailHidden) throw new Error("profile rail is visible on mobile");
  if (!keyboardState.lastMessageAboveComposer) throw new Error(`last chat message is hidden behind composer: ${JSON.stringify(keyboardState)}`);
  if (keyboardState.scrollWidth > keyboardState.width) throw new Error("horizontal overflow while keyboard is open");
  await page.evaluate(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    Object.defineProperty(viewport, "height", { configurable: true, get: () => window.innerHeight });
    viewport.dispatchEvent(new Event("resize"));
  });
  await page.waitForFunction(() => !document.querySelector(".game-shell")?.classList.contains("keyboard-open"), null, { timeout: 5_000 });
  await page.evaluate(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    Object.defineProperty(viewport, "height", { configurable: true, get: () => window.innerHeight });
    viewport.dispatchEvent(new Event("resize"));
  });
  const after = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
  if (after.scrollWidth > after.width) throw new Error("horizontal overflow after keyboard closes");
  console.log(JSON.stringify({ before, pageScroll, keyboardState, after, keyboardLayout: "PASS" }));
} finally {
  await browser.close();
}
