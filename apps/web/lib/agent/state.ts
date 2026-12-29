import type { DraftRevisionItem, OfferMap } from "../analytics";

export type Observation = { tool: string; args?: unknown; result: unknown };

export type RunState = {
  /** Tahap script deterministik (0..5). */
  stage?: number;
  iterations?: number;
  observations?: Observation[];
  offers_by_sku?: OfferMap;
  /** Item draf terakhir (untuk revisi setelah penolakan). */
  last_items?: (DraftRevisionItem & { subtotal_idr?: number; category?: string; priority?: string })[];
  human_messages?: string[];
  revision_count?: number;
  llm?: { active?: string; failures?: number; switched?: boolean };
  deterministic?: boolean;
  plan_text?: string;
};

export type AgentContext = {
  db: import("../db").Db;
  ownerId: string;
  suppliers: import("./suppliers").SupplierClient;
  mailer: import("./email").Mailer;
  mode?: import("../config").AgentMode;
  /** Override provider LLM (dipakai test); default dibuat dari env. */
  providers?: import("./llm").LlmProvider[];
  now?: () => Date;
};

export const STAGE = {
  INVENTORY: 0,
  SALES: 1,
  RESTOCK: 2,
  OFFERS: 3,
  DRAFT: 4,
  REVISION: 5,
  REPORT: 6,
} as const;
