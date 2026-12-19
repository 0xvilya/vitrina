import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql, type Sql } from "@/lib/db";
import { applyDeal, createDeal, type Deal } from "./escrow";
import { applyDiscount, parseGramToNano, splitFee } from "./money";
import { moderateText, screenFile } from "./moderate";
import type { Banner, Card, Locale, ShopCard } from "./types";

export const FEE_WALLET = "UQB_tGYt6IIFHT_XlYwfNTzXsz0B19BAmxWD7r0zwzochNRz";

const homeCache = new Map<
  string,
  {
    at: number;
    data: {
      categories: { id: string; parentId: string; name: string }[];
      featured: Card[];
      fresh: Card[];
      deals: Card[];
      services: Card[];
      shops: ShopCard[];
      banners: Banner[];
    };
  }
>();

const hits = new Map<string, number[]>();

function limited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const arr = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (arr.length >= max) return true;
  arr.push(now);
  hits.set(key, arr);
  return false;
}

function loc(input: unknown): Locale {
  return input === "en" || input === "pl" ? input : "ru";
}

function pick(locale: Locale, ru: string, en: string, pl: string): string {
  if (locale === "en") return en || ru;
  if (locale === "pl") return pl || ru;
  return ru;
}

function refCode(userId: string): string {
  let h = 2166136261;
  for (const c of userId) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return `V${(h >>> 0).toString(36).toUpperCase()}`;
}

function like(q: string): string {
  return `%${q.replace(/[\\%_]/g, "").slice(0, 80)}%`;
}

type CardRow = {
  id: string;
  title_ru: string;
  title_en: string;
  title_pl: string;
  price_nano: string;
  discount_bps: number;
  kind: "digital" | "service";
  image_url: string;
  views: number;
  days: number;
  category_id: string;
  highlighted: boolean;
  is_sample: boolean;
  shop_id: string;
  shop_name: string;
  shop_slug: string;
  verified: boolean;
  rating: string;
  review_count: number;
};

function toCard(row: CardRow, locale: Locale): Card {
  return {
    id: row.id,
    title: pick(locale, row.title_ru, row.title_en, row.title_pl),
    priceNano: row.price_nano,
    discountBps: row.discount_bps,
    kind: row.kind,
    imageUrl: row.image_url,
    views: row.views,
    days: row.days,
    categoryId: row.category_id,
    highlighted: row.highlighted,
    sample: row.is_sample,
    shopId: row.shop_id,
    shopName: row.shop_name,
    shopSlug: row.shop_slug,
    verified: row.verified,
    rating: row.rating || "",
    reviewCount: row.review_count,
  };
}

const CARD_SELECT = `
  select p.id, p.title_ru, p.title_en, p.title_pl, p.price_nano, p.discount_bps, p.kind,
         p.image_url, p.views, p.days, p.category_id, p.highlighted, p.is_sample, p.shop_id,
         s.name as shop_name, s.slug as shop_slug, s.verified,
         coalesce(rv.rating, '') as rating,
         coalesce(rv.review_count, 0) as review_count
  from products p
  join shops s on s.id = p.shop_id
  left join (
    select shop_id, round(avg(rating)::numeric, 1)::text as rating, count(*)::int as review_count
    from reviews group by shop_id
  ) rv on rv.shop_id = s.id
  where p.status = 'approved' and p.moderation_status = 'approved' and s.status = 'active'
`;

async function ensureProfile(sql: Sql, userId: string, name?: string | null) {
  await sql`
    insert into profiles (user_id, display_name, referral_code)
    values (${userId}, ${name?.trim() || "Участник"}, ${refCode(userId)})
    on conflict (user_id) do nothing
  `;
}

async function roleOf(sql: Sql, userId: string): Promise<string | null> {
  const rows = await sql<{ role: string }>`select role from roles where user_id = ${userId}`;
  return rows[0]?.role ?? null;
}

function staff(role: string | null, kinds: string[]) {
  return !!role && kinds.includes(role);
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const crypto = await import("node:crypto");
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

function dealOf(row: {
  deal_status: Deal["status"];
  price_nano: string;
  fee_nano: string;
  seller_nano: string;
  status: string;
  tx_hash: string | null;
}): Deal {
  return {
    status: row.deal_status,
    priceNano: BigInt(row.price_nano),
    feeNano: BigInt(row.fee_nano),
    sellerNano: BigInt(row.seller_nano),
    fundedNano: row.deal_status === "CREATED" || row.deal_status === "CANCELLED" ? 0n : BigInt(row.price_nano),
    txHash: row.tx_hash,
    feeBooked: row.status === "COMPLETED",
    sellerBooked: row.status === "COMPLETED",
  };
}

export const getMeta = createServerFn({ method: "GET" }).handler(async () => {
  return {
    currency: "GRAM" as const,
    settlement: "TON" as const,
    network: "testnet" as const,
    feeBps: 300,
    feeWallet: FEE_WALLET,
  };
});

export const getHome = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({ locale: z.string().optional() }).parse(input ?? {}))
  .handler(async ({ data }) => {
    const locale = loc(data.locale);
    const hit = homeCache.get(locale);
    if (hit && Date.now() - hit.at < 20_000) return hit.data;
    const sql = await getSql();
    const [categories, featured, fresh, deals, services, shops, banners] = await Promise.all([
      sql<{
        id: string;
        parent_id: string;
        name_ru: string;
        name_en: string;
        name_pl: string;
      }>`select id, parent_id, name_ru, name_en, name_pl from categories order by sort asc`,
      sql.query<CardRow>(`${CARD_SELECT} order by p.highlighted desc, p.views desc limit 6`),
      sql.query<CardRow>(`${CARD_SELECT} order by p.created_at desc limit 4`),
      sql.query<CardRow>(`${CARD_SELECT} and p.discount_bps > 0 order by p.discount_bps desc limit 4`),
      sql.query<CardRow>(`${CARD_SELECT} and p.kind = 'service' order by p.views desc limit 4`),
      sql<{
        id: string;
        slug: string;
        name: string;
        cover_url: string;
        verified: boolean;
        is_sample: boolean;
        products: number;
      }>`
        select s.id, s.slug, s.name, s.cover_url, s.verified, s.is_sample,
          coalesce(pc.products, 0) as products
        from shops s
        left join (
          select shop_id, count(*)::int as products from products
          where status = 'approved' group by shop_id
        ) pc on pc.shop_id = s.id
        where s.status = 'active' order by s.verified desc, s.created_at asc
      `,
      sql<{
        id: string;
        title_ru: string;
        title_en: string;
        title_pl: string;
        subtitle_ru: string;
        subtitle_en: string;
        subtitle_pl: string;
        href: string;
        image_url: string;
        is_ad: boolean;
      }>`select id, title_ru, title_en, title_pl, subtitle_ru, subtitle_en, subtitle_pl, href, image_url, is_ad
         from banners where active = true order by sort asc limit 1`,
    ]);
    const payload = {
      categories: categories.map((c) => ({
        id: c.id,
        parentId: c.parent_id,
        name: pick(locale, c.name_ru, c.name_en, c.name_pl),
      })),
      featured: featured.map((r) => toCard(r, locale)),
      fresh: fresh.map((r) => toCard(r, locale)),
      deals: deals.map((r) => toCard(r, locale)),
      services: services.map((r) => toCard(r, locale)),
      shops: shops.map(
        (s): ShopCard => ({
          id: s.id,
          slug: s.slug,
          name: s.name,
          description: "",
          coverUrl: s.cover_url,
          verified: s.verified,
          sample: s.is_sample,
          rating: "",
          reviewCount: 0,
          followers: 0,
          products: s.products,
        }),
      ),
      banners: banners.map(
        (b): Banner => ({
          id: b.id,
          title: pick(locale, b.title_ru, b.title_en, b.title_pl),
          subtitle: pick(locale, b.subtitle_ru, b.subtitle_en, b.subtitle_pl),
          href: b.href,
          imageUrl: b.image_url,
          ad: b.is_ad,
        }),
      ),
    };
    homeCache.set(locale, { at: Date.now(), data: payload });
    return payload;
  });

const searchSchema = z.object({
  locale: z.string().optional(),
  q: z.string().optional(),
  category: z.string().optional(),
  min: z.string().optional(),
  max: z.string().optional(),
  sort: z.string().optional(),
  discount: z.boolean().optional(),
  kind: z.string().optional(),
  maxDays: z.number().optional(),
  minRating: z.number().optional(),
  offset: z.number().optional(),
});

export const searchCatalog = createServerFn({ method: "POST" })
  .validator((input: unknown) => searchSchema.parse(input ?? {}))
  .handler(async ({ data }) => {
    if (limited("search", 60, 60_000)) return { items: [] as Card[], next: null as number | null, limited: true };
    const locale = loc(data.locale);
    const sql = await getSql();
    const where = [
      "p.status = 'approved'",
      "p.moderation_status = 'approved'",
      "s.status = 'active'",
    ];
    const params: unknown[] = [];
    const q = (data.q ?? "").trim();
    if (q) {
      params.push(like(q));
      const i = `$${params.length}`;
      where.push(
        `(p.title_ru ilike ${i} or p.title_en ilike ${i} or p.title_pl ilike ${i} or p.description_ru ilike ${i} or p.tags ilike ${i} or s.name ilike ${i})`,
      );
    }
    if (data.category) {
      params.push(data.category.slice(0, 40));
      const i = `$${params.length}`;
      where.push(
        `(p.category_id = ${i} or p.subcategory_id = ${i} or p.category_id in (select id from categories where parent_id = ${i}))`,
      );
    }
    if (data.min) {
      try {
        params.push(parseGramToNano(data.min).toString());
        where.push(`p.price_nano::numeric >= $${params.length}::numeric`);
      } catch {
        /* ignore bad bound */
      }
    }
    if (data.max) {
      try {
        params.push(parseGramToNano(data.max).toString());
        where.push(`p.price_nano::numeric <= $${params.length}::numeric`);
      } catch {
        /* ignore */
      }
    }
    if (data.discount) where.push("p.discount_bps > 0");
    if (data.kind === "digital" || data.kind === "service") {
      params.push(data.kind);
      where.push(`p.kind = $${params.length}`);
    }
    if (data.maxDays && data.maxDays > 0) {
      params.push(Math.min(365, Math.floor(data.maxDays)));
      where.push(`p.days > 0 and p.days <= $${params.length}`);
    }
    if (data.minRating && data.minRating > 0) {
      params.push(Math.min(5, data.minRating));
      where.push(
        `coalesce(rv.avg_rating, 0) >= $${params.length}`,
      );
    }
    const sort =
      data.sort === "price_asc"
        ? "p.price_nano::numeric asc"
        : data.sort === "price_desc"
          ? "p.price_nano::numeric desc"
          : data.sort === "popular"
            ? "p.views desc"
            : data.sort === "rating"
              ? "rating_sort desc nulls last"
              : "p.created_at desc";
    const offset = Math.max(0, Math.min(500, Math.floor(data.offset ?? 0)));
    params.push(offset);
    const off = params.length;
    const rows = await sql.query<CardRow & { rating_sort: string | null }>(
      `select p.id, p.title_ru, p.title_en, p.title_pl, p.price_nano, p.discount_bps, p.kind,
              p.image_url, p.views, p.days, p.category_id, p.highlighted, p.is_sample, p.shop_id,
              s.name as shop_name, s.slug as shop_slug, s.verified,
              coalesce(rv.rating, '') as rating,
              coalesce(rv.review_count, 0) as review_count,
              rv.avg_rating as rating_sort
       from products p
       join shops s on s.id = p.shop_id
       left join (
         select shop_id, round(avg(rating)::numeric, 1)::text as rating, avg(rating) as avg_rating, count(*)::int as review_count
         from reviews group by shop_id
       ) rv on rv.shop_id = s.id
       where ${where.join(" and ")}
       order by ${sort}
       limit 12 offset $${off}`,
      params,
    );
    return {
      items: rows.map((r) => toCard(r, locale)),
      next: rows.length === 12 ? offset + 12 : null,
      limited: false,
    };
  });

