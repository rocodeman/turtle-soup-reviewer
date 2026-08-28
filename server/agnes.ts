import { z } from "zod";

const AGNES_BASE_URL = "https://apihub.agnes-ai.com/v1";
const AGNES_MODEL = "agnes-2.5-flash";

const settlementSchema = z.object({
  verdict: z.enum(["正确", "部分正确", "未命中"]),
  truth: z.string().min(1),
  roast: z.string().min(1),
  performance: z.string().min(1),
  style: z.string().min(1),
});

export type SettlementInput = {
  title: string;
  surface: string[];
  truth: string;
  transcript: Array<{ speaker: "keeper" | "player"; text: string }>;
  playerAnswer?: string;
};

export type Settlement = z.infer<typeof settlementSchema>;

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 45_000): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("AGNES_TIMEOUT");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchWithRetry(url: string, init: RequestInit, timeoutMs = 45_000): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetchWithTimeout(url, init, timeoutMs);
      if ((response.status === 408 || response.status === 429 || response.status >= 500) && attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        continue;
      }
      return response;
    } catch (error) {
      lastError = error;
      if (error instanceof Error && error.message === "AGNES_TIMEOUT" && attempt === 0) {
        continue;
      }
      throw error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("AGNES_REQUEST_FAILED");
}

function extractCompletionText(payload: unknown): string {
  const root = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
  const choices = Array.isArray(root.choices) ? root.choices : [];
  const choice = choices[0] && typeof choices[0] === "object" ? choices[0] as Record<string, unknown> : {};
  const message = choice.message && typeof choice.message === "object" ? choice.message as Record<string, unknown> : {};
  const candidates = [message.content, message.output_text, message.text, message.reasoning_content, message.reasoning, choice.text, root.output_text, root.text, root.reasoning];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
    if (Array.isArray(candidate)) {
      const text = candidate.map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object") {
          const item = part as Record<string, unknown>;
          return typeof item.text === "string" ? item.text : typeof item.content === "string" ? item.content : "";
        }
        return "";
      }).join("\n").trim();
      if (text) return text;
    }
  }
  return "";
}

function extractJson(content: string): unknown {
  const cleaned = content.replace(/```json|```/gi, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
    throw new Error("Agnes returned an invalid settlement JSON");
  }
}

