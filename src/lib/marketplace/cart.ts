import { useEffect, useState } from "react";

export type CartLine = {
  id: string;
  title: string;
  priceNano: string;
  discountBps: number;
  imageUrl: string;
  shopName: string;
  sample: boolean;
};

const KEY = "vitrina-cart";
const bus = new Set<() => void>();

export function normalizeLines(input: unknown): CartLine[] {
  if (!Array.isArray(input)) return [];
  const out: CartLine[] = [];
  for (const row of input) {
    if (!row || typeof row !== "object") continue;
    const item = row as Partial<CartLine>;
    if (typeof item.id !== "string" || item.id.length < 1 || item.id.length > 40) continue;
    if (typeof item.title !== "string" || typeof item.priceNano !== "string") continue;
    if (out.some((line) => line.id === item.id)) continue;
    out.push({
      id: item.id,
      title: item.title.slice(0, 160),
      priceNano: item.priceNano.slice(0, 40),
      discountBps: typeof item.discountBps === "number" && item.discountBps >= 0 ? item.discountBps : 0,
      imageUrl: typeof item.imageUrl === "string" ? item.imageUrl.slice(0, 200) : "",
      shopName: typeof item.shopName === "string" ? item.shopName.slice(0, 80) : "",
      sample: Boolean(item.sample),
    });
    if (out.length >= 12) break;
  }
  return out;
}

export function upsertLine(lines: CartLine[], line: CartLine): { lines: CartLine[]; added: boolean } {
  if (lines.some((item) => item.id === line.id)) return { lines, added: false };
  return { lines: normalizeLines([...lines, line]), added: true };
}

function read(): CartLine[] {
  if (typeof localStorage === "undefined") return [];
  try {
    return normalizeLines(JSON.parse(localStorage.getItem(KEY) || "[]"));
  } catch {
    return [];
  }
}

function write(lines: CartLine[]) {
  localStorage.setItem(KEY, JSON.stringify(normalizeLines(lines)));
  bus.forEach((fn) => fn());
}

export function useCart() {
  const [lines, setLines] = useState<CartLine[]>([]);
  useEffect(() => {
    const sync = () => setLines(read());
    sync();
    bus.add(sync);
    const onStorage = (event: StorageEvent) => {
      if (event.key === KEY) sync();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      bus.delete(sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return {
    lines,
    add(line: CartLine) {
      const next = upsertLine(read(), line);
      write(next.lines);
      return next.added;
    },
    remove(id: string) {
      write(read().filter((line) => line.id !== id));
    },
    clear() {
      write([]);
    },
  };
}