export const getProduct = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({ id: z.string().min(1).max(40), locale: z.string().optional() }).parse(input))
  .handler(async ({ data }) => {
    const locale = loc(data.locale);
    const sql = await getSql();
    const full = await sql.query<{
      id: string;
      title_ru: string;
      title_en: string;
      title_pl: string;
      description_ru: string;
      description_en: string;
      description_pl: string;
      price_nano: string;
      discount_bps: number;
      kind: "digital" | "service";
      image_url: string;
      views: number;
      days: number;
      revisions: number;
      stock: number | null;
      tags: string;
      terms: string;
      stages: string;
      extras: string;
      category_id: string;
      subcategory_id: string;
      highlighted: boolean;
      is_sample: boolean;
      status: string;
      moderation_status: string;
      moderation_reason: string;
      seller_id: string;
      shop_id: string;
      shop_name: string;
      shop_slug: string;
      verified: boolean;
      shop_description: string;
      rating: string;
      review_count: number;
    }>(
      `select p.*, s.name as shop_name, s.slug as shop_slug, s.verified, s.description as shop_description,
              coalesce((select round(avg(r.rating)::numeric, 1)::text from reviews r where r.shop_id = s.id), '') as rating,
              coalesce((select count(*)::int from reviews r where r.shop_id = s.id), 0) as review_count
       from products p join shops s on s.id = p.shop_id where p.id = $1`,
      [data.id],
    );
    const row = full[0];
    if (!row) return null;
    const live = row.status === "approved" && row.moderation_status === "approved";
    if (!live) return { hidden: true as const, status: row.moderation_status, reason: row.moderation_reason };
    await sql`update products set views = views + 1 where id = ${row.id}`;
    const reviews = await sql<{
      id: string;
      rating: number;
      body: string;
      reply: string | null;
      created_at: string;
    }>`select id, rating, body, reply, created_at::text as created_at from reviews where product_id = ${row.id} order by created_at desc limit 20`;
    const relatedRows = await sql.query<CardRow>(
      `${CARD_SELECT} and p.id <> $1 and (p.category_id = $2 or p.shop_id = $3)
       order by case when p.category_id = $2 then 0 else 1 end, p.views desc
       limit 4`,
      [row.id, row.category_id, row.shop_id],
    );
    return {
      hidden: false as const,
      card: toCard(
        {
          id: row.id,
          title_ru: row.title_ru,
          title_en: row.title_en,
          title_pl: row.title_pl,
          price_nano: row.price_nano,
          discount_bps: row.discount_bps,
          kind: row.kind,
          image_url: row.image_url,
          views: row.views + 1,
          days: row.days,
          category_id: row.category_id,
          highlighted: row.highlighted,
          is_sample: row.is_sample,
          shop_id: row.shop_id,
          shop_name: row.shop_name,
          shop_slug: row.shop_slug,
          verified: row.verified,
          rating: row.rating,
          review_count: row.review_count,
        },
        locale,
      ),
      description: pick(locale, row.description_ru, row.description_en, row.description_pl),
      terms: row.terms,
      stages: row.stages,
      extras: row.extras,
      tags: row.tags,
      revisions: row.revisions,
      stock: row.stock,
      sellerId: row.seller_id,
      reviews,
      related: relatedRows.map((item) => toCard(item, locale)),
    };
  });

export const getShop = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    z.object({ slug: z.string().min(1).max(40), locale: z.string().optional() }).parse(input),
  )
  .handler(async ({ data }) => {
    const locale = loc(data.locale);
    const sql = await getSql();
    const shops = await sql<{
      id: string;
      owner_id: string;
      slug: string;
      name: string;
      description: string;
      rules: string;
      contact: string;
      cover_url: string;
      verified: boolean;
      is_sample: boolean;
      created_at: string;
      rating: string;
      review_count: number;
      followers: number;
      orders: number;
    }>`
      select s.id, s.owner_id, s.slug, s.name, s.description, s.rules, s.contact, s.cover_url, s.verified, s.is_sample,
             s.created_at::text as created_at,
             coalesce((select round(avg(r.rating)::numeric, 1)::text from reviews r where r.shop_id = s.id), '') as rating,
             coalesce((select count(*)::int from reviews r where r.shop_id = s.id), 0) as review_count,
             coalesce((select count(*)::int from follows f where f.shop_id = s.id), 0) as followers,
             coalesce((select count(*)::int from orders o where o.shop_id = s.id and o.status = 'COMPLETED'), 0) as orders
      from shops s where s.slug = ${data.slug} and s.status = 'active'`;
    const shop = shops[0];
    if (!shop) return null;
    const products = await sql.query<CardRow>(`${CARD_SELECT} and s.id = $1 order by p.created_at desc`, [shop.id]);
    const reviews = await sql<{ id: string; rating: number; body: string; reply: string | null; created_at: string }>`
      select id, rating, body, reply, created_at::text as created_at from reviews where shop_id = ${shop.id} order by created_at desc limit 30`;
    return {
      id: shop.id,
      slug: shop.slug,
      name: shop.name,
      description: shop.description,
      rules: shop.rules,
      contact: shop.contact,
      coverUrl: shop.cover_url,
      verified: shop.verified,
      sample: shop.is_sample,
      since: shop.created_at,
      rating: shop.rating,
      reviewCount: shop.review_count,
      followers: shop.followers,
      orders: shop.orders,
      products: products.map((p) => toCard(p, locale)),
      reviews,
    };
  });

export const getLegal = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({ slug: z.string().max(40), locale: z.string().optional() }).parse(input))
  .handler(async ({ data }) => {
    const locale = loc(data.locale);
    const sql = await getSql();
    const rows = await sql<{
      slug: string;
      title_ru: string;
      title_en: string;
      title_pl: string;
      body_ru: string;
      body_en: string;
      body_pl: string;
    }>`select slug, title_ru, title_en, title_pl, body_ru, body_en, body_pl from legal_docs where slug = ${data.slug}`;
    const row = rows[0];
    if (!row) return null;
    return { slug: row.slug, title: pick(locale, row.title_ru, row.title_en, row.title_pl), body: pick(locale, row.body_ru, row.body_en, row.body_pl) };
  });

export const listLegal = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({ locale: z.string().optional() }).parse(input ?? {}))
  .handler(async ({ data }) => {
    const locale = loc(data.locale);
    const sql = await getSql();
    const rows = await sql<{ slug: string; title_ru: string; title_en: string; title_pl: string }>`
      select slug, title_ru, title_en, title_pl from legal_docs order by slug`;
    return rows.map((r) => ({ slug: r.slug, title: pick(locale, r.title_ru, r.title_en, r.title_pl) }));
  });

export const rememberView = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => z.object({ productId: z.string().max(40) }).parse(input))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensureProfile(sql, context.userId);
    await sql`insert into views (id, user_id, product_id) values (${crypto.randomUUID()}, ${context.userId}, ${data.productId})`;
    return { ok: true };
  });

export const rememberSearch = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => z.object({ q: z.string().min(1).max(80) }).parse(input))
  .handler(async ({ context, data }) => {
    if (limited(`hist:${context.userId}`, 30, 60_000)) return { ok: false };
    const sql = await getSql();
    await ensureProfile(sql, context.userId);
    await sql`insert into search_history (id, user_id, query) values (${crypto.randomUUID()}, ${context.userId}, ${data.q.trim()})`;
    return { ok: true };
  });

export const getMe = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) =>
    z.object({ name: z.string().optional(), locale: z.string().optional() }).parse(input ?? {}),
  )
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensureProfile(sql, context.userId, data.name);
    const locale = loc(data.locale);
    const rows = await sql<{
      display_name: string;
      locale: string;
      theme: string;
      ton_address: string | null;
      telegram_id: string | null;
      bio: string;
      referral_code: string;
      bonus_nano: string;
      banned: boolean;
    }>`select display_name, locale, theme, ton_address, telegram_id, bio, referral_code, bonus_nano, banned
       from profiles where user_id = ${context.userId}`;
    const role = await roleOf(sql, context.userId);
    const shop = await sql<{ id: string; slug: string; name: string }>`
      select id, slug, name from shops where owner_id = ${context.userId} and is_sample = false limit 1`;
    const recent = await sql.query<CardRow>(
      `${CARD_SELECT} and p.id in (select product_id from views where user_id = $1 order by created_at desc limit 12)
       order by p.created_at desc limit 8`,
      [context.userId],
    );
    const favorites = await sql.query<CardRow>(
      `${CARD_SELECT} and p.id in (select product_id from favorites where user_id = $1)`,
      [context.userId],
    );
    const followed = await sql<{ shop_id: string }>`select shop_id from follows where user_id = ${context.userId}`;
    const unread = await sql<{ n: number }>`select count(*)::int as n from notifications where user_id = ${context.userId} and read_at is null`;
    const history = await sql<{ query: string }>`
      select query from search_history where user_id = ${context.userId} order by created_at desc limit 8`;
    return {
      id: context.userId,
      name: rows[0]?.display_name ?? "",
      locale: (rows[0]?.locale as Locale) || locale,
      theme: rows[0]?.theme ?? "system",
      tonAddress: rows[0]?.ton_address ?? "",
      telegramLinked: Boolean(rows[0]?.telegram_id),
      bio: rows[0]?.bio ?? "",
      referralCode: rows[0]?.referral_code ?? "",
      bonusNano: rows[0]?.bonus_nano ?? "0",
      banned: rows[0]?.banned ?? false,
      role,
      shop: shop[0] ?? null,
      recent: recent.map((r) => toCard(r, locale)),
      favorites: favorites.map((r) => toCard(r, locale)),
      followedShopIds: followed.map((f) => f.shop_id),
      unread: unread[0]?.n ?? 0,
      searches: history.map((h) => h.query),
    };
  });

