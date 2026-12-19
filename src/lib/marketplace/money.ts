/** GRAM in the interface is native TON. Amounts are integer nanotons (1 GRAM = 1e9 nano). */

export const NANO = 1_000_000_000n;
export const DEFAULT_FEE_BPS = 300n;

export function parseGramToNano(input: string): bigint {
  const trimmed = input.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,9})?$/.test(trimmed)) {
    throw new Error("bad_amount");
  }
  const [whole, frac = ""] = trimmed.split(".");
  const nano = BigInt(whole) * NANO + BigInt(frac.padEnd(9, "0"));
  if (nano <= 0n) throw new Error("bad_amount");
  return nano;
}

export function formatGram(nano: string | bigint): string {
  const raw = typeof nano === "bigint" ? nano : BigInt(nano);
  const neg = raw < 0n;
  const s = (neg ? -raw : raw).toString().padStart(10, "0");
  const whole = s.slice(0, -9).replace(/^0+(?=\d)/, "");
  const frac = s.slice(-9).replace(/0+$/, "");
  const body = frac ? `${whole}.${frac}` : whole;
  return neg ? `-${body}` : body;
}

/**
 * Platform fee is `bps` / 10000 of the price.
 * Integer dust stays with the seller — it is not silently taken by the platform.
 * Network fees are not included.
 */
export function splitFee(priceNano: bigint, bps = DEFAULT_FEE_BPS): { fee: bigint; seller: bigint } {
  if (priceNano < 0n) throw new Error("negative");
  if (bps < 0n || bps > 1000n) throw new Error("fee_bps");
  const fee = (priceNano * bps) / 10_000n;
  return { fee, seller: priceNano - fee };
}

export function applyDiscount(priceNano: bigint, discountBps: number): bigint {
  if (discountBps <= 0) return priceNano;
  if (discountBps > 9000) throw new Error("discount");
  return priceNano - (priceNano * BigInt(discountBps)) / 10_000n;
}
