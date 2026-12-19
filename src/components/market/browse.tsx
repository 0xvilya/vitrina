import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { Heart, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { useCart } from "@/lib/marketplace/cart";
import { formatGram } from "@/lib/marketplace/money";
import { getHome, getProduct, getShop, rememberSearch, rememberView, searchCatalog, toggleFavorite, toggleFollow } from "@/lib/marketplace/api";
import type { Card } from "@/lib/marketplace/types";
import { ProductCard, Rail, gram } from "./cards";
import { Empty, Shell, SignCard, Skeletons, Wordmark, useI18n } from "./shell";

export function HomePage() {
  const { locale, t } = useI18n();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [data, setData] = useState<Awaited<ReturnType<typeof getHome>> | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let live = true;
    getHome({ data: { locale } })
      .then((value) => { if (live) setData(value); })
      .catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, [locale]);
  return (
    <Shell>
      <header className="px-4 pt-5">
        <Wordmark />
        <form
          className="relative mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            navigate({ to: "/catalog", search: { q, category: "", sort: "new" } });
          }}
        >
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input
            className="field pl-10"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("Название, услуга, магазин", "Title, service, shop", "Tytuł, usługa, sklep")}
            aria-label={t("Поиск", "Search", "Szukaj")}
          />
        </form>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <Link to="/tasks" className="card px-3 py-3 text-center text-sm">{t("Задания", "Tasks", "Zlecenia")}</Link>
          <Link to="/sell" className="card px-3 py-3 text-center text-sm">{t("Продать", "Sell", "Sprzedaj")}</Link>
          <Link to="/support" className="card px-3 py-3 text-center text-sm">{t("Поддержка", "Support", "Wsparcie")}</Link>
        </div>
      </header>
      {error ? <div className="px-4 pt-4"><Empty title={t("Не загрузилось", "Could not load", "Nie udało się wczytać")} body={t("Обновите экран.", "Refresh the screen.", "Odśwież ekran.")} /></div> : null}
      {!data && !error ? <Skeletons /> : null}
      {data ? (
        <>
          <div className="mt-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {data.categories.filter((c) => !c.parentId).map((c) => (
              <Link key={c.id} to="/catalog" search={{ q: "", category: c.id, sort: "new" }} className="shrink-0 rounded-full border border-line px-3 py-2 text-sm">
                {c.name}
              </Link>
            ))}
          </div>
          {data.banners[0] ? (
            <Link to="/catalog" search={{ q: "", category: "", sort: "new" }} className="card mx-4 mt-4 block overflow-hidden">
              <img src={data.banners[0].imageUrl} alt="" className="h-40 w-full object-cover" />
              <div className="space-y-1 p-4">
                {data.banners[0].ad ? <p className="text-[10px] uppercase tracking-[0.16em] text-muted">{t("Реклама", "Ad", "Reklama")}</p> : null}
                <h2 className="font-display text-2xl">{data.banners[0].title}</h2>
                <p className="text-sm text-muted">{data.banners[0].subtitle}</p>
              </div>
            </Link>
          ) : null}
          <Rail title={t("Сейчас смотрят", "Being looked at", "Teraz oglądane")}>
            {data.featured.map((item) => <ProductCard key={item.id} item={item} />)}
          </Rail>
          <section className="mt-7 px-4">
            <h2 className="font-display text-2xl">{t("Магазины", "Shops", "Sklepy")}</h2>
            <div className="mt-3 flex gap-3 overflow-x-auto pb-1">
              {data.shops.map((shop) => (
                <Link key={shop.id} to="/shop/$slug" params={{ slug: shop.slug }} className="card w-56 shrink-0 overflow-hidden">
                  <img src={shop.coverUrl} alt="" className="h-24 w-full object-cover" />
                  <div className="p-3">
                    <p className="text-sm">{shop.name}</p>
                    <p className="text-xs text-muted">{shop.sample ? t("Образец витрины", "Sample shop", "Sklep przykładowy") : t("Магазин", "Shop", "Sklep")} · {shop.products}</p>
                  </div>
                </Link>
              ))}
            </div>
          </section>
          <Rail title={t("Новые", "New", "Nowe")}>{data.fresh.slice(0, 4).map((item) => <ProductCard key={item.id} item={item} />)}</Rail>
          <Rail title={t("Со скидкой", "Discounted", "Z rabatem")}>{data.deals.map((item) => <ProductCard key={item.id} item={item} />)}</Rail>
          <Rail title={t("Услуги", "Services", "Usługi")}>{data.services.slice(0, 4).map((item) => <ProductCard key={item.id} item={item} />)}</Rail>
        </>
      ) : null}
    </Shell>
  );
}