const profileSchema = z.object({
  name: z.string().min(1).max(60),
  bio: z.string().max(400).optional(),
  locale: z.enum(["ru", "en", "pl"]),
  theme: z.enum(["system", "light", "dark"]),
  tonAddress: z.string().max(80).optional(),
  referral: z.string().max(20).optional(),
});

export const saveProfile = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => profileSchema.parse(input))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensureProfile(sql, context.userId, data.name);
    const addr = (data.tonAddress ?? "").trim();
    if (addr && !/^(EQ|UQ)[A-Za-z0-9_-]{46}$/.test(addr)) return { ok: false as const, error: "address" };
    await sql`
      update profiles set display_name = ${data.name.trim()}, bio = ${data.bio ?? ""}, locale = ${data.locale},
        theme = ${data.theme}, ton_address = ${addr || null}
      where user_id = ${context.userId}
    `;
    const code = (data.referral ?? "").trim().toUpperCase();
    if (code) {
      const mine = await sql<{ referral_code: string; referred_by: string | null }>`
        select referral_code, referred_by from profiles where user_id = ${context.userId}`;
      if (!mine[0]?.referred_by && code !== mine[0]?.referral_code) {
        const host = await sql<{ user_id: string }>`select user_id from profiles where referral_code = ${code}`;
        if (host[0] && host[0].user_id !== context.userId) {
          await sql`update profiles set referred_by = ${host[0].user_id} where user_id = ${context.userId} and referred_by is null`;
        }
      }
    }
    return { ok: true as const };
  });

export const linkTelegram = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => z.object({ initData: z.string().max(4000) }).parse(input))
  .handler(async ({ context, data }) => {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!token) return { ok: false as const, error: "bot_not_configured" };
    const { checkInitData } = await import("./telegram");
    const checked = await checkInitData(data.initData, token);
    if (!checked.ok) return { ok: false as const, error: checked.reason };
    const sql = await getSql();
    await ensureProfile(sql, context.userId);
    await sql`update profiles set telegram_id = ${checked.telegramId} where user_id = ${context.userId}`;
    return { ok: true as const };
  });

export const toggleFavorite = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => z.object({ productId: z.string().max(40) }).parse(input))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensureProfile(sql, context.userId);
    const existing = await sql`select 1 from favorites where user_id = ${context.userId} and product_id = ${data.productId}`;
    if (existing.length) {
      await sql`delete from favorites where user_id = ${context.userId} and product_id = ${data.productId}`;
      return { on: false };
    }
    await sql`insert into favorites (user_id, product_id) values (${context.userId}, ${data.productId})`;
    return { on: true };
  });

export const toggleFollow = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => z.object({ shopId: z.string().max(40) }).parse(input))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensureProfile(sql, context.userId);
    const existing = await sql`select 1 from follows where user_id = ${context.userId} and shop_id = ${data.shopId}`;
    if (existing.length) {
      await sql`delete from follows where user_id = ${context.userId} and shop_id = ${data.shopId}`;
      return { on: false };
    }
    await sql`insert into follows (user_id, shop_id) values (${context.userId}, ${data.shopId})`;
    return { on: true };
  });

const shopSchema = z.object({
  name: z.string().min(2).max(60),
  slug: z.string().min(3).max(32),
  description: z.string().max(800),
  rules: z.string().max(800).optional(),
  contact: z.string().max(160).optional(),
});

export const saveShop = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => shopSchema.parse(input))
  .handler(async ({ context, data }) => {
    if (!/^[a-z0-9-]{3,32}$/.test(data.slug)) return { ok: false as const, error: "slug" };
    const sql = await getSql();
    await ensureProfile(sql, context.userId);
    const banned = await sql<{ banned: boolean }>`select banned from profiles where user_id = ${context.userId}`;
    if (banned[0]?.banned) return { ok: false as const, error: "banned" };
    const mine = await sql<{ id: string }>`select id from shops where owner_id = ${context.userId} and is_sample = false`;
    const taken = await sql<{ id: string }>`select id from shops where slug = ${data.slug}`;
    if (taken[0] && taken[0].id !== mine[0]?.id) return { ok: false as const, error: "slug_taken" };
    if (mine[0]) {
      await sql`update shops set name = ${data.name.trim()}, slug = ${data.slug}, description = ${data.description.trim()},
        rules = ${data.rules ?? ""}, contact = ${data.contact ?? ""} where id = ${mine[0].id} and owner_id = ${context.userId}`;
      return { ok: true as const, id: mine[0].id };
    }
    const id = crypto.randomUUID();
    await sql`insert into shops (id, owner_id, slug, name, description, rules, contact) values
      (${id}, ${context.userId}, ${data.slug}, ${data.name.trim()}, ${data.description.trim()}, ${data.rules ?? ""}, ${data.contact ?? ""})`;
    return { ok: true as const, id };
  });

const listingSchema = z.object({
  id: z.string().max(40).optional(),
  title: z.string().min(4).max(120),
  description: z.string().min(20).max(4000),
  categoryId: z.string().min(2).max(40),
  subcategoryId: z.string().max(40).optional(),
  price: z.string().min(1).max(20),
  discountBps: z.number().int().min(0).max(9000).optional(),
  kind: z.enum(["digital", "service"]),
  days: z.number().int().min(0).max(365).optional(),
  revisions: z.number().int().min(0).max(20).optional(),
  stock: z.number().int().min(0).max(100000).nullable().optional(),
  tags: z.string().max(240).optional(),
  terms: z.string().max(2000).optional(),
  stages: z.string().max(2000).optional(),
  extras: z.string().max(1000).optional(),
  rights: z.literal(true),
  imageUrl: z.string().max(600_000).optional(),
});

async function screenImage(url: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (!url) return { ok: true, url: "" };
  if (/^\/catalog\/[a-z0-9.-]+$/.test(url)) return { ok: true, url };
  const m = url.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,([a-z0-9+/=\s]+)$/i);
  if (!m) return { ok: false, error: "image" };
  const bytes = Uint8Array.from(Buffer.from(m[2].replace(/\s/g, ""), "base64"));
  if (bytes.length > 900_000) return { ok: false, error: "image_size" };
  const ext = m[1] === "jpeg" ? "jpg" : m[1].toLowerCase();
  const check = screenFile({
    filename: `cover.${ext}`,
    mime: `image/${m[1]}`,
    bytes,
    maxBytes: 900_000,
    purpose: "image",
    antivirus: Boolean(process.env.CLAMAV_HOST),
  });
  if (check.status !== "approved") return { ok: false, error: check.reason || "image" };
  return { ok: true, url };
}

export const saveListing = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => listingSchema.parse(input))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensureProfile(sql, context.userId);
    const banned = await sql<{ banned: boolean }>`select banned from profiles where user_id = ${context.userId}`;
    if (banned[0]?.banned) return { ok: false as const, error: "banned" };
    const shop = await sql<{ id: string }>`select id from shops where owner_id = ${context.userId} and is_sample = false and status = 'active'`;
    if (!shop[0]) return { ok: false as const, error: "shop" };
    let price: bigint;
    try {
      price = parseGramToNano(data.price);
    } catch {
      return { ok: false as const, error: "price" };
    }
    if (price > 1_000_000n * 1_000_000_000n) return { ok: false as const, error: "price" };
    const cat = await sql`select id from categories where id = ${data.categoryId}`;
    if (!cat.length) return { ok: false as const, error: "category" };
    const image = await screenImage(data.imageUrl ?? "");
    if (!image.ok) return { ok: false as const, error: image.error };
    const mod = moderateText([data.title, data.description, data.tags ?? "", data.terms ?? ""]);
    const id = data.id && /^[0-9a-f-]{8,40}$/i.test(data.id) ? data.id : crypto.randomUUID();
    const existing = await sql<{ seller_id: string }>`select seller_id from products where id = ${id}`;
    if (existing[0] && existing[0].seller_id !== context.userId) return { ok: false as const, error: "forbidden" };
    const files = await sql<{ status: string }>`select status from product_files where product_id = ${id}`;
    let moderation = mod.status;
    let reason = mod.reason;
    if (files.some((f) => f.status !== "approved")) {
      moderation = mod.status === "rejected" ? "rejected" : "quarantined";
      reason = reason || "Файл ещё в карантине. Объявление не опубликовано.";
    }
    const status = moderation === "approved" ? "approved" : moderation === "rejected" ? "rejected" : "pending";
    const discount = data.discountBps ?? 0;
    const days = data.days ?? 0;
    const revisions = data.revisions ?? 0;
    const stock = data.kind === "digital" ? (data.stock ?? 1) : null;
    if (existing[0]) {
      await sql`
        update products set title_ru = ${data.title.trim()}, description_ru = ${data.description.trim()},
          category_id = ${data.categoryId}, subcategory_id = ${data.subcategoryId ?? ""},
          price_nano = ${price.toString()}, discount_bps = ${discount}, kind = ${data.kind},
          days = ${days}, revisions = ${revisions}, stock = ${stock}, tags = ${data.tags ?? ""},
          terms = ${data.terms ?? ""}, stages = ${data.stages ?? ""}, extras = ${data.extras ?? ""},
          image_url = ${image.url}, status = ${status}, moderation_status = ${moderation},
          moderation_reason = ${reason}, rights_confirmed = true, updated_at = now()
        where id = ${id} and seller_id = ${context.userId}
      `;
    } else {
      await sql`
        insert into products (
          id, shop_id, seller_id, category_id, subcategory_id, title_ru, description_ru,
          price_nano, discount_bps, kind, days, revisions, stock, tags, terms, stages, extras,
          image_url, status, moderation_status, moderation_reason, rights_confirmed
        ) values (
          ${id}, ${shop[0].id}, ${context.userId}, ${data.categoryId}, ${data.subcategoryId ?? ""},
          ${data.title.trim()}, ${data.description.trim()}, ${price.toString()}, ${discount}, ${data.kind},
          ${days}, ${revisions}, ${stock}, ${data.tags ?? ""}, ${data.terms ?? ""}, ${data.stages ?? ""},
          ${data.extras ?? ""}, ${image.url}, ${status}, ${moderation}, ${reason}, true
        )
      `;
    }
    return { ok: true as const, id, moderation, reason };
  });