export async function generateSettlement(input: SettlementInput): Promise<Settlement> {
  const apiKey = process.env.AGNES_API_KEY;
  if (!apiKey) throw new Error("AGNES_API_KEY is not configured");

  const transcript = input.transcript
    .map((item) => `${item.speaker === "player" ? "玩家" : "老周"}：${item.text}`)
    .join("\n");
  const answerText = input.playerAnswer?.trim() || "玩家没有提交明确答案，只请求结算。";

  const response = await fetchWithRetry(`${AGNES_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: AGNES_MODEL,
      temperature: 0.65,
      max_tokens: 900,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            "你是海龟汤游戏的结算裁判。必须只返回合法 JSON，不要 Markdown，不要代码围栏。字段必须是 verdict、truth、roast、performance、style。verdict 只能是 正确、部分正确、未命中。truth 必须忠实使用提供的汤底，不得自行改写出矛盾事实。roast 必须基于玩家完整提问记录，犀利、具体、幽默但不过度攻击，只吐槽本局玩法，不评价人格、智力、外貌、疾病或敏感身份。performance 和 style 各用一句中文概括。",
        },
        {
          role: "user",
          content: JSON.stringify({
            任务: "根据案件、汤底、玩家完整提问记录和最终答案完成结算",
            案件: input.title,
            汤面: input.surface,
            官方汤底: input.truth,
            玩家最终答案: answerText,
            完整提问与回答记录: transcript,
            输出格式: {
              verdict: "正确 | 部分正确 | 未命中",
              truth: "官方汤底原文或忠实整理",
              roast: "针对玩家本局提问路径的个性化锐评",
              performance: "推理表现",
              style: "提问风格",
            },
          }),
        },
      ],
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    const category = response.status >= 500 ? "AGNES_UPSTREAM_5XX" : response.status === 429 ? "AGNES_RATE_LIMIT" : "AGNES_UPSTREAM_4XX";
    throw new Error(`${category}: ${detail.slice(0, 240)}`);
  }

  const payload = await response.json();
  const content = extractCompletionText(payload);
  const fallbackSettlement: Settlement = {
    verdict: "未命中",
    truth: input.truth,
    roast: "Agnes 暂时没有返回可解析的结算内容。本局记录已保留，请稍后再次点击本局结算。",
    performance: "本局提问记录已保留，暂时无法完成自动分析。",
    style: "提问风格分析暂时不可用。",
  };
  if (!content) {
    console.warn("[Agnes] Empty settlement completion; using safe fallback");
    return fallbackSettlement;
  }
  try {
    return normalizeSettlement(extractJson(content), input.truth);
  } catch (error) {
    console.warn("[Agnes] Invalid settlement completion; using safe fallback", error);
    return fallbackSettlement;
  }
}


function normalizeSettlement(raw: unknown, officialTruth: string): Settlement {
  let value: Record<string, unknown> = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  for (let depth = 0; depth < 4; depth += 1) {
    const nestedKey = ["result", "data", "output", "response", "settlement"].find((key) => value[key] && typeof value[key] === "object" && !Array.isArray(value[key]));
    if (!nestedKey) break;
    value = value[nestedKey] as Record<string, unknown>;
  }
  const asText = (keys: string[], fallback: string) => {
    const found = keys.map((key) => value[key]).find((candidate) => typeof candidate === "string" && candidate.trim());
    return String(found ?? fallback).trim();
  };
  const rawVerdict = asText(["verdict", "decision", "status", "answer", "result"], "未命中");
  const verdict: Settlement["verdict"] = rawVerdict.includes("部分") || rawVerdict.includes("接近") ? "部分正确" : rawVerdict.includes("正确") || rawVerdict.includes("答对") || rawVerdict.includes("命中") ? "正确" : "未命中";
  return settlementSchema.parse({
    verdict,
    truth: asText(["truth", "solution", "汤底"], officialTruth),
    roast: asText(["roast", "review", "commentary", "锐评", "feedback"], "这局的推理记录已经整理完毕，继续保持这种追问节奏。"),
    performance: asText(["performance", "analysis", "推理表现"], "你已经完成了本局推理路径。"),
    style: asText(["style", "questionStyle", "提问风格"], "提问风格已记录。"),
  });
}

const questionJudgmentSchema = z.object({
  answer: z.enum(["是", "不是", "无关"]),
  explanation: z.string().min(1).max(240),
  clue: z.string().max(120),
});

export type QuestionJudgment = z.infer<typeof questionJudgmentSchema>;

function normalizeQuestionJudgment(raw: unknown): QuestionJudgment {
  let value: Record<string, unknown> = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  for (const key of ["result", "data", "output", "response"]) {
    if (value[key] && typeof value[key] === "object" && !Array.isArray(value[key])) value = value[key] as Record<string, unknown>;
  }
  const rawAnswer = String(value.answer ?? value.verdict ?? value.decision ?? value.label ?? value.result ?? value.message ?? value.text ?? "").trim();
  const answer: QuestionJudgment["answer"] = rawAnswer.includes("不是") || rawAnswer.includes("否") ? "不是" : rawAnswer.includes("无关") || rawAnswer.includes("不相关") ? "无关" : rawAnswer.includes("是") || rawAnswer.includes("相关") ? "是" : "无关";
  const explanation = String(value.explanation ?? value.reason ?? value.message ?? value.text ?? value.reply ?? "这个问题已经触及案件线索。 ").trim();
  const clue = String(value.clue ?? value.keyClue ?? value.hint ?? value.evidence ?? "").trim();
  return { answer, explanation: explanation.slice(0, 240), clue: clue.slice(0, 120) };
}

export async function judgeQuestion(input: {
  title: string;
  surface: string[];
  truth: string;
  question: string;
  transcript: Array<{ speaker: "keeper" | "player"; text: string }>;
}): Promise<QuestionJudgment> {
  const apiKey = process.env.AGNES_API_KEY;
  if (!apiKey) throw new Error("AGNES_API_KEY is not configured");

  const transcript = input.transcript
    .map((item) => `${item.speaker === "player" ? "玩家" : "老周"}：${item.text}`)
    .join("\n");

  const response = await fetchWithRetry(`${AGNES_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: AGNES_MODEL,
      temperature: 0.2,
      max_tokens: 360,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: "你是海龟汤的每轮问答裁判。只能返回合法 JSON，字段必须是 answer、explanation、clue。answer 只能严格取值：是、不是、无关。根据官方汤底判断玩家问题是否触及事实：问题与汤底事实直接相关且答案为肯定时返回是；与汤底事实直接冲突或答案为否定时返回不是；与还原故事无关时返回无关。不要泄露汤底，不要输出部分正确，不要输出额外字段。explanation 是不泄露关键真相的简短中文反馈；clue 只在确有新线索时填写简短线索，否则为空字符串。",
        },
        {
          role: "user",
          content: JSON.stringify({
            案件: input.title,
            汤面: input.surface,
            官方汤底: input.truth,
            玩家本轮问题: input.question,
            已有对话记录: transcript,
          }),
        },
      ],
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    const category = response.status >= 500 ? "AGNES_UPSTREAM_5XX" : response.status === 429 ? "AGNES_RATE_LIMIT" : "AGNES_UPSTREAM_4XX";
    throw new Error(`${category}: ${detail.slice(0, 240)}`);
  }
  const payload = await response.json();
  const content = extractCompletionText(payload);
  if (!content) {
    console.warn("[Agnes] Empty question judgment; using safe fallback");
    return { answer: "无关", explanation: "Agnes 本轮没有返回可解析判断，建议换一种方式提问。", clue: "" };
  }
  return questionJudgmentSchema.parse(normalizeQuestionJudgment(extractJson(content)));
}


