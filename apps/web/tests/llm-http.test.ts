import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { createDefaultProviders, OpenAiCompatibleProvider, _test } from "../lib/agent/llm";
import { HAROUTER_DEFAULT_MODELS } from "../lib/config";

describe("OpenAiCompatibleProvider (Groq/Harouter)", () => {
  let server: http.Server;
  let baseUrl = "";
  const requests: { url: string; auth?: string; body: any }[] = [];
  let mode: "ok" | "rate" = "ok";

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        const body = raw ? JSON.parse(raw) : {};
        requests.push({ url: req.url || "", auth: req.headers.authorization, body });
        if (mode === "rate") {
          res.writeHead(429, { "Content-Type": "application/json" }).end('{"error":{"code":"capacity_exhausted"}}');
          return;
        }
        if (body.response_format?.type === "json_object") {
          res.writeHead(200, { "Content-Type": "application/json" }).end(
            JSON.stringify({
              choices: [{ message: { role: "assistant", content: '```json\n{"plan":["Cek stok","Hitung restock","Buat draf"]}\n```' } }],
              usage: { prompt_tokens: 12, completion_tokens: 8 },
            }),
          );
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" }).end(
          JSON.stringify({
            choices: [
              {
                message: {
                  role: "assistant",
                  content: null,
                  tool_calls: [
                    { id: "c1", type: "function", function: { name: "search_supplier_offers", arguments: '{"sku":"BR05","qty":12}' } },
                    { id: "c2", type: "function", function: { name: "search_supplier_offers", arguments: '{"sku":"GP01","qty":21}' } },
                  ],
                },
              },
            ],
            usage: { prompt_tokens: 300, completion_tokens: 40 },
          }),
        );
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("mengirim Bearer key, model, 8 tools, temperature 0.2, dan mem-parse banyak tool_calls", async () => {
    requests.length = 0;
    mode = "ok";
    const provider = new OpenAiCompatibleProvider("harouter", "key-uji", "deepseek-v4.1-flash-1017", baseUrl, 5000);
    const decision = await provider.decide({
      instruction: "Siapkan restock.",
      budgetIdr: 3_000_000,
      plan: ["a", "b", "c"],
      iteration: 4,
      maxIterations: 12,
      observations: [],
      humanMessages: [],
    });
    expect(decision.calls).toEqual([
      { name: "search_supplier_offers", args: { sku: "BR05", qty: 12 } },
      { name: "search_supplier_offers", args: { sku: "GP01", qty: 21 } },
    ]);
    expect(decision.tokensIn).toBe(300);
    expect(decision.tokensOut).toBe(40);
    const req = requests[0];
    expect(req.url).toBe("/v1/chat/completions");
    expect(req.auth).toBe("Bearer key-uji");
    expect(req.body.model).toBe("deepseek-v4.1-flash-1017");
    expect(req.body.temperature).toBe(0.2);
    expect(req.body.tools).toHaveLength(8);
    expect(req.body.tool_choice).toBe("auto");
    expect(req.body.messages[0].role).toBe("system");
    expect(req.body.messages[0].content).toContain("StokPilot (prompt v1.0)");
  });

  it("mem-parse rencana JSON (termasuk code fence) dari response_format json_object", async () => {
    requests.length = 0;
    mode = "ok";
    const provider = new OpenAiCompatibleProvider("harouter", "key-uji", "deepseek-v4.1-flash-1017", baseUrl, 5000);
    const plan = await provider.generatePlan({ instruction: "Restock", budgetIdr: 3_000_000, storeSummary: "48 SKU" });
    expect(plan.plan).toEqual(["Cek stok", "Hitung restock", "Buat draf"]);
    expect(plan.tokensIn).toBe(12);
    expect(requests[0].body.response_format).toEqual({ type: "json_object" });
  });

  it("melempar error saat gateway membalas 429 (memicu fallback di router)", async () => {
    mode = "rate";
    const provider = new OpenAiCompatibleProvider("harouter", "key-uji", "deepseek-v4.1-flash-1017", baseUrl, 5000);
    await expect(
      provider.decide({
        instruction: "x",
        budgetIdr: 100_000,
        plan: [],
        iteration: 1,
        maxIterations: 12,
        observations: [],
        humanMessages: [],
      }),
    ).rejects.toThrow(/harouter 429/);
    mode = "ok";
    expect(_test.parsePlanText('{"plan":["a","b","c"]}')).toHaveLength(3);
  });
});