export const uploadDeliverable = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) =>
    z.object({
      productId: z.string().min(8).max(40),
      filename: z.string().min(1).max(120),
      mime: z.string().max(120),
      base64: z.string().max(1_200_000),
    }).parse(input),
  )
  .handler(async ({ context, data }) => {
    if (limited(`up:${context.userId}`, 8, 60_000)) return { ok: false as const, error: "rate" };
    const sql = await getSql();
    const bytes = Uint8Array.from(Buffer.from(data.base64, "base64"));
    const check = screenFile({
      filename: data.filename,
      mime: data.mime,
      bytes,
      maxBytes: 800_000,
      purpose: "deliverable",
      antivirus: Boolean(process.env.CLAMAV_HOST),
    });
    const hash = await sha256(bytes);
    const dup = await sql<{ id: string }>`select id from product_files where sha256 = ${hash} limit 1`;
    const status = dup[0] && check.status !== "rejected" ? "quarantined" : check.status;
    const reason = dup[0] ? "Такой файл уже загружался. Дубликат оставлен в карантине." : check.reason;
    const id = crypto.randomUUID();
    await sql`
      insert into product_files (id, product_id, seller_id, filename, mime, size_bytes, sha256, magic_ok, status, reason, content_b64)
      values (${id}, ${data.productId}, ${context.userId}, ${data.filename.slice(0, 120)}, ${data.mime}, ${bytes.length},
        ${hash}, ${check.magicOk}, ${status}, ${reason}, ${status === "rejected" ? null : data.base64})
    `;
    if (status !== "approved") {
      await sql`
        update products set moderation_status = case when moderation_status = 'rejected' then 'rejected' else 'quarantined' end,
          status = case when status = 'rejected' then 'rejected' else 'pending' end,
          moderation_reason = ${reason}, updated_at = now()
        where id = ${data.productId} and seller_id = ${context.userId}
      `;
    }
    return { ok: true as const, id, status, reason };
  });

export const setListingState = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) =>
    z.object({ id: z.string().max(40), state: z.enum(["pause", "resume", "delete"]) }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    if (data.state === "delete") {
      await sql`delete from products where id = ${data.id} and seller_id = ${context.userId} and is_sample = false`;
      return { ok: true };
    }
    const status = data.state === "pause" ? "paused" : "approved";
    await sql`
      update products set status = ${status}, updated_at = now()
      where id = ${data.id} and seller_id = ${context.userId} and is_sample = false
        and moderation_status = 'approved'
    `;
    return { ok: true };
  });

export const myListings = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    return sql<{
      id: string;
      title_ru: string;
      price_nano: string;
      status: string;
      moderation_status: string;
      moderation_reason: string;
      views: number;
      image_url: string;
    }>`
      select id, title_ru, price_nano, status, moderation_status, moderation_reason, views, image_url
      from products where seller_id = ${context.userId} and is_sample = false order by updated_at desc
    `;
  });

export const appealListing = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => z.object({ productId: z.string().max(40), body: z.string().min(10).max(1000) }).parse(input))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await sql`select id from products where id = ${data.productId} and seller_id = ${context.userId}`;
    if (!mine.length) return { ok: false as const, error: "forbidden" };
    await sql`insert into appeals (id, seller_id, product_id, body) values (${crypto.randomUUID()}, ${context.userId}, ${data.productId}, ${data.body.trim()})`;
    return { ok: true as const };
  });

const orderSchema = z.object({
  productId: z.string().max(40),
  promo: z.string().max(30).optional(),
  useBonus: z.boolean().optional(),
  idempotency: z.string().max(80).optional(),
});

export const createOrder = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => orderSchema.parse(input))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensureProfile(sql, context.userId);
    const banned = await sql<{ banned: boolean }>`select banned from profiles where user_id = ${context.userId}`;
    if (banned[0]?.banned) return { ok: false as const, error: "banned" };
    if (data.idempotency) {
      const prev = await sql<{ id: string }>`select id from orders where idempotency_key = ${data.idempotency}`;
      if (prev[0]) return { ok: true as const, id: prev[0].id, replay: true };
    }
    const products = await sql<{
      id: string;
      shop_id: string;
      seller_id: string;
      title_ru: string;
      price_nano: string;
      discount_bps: number;
      kind: string;
      stock: number | null;
      status: string;
      moderation_status: string;
      is_sample: boolean;
    }>`select id, shop_id, seller_id, title_ru, price_nano, discount_bps, kind, stock, status, moderation_status, is_sample
       from products where id = ${data.productId}`;
    const product = products[0];
    if (!product || product.status !== "approved" || product.moderation_status !== "approved") {
      return { ok: false as const, error: "unavailable" };
    }
    if (product.seller_id === context.userId) return { ok: false as const, error: "self" };
    if (product.stock !== null && product.stock <= 0) return { ok: false as const, error: "stock" };
    let price = applyDiscount(BigInt(product.price_nano), product.discount_bps);
    const listPrice = price;
    let promoCode: string | null = null;
    const promo = (data.promo ?? "").trim().toUpperCase();
    if (promo) {
      const codes = await sql<{ code: string; shop_id: string | null; discount_bps: number; max_uses: number; uses: number; active: boolean }>`
        select code, shop_id, discount_bps, max_uses, uses, active from promocodes where code = ${promo}`;
      const code = codes[0];
      const used = await sql`select 1 from promo_redemptions where code = ${promo} and user_id = ${context.userId}`;
      if (!code || !code.active || code.uses >= code.max_uses || used.length) {
        return { ok: false as const, error: "promo" };
      }
      if (code.shop_id && code.shop_id !== product.shop_id) return { ok: false as const, error: "promo" };
      price = applyDiscount(price, code.discount_bps);
      promoCode = code.code;
    }
    let bonus = 0n;
    if (data.useBonus) {
      const balRow = await sql<{ bonus_nano: string }>`select bonus_nano from profiles where user_id = ${context.userId}`;
      const bal = BigInt(balRow[0]?.bonus_nano || "0");
      const cap = (price * 20n) / 100n;
      bonus = bal < cap ? bal : cap;
      if (bonus >= price) bonus = price - 1n;
      if (bonus < 0n) bonus = 0n;
      price -= bonus;
    }
    if (price <= 0n) return { ok: false as const, error: "price" };
    const split = splitFee(price);
    createDeal(price, split.fee, split.seller);
    const id = crypto.randomUUID();
    const inserted = await sql.query<{ id: string }>(
      `insert into orders (
         id, buyer_id, seller_id, shop_id, product_id, title, kind, price_nano, fee_nano, seller_nano,
         discount_nano, bonus_nano, promo_code, status, deal_status, idempotency_key, is_sample
       ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'WAITING_FOR_PAYMENT','CREATED',$14,$15)
       returning id`,
      [
        id,
        context.userId,
        product.seller_id,
        product.shop_id,
        product.id,
        product.title_ru,
        product.kind,
        price.toString(),
        split.fee.toString(),
        split.seller.toString(),
        (listPrice - price - bonus).toString(),
        bonus.toString(),
        promoCode,
        data.idempotency || null,
        product.is_sample,
      ],
    );
    if (promoCode) {
      await sql`update promocodes set uses = uses + 1 where code = ${promoCode} and uses < max_uses`;
      await sql`insert into promo_redemptions (code, user_id, order_id) values (${promoCode}, ${context.userId}, ${id}) on conflict do nothing`;
    }
    if (bonus > 0n) {
      const spent = await sql.query<{ bonus_nano: string }>(
        `update profiles set bonus_nano = (bonus_nano::numeric - $2::numeric)::bigint::text
         where user_id = $1 and bonus_nano::numeric >= $2::numeric returning bonus_nano`,
        [context.userId, bonus.toString()],
      );
      if (!spent.length) return { ok: false as const, error: "bonus" };
      await sql`insert into loyalty_ledger (id, user_id, delta_nano, reason, ref) values
        (${crypto.randomUUID()}, ${context.userId}, ${`-${bonus.toString()}`}, 'order_bonus', ${id})`;
    }
    await sql`insert into order_events (id, order_id, actor_id, type, detail) values
      (${crypto.randomUUID()}, ${id}, ${context.userId}, 'CREATED', 'order created, payment not confirmed')`;
    await sql`insert into notifications (id, user_id, title, body, href) values
      (${crypto.randomUUID()}, ${context.userId}, 'Заказ создан', 'Оплата ещё не подтверждена.', ${`/orders/${id}`})`;
    return { ok: true as const, id: inserted[0]?.id ?? id, replay: false };
  });

async function verifyChain(txHash: string, priceNano: string) {
  if ((process.env.TON_NETWORK ?? "testnet") !== "testnet") {
    return { ok: false as const, reason: "mainnet_disabled" };
  }
  const endpoint = process.env.TON_API_ENDPOINT;
  const escrow = process.env.ESCROW_ADDRESS;
  if (!endpoint || !escrow) return { ok: false as const, reason: "escrow_not_deployed" };
  if (!/^[A-Za-z0-9_+/=-]{16,120}$/.test(txHash)) return { ok: false as const, reason: "bad_tx" };
  try {
    const url = `${endpoint.replace(/\/$/, "")}/transactions/${encodeURIComponent(txHash)}`;
    const res = await fetch(url, { headers: process.env.TON_API_KEY ? { Authorization: `Bearer ${process.env.TON_API_KEY}` } : {} });
    if (!res.ok) return { ok: false as const, reason: "not_matched" };
    const body = (await res.json()) as {
      in_msg?: { destination?: { address?: string } | string; value?: string | number };
    };
    const destRaw = body.in_msg?.destination;
    const dest = typeof destRaw === "string" ? destRaw : destRaw?.address;
    const value = body.in_msg?.value != null ? String(body.in_msg.value) : "";
    if (!dest || value !== priceNano || dest !== escrow) return { ok: false as const, reason: "not_matched" };
    return { ok: true as const };
  } catch {
    return { ok: false as const, reason: "rpc_error" };
  }
}

