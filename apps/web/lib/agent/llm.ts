import { FunctionCallingConfigMode, GoogleGenAI, Type } from "@google/genai";
import { llmConfig, TOOL_TIMEOUT_MS } from "../config";
import { buildDecidePrompt, buildPlanPrompt, PLAN_SYSTEM_PROMPT, SYSTEM_PROMPT } from "./prompts";
import { TOOL_DESCRIPTIONS, TOOL_JSON_SCHEMAS, TOOL_NAMES, type JsonSchema } from "./schemas";

export type LlmUsage = { tokensIn: number; tokensOut: number };

export type PlanRequest = { instruction: string; budgetIdr: number; storeSummary: string };

export type DecideRequest = {
  instruction: string;
  budgetIdr: number;
  plan: string[];
  iteration: number;
  maxIterations: number;
  observations: { tool: string; args?: unknown; result: unknown }[];
  humanMessages: string[];
};

export type PlannedCall = { name: string; args: unknown };

export interface LlmProvider {
  /** "gemini" | "groq" | "ciprouter" | "ciprouter-fallback" | "harouter:<model>" (bebas, dicatat di agent_runs.provider). */
  name: string;
  generatePlan(req: PlanRequest): Promise<{ plan: string[] } & LlmUsage>;
  decide(req: DecideRequest): Promise<{ calls: PlannedCall[]; text?: string } & LlmUsage>;
}

export type LlmState = { active?: string; failures?: number; switched?: boolean };

export type LlmCallOptions = {
  /** Batas waktu total untuk seluruh rangkaian percobaan (ms). Default: FALLBACK_BUDGET_MS. */
  budgetMs?: number;
  /** Dipanggil sebelum setiap percobaan dengan sisa waktu (ms) agar percobaan tidak melewati batas. */
  onAttempt?: (provider: LlmProvider, attempt: number, timeoutMs: number) => void;
};

/** Batas waktu satu panggilan LLM; dipakai invokeWithFallback agar tiap percobaan dipotong sesuai sisa anggaran. */
export type TimeoutAwareProvider = LlmProvider & {
  setTimeoutMs?: (ms: number) => void;
  resetTimeout?: () => void;
};

export class LlmUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LlmUnavailableError";
  }
}

