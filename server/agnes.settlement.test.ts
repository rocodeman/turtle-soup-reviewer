import { afterEach, describe, expect, it, vi } from "vitest";
import { generateSettlement } from "./agnes";

describe("Agnes turtle-soup settlement", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("parses the structured answer and personalized roast response", async () => {
    vi.stubEnv("AGNES_API_KEY", "test-only-key");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({
        verdict: "正确",
        truth: "官方汤底",
        roast: "你终于问到了关键关系。",
        performance: "抓住了时间线",
        style: "先绕后直",
      }) } }],
    }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await generateSettlement({
      title: "测试案件",
      surface: ["测试汤面"],
      truth: "官方汤底",
      playerAnswer: "我猜是妻子留下的便签",
      transcript: [
        { speaker: "keeper", text: "是。" },
        { speaker: "player", text: "这件事和时间有关吗？" },
      ],
    });

    expect(result.verdict).toBe("正确");
    expect(result.roast).toContain("关键关系");
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(JSON.stringify(fetchMock.mock.calls[0]?.[1])).toContain("我猜是妻子留下的便签");
  });
});


describe("Agnes question judge", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("accepts only the three gameplay verdicts and preserves the explanation", async () => {
    const { judgeQuestion } = await import("./agnes");
    vi.stubEnv("AGNES_API_KEY", "test-only-key");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ answer: "无关", explanation: "这个问题暂时没有碰到故事核心。", clue: "" }) } }],
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await judgeQuestion({
      title: "测试案件",
      surface: ["测试汤面"],
      truth: "测试汤底",
      question: "主角喜欢什么颜色？",
      transcript: [],
    });

    expect(result).toEqual({ answer: "无关", explanation: "这个问题暂时没有碰到故事核心。", clue: "" });
  });
});


it("normalizes nested and natural-language judge payloads", async () => {
  const { judgeQuestion } = await import("./agnes");
  vi.stubEnv("AGNES_API_KEY", "test-only-key");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
    choices: [{ message: { content: JSON.stringify({ result: { label: "否", message: "这个方向与故事事实相反。" } }) } }],
  }), { status: 200 })));

  const result = await judgeQuestion({
    title: "测试案件",
    surface: ["测试汤面"],
    truth: "测试汤底",
    question: "主角是外星人吗？",
    transcript: [],
  });

  expect(result.answer).toBe("不是");
  expect(result.explanation).toBe("这个方向与故事事实相反。");
  expect(result.clue).toBe("");
});


it("falls back safely when explanation is missing and answer is unknown", async () => {
  const { judgeQuestion } = await import("./agnes");
  vi.stubEnv("AGNES_API_KEY", "test-only-key");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
    choices: [{ message: { content: JSON.stringify({ answer: "无法判断" }) } }],
  }), { status: 200 })));

  const result = await judgeQuestion({
    title: "测试案件",
    surface: ["测试汤面"],
    truth: "测试汤底",
    question: "这是一个无法归类的问题吗？",
    transcript: [],
  });

  expect(result.answer).toBe("无关");
  expect(result.explanation).toContain("触及案件线索");
  expect(result.clue).toBe("");
});


it("rejects malformed raw Agnes content instead of returning undefined fields", async () => {
  const { judgeQuestion } = await import("./agnes");
  vi.stubEnv("AGNES_API_KEY", "test-only-key");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
    choices: [{ message: { content: "answer: ??? not json" } }],
  }), { status: 200 })));

  await expect(judgeQuestion({
    title: "测试案件",
    surface: ["测试汤面"],
    truth: "测试汤底",
    question: "这是什么？",
    transcript: [],
  })).rejects.toThrow("Agnes returned an invalid settlement JSON");
});


describe("Agnes request retry policy", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("retries one upstream 5xx response and then parses the result", async () => {
    vi.stubEnv("AGNES_API_KEY", "test-only-key");
    const success = new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ answer: "是", explanation: "已确认。", clue: "关键线索" }) } }] }), { status: 200 });
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response("temporary", { status: 503 })).mockResolvedValueOnce(success);
    vi.stubGlobal("fetch", fetchMock);
    const { judgeQuestion } = await import("./agnes");
    const result = await judgeQuestion({ title: "测试案件", surface: ["测试汤面"], truth: "测试汤底", question: "这个细节重要吗？", transcript: [] });
    expect(result.answer).toBe("是");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("retries one timeout and does not leave an unresolved request state", async () => {
    vi.stubEnv("AGNES_API_KEY", "test-only-key");
    const success = new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ answer: "无关", explanation: "暂时无关。", clue: "" }) } }] }), { status: 200 });
    const fetchMock = vi.fn().mockRejectedValueOnce(new DOMException("aborted", "AbortError")).mockResolvedValueOnce(success);
    vi.stubGlobal("fetch", fetchMock);
    const { judgeQuestion } = await import("./agnes");
    const result = await judgeQuestion({ title: "测试案件", surface: ["测试汤面"], truth: "测试汤底", question: "主角喜欢什么颜色？", transcript: [] });
    expect(result.answer).toBe("无关");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});