async function maybeDeliver(sql: Sql, orderId: string, actorId: string) {
  const orders = await sql<{
    id: string;
    buyer_id: string;
    product_id: string | null;
    kind: string;
    status: string;
  }>`select id, buyer_id, product_id, kind, status from orders where id = ${orderId}`;
  const order = orders[0];
  if (!order || order.kind !== "digital") return;
  if (!["PAID", "ACCEPTED", "IN_PROGRESS"].includes(order.status)) return;
  const existing = await sql`select id from deliveries where order_id = ${orderId}`;
  if (existing.length) return;
  const files = await sql<{ id: string; status: string }>`
    select id, status from product_files where product_id = ${order.product_id} and status = 'approved' and content_b64 is not null limit 1`;
  if (!files[0]) return;
  const token = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
  await sql`
    insert into deliveries (id, order_id, file_id, token, expires_at)
    values (${crypto.randomUUID()}, ${orderId}, ${files[0].id}, ${token}, now() + interval '7 days')
  `;
  await sql`
    update orders set status = 'WAITING_FOR_REVIEW', deal_status = 'DELIVERED', delivered_at = now(), updated_at = now()
    where id = ${orderId} and status in ('PAID','ACCEPTED','IN_PROGRESS')
  `;
  await sql`insert into order_events (id, order_id, actor_id, type, detail) values
    (${crypto.randomUUID()}, ${orderId}, ${actorId}, 'DELIVERED', 'single delivery recorded')`;
  await sql`insert into notifications (id, user_id, title, body, href) values
    (${crypto.randomUUID()}, ${order.buyer_id}, 'Файл выдан', 'Скачивание ограничено по сроку и числу.', ${`/orders/${orderId}`})`;
}

export const orderAction = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) =>
    z.object({
      id: z.string().max(40),
      action: z.enum([
        "cancel",
        "submit_tx",
        "accept",
        "start",
        "deliver",
        "confirm",
        "dispute",
        "resolve_refund",
        "resolve_release",
        "redeliver",
      ]),
      txHash: z.string().max(120).optional(),
      note: z.string().max(500).optional(),
    }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const rows = await sql<{
      id: string;
      buyer_id: string;
      seller_id: string;
      product_id: string | null;
      price_nano: string;
      fee_nano: string;
      seller_nano: string;
      bonus_nano: string;
      status: string;
      deal_status: Deal["status"];
      tx_hash: string | null;
      kind: string;
    }>`select id, buyer_id, seller_id, product_id, price_nano, fee_nano, seller_nano, bonus_nano, status, deal_status, tx_hash, kind
       from orders where id = ${data.id}`;
    const order = rows[0];
    if (!order) return { ok: false as const, error: "missing" };
    const role = await roleOf(sql, context.userId);
    const buyer = order.buyer_id === context.userId;
    const seller = order.seller_id === context.userId;
    const finance = staff(role, ["owner", "admin", "finance"]);
    const support = staff(role, ["owner", "admin", "support"]);
    if (!buyer && !seller && !finance && !support) return { ok: false as const, error: "forbidden" };

    if (data.action === "submit_tx") {
      if (!buyer) return { ok: false as const, error: "forbidden" };
      if (order.status !== "WAITING_FOR_PAYMENT") return { ok: false as const, error: "state", status: order.status };
      const tx = (data.txHash ?? "").trim();
      const verdict = await verifyChain(tx, order.price_nano);
      await sql`insert into order_events (id, order_id, actor_id, type, detail) values
        (${crypto.randomUUID()}, ${order.id}, ${context.userId}, 'PAY_CHECK', ${verdict.ok ? "matched" : verdict.reason})`;
      if (!verdict.ok) {
        await sql`update orders set pay_note = ${verdict.reason}, updated_at = now() where id = ${order.id}`;
        return { ok: false as const, error: verdict.reason, status: order.status };
      }
      const paid = await sql.query<{ id: string }>(
        `with dec as (
           update products set stock = case when stock is null then null else stock - 1 end, updated_at = now()
           where id = $1 and (stock is null or stock > 0)
           returning id
         )
         update orders set status = 'PAID', deal_status = 'FUNDED', tx_hash = $2, pay_note = '', updated_at = now()
         where id = $3 and status = 'WAITING_FOR_PAYMENT' and tx_hash is null and exists (select 1 from dec)
         returning id`,
        [order.product_id, tx, order.id],
      );
      if (!paid.length) return { ok: false as const, error: "not_funded", status: order.status };
      await sql`insert into order_events (id, order_id, actor_id, type, detail) values
        (${crypto.randomUUID()}, ${order.id}, ${context.userId}, 'PAID', ${tx})`;
      await maybeDeliver(sql, order.id, context.userId);
      return { ok: true as const, status: "PAID" };
    }

    if (data.action === "cancel") {
      if (!buyer && !seller) return { ok: false as const, error: "forbidden" };
      if (order.status !== "WAITING_FOR_PAYMENT") return { ok: false as const, error: "state" };
      applyDeal(dealOf(order), { type: "cancel" });
      await sql`update orders set status = 'CANCELLED', deal_status = 'CANCELLED', updated_at = now() where id = ${order.id} and status = 'WAITING_FOR_PAYMENT'`;
      if (BigInt(order.bonus_nano) > 0n) {
        await sql`update profiles set bonus_nano = (bonus_nano::numeric + ${order.bonus_nano}::numeric)::bigint::text where user_id = ${order.buyer_id}`;
        await sql`insert into loyalty_ledger (id, user_id, delta_nano, reason, ref) values
          (${crypto.randomUUID()}, ${order.buyer_id}, ${order.bonus_nano}, 'bonus_return', ${order.id})`;
      }
      await sql`insert into order_events (id, order_id, actor_id, type, detail) values
        (${crypto.randomUUID()}, ${order.id}, ${context.userId}, 'CANCELLED', '')`;
      return { ok: true as const, status: "CANCELLED" };
    }

    if (data.action === "accept" || data.action === "start") {
      if (!seller) return { ok: false as const, error: "forbidden" };
      const from = data.action === "accept" ? "PAID" : "ACCEPTED";
      const to = data.action === "accept" ? "ACCEPTED" : "IN_PROGRESS";
      const updated = await sql.query<{ id: string }>(
        `update orders set status = $1, updated_at = now() where id = $2 and seller_id = $3 and status = $4 returning id`,
        [to, order.id, context.userId, from],
      );
      if (!updated.length) return { ok: false as const, error: "state" };
      return { ok: true as const, status: to };
    }

    if (data.action === "deliver") {
      if (!seller || order.kind !== "service") return { ok: false as const, error: "forbidden" };
      applyDeal({ ...dealOf(order), status: "FUNDED" }, { type: "deliver" });
      const updated = await sql.query(
        `update orders set status = 'WAITING_FOR_REVIEW', deal_status = 'DELIVERED', delivered_at = now(), updated_at = now()
         where id = $1 and seller_id = $2 and status in ('PAID','ACCEPTED','IN_PROGRESS') returning id`,
        [order.id, context.userId],
      );
      if (!updated.length) return { ok: false as const, error: "state" };
      await sql`insert into notifications (id, user_id, title, body, href) values
        (${crypto.randomUUID()}, ${order.buyer_id}, 'Работа сдана', 'Проверьте и подтвердите или откройте спор.', ${`/orders/${order.id}`})`;
      return { ok: true as const, status: "WAITING_FOR_REVIEW" };
    }

    if (data.action === "confirm") {
      if (!buyer) return { ok: false as const, error: "forbidden" };
      applyDeal(dealOf({ ...order, deal_status: "DELIVERED", status: order.status }), { type: "complete" });
      const updated = await sql.query(
        `update orders set status = 'COMPLETED', deal_status = 'COMPLETED', updated_at = now()
         where id = $1 and buyer_id = $2 and status = 'WAITING_FOR_REVIEW' and deal_status = 'DELIVERED' returning id`,
        [order.id, context.userId],
      );
      if (!updated.length) return { ok: false as const, error: "state" };
      await bookReferral(sql, order.buyer_id, order.price_nano, order.id);
      await sql`insert into order_events (id, order_id, actor_id, type, detail) values
        (${crypto.randomUUID()}, ${order.id}, ${context.userId}, 'COMPLETED', ${`fee ${order.fee_nano} seller ${order.seller_nano}`})`;
      return { ok: true as const, status: "COMPLETED" };
    }

    if (data.action === "dispute") {
      if (!buyer && !seller) return { ok: false as const, error: "forbidden" };
      if (!["PAID", "ACCEPTED", "IN_PROGRESS", "WAITING_FOR_REVIEW"].includes(order.status)) {
        return { ok: false as const, error: "state" };
      }
      await sql`update orders set status = 'DISPUTED', deal_status = 'DISPUTED', updated_at = now() where id = ${order.id} and status = ${order.status}`;
      await sql`insert into order_events (id, order_id, actor_id, type, detail) values
        (${crypto.randomUUID()}, ${order.id}, ${context.userId}, 'DISPUTED', ${(data.note ?? "").slice(0, 500)})`;
      await sql`insert into tickets (id, user_id, kind, order_id, body, status) values
        (${crypto.randomUUID()}, ${context.userId}, 'dispute', ${order.id}, ${(data.note ?? "Спор").slice(0, 500)}, 'ESCALATED')`;
      return { ok: true as const, status: "DISPUTED" };
    }

    if (data.action === "resolve_refund" || data.action === "resolve_release") {
      if (!finance) return { ok: false as const, error: "forbidden" };
      if (order.status !== "DISPUTED") return { ok: false as const, error: "state" };
      if (data.action === "resolve_refund") {
        applyDeal(dealOf(order), { type: "refund" });
        await sql`update orders set status = 'REFUNDED', deal_status = 'REFUNDED', updated_at = now() where id = ${order.id} and status = 'DISPUTED'`;
        await sql`insert into audit_log (id, actor_id, action, detail) values (${crypto.randomUUID()}, ${context.userId}, 'refund', ${order.id})`;
        return { ok: true as const, status: "REFUNDED" };
      }
      applyDeal(dealOf(order), { type: "complete" });
      await sql`update orders set status = 'COMPLETED', deal_status = 'COMPLETED', updated_at = now() where id = ${order.id} and status = 'DISPUTED'`;
      await bookReferral(sql, order.buyer_id, order.price_nano, order.id);
      await sql`insert into audit_log (id, actor_id, action, detail) values (${crypto.randomUUID()}, ${context.userId}, 'release', ${order.id})`;
      return { ok: true as const, status: "COMPLETED" };
    }

    if (data.action === "redeliver") {
      if (!support) return { ok: false as const, error: "forbidden" };
      if (!["PAID", "WAITING_FOR_REVIEW", "COMPLETED"].includes(order.status)) {
        return { ok: false as const, error: "state" };
      }
      const token = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
      const files = await sql<{ id: string }>`
        select id from product_files where product_id = ${order.product_id} and status = 'approved' limit 1`;
      if (!files[0]) return { ok: false as const, error: "no_file" };
      await sql.query(
        `insert into deliveries (id, order_id, file_id, token, expires_at)
         values ($1,$2,$3,$4, now() + interval '7 days')
         on conflict (order_id) do update set token = excluded.token, file_id = excluded.file_id, downloads = 0, expires_at = excluded.expires_at`,
        [crypto.randomUUID(), order.id, files[0].id, token],
      );
      await sql`insert into order_events (id, order_id, actor_id, type, detail) values
        (${crypto.randomUUID()}, ${order.id}, ${context.userId}, 'REDELIVER', 'replacement link, no second settlement')`;
      await sql`insert into audit_log (id, actor_id, action, detail) values (${crypto.randomUUID()}, ${context.userId}, 'redeliver', ${order.id})`;
      return { ok: true as const, status: order.status };
    }
    return { ok: false as const, error: "action" };
  });

