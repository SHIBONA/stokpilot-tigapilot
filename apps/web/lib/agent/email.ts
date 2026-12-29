import { emailConfig, TOOL_TIMEOUT_MS } from "../config";

export type PoEmailInput = {
  id: string;
  supplier_name: string;
  total_idr: number;
  confirmation_no: string;
  items: { sku: string; name: string; qty: number; unit_price_idr: number; subtotal_idr: number }[];
};

export type MailResult = {
  message_id: string | null;
  mode: "resend" | "simulated";
  error?: string;
};

export interface Mailer {
  mode: "resend" | "simulated";
  sendPurchaseOrder(po: PoEmailInput): Promise<MailResult>;
}

function rupiah(value: number) {
  return "Rp" + Math.round(value).toLocaleString("id-ID");
}

export function poEmailText(po: PoEmailInput): string {
  const lines = po.items.map(
    (item) => `- ${item.sku} ${item.name}: ${item.qty} × ${rupiah(item.unit_price_idr)} = ${rupiah(item.subtotal_idr)}`,
  );
  return [
    `Purchase Order ${po.id}`,
    `Pemasok: ${po.supplier_name}`,
    `Konfirmasi Supplier Hub: ${po.confirmation_no}`,
    "",
    "Item:",
    ...lines,
    "",
    `Total: ${rupiah(po.total_idr)}`,
    "",
    "Dikirim oleh StokPilot setelah disetujui pemilik toko. Data sintetis untuk demo.",
  ].join("\n");
}

export class ResendMailer implements Mailer {
  mode = "resend" as const;
  constructor(
    private apiKey = emailConfig().resendKey,
    private from = emailConfig().from,
    private inbox = emailConfig().inbox,
    private timeoutMs = TOOL_TIMEOUT_MS,
  ) {}

  async sendPurchaseOrder(po: PoEmailInput): Promise<MailResult> {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: this.from,
        to: [this.inbox],
        subject: `PO ${po.id.slice(0, 8).toUpperCase()} — ${po.supplier_name} (${rupiah(po.total_idr)})`,
        text: poEmailText(po) + `\n\nEmail dikirim ke inbox sandbox tim: ${this.inbox}`,
      }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new Error(`Resend ${response.status}: ${body.slice(0, 200)}`);
    }
    const data = (await response.json()) as { id?: string };
    if (!data.id) throw new Error("Resend tidak mengembalikan message id");
    return { message_id: data.id, mode: "resend" };
  }
}

/** Tanpa RESEND_API_KEY: email ditandai simulasi (message id berawalan sim-). */
export class SimulatedMailer implements Mailer {
  mode = "simulated" as const;
  async sendPurchaseOrder(po: PoEmailInput): Promise<MailResult> {
    return { message_id: `sim-email-${po.id.slice(0, 8)}`, mode: "simulated" };
  }
}

export function defaultMailer(): Mailer {
  const cfg = emailConfig();
  return cfg.resendKey && cfg.inbox ? new ResendMailer(cfg.resendKey, cfg.from, cfg.inbox) : new SimulatedMailer();
}

export async function notifyDiscord(content: string): Promise<{ sent: boolean; error?: string }> {
  const url = emailConfig().discordWebhook;
  if (!url) return { sent: false };
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: content.slice(0, 1900) }),
      signal: AbortSignal.timeout(TOOL_TIMEOUT_MS),
    });
    if (!response.ok) return { sent: false, error: `Discord ${response.status}` };
    return { sent: true };
  } catch (error) {
    return { sent: false, error: error instanceof Error ? error.message : String(error) };
  }
}
