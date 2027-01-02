import fs from "node:fs";
import path from "node:path";

export const AGENT_MAX_ITERATIONS = 12;
export const MIN_BUDGET_IDR = 100_000;
export const MAX_BUDGET_IDR = 10_000_000;
export const TOOL_TIMEOUT_MS = 10_000;
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
export const SESSION_COOKIE = "stokpilot_session";
export const PROMPT_VERSION = "v1.0";

/**
 * Semua model aktif Harouter (https://harouter.my.id/#models) — 22 model.
 * Urutan = prioritas provider: paling atas jadi utama, sisanya cadangan berurutan.
 * Bisa diganti lewat env HAROUTER_MODELS (dipisah koma).
 */
export const HAROUTER_DEFAULT_MODELS = [
  // Paling cepat & andal (uji 29 Des 2026; cocok untuk batas 30 dtk Netlify Functions)
  "Mercury-3",
  "sensenova-6.8-flash",
  "beam-1.0-contributor",
  "solar-mini-4.5",
  // Lolos uji plan (JSON) + tool calling, latensi sedang
  "deepseek-v4.1-flash-1017",
  "combo-all-model-uncensored",
  "glm-5.3",
  "fugu-max-v2.0",
  "glyph-cluster",
  "deepseek-v4.1-uncensored",
  "subq-savant-1.5-uncensored",
  "nemotron-3.5-super-vl",
  "subq-savant-1.5",
  // Lolos, tetapi plan lebih lama (>20 dtk saat uji)
  "crux-alpha",
  "deepseek-v4.1-flash-1214",
  "subq-savant-1.4-uncensored",
  "sensenova-6.8-uncensored",
  "flint-1.1",
  // Cadangan paling akhir: plan gagal/timeout saat uji
  "sensenova-6.9-flash",
  "subq-savant-1.4",
  "solar-mini-4.5-uncensored",
  "sensenova-6.9-uncensored",
] as const;

/** Cari file relatif terhadap root repo, baik cwd = apps/web maupun root repo. */
export function repoPath(...parts: string[]): string {
  const candidates = [
    path.resolve(process.cwd(), ...parts),
    path.resolve(process.cwd(), "..", "..", ...parts),
    path.resolve(process.cwd(), "..", ...parts),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`Berkas tidak ditemukan: ${parts.join("/")} (cwd=${process.cwd()})`);
}

export function demoCredentials() {
  return {
    email: process.env.DEMO_EMAIL || "demo@stokpilot.local",
    password: process.env.DEMO_PASSWORD || "demo1234",
  };
}

/**
 * Login demo tanpa kredensial (`{"demo":true}`) hanya boleh aktif bila
 * `ALLOW_DEMO_LOGIN=1` di produksi; di luar produksi tetap aktif untuk pengembangan.
 * Set `ALLOW_DEMO_LOGIN=0` untuk menutup pintu demo di deployment (audit AAI001-1/012-1).
 */
export function allowDemoLogin(): boolean {
  const flag = (process.env.ALLOW_DEMO_LOGIN || "").toLowerCase();
  if (flag === "1" || flag === "true") return true;
  if (flag === "0" || flag === "false") return false;
  return process.env.NODE_ENV !== "production";
}

/**
 * Persetujuan PO dari sesi demo (checker) ditolak kecuali `ALLOW_DEMO_APPROVE=1`.
 * Default: sesi demo hanya boleh melihat draf (audit AAI012-1).
 */
export function allowDemoApprove(): boolean {
  const flag = (process.env.ALLOW_DEMO_APPROVE || "").toLowerCase();
  return flag === "1" || flag === "true";
}

export function supabaseAuthConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export type AgentMode = "deterministic" | "llm";

/** AGENT_MODE=auto (default): pakai LLM bila ada API key, else mode deterministik. */
export function agentMode(): AgentMode {
  const mode = (process.env.AGENT_MODE || "auto").toLowerCase();
  if (mode === "deterministic") return "deterministic";
  if (mode === "llm") return "llm";
  const hasKey = Boolean(
    process.env.GEMINI_API_KEY ||
      process.env.GROQ_API_KEY ||
      process.env.CIPROUTER_API_KEY ||
      process.env.HAROUTER_API_KEY,
  );
  return hasKey ? "llm" : "deterministic";
}

function parseModelList(raw: string | undefined, fallback: readonly string[]): string[] {
  const list = (raw ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return [...new Set(list.length ? list : fallback)];
}

export function llmConfig() {
  return {
    geminiKey: process.env.GEMINI_API_KEY || "",
    groqKey: process.env.GROQ_API_KEY || "",
    geminiModel: process.env.GEMINI_MODEL || "gemini-2.5-flash",
    /** Opsional: endpoint OpenAI-compatible Gemini (mis. https://generativelanguage.googleapis.com/v1beta/openai). */
    geminiBaseUrl: (process.env.GEMINI_BASE_URL || "").replace(/\/+$/, ""),
    groqModel: process.env.GROQ_MODEL || "llama-3.3-70b-versatile",
    /** CipRouter: gateway OpenAI-compatible (satu API key untuk banyak model). */
    ciprouterKey: process.env.CIPROUTER_API_KEY || "",
    ciprouterBaseUrl: (process.env.CIPROUTER_BASE_URL || "https://ciprouter.com/v1").replace(/\/$/, ""),
    ciprouterModel: process.env.CIPROUTER_MODEL || "solar-mini-4-5",
    ciprouterFallbackModel:
      process.env.CIPROUTER_FALLBACK_MODEL === undefined ? "qwen-3.8-27b" : process.env.CIPROUTER_FALLBACK_MODEL,
    /** Harouter: gateway OpenAI-compatible terpisah, tiap model di HAROUTER_MODELS jadi provider terpisah. */
    harouterKey: process.env.HAROUTER_API_KEY || "",
    harouterBaseUrl: (process.env.HAROUTER_BASE_URL || "https://api.harouter.my.id/v1").replace(/\/$/, ""),
    harouterModels: parseModelList(process.env.HAROUTER_MODELS, HAROUTER_DEFAULT_MODELS),
  };
}

export function supplierHubConfig() {
  return {
    url: (process.env.SUPPLIER_HUB_URL || "").replace(/\/$/, ""),
    apiKey: process.env.SUPPLIER_HUB_API_KEY || "",
  };
}

export function emailConfig() {
  return {
    resendKey: process.env.RESEND_API_KEY || "",
    from: process.env.PO_FROM_EMAIL || "StokPilot <onboarding@resend.dev>",
    inbox: process.env.PO_SANDBOX_INBOX || "",
    discordWebhook: process.env.DISCORD_WEBHOOK_URL || "",
  };
}