async function bookReferral(sql: Sql, buyerId: string, priceNano: string, orderId: string) {
  const profile = await sql<{ referred_by: string | null }>`select referred_by from profiles where user_id = ${buyerId}`;
  const host = profile[0]?.referred_by;
  if (!host) return;
  const reason = `referral:${buyerId}`;
  const exists = await sql`select id from loyalty_ledger where reason = ${reason}`;
  if (exists.length) return;
  const reward = BigInt(priceNano) / 100n;
  const cap = 5_000_000_000n;
  const delta = reward > cap ? cap : reward;
  if (delta <= 0n) return;
  await sql`update profiles set bonus_nano = (bonus_nano::numeric + ${delta.toString()}::numeric)::bigint::text where user_id = ${host}`;
  await sql`insert into loyalty_ledger (id, user_id, delta_nano, reason, ref) values
    (${crypto.randomUUID()}, ${host}, ${delta.toString()}, ${reason}, ${orderId})`;
}

export const myOrders = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    return sql<{
      id: string;
      title: string;
      status: string;
      price_nano: string;
      kind: string;
      created_at: string;
      role: string;
    }>`
      select id, title, status, price_nano, kind, created_at::text as created_at,
             case when buyer_id = ${context.userId} then 'buyer' else 'seller' end as role
      from orders where buyer_id = ${context.userId} or seller_id = ${context.userId}
      order by created_at desc limit 50
    `;
  });

export const getOrder = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => z.object({ id: z.string().max(40) }).parse(input))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const role = await roleOf(sql, context.userId);
    const rows = await sql<{
      id: string;
      buyer_id: string;
      seller_id: string;
      title: string;
      kind: string;
      price_nano: string;
      fee_nano: string;
      seller_nano: string;
      status: string;
      deal_status: string;
      tx_hash: string | null;
      pay_note: string;
      is_sample: boolean;
      created_at: string;
      product_id: string | null;
    }>`select id, buyer_id, seller_id, title, kind, price_nano, fee_nano, seller_nano, status, deal_status, tx_hash, pay_note, is_sample, created_at::text as created_at, product_id
       from orders where id = ${data.id}`;
    const order = rows[0];
    if (!order) return null;
    const allowed =
      order.buyer_id === context.userId ||
      order.seller_id === context.userId ||
      staff(role, ["owner", "admin", "support", "finance", "moderator"]);
    if (!allowed) return { forbidden: true as const };
    const events = await sql<{ type: string; detail: string; created_at: string; actor_id: string }>`
      select type, detail, created_at::text as created_at, actor_id from order_events where order_id = ${order.id} order by created_at asc`;
    const delivery = await sql<{ token: string; downloads: number; max_downloads: number; expires_at: string }>`
      select token, downloads, max_downloads, expires_at::text as expires_at from deliveries where order_id = ${order.id}`;
    await sql`update messages set read_at = now() where order_id = ${order.id} and sender_id <> ${context.userId} and read_at is null`;
    const canToken = order.buyer_id === context.userId || staff(role, ["owner", "admin", "support"]);
    return {
      forbidden: false as const,
      ...order,
      you: order.buyer_id === context.userId ? "buyer" : order.seller_id === context.userId ? "seller" : "staff",
      events,
      delivery: delivery[0] && canToken ? delivery[0] : delivery[0] ? { downloads: delivery[0].downloads, max_downloads: delivery[0].max_downloads, expires_at: delivery[0].expires_at, token: "" } : null,
    };
  });

export const claimDownload = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => z.object({ token: z.string().min(16).max(80) }).parse(input))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const rows = await sql<{
      id: string;
      order_id: string;
      file_id: string | null;
      downloads: number;
      max_downloads: number;
      buyer_id: string;
    }>`
      select d.id, d.order_id, d.file_id, d.downloads, d.max_downloads, o.buyer_id
      from deliveries d join orders o on o.id = d.order_id
      where d.token = ${data.token} and d.expires_at > now()
    `;
    const row = rows[0];
    if (!row || row.buyer_id !== context.userId) return { ok: false as const, error: "forbidden" };
    if (row.downloads >= row.max_downloads) return { ok: false as const, error: "limit" };
    const file = await sql<{ filename: string; mime: string; content_b64: string | null }>`
      select filename, mime, content_b64 from product_files where id = ${row.file_id} and status = 'approved'`;
    if (!file[0]?.content_b64) return { ok: false as const, error: "missing" };
    const upd = await sql.query(
      `update deliveries set downloads = downloads + 1 where id = $1 and downloads < max_downloads returning downloads`,
      [row.id],
    );
    if (!upd.length) return { ok: false as const, error: "limit" };
    await sql`insert into download_log (id, delivery_id, user_id) values (${crypto.randomUUID()}, ${row.id}, ${context.userId})`;
    return { ok: true as const, filename: file[0].filename, mime: file[0].mime, base64: file[0].content_b64 };
  });

export const listMessages = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => z.object({ orderId: z.string().max(40) }).parse(input))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const order = await sql<{ buyer_id: string; seller_id: string }>`select buyer_id, seller_id from orders where id = ${data.orderId}`;
    if (!order[0] || (order[0].buyer_id !== context.userId && order[0].seller_id !== context.userId)) return [];
    return sql<{ id: string; sender_id: string; body: string; created_at: string; read_at: string | null }>`
      select id, sender_id, body, created_at::text as created_at, read_at::text as read_at
      from messages where order_id = ${data.orderId} order by created_at asc limit 200`;
  });

export const sendMessage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => z.object({ orderId: z.string().max(40), body: z.string().min(1).max(2000) }).parse(input))
  .handler(async ({ context, data }) => {
    if (limited(`chat:${context.userId}`, 40, 60_000)) return { ok: false as const, error: "rate" };
    const sql = await getSql();
    const order = await sql<{ buyer_id: string; seller_id: string }>`select buyer_id, seller_id from orders where id = ${data.orderId}`;
    if (!order[0] || (order[0].buyer_id !== context.userId && order[0].seller_id !== context.userId)) {
      return { ok: false as const, error: "forbidden" };
    }
    await sql`insert into messages (id, order_id, sender_id, body) values
      (${crypto.randomUUID()}, ${data.orderId}, ${context.userId}, ${data.body.trim()})`;
    const other = order[0].buyer_id === context.userId ? order[0].seller_id : order[0].buyer_id;
    if (other !== "seed-studio") {
      await sql`insert into notifications (id, user_id, title, body, href) values
        (${crypto.randomUUID()}, ${other}, 'Новое сообщение', ${data.body.trim().slice(0, 140)}, ${`/orders/${data.orderId}`})`;
    }
    return { ok: true as const };
  });

export const reportTarget = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) =>
    z.object({
      targetType: z.enum(["user", "review", "product", "order"]),
      targetId: z.string().max(40),
      reason: z.string().min(4).max(500),
    }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await sql`insert into reports (id, reporter_id, target_type, target_id, reason) values
      (${crypto.randomUUID()}, ${context.userId}, ${data.targetType}, ${data.targetId}, ${data.reason.trim()})`;
    return { ok: true };
  });

export const addReview = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) =>
    z.object({ orderId: z.string().max(40), rating: z.number().int().min(1).max(5), body: z.string().min(2).max(1000) }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const orders = await sql<{ buyer_id: string; seller_id: string; shop_id: string | null; product_id: string | null; status: string }>`
      select buyer_id, seller_id, shop_id, product_id, status from orders where id = ${data.orderId}`;
    const order = orders[0];
    if (!order || order.buyer_id !== context.userId || order.status !== "COMPLETED") return { ok: false as const, error: "state" };
    await sql`insert into reviews (id, order_id, author_id, seller_id, shop_id, product_id, rating, body) values
      (${crypto.randomUUID()}, ${data.orderId}, ${context.userId}, ${order.seller_id}, ${order.shop_id}, ${order.product_id}, ${data.rating}, ${data.body.trim()})`;
    return { ok: true as const };
  });

export const replyReview = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => z.object({ id: z.string().max(40), reply: z.string().min(1).max(800) }).parse(input))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await sql`update reviews set reply = ${data.reply.trim()} where id = ${data.id} and seller_id = ${context.userId}`;
    return { ok: true };
  });