describe("Agnes empty completion compatibility", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("falls back safely when the provider returns empty content", async () => {
    vi.stubEnv("AGNES_API_KEY", "test-only-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: "" } }] }), { status: 200 })));
    const { judgeQuestion } = await import("./agnes");
    const result = await judgeQuestion({ title: "测试案件", surface: ["测试汤面"], truth: "测试汤底", question: "这是什么？", transcript: [] });
    expect(result).toEqual({ answer: "无关", explanation: "Agnes 本轮没有返回可解析判断，建议换一种方式提问。", clue: "" });
  });

  it("reads an alternate output_text field when message content is absent", async () => {
    vi.stubEnv("AGNES_API_KEY", "test-only-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: "", output_text: JSON.stringify({ answer: "不是", explanation: "这个方向不成立。", clue: "" }) } }] }), { status: 200 })));
    const { judgeQuestion } = await import("./agnes");
    const result = await judgeQuestion({ title: "测试案件", surface: ["测试汤面"], truth: "测试汤底", question: "这是外星人吗？", transcript: [] });
    expect(result.answer).toBe("不是");
  });

  it("reads a plain reasoning field when all text fields are empty", async () => {
    vi.stubEnv("AGNES_API_KEY", "test-only-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: "", reasoning: JSON.stringify({ answer: "是", explanation: "与案件事实有关。", clue: "" }) } }] }), { status: 200 })));
    const { judgeQuestion } = await import("./agnes");
    const result = await judgeQuestion({ title: "测试案件", surface: ["测试汤面"], truth: "测试汤底", question: "这和案件有关吗？", transcript: [] });
    expect(result.answer).toBe("是");
  });
});


describe("Agnes settlement normalization", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("accepts nested result data and Chinese verdict aliases", async () => {
    vi.stubEnv("AGNES_API_KEY", "test-only-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: "```json\n{\"result\":{\"verdict\":\"答对\",\"solution\":\"官方汤底\",\"review\":\"命中关键点\",\"analysis\":\"抓住比例\",\"questionStyle\":\"直奔主题\"}}\n```" } }],
    }), { status: 200 })));
    const result = await generateSettlement({ title: "测试案件", surface: ["测试汤面"], truth: "官方汤底", playerAnswer: "我的答案", transcript: [] });
    expect(result).toEqual({ verdict: "正确", truth: "官方汤底", roast: "命中关键点", performance: "抓住比例", style: "直奔主题" });
  });

  it("uses safe defaults when optional settlement fields are missing", async () => {
    vi.stubEnv("AGNES_API_KEY", "test-only-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ verdict: "部分正确" }) } }] }), { status: 200 })));
    const result = await generateSettlement({ title: "测试案件", surface: ["测试汤面"], truth: "官方汤底", transcript: [] });
    expect(result.verdict).toBe("部分正确");
    expect(result.truth).toBe("官方汤底");
    expect(result.roast.length).toBeGreaterThan(0);
    expect(result.performance.length).toBeGreaterThan(0);
    expect(result.style.length).toBeGreaterThan(0);
  });
});


describe("Agnes settlement safe fallback", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("returns a safe settlement when the provider returns malformed JSON", async () => {
    vi.stubEnv("AGNES_API_KEY", "test-only-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: "抱歉，暂时无法按要求输出。" } }] }), { status: 200 })));
    const result = await generateSettlement({ title: "测试案件", surface: ["测试汤面"], truth: "官方汤底", transcript: [] });
    expect(result.verdict).toBe("未命中");
    expect(result.truth).toBe("官方汤底");
    expect(result.roast).toContain("没有返回可解析");
    expect(result.performance).toBeTruthy();
    expect(result.style).toBeTruthy();
  });

  it("returns a safe settlement when the completion content is empty", async () => {
    vi.stubEnv("AGNES_API_KEY", "test-only-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: "" } }] }), { status: 200 })));
    const result = await generateSettlement({ title: "测试案件", surface: ["测试汤面"], truth: "官方汤底", transcript: [] });
    expect(result.verdict).toBe("未命中");
    expect(result.truth).toBe("官方汤底");
    expect(result.roast).toContain("没有返回可解析");
  });
});
