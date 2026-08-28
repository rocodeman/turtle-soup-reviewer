import { afterEach, describe, expect, it, vi } from "vitest";
import { generateSoupCase } from "./agnes";

describe("generateSoupCase", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("requests and normalizes an Agnes-generated soup case", async () => {
    vi.stubEnv("AGNES_API_KEY", "test-agnes-key");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ data: { case: {
        name: "凌晨自动亮起的收音机",
        story: "老人每天睡前都会关掉收音机。这天收音机却在凌晨自己响了起来，老人听完后笑了。",
        solution: "老人提前录下了孙女的生日祝福，并设置收音机在凌晨播放，因为孙女要在零点给他惊喜。",
        hint: "关键词：录音、生日、孙女、零点",
        suggestedQuestions: ["收音机和家人有关吗？", "有人提前录音了吗？", "这天有人过生日吗？"],
        clues: ["收音机", "录音", "生日", "孙女"],
      } } }) } }],
    }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await generateSoupCase(["270万消防整改预算的异议书"]);

    expect(result.title).toBe("凌晨自动亮起的收音机");
    expect(result.surface).toHaveLength(2);
    expect(result.keywords).toContain("录音");
    expect(fetchMock).toHaveBeenCalledWith("https://apihub.agnes-ai.com/v1/chat/completions", expect.objectContaining({
      headers: expect.objectContaining({ Authorization: "Bearer test-agnes-key" }),
    }));
    expect(String(fetchMock.mock.calls[0]?.[1]?.body)).toContain("270万消防整改预算的异议书");
  });
});

  it("falls back safely after malformed responses and does not expose AGNES_INVALID_CASE", async () => {
    vi.stubEnv("AGNES_API_KEY", "test-agnes-key");
    const fetchMock = vi.fn().mockImplementation(() => new Response(JSON.stringify({
      choices: [{ message: { content: "暂时无法按要求输出题目" } }],
    }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await generateSoupCase(["270万消防整改预算的异议书"]);

    expect(result.title).toBe("档案室里的无声提示");
    expect(result.surface).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