export const listTasks = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({ locale: z.string().optional() }).parse(input ?? {}))
  .handler(async () => {
    const sql = await getSql();
    return sql<{
      id: string;
      title: string;
      description: string;
      budget_nano: string;
      days: number;
      category_id: string;
      status: string;
      created_at: string;
      offers: number;
    }>`
      select t.id, t.title, t.description, t.budget_nano, t.days, t.category_id, t.status, t.created_at::text as created_at,
             (select count(*)::int from proposals p where p.task_id = t.id) as offers
      from tasks t where t.status = 'open' order by t.created_at desc limit 40
    `;
  });

export const createTask = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) =>
    z.object({
      title: z.string().min(4).max(120),
      description: z.string().min(20).max(4000),
      budget: z.string().min(1).max(20),
      days: z.number().int().min(1).max(180),
      categoryId: z.string().max(40),
    }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const mod = moderateText([data.title, data.description]);
    if (mod.status === "rejected") return { ok: false as const, error: "rejected", reason: mod.reason };
    let budget: bigint;
    try {
      budget = parseGramToNano(data.budget);
    } catch {
      return { ok: false as const, error: "price" };
    }
    const sql = await getSql();
    await ensureProfile(sql, context.userId);
    const id = crypto.randomUUID();
    await sql`insert into tasks (id, buyer_id, title, description, budget_nano, days, category_id, status) values
      (${id}, ${context.userId}, ${data.title.trim()}, ${data.description.trim()}, ${budget.toString()}, ${data.days}, ${data.categoryId}, ${mod.status === "quarantined" ? "review" : "open"})`;
    return { ok: true as const, id, moderation: mod.status };
  });

export const getTask = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => z.object({ id: z.string().max(40) }).parse(input))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const tasks = await sql<{
      id: string;
      buyer_id: string;
      title: string;
      description: string;
      budget_nano: string;
      days: number;
      status: string;
      category_id: string;
    }>`select id, buyer_id, title, description, budget_nano, days, status, category_id from tasks where id = ${data.id}`;
    const task = tasks[0];
    if (!task) return null;
    const offers = await sql<{
      id: string;
      seller_id: string;
      price_nano: string;
      days: number;
      pitch: string;
      name: string;
    }>`
      select p.id, p.seller_id, p.price_nano, p.days, p.pitch, coalesce(pr.display_name, 'Продавец') as name
      from proposals p left join profiles pr on pr.user_id = p.seller_id
      where p.task_id = ${task.id} order by p.created_at asc
    `;
    return { ...task, yours: task.buyer_id === context.userId, offers };
  });

export const proposeTask = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) =>
    z.object({
      taskId: z.string().max(40),
      price: z.string().min(1).max(20),
      days: z.number().int().min(1).max(180),
      pitch: z.string().min(10).max(1500),
    }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const mod = moderateText([data.pitch]);
    if (mod.status === "rejected") return { ok: false as const, error: "rejected" };
    let price: bigint;
    try {
      price = parseGramToNano(data.price);
    } catch {
      return { ok: false as const, error: "price" };
    }
    const sql = await getSql();
    const task = await sql<{ buyer_id: string; status: string; title: string; category_id: string }>`
      select buyer_id, status, title, category_id from tasks where id = ${data.taskId}`;
    if (!task[0] || task[0].status !== "open" || task[0].buyer_id === context.userId) return { ok: false as const, error: "state" };
    const shop = await sql`select id from shops where owner_id = ${context.userId} and is_sample = false`;
    if (!shop.length) return { ok: false as const, error: "shop" };
    await sql`
      insert into proposals (id, task_id, seller_id, price_nano, days, pitch)
      values (${crypto.randomUUID()}, ${data.taskId}, ${context.userId}, ${price.toString()}, ${data.days}, ${data.pitch.trim()})
      on conflict (task_id, seller_id) do update set price_nano = excluded.price_nano, days = excluded.days, pitch = excluded.pitch
    `;
    return { ok: true as const };
  });

export const acceptProposal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => z.object({ proposalId: z.string().max(40) }).parse(input))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const rows = await sql<{
      id: string;
      task_id: string;
      seller_id: string;
      price_nano: string;
      buyer_id: string;
      title: string;
      status: string;
    }>`
      select p.id, p.task_id, p.seller_id, p.price_nano, t.buyer_id, t.title, t.status
      from proposals p join tasks t on t.id = p.task_id where p.id = ${data.proposalId}
    `;
    const row = rows[0];
    if (!row || row.buyer_id !== context.userId || row.status !== "open") return { ok: false as const, error: "state" };
    const shop = await sql<{ id: string }>`select id from shops where owner_id = ${row.seller_id} and is_sample = false limit 1`;
    const price = BigInt(row.price_nano);
    const split = splitFee(price);
    const orderId = crypto.randomUUID();
    await sql.query(
      `insert into orders (id, buyer_id, seller_id, shop_id, task_id, title, kind, price_nano, fee_nano, seller_nano, status, deal_status)
       values ($1,$2,$3,$4,$5,$6,'service',$7,$8,$9,'WAITING_FOR_PAYMENT','CREATED')`,
      [orderId, context.userId, row.seller_id, shop[0]?.id ?? null, row.task_id, row.title, price.toString(), split.fee.toString(), split.seller.toString()],
    );
    await sql`update tasks set status = 'assigned' where id = ${row.task_id} and status = 'open'`;
    return { ok: true as const, orderId };
  });

const ticketSchema = z.object({
  kind: z.enum([
    "orders",
    "payment",
    "missing",
    "refund",
    "seller",
    "buyer",
    "suspicious",
    "technical",
    "other",
  ]),
  orderId: z.string().max(40).optional(),
  body: z.string().min(4).max(2000),
});

export const createTicket = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ticketSchema.parse(input))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensureProfile(sql, context.userId);
    const id = crypto.randomUUID();
    let note = "";
    if (data.orderId) {
      const orders = await sql<{ status: string; pay_note: string; buyer_id: string }>`
        select status, pay_note, buyer_id from orders where id = ${data.orderId}`;
      const order = orders[0];
      if (order && order.buyer_id === context.userId) {
        note = ` Статус заказа: ${order.status}. Проверка оплаты: ${order.pay_note || "не отправлялась"}.`;
      }
    }
    const status = data.kind === "refund" || data.kind === "payment" ? "ESCALATED" : "OPEN";
    await sql`insert into tickets (id, user_id, kind, order_id, body, status) values
      (${id}, ${context.userId}, ${data.kind}, ${data.orderId || null}, ${data.body.trim() + note}, ${status})`;
    await sql`insert into ticket_messages (id, ticket_id, author_id, body) values
      (${crypto.randomUUID()}, ${id}, ${context.userId}, ${data.body.trim()})`;
    return { ok: true as const, id, status };
  });

export const myTickets = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const role = await roleOf(sql, context.userId);
    if (staff(role, ["owner", "admin", "support"])) {
      return sql<{ id: string; kind: string; status: string; body: string; created_at: string; user_id: string }>`
        select id, kind, status, body, created_at::text as created_at, user_id from tickets order by created_at desc limit 80`;
    }
    return sql<{ id: string; kind: string; status: string; body: string; created_at: string; user_id: string }>`
      select id, kind, status, body, created_at::text as created_at, user_id from tickets
      where user_id = ${context.userId} order by created_at desc limit 40`;
  });

export const ticketReply = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) =>
    z.object({
      id: z.string().max(40),
      body: z.string().min(1).max(2000),
      status: z.enum(["OPEN", "PROCESSING", "WAITING_FOR_USER", "RESOLVED", "CLOSED", "ESCALATED"]).optional(),
    }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const role = await roleOf(sql, context.userId);
    const rows = await sql<{ user_id: string }>`select user_id from tickets where id = ${data.id}`;
    if (!rows[0]) return { ok: false as const, error: "missing" };
    const isStaff = staff(role, ["owner", "admin", "support"]);
    if (rows[0].user_id !== context.userId && !isStaff) return { ok: false as const, error: "forbidden" };
    await sql`insert into ticket_messages (id, ticket_id, author_id, body) values
      (${crypto.randomUUID()}, ${data.id}, ${context.userId}, ${data.body.trim()})`;
    if (isStaff && data.status) {
      await sql`update tickets set status = ${data.status}, assignee_id = ${context.userId}, updated_at = now() where id = ${data.id}`;
    } else if (!isStaff) {
      await sql`update tickets set status = 'WAITING_FOR_USER', updated_at = now() where id = ${data.id} and status = 'WAITING_FOR_USER'`;
      await sql`update tickets set updated_at = now() where id = ${data.id}`;
    }
    return { ok: true as const };
  });

export const ticketThread = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => z.object({ id: z.string().max(40) }).parse(input))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const role = await roleOf(sql, context.userId);
    const tickets = await sql<{ id: string; user_id: string; kind: string; status: string; body: string; order_id: string | null }>`
      select id, user_id, kind, status, body, order_id from tickets where id = ${data.id}`;
    const ticket = tickets[0];
    if (!ticket) return null;
    if (ticket.user_id !== context.userId && !staff(role, ["owner", "admin", "support", "finance"])) return { forbidden: true as const };
    const messages = await sql<{ id: string; author_id: string; body: string; created_at: string }>`
      select id, author_id, body, created_at::text as created_at from ticket_messages where ticket_id = ${ticket.id} order by created_at asc`;
    return { forbidden: false as const, ticket, messages };
  });

export const listNotes = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    return sql<{ id: string; title: string; body: string; href: string; read_at: string | null; created_at: string }>`
      select id, title, body, href, read_at::text as read_at, created_at::text as created_at
      from notifications where user_id = ${context.userId} order by created_at desc limit 40`;
  });

export const readNotes = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    await sql`update notifications set read_at = now() where user_id = ${context.userId} and read_at is null`;
    return { ok: true };
  });

export const loyaltyInfo = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    await ensureProfile(sql, context.userId);
    const profile = await sql<{ referral_code: string; bonus_nano: string; referred_by: string | null }>`
      select referral_code, bonus_nano, referred_by from profiles where user_id = ${context.userId}`;
    const ledger = await sql<{ id: string; delta_nano: string; reason: string; created_at: string }>`
      select id, delta_nano, reason, created_at::text as created_at from loyalty_ledger where user_id = ${context.userId} order by created_at desc limit 30`;
    return { ...(profile[0] ?? { referral_code: "", bonus_nano: "0", referred_by: null }), ledger };
  });