function normalizeGeneratedSoupCase(raw: unknown): GeneratedSoupCase {
  let value: Record<string, unknown> = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  for (let depth = 0; depth < 4; depth += 1) {
    const nestedKey = ["result", "data", "output", "response", "case", "soupCase"].find((key) => value[key] && typeof value[key] === "object" && !Array.isArray(value[key]));
    if (!nestedKey) break;
    value = value[nestedKey] as Record<string, unknown>;
  }
  const asText = (keys: string[], fallback = "") => {
    const found = keys.map((key) => value[key]).find((candidate) => typeof candidate === "string" && candidate.trim());
    return String(found ?? fallback).trim();
  };
  const asStringArray = (keys: string[]) => {
    const found = keys.map((key) => value[key]).find((candidate) => Array.isArray(candidate) || typeof candidate === "string");
    if (Array.isArray(found)) return found.map((item) => String(item).trim()).filter(Boolean);
    if (typeof found === "string") return found.split(/\r?\n|(?<=[。！？!?])\s*|[；;、]/).map((item) => item.trim()).filter(Boolean);
    return [];
  };
  const rawSurface = asStringArray(["surface", "story", "prompt", "汤面", "scenario"]);
  const rawKeywords = asStringArray(["keywords", "clues", "hints", "关键词", "线索"]);
  const rawQuestions = asStringArray(["questions", "suggestedQuestions", "quickQuestions", "引导问题", "问题"]);
  const title = asText(["title", "name", "subject", "题目"], "Agnes 的新案件");
  const truth = asText(["truth", "solution", "answer", "汤底", "真相"]);
  const surface = rawSurface.length >= 2 ? rawSurface.slice(0, 3) : [...rawSurface, "真正的原因还隐藏在细节之中。"];
  const keywords = rawKeywords.length >= 3 ? rawKeywords.slice(0, 12) : [...rawKeywords, "关键细节", "隐藏原因"].slice(0, 12);
  const questions = rawQuestions.length >= 3 ? rawQuestions.slice(0, 5) : [...rawQuestions, `${title}和某个关键人物有关吗？`, "这件事的表面现象有反转吗？", "真相和时间顺序有关吗？"].slice(0, 5);
  return soupCaseSchema.parse({
    title,
    surface,
    truth,
    answerHint: asText(["answerHint", "hint", "keywordHint", "答案提示", "关键词"], `关键词：${keywords.join("、")}`),
    questions,
    keywords,
  });
}

