import type { Offer, OfferMap, RestockItem } from "./types";
import { roundUpToPack, rupiah } from "./forecast";

export type SelectedItem = RestockItem & {
  supplier_id: string;
  supplier_name: string;
  unit_price_idr: number;
  subtotal_idr: number;
  partial: boolean;
  offers: Offer[];
};

export type DraftRevisionItem = {
  sku: string;
  name: string;
  qty: number;
  pack_size: number;
  moq: number;
  unit_price_idr: number;
  supplier_id: string;
  supplier_name: string;
  rationale: string;
  offers?: Offer[];
};

const STOPWORDS = new Set([
  "kurangi","jumlah","barang","terlalu","mahal","jangan","tidak","cukup","sedikit","dulu","saja",
  "untuk","dengan","yang","dari","ini","itu","agar","minta","revisi","tolong","banyak","sedikit",
  "minta","ganti","pemasok","supplier","anggaran","harga","lebih","murah","hemat","biaya","jangan",
]);

export function sortOffers(offers: Offer[]): Offer[] {
  return [...offers].sort(
    (a, b) =>
      a.unit_price_idr - b.unit_price_idr ||
      a.lead_time_days - b.lead_time_days ||
      a.supplier_id.localeCompare(b.supplier_id),
  );
}

/**
 * Pilih penawaran untuk satu item:
 * 1) termurah yang memenuhi qty ≥ MOQ dan stok ≥ qty;
 * 2) bila tidak ada, tiap pemasok dihitung qty terdekat yang sanggup dipenuhinya (kelipatan pack, antara
 *    MOQ dan stok), lalu diambil yang rasionya paling dekat ke kebutuhan; seri → termurah.
 */
export function chooseOffer(
  offers: Offer[],
  desiredQty: number,
  packSize: number,
): { offer: Offer; qty: number; partial: boolean } | null {
  const sorted = sortOffers(offers);
  const full = sorted.find((o) => desiredQty >= o.moq && o.stock_available >= desiredQty);
  if (full) return { offer: full, qty: desiredQty, partial: false };

  const pack = Math.max(1, packSize);
  const distance = (qty: number) => Math.max(qty / desiredQty, desiredQty / qty);
  const best = sorted
    .map((offer) => {
      const maxQty = Math.floor(offer.stock_available / pack) * pack;
      return { offer, qty: Math.min(Math.max(desiredQty, roundUpToPack(offer.moq, pack)), maxQty) };
    })
    .filter(({ offer, qty }) => qty > 0 && qty >= offer.moq)
    .sort((a, b) => distance(a.qty) - distance(b.qty))[0];
  return best ? { ...best, partial: best.qty < desiredQty } : null;
}

/** Pilih pemasok untuk semua item lalu pastikan total belanja ≤ anggaran. */
export function selectSuppliersWithinBudget(
  items: RestockItem[],
  offers: OfferMap,
  budgetIdr: number,
): { selected: SelectedItem[]; skipped: { sku: string; name: string; reason: string }[]; total_idr: number } {
  let remaining = Math.max(0, Math.round(budgetIdr));
  const selected: SelectedItem[] = [];
  const skipped: { sku: string; name: string; reason: string }[] = [];

  for (const item of items) {
    const skuOffers = sortOffers(offers[item.sku] ?? []);
    if (skuOffers.length === 0) {
      skipped.push({ sku: item.sku, name: item.name, reason: "Belum ada penawaran pemasok yang tersedia." });
      continue;
    }
    const choice = chooseOffer(skuOffers, item.qty, item.pack_size);
    if (!choice) {
      skipped.push({ sku: item.sku, name: item.name, reason: "Stok pemasok tidak mencukupi MOQ." });
      continue;
    }
    const { offer } = choice;
    let qty = choice.qty;
    const minOrder = roundUpToPack(offer.moq, item.pack_size);
    const pack = Math.max(1, item.pack_size);
    let budgetReduced = false;
    while (qty * offer.unit_price_idr > remaining && qty - pack >= minOrder) {
      qty -= pack;
      budgetReduced = true;
    }
    const subtotal = qty * offer.unit_price_idr;
    if (subtotal > remaining) {
      skipped.push({
        sku: item.sku,
        name: item.name,
        reason: `Memerlukan ${rupiah(subtotal)}, melebihi sisa anggaran ${rupiah(remaining)}.`,
      });
      continue;
    }
    const notes: string[] = [];
    if (choice.partial) notes.push("Parsial: stok pemasok terbatas.");
    if (qty > item.qty) notes.push(`Qty dinaikkan dari ${item.qty} ke minimal order pemasok.`);
    if (budgetReduced) notes.push("Qty dikurangi agar sesuai anggaran.");
    const rationale = notes.length ? `${item.rationale} ${notes.join(" ")}` : item.rationale;
    selected.push({
      ...item,
      qty,
      unit_price_idr: offer.unit_price_idr,
      supplier_id: offer.supplier_id,
      supplier_name: offer.supplier_name,
      subtotal_idr: subtotal,
      estimated_cost: subtotal,
      partial: qty < item.qty,
      offers: skuOffers,
      rationale,
    });
    remaining -= subtotal;
  }

  return { selected, skipped, total_idr: budgetIdr - remaining };
}

/**
 * Revisi deterministik setelah pemilik menolak draf beralasan (mode tanpa LLM):
 * - item yang disebut di alasan (SKU/nama barang) diturunkan ±25% dibulatkan ke kelipatan pack_size, minimal MOQ;
 * - bila tidak ada item yang disebut, item dengan subtotal terbesar yang diturunkan;
 * - item yang sudah di MOQ dihapus dari draf. Alasan dicatat pada rationale.
 */
export function reviseDeterministicItems<T extends DraftRevisionItem>(
  items: T[],
  reason: string,
  budgetIdr: number,
): T[] {
  const text = reason.toLowerCase();
  const words = text.split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STOPWORDS.has(w));
  let targets = items.filter(
    (it) =>
      text.includes(it.sku.toLowerCase()) ||
      words.some((w) => it.name.toLowerCase().includes(w)),
  );
  if (targets.length === 0 && items.length > 0) {
    const biggest = [...items].sort(
      (a, b) => b.qty * b.unit_price_idr - a.qty * a.unit_price_idr || a.sku.localeCompare(b.sku),
    )[0];
    targets = [biggest];
  }
  const remove = new Set<string>();
  const revised: T[] = [];
  const note = `Revisi pemilik: "${reason.trim().slice(0, 140)}".`;
  for (const item of items) {
    if (!targets.includes(item)) {
      revised.push(item);
      continue;
    }
    const pack = Math.max(1, item.pack_size);
    const minOrder = roundUpToPack(item.moq, pack);
    const lowered = Math.max(minOrder, Math.floor(Math.ceil(item.qty * 0.75) / pack) * pack);
    if (lowered < item.qty) {
      revised.push({ ...item, qty: lowered, rationale: `${item.rationale} ${note}` });
    } else {
      remove.add(item.sku);
    }
  }
  const kept = revised.filter((it) => !remove.has(it.sku));
  let total = kept.reduce((sum, it) => sum + it.qty * it.unit_price_idr, 0);
  while (total > budgetIdr && kept.length > 0) {
    const last = kept.pop()!;
    total -= last.qty * last.unit_price_idr;
  }
  return kept;
}