function parsePlanText(text: string): string[] {
  const cleaned = text.replace(/```(?:json)?/gi, "").trim();
  let data: unknown;
  try {
    data = JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    if (!match) throw new Error("Rencana LLM bukan JSON yang valid");
    data = JSON.parse(match[0]);
  }
  const raw = Array.isArray(data) ? data : (data as { plan?: unknown })?.plan;
  if (!Array.isArray(raw)) throw new Error("Rencana LLM tidak memuat array plan");
  const plan = raw.filter((s): s is string => typeof s === "string" && s.trim().length > 0).map((s) => s.trim());
  if (plan.length < 3 || plan.length > 8) throw new Error(`Rencana LLM harus 3–6 langkah (diterima ${plan.length})`);
  return plan.slice(0, 6);
}

function typeMap(type: string): Type {
  switch (type) {
    case "object":
      return Type.OBJECT;
    case "array":
      return Type.ARRAY;
    case "integer":
      return Type.INTEGER;
    case "number":
      return Type.NUMBER;
    case "boolean":
      return Type.BOOLEAN;
    default:
      return Type.STRING;
  }
}

/** Konversi skema JSON tool ke Schema Gemini (OpenAPI subset). */
export function toGeminiSchema(schema: JsonSchema): any {
  const out: any = { type: typeMap(schema.type) };
  if (schema.description) out.description = schema.description;
  if (schema.enum) out.enum = schema.enum;
  if (schema.minimum !== undefined) out.minimum = schema.minimum;
  if (schema.maximum !== undefined) out.maximum = schema.maximum;
  if (schema.required && schema.required.length) out.required = schema.required;
  if (schema.properties) {
    out.properties = Object.fromEntries(
      Object.entries(schema.properties).map(([key, value]) => [key, toGeminiSchema(value)]),
    );
  }
  if (schema.items) out.items = toGeminiSchema(schema.items);
  return out;
}

export class GeminiProvider implements LlmProvider {
  name = "gemini" as const;
  private ai: GoogleGenAI;
  private declarations = TOOL_NAMES.map((name) => ({
    name,
    description: TOOL_DESCRIPTIONS[name],
    parameters: toGeminiSchema(TOOL_JSON_SCHEMAS[name]),
  }));

  constructor(
    apiKey: string,
    private model = llmConfig().geminiModel,
  ) {
    this.ai = new GoogleGenAI({ apiKey });
  }

  async generatePlan(req: PlanRequest): Promise<{ plan: string[] } & LlmUsage> {
    const response = await this.ai.models.generateContent({
      model: this.model,
      contents: buildPlanPrompt(req),
      config: {
        systemInstruction: PLAN_SYSTEM_PROMPT,
        temperature: 0.2,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: { plan: { type: Type.ARRAY, items: { type: Type.STRING } } },
          required: ["plan"],
        },
      },
    });
    const plan = parsePlanText(response.text ?? "");
    const usage = response.usageMetadata;
    return {
      plan,
      tokensIn: usage?.promptTokenCount ?? 0,
      tokensOut: usage?.candidatesTokenCount ?? 0,
    };
  }

  async decide(req: DecideRequest): Promise<{ calls: PlannedCall[]; text?: string } & LlmUsage> {
    const response = await this.ai.models.generateContent({
      model: this.model,
      contents: buildDecidePrompt(req),
      config: {
        systemInstruction: SYSTEM_PROMPT,
        temperature: 0.2,
        tools: [{ functionDeclarations: this.declarations }],
        toolConfig: { functionCallingConfig: { mode: FunctionCallingConfigMode.AUTO } },
      },
    });
    const calls: PlannedCall[] = (response.functionCalls ?? [])
      .filter((c) => typeof c.name === "string" && c.name.length > 0)
      .map((c) => ({ name: c.name as string, args: c.args ?? {} }));
    const usage = response.usageMetadata;
    return {
      calls,
      text: response.text ?? undefined,
      tokensIn: usage?.promptTokenCount ?? 0,
      tokensOut: usage?.candidatesTokenCount ?? 0,
    };
  }
}

/** Provider OpenAI-compatible (Groq, CipRouter, Harouter, atau gateway lain): chat/completions + tool calling. */
export class OpenAiCompatibleProvider implements LlmProvider {
  private baseTimeoutMs: number;
  private timeoutMs: number;
  constructor(
    public name: string,
    private apiKey: string,
    private model: string,
    private baseUrl = "https://api.groq.com/openai/v1",
    timeoutMs = 60_000,
  ) {
    this.baseTimeoutMs = timeoutMs;
    this.timeoutMs = timeoutMs;
  }

  /** Atur timeout untuk percobaan berikutnya (dipanggil router fallback sesuai sisa anggaran waktu). */
  setTimeoutMs(ms: number) {
    this.timeoutMs = Math.max(1000, Math.min(ms, this.baseTimeoutMs));
  }

  /** Kembalikan ke timeout dasar. */
  resetTimeout() {
    this.timeoutMs = this.baseTimeoutMs;
  }

  private async chat(body: Record<string, unknown>): Promise<any> {
    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: this.model, temperature: 0.2, ...body }),
      signal: AbortSignal.timeout(Math.max(1000, this.timeoutMs)),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(`${this.name} ${response.status}: ${text.slice(0, 200)}`);
    }
    const data = await response.json();
    if (!data?.choices?.[0]?.message) throw new Error(`Respons ${this.name} tidak memuat pilihan`);
    return data;
  }

  async generatePlan(req: PlanRequest): Promise<{ plan: string[] } & LlmUsage> {
    const data = await this.chat({
      messages: [
        { role: "system", content: PLAN_SYSTEM_PROMPT },
        { role: "user", content: buildPlanPrompt(req) },
      ],
      response_format: { type: "json_object" },
    });
    const plan = parsePlanText(String(data.choices[0].message.content ?? ""));
    return {
      plan,
      tokensIn: Number(data.usage?.prompt_tokens ?? 0),
      tokensOut: Number(data.usage?.completion_tokens ?? 0),
    };
  }

  async decide(req: DecideRequest): Promise<{ calls: PlannedCall[]; text?: string } & LlmUsage> {
    const tools = TOOL_NAMES.map((name) => ({
      type: "function",
      function: { name, description: TOOL_DESCRIPTIONS[name], parameters: TOOL_JSON_SCHEMAS[name] },
    }));
    const data = await this.chat({
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: buildDecidePrompt(req) },
      ],
      tools,
      tool_choice: "auto",
    });
    // (timeout diatur invokeWithFallback lewat setTimeoutMs sebelum setiap percobaan)
    const message = data.choices[0].message;
    const calls: PlannedCall[] = (message.tool_calls ?? [])
      .map((call: any) => {
        let args: unknown = {};
        try {
          args = JSON.parse(call.function?.arguments || "{}");
        } catch {
          args = {};
        }
        return { name: String(call.function?.name ?? ""), args };
      })
      .filter((c: PlannedCall) => c.name.length > 0);
    return {
      calls,
      text: typeof message.content === "string" ? message.content : undefined,
      tokensIn: Number(data.usage?.prompt_tokens ?? 0),
      tokensOut: Number(data.usage?.completion_tokens ?? 0),
    };
  }
}

/**
 * Provider default sesuai env (urut prioritas utama → cadangan):
 * Gemini (bila ada key) → Groq (bila ada key) → CipRouter (bila ada key; model utama + model cadangan)
 * → semua model Harouter (HAROUTER_MODELS, default 22 model aktif di https://harouter.my.id/#models).
 * CipRouter dan Harouter gateway terpisah; tiap model Harouter jadi provider "harouter:<model>".
 */
export function createDefaultProviders(): LlmProvider[] {
  const cfg = llmConfig();
  const providers: LlmProvider[] = [];
  if (cfg.geminiKey) {
    // GEMINI_BASE_URL diisi -> pakai endpoint OpenAI-compatible Gemini (chat/completions + tool calling).
    providers.push(
      cfg.geminiBaseUrl
        ? new OpenAiCompatibleProvider("gemini", cfg.geminiKey, cfg.geminiModel, cfg.geminiBaseUrl)
        : new GeminiProvider(cfg.geminiKey, cfg.geminiModel),
    );
  }
  if (cfg.groqKey) providers.push(new OpenAiCompatibleProvider("groq", cfg.groqKey, cfg.groqModel));
  if (cfg.ciprouterKey) {
    // Timeout 18 dtk: cukup untuk model cepat CipRouter, dan total 2 percobaan + cadangan
    // tetap di bawah maxDuration 60 dtk route step.
    providers.push(
      new OpenAiCompatibleProvider(
        "ciprouter",
        cfg.ciprouterKey,
        cfg.ciprouterModel,
        cfg.ciprouterBaseUrl,
        CIPROUTER_TIMEOUT_MS,
      ),
    );
    if (cfg.ciprouterFallbackModel && cfg.ciprouterFallbackModel !== cfg.ciprouterModel) {
      providers.push(
        new OpenAiCompatibleProvider(
          "ciprouter-fallback",
          cfg.ciprouterKey,
          cfg.ciprouterFallbackModel,
          cfg.ciprouterBaseUrl,
          CIPROUTER_TIMEOUT_MS,
        ),
      );
    }
  }
  if (cfg.harouterKey) {
    for (const model of cfg.harouterModels) {
      providers.push(
        new OpenAiCompatibleProvider(
          `harouter:${model}`,
          cfg.harouterKey,
          model,
          cfg.harouterBaseUrl,
          HAROUTER_TIMEOUT_MS,
        ),
      );
    }
  }
  return providers;
}

/** Timeout per panggilan: di bawah batas 30 dtk fungsi sinkron Netlify (termasuk retry + fallback). */
const CIPROUTER_TIMEOUT_MS = 10_000;
/** Timeout per panggilan Harouter. Bisa diatur lewat env HAROUTER_TIMEOUT_MS. */
const HAROUTER_TIMEOUT_MS = Number(process.env.HAROUTER_TIMEOUT_MS) || 12_000;
/** Batas total waktu seluruh percobaan berantai sebelum menyerah (di bawah 30 dtk Netlify). */
const FALLBACK_BUDGET_MS = Number(process.env.FALLBACK_BUDGET_MS) || 25_000;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Jalankan panggilan LLM dengan aturan fallback:
 * - Provider utama dicoba; gagal 2× berturut-turut → beralih ke provider cadangan untuk seterusnya.
 * - Jika provider cadangan gagal (atau tidak ada) → LlmUnavailableError (run FAILED).
 */
async function invokeWithFallback<T extends LlmUsage>(
  providers: LlmProvider[],
  state: LlmState,
  call: (provider: LlmProvider) => Promise<T>,
  opts: LlmCallOptions = {},
): Promise<T & { provider: string; state: LlmState }> {
  if (providers.length === 0) {
    throw new LlmUnavailableError(
      "API LLM belum dikonfigurasi (GEMINI_API_KEY / GROQ_API_KEY / CIPROUTER_API_KEY / HAROUTER_API_KEY kosong).",
    );
  }
  const primary = providers[0];
  const errors: string[] = [];
  const startedAt = Date.now();
  const budgetMs = opts.budgetMs ?? FALLBACK_BUDGET_MS;
  const timeoutFor = (provider: LlmProvider) => {
    const remaining = budgetMs - (Date.now() - startedAt);
    if (remaining < 1500) return 0;
    let base = 10_000;
    if (provider.name === "harouter" || provider.name.startsWith("harouter:")) base = HAROUTER_TIMEOUT_MS;
    else if (provider.name === "ciprouter" || provider.name === "ciprouter-fallback") base = CIPROUTER_TIMEOUT_MS;
    return Math.max(1500, Math.min(base, remaining));
  };
  const setProviderTimeout = (provider: LlmProvider, ms: number) => {
    const p = provider as TimeoutAwareProvider;
    if (typeof p.setTimeoutMs === "function") p.setTimeoutMs(ms);
  };
  const runAttempt = async (provider: LlmProvider, attempt: number) => {
    const timeoutMs = timeoutFor(provider);
    if (timeoutMs <= 0) throw new Error(`anggaran waktu ${budgetMs / 1000} dtk habis`);
    setProviderTimeout(provider, timeoutMs);
    opts.onAttempt?.(provider, attempt, timeoutMs);
    try {
      return await call(provider);
    } finally {
      const p = provider as TimeoutAwareProvider;
      if (typeof p.resetTimeout === "function") p.resetTimeout();
    }
  };

  if (state.switched && state.active) {
    const active = providers.find((p) => p.name === state.active) ?? providers[providers.length - 1];
    let activeError: unknown;
    for (let attempt = 1; attempt <= 2 && timeoutFor(active) > 0; attempt++) {
      try {
        const result = await runAttempt(active, attempt);
        return { ...result, provider: active.name, state: { active: active.name, failures: 0, switched: true } };
      } catch (error) {
        activeError = error;
        errors.push(`${active.name} percobaan ${attempt}: ${messageOf(error)}`);
      }
    }
    throw new LlmUnavailableError(
      `Provider cadangan ${active.name} gagal: ${messageOf(activeError)} (${budgetMs / 1000} dtk)`,
    );
  }

  let failures = state.failures ?? 0;
  let lastError: unknown;
  while (failures < 2 && timeoutFor(primary) > 0) {
    try {
      const result = await runAttempt(primary, failures + 1);
      return { ...result, provider: primary.name, state: { active: primary.name, failures: 0, switched: false } };
    } catch (error) {
      failures++;
      lastError = error;
      errors.push(`${primary.name} percobaan ${failures}: ${messageOf(error)}`);
    }
  }
  for (const fallback of providers.slice(1)) {
    if (timeoutFor(fallback) <= 0) {
      errors.push(`batas waktu ${budgetMs / 1000} dtk tercapai`);
      break;
    }
    try {
      const result = await runAttempt(fallback, 1);
      return {
        ...result,
        provider: fallback.name,
        state: { active: fallback.name, failures: 0, switched: true },
      };
    } catch (error) {
      lastError = error;
      errors.push(`${fallback.name}: ${messageOf(error)}`);
    }
  }
  const chain = providers.map((p) => p.name).join(" → ");
  const detail = errors.length ? ` — ${errors.join(" | ")}` : "";
  throw new LlmUnavailableError(`LLM gagal (${chain}): ${messageOf(lastError)}${detail}`.slice(0, 900));
}

export async function callPlanWithFallback(
  providers: LlmProvider[],
  state: LlmState,
  req: PlanRequest,
  opts: LlmCallOptions = {},
) {
  return invokeWithFallback(providers, state, (p) => p.generatePlan(req), opts);
}

export async function callDecideWithFallback(
  providers: LlmProvider[],
  state: LlmState,
  req: DecideRequest,
  opts: LlmCallOptions = {},
) {
  return invokeWithFallback(providers, state, (p) => p.decide(req), opts);
}

export const _test = { parsePlanText, TOOL_TIMEOUT_MS };