const soupCaseSchema = z.object({
  title: z.string().min(1).max(200),
  surface: z.array(z.string().min(1).max(1000)).min(2).max(3),
  truth: z.string().min(1).max(4000),
  answerHint: z.string().min(1).max(500),
  questions: z.array(z.string().min(1).max(200)).min(3).max(5),
  keywords: z.array(z.string().min(1).max(80)).min(3).max(12),
});

export type GeneratedSoupCase = z.infer<typeof soupCaseSchema>;

const safeFallbackSoupCase: GeneratedSoupCase = {
  title: "档案室里的无声提示",
  surface: ["管理员每天都会把一张空白便签放在前台。", "这天便签仍然是空白的，收到便签的人却立刻改变了计划。"],
  truth: "便签使用的是隐形墨水，只有在特定光线下才能看到内容。管理员用它提醒熟悉暗号的人去检查当天的安全设备。",
  answerHint: "关键词：隐形墨水、便签、暗号、检查",
  questions: ["便签真的完全空白吗？", "这件事和暗号有关吗？", "有人需要检查设备吗？"],
  keywords: ["隐形墨水", "便签", "暗号", "设备"],
};

export async function generateSoupCase(excludedTitles: string[] = [], parseAttempt = 0): Promise<GeneratedSoupCase> {
  const apiKey = process.env.AGNES_API_KEY;
  if (!apiKey) throw new Error("AGNES_API_KEY is not configured");

  const response = await fetchWithRetry(`${AGNES_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: AGNES_MODEL,
      temperature: 0.85,
      max_tokens: 900,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: "你是中文海龟汤出题人。请创作一题适合手机端游玩的原创日常悬疑海龟汤，只返回合法 JSON，不要 Markdown 或代码围栏。汤面不能直接暴露真相；汤底必须能由是/不是问题逐步还原。字段必须是 title、surface、truth、answerHint、questions、keywords。surface 为 2-3 条汤面句子，questions 为 3-5 个可直接点击的引导问题，keywords 为 3-12 个线索关键词。内容避免血腥、违法细节、现实人物和敏感身份攻击。",
        },
        {
          role: "user",
          content: JSON.stringify({
            任务: "生成一道不要与既有题目重复的海龟汤",
            已有题目: excludedTitles,
            输出格式: {
              title: "题目标题",
              surface: ["汤面第一句", "汤面第二句"],
              truth: "完整汤底",
              answerHint: "关键词：关键词一、关键词二、关键词三",
              questions: ["引导问题一", "引导问题二", "引导问题三"],
              keywords: ["关键词一", "关键词二", "关键词三"],
            },
          }),
        },
      ],
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    const category = response.status >= 500 ? "AGNES_UPSTREAM_5XX" : response.status === 429 ? "AGNES_RATE_LIMIT" : "AGNES_UPSTREAM_4XX";
    throw new Error(`${category}: ${detail.slice(0, 240)}`);
  }

  const payload = await response.json();
  const root = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
  const choices = Array.isArray(root.choices) ? root.choices : [];
  const choice = choices[0] && typeof choices[0] === "object" ? choices[0] as Record<string, unknown> : {};
  const message = choice.message && typeof choice.message === "object" ? choice.message as Record<string, unknown> : {};
  const candidates = [extractCompletionText(payload), message.reasoning_content, message.reasoning, root.output_text, root.text]
    .filter((candidate): candidate is string => typeof candidate === "string" && candidate.trim().length > 0);
  if (candidates.length === 0) {
    console.warn("[Agnes] Empty generated soup case; using safe fallback");
    return safeFallbackSoupCase;
  }
  for (const candidate of candidates) {
    try {
      return normalizeGeneratedSoupCase(extractJson(candidate));
    } catch (error) {
      const reason = error instanceof Error ? error.message : "unknown parse error";
      console.warn(`[Agnes] Generated case candidate rejected: ${reason.slice(0, 180)}`);
      // Try the next provider field before returning a recoverable error.
    }
  }
  if (parseAttempt === 0) {
    console.warn("[Agnes] Retrying generated soup case after an unparseable response");
    return generateSoupCase(excludedTitles, 1);
  }
  console.warn("[Agnes] Invalid generated soup case after trying all response fields; using safe fallback");
  return safeFallbackSoupCase;
}
