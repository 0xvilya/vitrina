import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { applyDiscount, formatGram } from "@/lib/marketplace/money";
import type { Card } from "@/lib/marketplace/types";
import { useI18n } from "./shell";

export function gram(nano: string, discountBps = 0): string {
  try {
    return formatGram(applyDiscount(BigInt(nano), discountBps));
  } catch {
    return nano;
  }
}

export function ProductCard({ item }: { item: Card }) {
  const { t } = useI18n();
  const price = gram(item.priceNano, item.discountBps);
  const was = item.discountBps > 0 ? formatGram(item.priceNano) : "";
  return (
    <Link to="/product/$id" params={{ id: item.id }} className="card overflow-hidden">
      <div className="relative aspect-[4/3] bg-bg">
        {item.imageUrl ? (
          <img src={item.imageUrl} alt={item.title} width={480} height={360} loading="lazy" decoding="async" className="h-full w-full object-cover" />
        ) : (
          <div className="h-full w-full bg-surface" />
        )}
        {item.sample ? (
          <span className="absolute left-2 top-2 rounded-full bg-bg/90 px-2 py-1 text-[10px] uppercase tracking-wide">
            {t("Образец", "Sample", "Próbka")}
          </span>
        ) : null}
        {item.discountBps > 0 ? (
          <span className="absolute right-2 top-2 rounded-full bg-accent px-2 py-1 text-[10px] text-accent-fg">
            −{Math.round(item.discountBps / 100)}%
          </span>
        ) : null}
      </div>
      <div className="space-y-1 p-3">
        <p className="line-clamp-2 text-sm leading-snug">{item.title}</p>
        <p className="text-xs text-muted">{item.shopName}</p>
        <p className="tabular-nums text-sm">
          <span className="font-medium">{price} GRAM</span>
          {was ? <span className="ml-2 text-muted line-through">{was}</span> : null}
        </p>
      </div>
    </Link>
  );
}

export function Rail({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-7">
      <h2 className="px-4 font-display text-2xl">{title}</h2>
      <div className="mt-3 grid grid-cols-2 gap-3 px-4">{children}</div>
    </section>
  );
}
