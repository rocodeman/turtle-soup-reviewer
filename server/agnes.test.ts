import { describe, expect, it } from "vitest";

describe("Agnes API configuration", () => {
  it("can authenticate against the models endpoint without exposing the key", async () => {
    const apiKey = process.env.AGNES_API_KEY;
    expect(apiKey, "AGNES_API_KEY must be configured for this test").toBeTruthy();

    const response = await fetch("https://apihub.agnes-ai.com/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}` },
    });

    expect(response.status).toBe(200);
    const body = (await response.json()) as { data?: Array<{ id?: string }> };
    expect(body.data?.some((model) => model.id === "agnes-2.5-flash")).toBe(true);
  }, 30_000);
});