export const sellerStats = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const views = await sql<{ n: number }>`select coalesce(sum(views),0)::int as n from products where seller_id = ${context.userId}`;
    const orders = await sql<{ status: string; price_nano: string; created_at: string }>`
      select status, price_nano, created_at::text as created_at from orders where seller_id = ${context.userId}`;
    const completed = orders.filter((o) => o.status === "COMPLETED");
    const revenue = completed.reduce((acc, o) => acc + BigInt(o.price_nano), 0n);
    const refunds = orders.filter((o) => o.status === "REFUNDED").length;
    return {
      views: views[0]?.n ?? 0,
      orders: orders.length,
      completed: completed.length,
      refunds,
      revenueNano: revenue.toString(),
      averageNano: completed.length ? (revenue / BigInt(completed.length)).toString() : "0",
      conversion: views[0]?.n ? completed.length / views[0].n : 0,
      series: orders.map((o) => ({ day: o.created_at.slice(5, 10), status: o.status, priceNano: o.price_nano })),
    };
  });

export const claimOwner = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => z.object({ confirm: z.string().max(80) }).parse(input))
  .handler(async ({ context, data }) => {
    if (data.confirm.trim() !== FEE_WALLET) return { ok: false as const, error: "confirm" };
    const sql = await getSql();
    await ensureProfile(sql, context.userId);
    const envOwner = process.env.OWNER_USER_ID;
    if (envOwner && envOwner !== context.userId) return { ok: false as const, error: "env" };
    const updated = await sql.query<{ value: string }>(
      `insert into platform_settings (key, value) values ('owner_user_id', $1)
       on conflict (key) do update set value = excluded.value where platform_settings.value = ''
       returning value`,
      [context.userId],
    );
    const current = await sql<{ value: string }>`select value from platform_settings where key = 'owner_user_id'`;
    if (current[0]?.value !== context.userId) return { ok: false as const, error: "taken" };
    await sql`insert into roles (user_id, role) values (${context.userId}, 'owner') on conflict (user_id) do update set role = 'owner'`;
    await sql`insert into audit_log (id, actor_id, action, detail) values (${crypto.randomUUID()}, ${context.userId}, 'claim_owner', ${updated.length ? "claimed" : "already"})`;
    return { ok: true as const };
  });

export const adminBundle = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const role = await roleOf(sql, context.userId);
    if (!staff(role, ["owner", "admin", "moderator", "support", "finance"])) return { allowed: false as const };
    const users = await sql<{ n: number }>`select count(*)::int as n from profiles`;
    const sellers = await sql<{ n: number }>`select count(*)::int as n from shops where is_sample = false`;
    const orders = await sql<{ status: string; n: number; vol: string }>`
      select status, count(*)::int as n, coalesce(sum(price_nano::numeric),0)::bigint::text as vol from orders group by status`;
    const fee = await sql<{ v: string }>`select coalesce(sum(fee_nano::numeric),0)::bigint::text as v from orders where status = 'COMPLETED'`;
    const disputes = orders.find((o) => o.status === "DISPUTED")?.n ?? 0;
    const refunds = orders.find((o) => o.status === "REFUNDED")?.n ?? 0;
    const completed = orders.find((o) => o.status === "COMPLETED");
    const queue = await sql<{ id: string; title_ru: string; moderation_status: string; moderation_reason: string; seller_id: string }>`
      select id, title_ru, moderation_status, moderation_reason, seller_id from products
      where is_sample = false and moderation_status <> 'approved' order by updated_at desc limit 40`;
    const appeals = await sql<{ id: string; product_id: string; body: string; status: string }>`
      select id, product_id, body, status from appeals order by created_at desc limit 20`;
    const banners = await sql<{ id: string; title_ru: string; active: boolean; is_ad: boolean }>`
      select id, title_ru, active, is_ad from banners order by sort`;
    const settings = await sql<{ key: string; value: string }>`select key, value from platform_settings`;
    const audit = role === "owner" || role === "admin"
      ? await sql<{ actor_id: string; action: string; detail: string; created_at: string }>`
          select actor_id, action, detail, created_at::text as created_at from audit_log order by created_at desc limit 30`
      : [];
    const people = await sql<{ user_id: string; display_name: string; banned: boolean; role: string | null }>`
      select p.user_id, p.display_name, p.banned, r.role from profiles p left join roles r on r.user_id = p.user_id
      order by p.created_at desc limit 40`;
    const promoOn = settings.find((s) => s.key === "promotions_enabled")?.value === "true";
    return {
      allowed: true as const,
      role,
      users: users[0]?.n ?? 0,
      sellers: sellers[0]?.n ?? 0,
      orders: orders.reduce((a, o) => a + o.n, 0),
      completed: completed?.n ?? 0,
      completedVolume: completed?.vol ?? "0",
      feeNano: fee[0]?.v ?? "0",
      disputes,
      refunds,
      byStatus: orders,
      queue,
      appeals,
      banners,
      settings,
      audit,
      people,
      promoOn,
      integrations: {
        bot: Boolean(process.env.TELEGRAM_BOT_TOKEN),
        tonRpc: Boolean(process.env.TON_API_ENDPOINT),
        escrow: Boolean(process.env.ESCROW_ADDRESS),
        s3: Boolean(process.env.S3_BUCKET),
        clamav: Boolean(process.env.CLAMAV_HOST),
        network: "testnet",
      },
    };
  });

export const adminAct = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) =>
    z.object({
      action: z.enum([
        "approve",
        "reject",
        "ban",
        "unban",
        "role",
        "promo",
        "banner",
        "category",
        "fee",
        "appeal",
      ]),
      id: z.string().max(80).optional(),
      value: z.string().max(2000).optional(),
      extra: z.string().max(40).optional(),
    }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const role = await roleOf(sql, context.userId);
    const moderate = staff(role, ["owner", "admin", "moderator"]);
    const owner = role === "owner";
    const admin = staff(role, ["owner", "admin"]);
    if (data.action === "approve" || data.action === "reject") {
      if (!moderate || !data.id) return { ok: false as const, error: "forbidden" };
      const status = data.action === "approve" ? "approved" : "rejected";
      await sql`update products set moderation_status = ${status}, status = ${status === "approved" ? "approved" : "rejected"},
        moderation_reason = ${data.value ?? ""}, updated_at = now() where id = ${data.id} and is_sample = false`;
      if (data.action === "approve") {
        await sql`update product_files set status = 'approved', reason = 'manual' where product_id = ${data.id} and status = 'quarantined'`;
      }
      await sql`insert into audit_log (id, actor_id, action, detail) values (${crypto.randomUUID()}, ${context.userId}, ${data.action}, ${data.id})`;
      return { ok: true as const };
    }
    if (data.action === "ban" || data.action === "unban") {
      if (!admin || !data.id) return { ok: false as const, error: "forbidden" };
      await sql`update profiles set banned = ${data.action === "ban"} where user_id = ${data.id}`;
      await sql`insert into audit_log (id, actor_id, action, detail) values (${crypto.randomUUID()}, ${context.userId}, ${data.action}, ${data.id})`;
      return { ok: true as const };
    }
    if (data.action === "role") {
      if (!owner || !data.id || !data.extra) return { ok: false as const, error: "forbidden" };
      if (!["admin", "moderator", "support", "finance"].includes(data.extra)) return { ok: false as const, error: "role" };
      await sql`insert into roles (user_id, role) values (${data.id}, ${data.extra}) on conflict (user_id) do update set role = excluded.role`;
      await sql`insert into audit_log (id, actor_id, action, detail) values (${crypto.randomUUID()}, ${context.userId}, 'role', ${`${data.id}:${data.extra}`})`;
      return { ok: true as const };
    }
    if (data.action === "promo") {
      if (!owner) return { ok: false as const, error: "forbidden" };
      const on = data.value === "true" ? "true" : "false";
      await sql`insert into platform_settings (key, value) values ('promotions_enabled', ${on})
        on conflict (key) do update set value = excluded.value`;
      await sql`insert into audit_log (id, actor_id, action, detail) values (${crypto.randomUUID()}, ${context.userId}, 'promo', ${on})`;
      return { ok: true as const };
    }
    if (data.action === "fee") {
      if (!owner || !data.value) return { ok: false as const, error: "forbidden" };
      const bps = Number(data.value);
      if (!Number.isInteger(bps) || bps < 0 || bps > 1000) return { ok: false as const, error: "fee" };
      await sql`update platform_settings set value = ${String(bps)} where key = 'fee_bps'`;
      await sql`insert into audit_log (id, actor_id, action, detail) values (${crypto.randomUUID()}, ${context.userId}, 'fee_bps', ${String(bps)})`;
      return { ok: true as const };
    }
    if (data.action === "banner") {
      if (!admin || !data.id) return { ok: false as const, error: "forbidden" };
      await sql`update banners set active = not active where id = ${data.id}`;
      return { ok: true as const };
    }
    if (data.action === "category") {
      if (!admin || !data.value || !data.extra) return { ok: false as const, error: "forbidden" };
      const id = data.extra.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 32);
      if (id.length < 2) return { ok: false as const, error: "id" };
      await sql`insert into categories (id, parent_id, slug, name_ru, name_en, name_pl, sort)
        values (${id}, '', ${id}, ${data.value.slice(0, 80)}, ${data.value.slice(0, 80)}, ${data.value.slice(0, 80)}, 500)
        on conflict (id) do nothing`;
      return { ok: true as const };
    }
    if (data.action === "appeal") {
      if (!moderate || !data.id) return { ok: false as const, error: "forbidden" };
      await sql`update appeals set status = ${data.value === "accept" ? "accepted" : "rejected"} where id = ${data.id}`;
      return { ok: true as const };
    }
    return { ok: false as const, error: "action" };
  });

export const highlightListing = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => z.object({ id: z.string().max(40) }).parse(input))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const flag = await sql<{ value: string }>`select value from platform_settings where key = 'promotions_enabled'`;
    if (flag[0]?.value !== "true") return { ok: false as const, error: "disabled" };
    const updated = await sql.query(
      `update products set highlighted = true, updated_at = now()
       where id = $1 and seller_id = $2 and status = 'approved' and moderation_status = 'approved'
       returning id`,
      [data.id, context.userId],
    );
    if (!updated.length) return { ok: false as const, error: "state" };
    return {
      ok: true as const,
      paid: false as const,
      note: "Заявка на выделение сохранена. Она не оплачена: перевод в mainnet приложение не проводит.",
    };
  });
