export type Run = {
  id: string;
  instruction: string;
  budget_idr: number;
  status: string;
  created_at: string;
  [key: string]: any;
};
export const demo = process.env.NEXT_PUBLIC_STOK_MODE !== "live";
export const money = (value: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
export function load(): Run[] {
  return JSON.parse(localStorage.getItem("stokpilot.yaris.runs") || "[]");
}
export function save(run: Run) {
  localStorage.setItem(
    "stokpilot.yaris.runs",
    JSON.stringify([run, ...load().filter((r) => r.id !== run.id)]),
  );
}
export async function api(path: string, body?: unknown, method?: string): Promise<any> {
  const response = await fetch(path, {
    cache: "no-store",
    ...(body === undefined && !method
      ? {}
      : {
          method: method || "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body ?? {}),
        }),
  });
  if (!response.ok) {
    let detail = "";
    try {
      const body = await response.json();
      if (body && typeof body.error === "string") detail = body.error;
    } catch {}
    throw Error(
      detail ||
        (response.status === 401
          ? "Sesi berakhir. Silakan masuk kembali."
          : "Permintaan gagal (" +
            response.status +
            "). Periksa koneksi dan coba lagi."),
    );
  }
  return response.status === 204 ? null : response.json();
}