describe("createDefaultProviders: CipRouter terpisah + semua model Harouter", () => {
  const keys = [
    "GEMINI_API_KEY",
    "GEMINI_BASE_URL",
    "GEMINI_MODEL",
    "GROQ_API_KEY",
    "CIPROUTER_API_KEY",
    "CIPROUTER_BASE_URL",
    "CIPROUTER_MODEL",
    "CIPROUTER_FALLBACK_MODEL",
    "HAROUTER_API_KEY",
    "HAROUTER_BASE_URL",
    "HAROUTER_MODELS",
  ] as const;
  let saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
    for (const k of keys) delete process.env[k];
  });

  afterEach(() => {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it("tanpa HAROUTER_MODELS → 22 model aktif Harouter jadi 22 provider terpisah", () => {
    process.env.HAROUTER_API_KEY = "sk-rmk-uji";
    const providers = createDefaultProviders();
    expect(providers).toHaveLength(22);
    expect(providers.map((p) => p.name)).toEqual(HAROUTER_DEFAULT_MODELS.map((m) => `harouter:${m}`));
    expect(new Set(providers.map((p) => p.name)).size).toBe(22);
    const first = providers[0] as any;
    expect(first.baseUrl).toBe("https://api.harouter.my.id/v1");
    expect(first.model).toBe(HAROUTER_DEFAULT_MODELS[0]);
    expect(first.model).toBe("Mercury-3");
    expect((providers.find((p) => p.name === "harouter:glm-5.3") as any).model).toBe("glm-5.3");
  });

  it("CipRouter dan Harouter terdaftar terpisah; HAROUTER_MODELS kustom dipakai berurutan", () => {
    process.env.CIPROUTER_API_KEY = "cip-uji";
    process.env.HAROUTER_API_KEY = "sk-rmk-uji";
    process.env.HAROUTER_MODELS = "glm-5.3, solar-mini-4.5 , glm-5.3";
    const providers = createDefaultProviders();
    expect(providers.map((p) => p.name)).toEqual([
      "ciprouter",
      "ciprouter-fallback",
      "harouter:glm-5.3",
      "harouter:solar-mini-4.5",
    ]);
    const cip = providers[0] as any;
    expect(cip.baseUrl).toBe("https://ciprouter.com/v1");
    expect(cip.model).toBe("solar-mini-4-5");
    expect((providers[1] as any).model).toBe("qwen-3.8-27b");
    expect((providers[2] as any).baseUrl).toBe("https://api.harouter.my.id/v1");
  });

  it("GEMINI_BASE_URL diisi + provider gemini memakai endpoint OpenAI-compatible", () => {
    process.env.GEMINI_API_KEY = "AQ.uji";
    process.env.GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/";
    process.env.GEMINI_MODEL = "gemini-3.5-flash-lite";
    const providers = createDefaultProviders();
    expect(providers.map((p) => p.name)).toEqual(["gemini"]);
    const gemini = providers[0] as any;
    expect(gemini.baseUrl).toBe("https://generativelanguage.googleapis.com/v1beta/openai");
    expect(gemini.model).toBe("gemini-3.5-flash-lite");
  });

  it("hanya CIPROUTER_API_KEY → hanya provider CipRouter", () => {
    process.env.CIPROUTER_API_KEY = "cip-uji";
    expect(createDefaultProviders().map((p) => p.name)).toEqual(["ciprouter", "ciprouter-fallback"]);
  });

  it("tanpa API key → tidak ada provider", () => {
    expect(createDefaultProviders()).toEqual([]);
  });
});