export function CatalogPage() {
  const search = useSearch({ from: "/catalog" });
  const { locale, t } = useI18n();
  const user = useCurrentUser();
  const [q, setQ] = useState(search.q);
  const [items, setItems] = useState<Card[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState(search.sort || "new");
  const [kind, setKind] = useState("");
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const [discount, setDiscount] = useState(false);
  const [maxDays, setMaxDays] = useState(0);
  const [minRating, setMinRating] = useState(0);
  const [cats, setCats] = useState<{ id: string; name: string; parentId: string }[]>([]);
  async function run(offset: number, replace: boolean) {
    setLoading(true);
    const res = await searchCatalog({
      data: {
        locale,
        q,
        category: search.category,
        sort,
        kind,
        min,
        max,
        discount,
        maxDays: maxDays || undefined,
        minRating: minRating || undefined,
        offset,
      },
    });
    if (res.limited) toast(t("Слишком часто. Подождите минуту.", "Too many searches. Wait a minute.", "Zbyt często. Odczekaj minutę."));
    setItems((prev) => (replace ? res.items : [...prev, ...res.items]));
    setNext(res.next);
    setLoading(false);
    if (replace && q && user) rememberSearch({ data: { q } }).catch(() => undefined);
  }
  useEffect(() => {
    getHome({ data: { locale } }).then((home) => setCats(home.categories)).catch(() => undefined);
  }, [locale]);
  useEffect(() => {
    run(0, true).catch(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale, search.category, sort, kind, discount, maxDays, minRating]);
  return (
    <Shell>
      <header className="px-4 pt-5">
        <Wordmark />
        <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); run(0, true).catch(() => undefined); }}>
          <input className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Поиск", "Search", "Szukaj")} />
          <button className="btn" type="submit">{t("Найти", "Find", "Szukaj")}</button>
        </form>
        <div className="mt-3 flex gap-2 overflow-x-auto">
          {cats.filter((c) => !c.parentId).map((c) => (
            <Link key={c.id} to="/catalog" search={{ q, category: c.id, sort }} className={`shrink-0 rounded-full border px-3 py-2 text-sm ${search.category === c.id ? "border-accent text-accent" : "border-line"}`}>{c.name}</Link>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <select className="field" value={sort} onChange={(e) => setSort(e.target.value)} aria-label={t("Сортировка", "Sort", "Sortowanie")}>
            <option value="new">{t("Сначала новые", "Newest", "Najnowsze")}</option>
            <option value="popular">{t("По популярности", "Popular", "Popularne")}</option>
            <option value="price_asc">{t("Цена вверх", "Price up", "Cena rosnąco")}</option>
            <option value="price_desc">{t("Цена вниз", "Price down", "Cena malejąco")}</option>
            <option value="rating">{t("Рейтинг магазина", "Shop rating", "Ocena sklepu")}</option>
          </select>
          <select className="field" value={kind} onChange={(e) => setKind(e.target.value)} aria-label={t("Тип", "Type", "Typ")}>
            <option value="">{t("Все типы", "All types", "Wszystkie")}</option>
            <option value="digital">{t("Цифровой товар", "Digital good", "Dobro cyfrowe")}</option>
            <option value="service">{t("Услуга", "Service", "Usługa")}</option>
          </select>
          <input className="field" inputMode="decimal" placeholder={t("Цена от", "Min", "Od")} value={min} onChange={(e) => setMin(e.target.value)} />
          <input className="field" inputMode="decimal" placeholder={t("Цена до", "Max", "Do")} value={max} onChange={(e) => setMax(e.target.value)} />
          <select className="field" value={maxDays} onChange={(e) => setMaxDays(Number(e.target.value))} aria-label={t("Срок", "Deadline", "Termin")}>
            <option value={0}>{t("Любой срок", "Any time", "Dowolny czas")}</option>
            <option value={3}>{t("До 3 дней", "Within 3 days", "Do 3 dni")}</option>
            <option value={7}>{t("До 7 дней", "Within 7 days", "Do 7 dni")}</option>
            <option value={14}>{t("До 14 дней", "Within 14 days", "Do 14 dni")}</option>
          </select>
          <select className="field" value={minRating} onChange={(e) => setMinRating(Number(e.target.value))} aria-label={t("Рейтинг", "Rating", "Ocena")}>
            <option value={0}>{t("Любой рейтинг", "Any rating", "Dowolna ocena")}</option>
            <option value={4}>{t("От 4.0", "From 4.0", "Od 4.0")}</option>
            <option value={4.5}>{t("От 4.5", "From 4.5", "Od 4.5")}</option>
          </select>
        </div>
        <div className="mt-3 flex items-center justify-between gap-3">
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" checked={discount} onChange={(e) => setDiscount(e.target.checked)} />
            {t("Со скидкой", "Discounted", "Z rabatem")}
          </label>
          <button className="btn" type="button" onClick={() => run(0, true).catch(() => undefined)}>{t("Показать", "Show", "Pokaż")}</button>
        </div>
      </header>
      <div className="mt-4 grid grid-cols-2 gap-3 px-4">
        {items.map((item) => <ProductCard key={item.id} item={item} />)}
      </div>
      {!loading && items.length === 0 ? <div className="px-4 pt-4"><Empty title={t("Ничего не нашлось", "Nothing matched", "Nic nie pasuje")} body={t("Смените запрос или фильтр.", "Change the query or a filter.", "Zmień zapytanie albo filtr.")} /></div> : null}
      {loading ? <Skeletons /> : null}
      {next !== null ? <div className="px-4 pt-4"><button className="btn w-full" type="button" onClick={() => run(next, false)}>{t("Ещё", "More", "Więcej")}</button></div> : null}
    </Shell>
  );
}

export function ProductPage() {
  const { id } = useParams({ from: "/product/$id" });
  const { locale, t } = useI18n();
  const user = useCurrentUser();
  const cart = useCart();
  const [saved, setSaved] = useState(false);
  const [data, setData] = useState<Awaited<ReturnType<typeof getProduct>> | undefined>(undefined);
  useEffect(() => {
    let live = true;
    getProduct({ data: { id, locale } }).then((value) => { if (live) setData(value); }).catch(() => { if (live) setData(null); });
    if (user) rememberView({ data: { productId: id } }).catch(() => undefined);
    try {
      const savedIds = JSON.parse(localStorage.getItem("vitrina-saved") || "[]") as string[];
      if (live) setSaved(savedIds.includes(id));
    } catch {
      /* ignore broken local list */
    }
    return () => { live = false; };
  }, [id, locale, user]);
  if (data === undefined) return <Shell><Skeletons /></Shell>;
  if (!data || ("hidden" in data && data.hidden)) {
    return <Shell><div className="px-4 pt-6"><Empty title={t("Объявление недоступно", "Listing unavailable", "Ogłoszenie niedostępne")} body={t("Оно не прошло публикацию или снято.", "It is not published.", "Nie jest opublikowane.")} /></div></Shell>;
  }
  if (!("card" in data)) return <Shell><Skeletons /></Shell>;
  const item = data.card;
  return (
    <Shell>
      <div className="px-4 pt-5 pb-24">
        <Wordmark />
        <img src={item.imageUrl} alt={item.title} className="card mt-4 aspect-[4/3] w-full object-cover" />
        <div className="mt-4 flex items-start justify-between gap-3">
          <h1 className="font-display text-3xl">{item.title}</h1>
          <button
            type="button"
            className={`btn-ghost btn px-3 ${saved ? "text-accent" : ""}`}
            aria-pressed={saved}
            onClick={() => {
              if (!user) { toast(t("Войдите, чтобы сохранить", "Sign in to save", "Zaloguj się, aby zapisać")); return; }
              toggleFavorite({ data: { productId: item.id } })
                .then((res) => {
                  setSaved(res.on);
                  const prev = JSON.parse(localStorage.getItem("vitrina-saved") || "[]") as string[];
                  const next = res.on ? [...new Set([...prev, item.id])] : prev.filter((pid) => pid !== item.id);
                  localStorage.setItem("vitrina-saved", JSON.stringify(next));
                  toast(res.on ? t("В избранном", "Saved", "Zapisano") : t("Убрано из избранного", "Removed", "Usunięto"));
                })
                .catch(() => toast(t("Не вышло", "Failed", "Nie udało się")));
            }}
          >
            <Heart size={18} fill={saved ? "currentColor" : "none"} />
          </button>
        </div>
        <p className="mt-2 tabular-nums text-lg">
          {gram(item.priceNano, item.discountBps)} GRAM
          {item.discountBps > 0 ? <span className="ml-2 text-sm text-muted line-through">{formatGram(item.priceNano)}</span> : null}
        </p>
        <p className="text-sm text-muted">
          <Link to="/shop/$slug" params={{ slug: item.shopSlug }} className="underline">{item.shopName}</Link>
          {item.verified ? ` · ${t("проверен", "checked", "sprawdzony")}` : ""}
          {item.rating ? ` · ${item.rating}` : ` · ${t("пока без оценок", "no ratings yet", "jeszcze bez ocen")}`}
        </p>
        {item.sample ? <p className="mt-3 text-sm text-muted">{t("Это образец витрины, не магазин живого продавца. Заказ можно создать, оплата не станет «успешной» без реальной проверки testnet.", "This is a platform sample, not a live seller. You can open an order. It will not show as paid without a real testnet check.", "To próbka platformy, nie żywy sprzedawca. Zamówienie nie stanie się opłacone bez prawdziwego sprawdzenia testnet.")}</p> : null}
        <p className="mt-4 text-sm leading-relaxed">{data.description}</p>
        <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
          <div className="card p-3"><dt className="text-muted">{t("Тип", "Type", "Typ")}</dt><dd>{item.kind === "service" ? t("Услуга", "Service", "Usługa") : t("Цифровой товар", "Digital", "Cyfrowe")}</dd></div>
          <div className="card p-3"><dt className="text-muted">{t("Срок", "Time", "Czas")}</dt><dd>{item.days || "—"} {t("дн.", "days", "dni")}</dd></div>
          <div className="card p-3"><dt className="text-muted">{t("Правки", "Revisions", "Poprawki")}</dt><dd>{data.revisions}</dd></div>
          <div className="card p-3"><dt className="text-muted">{t("Наличие", "Stock", "Dostępność")}</dt><dd>{data.stock === null ? t("услуга", "service", "usługa") : data.stock}</dd></div>
        </dl>
        {data.terms ? <p className="mt-4 text-sm"><span className="text-muted">{t("Условия. ", "Terms. ", "Warunki. ")}</span>{data.terms}</p> : null}
        {data.stages ? <p className="mt-2 text-sm"><span className="text-muted">{t("Этапы. ", "Stages. ", "Etapy. ")}</span>{data.stages}</p> : null}
        {data.tags ? <p className="mt-2 text-sm text-muted">{data.tags}</p> : null}
        <section className="mt-6">
          <h2 className="font-display text-2xl">{t("Отзывы", "Reviews", "Opinie")}</h2>
          {data.reviews.length === 0 ? <p className="mt-2 text-sm text-muted">{t("Оценок ещё нет. Отзыв пишется только после завершённого заказа.", "No ratings yet. A review needs a completed order.", "Brak ocen. Opinia wymaga zakończonego zamówienia.")}</p> : null}
          <ul className="mt-3 space-y-2">
            {data.reviews.map((r) => (
              <li key={r.id} className="card p-3 text-sm">
                <p className="tabular-nums">{r.rating} / 5</p>
                <p className="mt-1">{r.body}</p>
                {r.reply ? <p className="mt-2 text-muted">{t("Ответ продавца: ", "Seller: ", "Sprzedawca: ")}{r.reply}</p> : null}
              </li>
            ))}
          </ul>
        </section>
        {data.related.length > 0 ? (
          <section className="mt-6">
            <h2 className="font-display text-2xl">{t("Похожие", "Similar", "Podobne")}</h2>
            <div className="mt-3 grid grid-cols-2 gap-3">
              {data.related.map((rel) => <ProductCard key={rel.id} item={rel} />)}
            </div>
          </section>
        ) : null}
        <div className="fixed inset-x-0 bottom-16 z-10 border-t border-line bg-bg/95 px-4 py-3 backdrop-blur">
          <div className="mx-auto flex max-w-lg items-center gap-2 md:max-w-3xl">
            <p className="min-w-0 flex-1 truncate tabular-nums">{gram(item.priceNano, item.discountBps)} GRAM</p>
            <button
              type="button"
              className="btn-ghost btn"
              onClick={() => {
                const added = cart.add({
                  id: item.id,
                  title: item.title,
                  priceNano: item.priceNano,
                  discountBps: item.discountBps,
                  imageUrl: item.imageUrl,
                  shopName: item.shopName,
                  sample: item.sample,
                });
                toast(added ? t("В корзине", "Added to cart", "Dodano do koszyka") : t("Уже в корзине", "Already in the cart", "Już w koszyku"));
              }}
            >
              {t("В корзину", "Add", "Do koszyka")}
            </button>
            <Link to="/checkout/$id" params={{ id: item.id }} className="btn">{t("Заказать", "Order", "Zamów")}</Link>
          </div>
        </div>
      </div>
    </Shell>
  );
}

export function ShopPage() {
  const { slug } = useParams({ from: "/shop/$slug" });
  const { locale, t } = useI18n();
  const user = useCurrentUser();
  const [following, setFollowing] = useState(false);
  const [shop, setShop] = useState<Awaited<ReturnType<typeof getShop>> | undefined>(undefined);
  useEffect(() => {
    let live = true;
    getShop({ data: { slug, locale } })
      .then((value) => {
        if (!live) return;
        setShop(value);
      })
      .catch(() => { if (live) setShop(null); });
    return () => { live = false; };
  }, [slug, locale, user]);
  if (shop === undefined) return <Shell><Skeletons /></Shell>;
  if (!shop) return <Shell><div className="px-4 pt-6"><Empty title={t("Магазин не найден", "Shop not found", "Nie ma sklepu")} body="" /></div></Shell>;
  return (
    <Shell>
      <div className="px-4 pt-5">
        <Wordmark />
        <img src={shop.coverUrl} alt="" className="card mt-4 h-40 w-full object-cover" />
        <div className="mt-4 flex items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-3xl">{shop.name}</h1>
            <p className="text-sm text-muted">{shop.sample ? t("Образец", "Sample", "Próbka") : shop.verified ? t("Проверен", "Checked", "Sprawdzony") : t("Новый", "New", "Nowy")}</p>
          </div>
          <button type="button" className="btn-ghost btn" onClick={() => {
            if (!user) { toast(t("Войдите, чтобы подписаться", "Sign in to follow", "Zaloguj się, aby obserwować")); return; }
            toggleFollow({ data: { shopId: shop.id } }).then((r) => {
              setFollowing(r.on);
              toast(r.on ? t("Вы подписаны", "Following", "Obserwujesz") : t("Подписка снята", "Unfollowed", "Cofnięto"));
            }).catch(() => undefined);
          }}>{following ? t("Вы подписаны", "Following", "Obserwujesz") : t("Подписаться", "Follow", "Obserwuj")}</button>
        </div>
        <p className="mt-3 text-sm leading-relaxed">{shop.description}</p>
        <dl className="mt-4 grid grid-cols-3 gap-2 text-center text-sm">
          <div className="card p-3"><dt className="text-muted">{t("Заказы", "Orders", "Zamówienia")}</dt><dd className="tabular-nums">{shop.orders}</dd></div>
          <div className="card p-3"><dt className="text-muted">{t("Подписки", "Follows", "Obserwujący")}</dt><dd className="tabular-nums">{shop.followers}</dd></div>
          <div className="card p-3"><dt className="text-muted">{t("Оценка", "Rating", "Ocena")}</dt><dd>{shop.rating || "—"}</dd></div>
        </dl>
        {shop.rules ? <p className="mt-4 text-sm text-muted">{shop.rules}</p> : null}
        <div className="mt-4 grid grid-cols-2 gap-3">
          {shop.products.map((item) => <ProductCard key={item.id} item={item} />)}
        </div>
        <h2 className="mt-6 font-display text-2xl">{t("История отзывов", "Review history", "Historia opinii")}</h2>
        {shop.reviews.length === 0 ? <p className="mt-2 text-sm text-muted">{t("Подтверждённых отзывов нет. Накрутка отключена: отзыв только с завершённого заказа.", "No confirmed reviews. A review can only follow a completed order.", "Brak potwierdzonych opinii. Opinia tylko po zakończonym zamówieniu.")}</p> : null}
      </div>
    </Shell>
  );
}
