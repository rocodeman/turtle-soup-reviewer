import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("Agnes API configuration", () => {
  it("authenticates with the configured server-side API key via the models endpoint", async () => {
    const apiKey = process.env.AGNES_API_KEY;
    expect(apiKey, "AGNES_API_KEY must be configured for this integration test").toBeTruthy();

    const response = await fetch("https://apihub.agnes-ai.com/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(10_000),
    });

    expect(response.ok, `Agnes models endpoint returned HTTP ${response.status}`).toBe(true);
    const payload = await response.json();
    expect(payload).toBeTruthy();
    expect(Array.isArray(payload.data) || Array.isArray(payload.models)).toBe(true);
  }, 15_000);
});

describe("Agnes frontend isolation", () => {
  it("does not embed the server API key in built assets", () => {
    const apiKey = process.env.AGNES_API_KEY;
    expect(apiKey, "AGNES_API_KEY must be configured for this isolation test").toBeTruthy();

    const projectRoot = process.cwd();
    const publicDirectory = join(projectRoot, "dist", "public");
    const outputFiles = [
      join(projectRoot, "dist", "index.js"),
      ...(existsSync(publicDirectory) ? collectFiles(publicDirectory) : []),
    ];
    expect(outputFiles.length).toBeGreaterThan(0);
    const fragments = [apiKey!, apiKey!.slice(0, 8), apiKey!.slice(8, 16), apiKey!.slice(-8)];
    for (const file of outputFiles) {
      const content = readFileSync(file, "utf8");
      for (const fragment of fragments) {
        expect(content, `secret fragment found in ${file}`).not.toContain(fragment);
      }
    }
  });
});

function collectFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? collectFiles(path) : [path];
  });
}
