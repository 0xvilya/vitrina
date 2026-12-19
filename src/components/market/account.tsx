import { Link, useParams } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis } from "recharts";
import { UserButton } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import {
  adminAct,
  adminBundle,
  appealListing,
  claimOwner,
  createTicket,
  getLegal,
  getMe,
  highlightListing,
  listLegal,
  listNotes,
  loyaltyInfo,
  myListings,
  myTickets,
  readNotes,
  saveListing,
  saveProfile,
  saveShop,
  sellerStats,
  setListingState,
  ticketReply,
  ticketThread,
  uploadDeliverable,
} from "@/lib/marketplace/api";
import { FEE_WALLET } from "@/lib/marketplace/api";
import { formatGram } from "@/lib/marketplace/money";
import type { Locale } from "@/lib/marketplace/types";
import { ProductCard, gram } from "./cards";
import { Empty, Shell, SignCard, Skeletons, Wordmark, useI18n } from "./shell";

function useSigned() {
  return useCurrentUserState();
}

export function ProfilePage() {
  const { t, locale, setLocale } = useI18n();
  const { user, isPending } = useSigned();
  const [me, setMe] = useState<Awaited<ReturnType<typeof getMe>> | null>(null);
  useEffect(() => {
    if (!user) return;
    getMe({ data: { name: user.displayName ?? "", locale } }).then(setMe).catch(() => undefined);
  }, [user, locale]);
  if (isPending) return <Shell><Skeletons /></Shell>;
  if (!user) return <Shell><div className="px-4 pt-6 space-y-4"><Wordmark /><SignCard /></div></Shell>;
  return (
    <Shell>
      <div className="space-y-3 px-4 pt-5">
        <Wordmark />
        <div className="flex items-center justify-between">
          <div>
            <h1 className="font-display text-3xl">{me?.name || user.displayName || t("Профиль", "Profile", "Profil")}</h1>
            <p className="text-sm text-muted">{me?.role ? me.role : t("Покупатель и продавец", "Buyer and seller", "Kupujący i sprzedawca")}</p>
          </div>
          <UserButton />
        </div>
        <div className="card p-4 text-sm">
          <p className="tabular-nums">{t("Бонус", "Bonus", "Bonus")}: {formatGram(me?.bonusNano || "0")} GRAM</p>
          <p className="mt-1">{t("Код приглашения", "Invite code", "Kod zaproszenia")}: {me?.referralCode}</p>
          <p className="mt-2 text-muted">{t("Интерфейс считает GRAM. Это отображение нативного TON, не отдельная монета и не jetton.", "GRAM is the label for native TON, not a separate coin or jetton.", "GRAM to nazwa natywnego TON, nie osobna moneta ani jetton.")}</p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Link className="btn" to="/seller">{t("Кабинет продавца", "Seller desk", "Panel sprzedawcy")}</Link>
          <Link className="btn-ghost btn" to="/sell">{t("Новое объявление", "New listing", "Nowe ogłoszenie")}</Link>
          <Link className="btn-ghost btn" to="/loyalty">{t("Лояльность", "Loyalty", "Lojalność")}</Link>
          <Link className="btn-ghost btn" to="/support">{t("Поддержка", "Support", "Wsparcie")}</Link>
          <Link className="btn-ghost btn" to="/notifications">{t("Уведомления", "Notices", "Powiadomienia")} {me?.unread ? `(${me.unread})` : ""}</Link>
          <Link className="btn-ghost btn" to="/settings">{t("Настройки", "Settings", "Ustawienia")}</Link>
          <Link className="btn-ghost btn" to="/admin">{t("Администрирование", "Admin", "Administracja")}</Link>
          <Link className="btn-ghost btn" to="/tasks">{t("Биржа", "Board", "Giełda")}</Link>
        </div>
        <label className="text-sm">{t("Язык", "Language", "Język")}
          <select className="field mt-1" value={locale} onChange={(e) => setLocale(e.target.value as Locale)}>
            <option value="ru">Русский</option>
            <option value="en">English</option>
            <option value="pl">Polski</option>
          </select>
        </label>
        <h2 className="font-display text-2xl">{t("Недавно смотрели", "Recently viewed", "Ostatnio oglądane")}</h2>
        <div className="grid grid-cols-2 gap-3">
          {me?.recent.map((item) => <ProductCard key={item.id} item={item} />)}
        </div>
        {me && me.recent.length === 0 ? <p className="text-sm text-muted">{t("История просмотров пуста.", "No view history yet.", "Historia wyświetleń jest pusta.")}</p> : null}
      </div>
    </Shell>
  );
}

export function FavoritesPage() {
  const { t, locale } = useI18n();
  const { user, isPending } = useSigned();
  const [me, setMe] = useState<Awaited<ReturnType<typeof getMe>> | null>(null);
  useEffect(() => { if (user) getMe({ data: { locale } }).then(setMe).catch(() => undefined); }, [user, locale]);
  if (isPending) return <Shell><Skeletons /></Shell>;
  if (!user) return <Shell><div className="px-4 pt-6"><SignCard /></div></Shell>;
  return (
    <Shell>
      <div className="px-4 pt-5">
        <Wordmark />
        <h1 className="mt-4 font-display text-3xl">{t("Избранное", "Saved", "Zapisane")}</h1>
        {me && me.favorites.length === 0 ? <div className="mt-4"><Empty title={t("Пока пусто", "Nothing saved", "Pusto")} body={t("Отмечайте объявления на карточке.", "Save listings from their page.", "Zapisuj ogłoszenia z karty.")} /></div> : null}
        <div className="mt-4 grid grid-cols-2 gap-3">{me?.favorites.map((item) => <ProductCard key={item.id} item={item} />)}</div>
      </div>
    </Shell>
  );
}

export function SettingsPage() {
  const { t, locale, setLocale } = useI18n();
  const { user, isPending } = useSigned();
  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [theme, setTheme] = useState("system");
  const [ton, setTon] = useState("");
  const [referral, setReferral] = useState("");
  useEffect(() => {
    if (!user) return;
    getMe({ data: { name: user.displayName ?? "", locale } }).then((me) => {
      setName(me.name);
      setBio(me.bio);
      setTheme(me.theme);
      setTon(me.tonAddress);
    }).catch(() => undefined);
  }, [user, locale]);
  if (isPending) return <Shell><Skeletons /></Shell>;
  if (!user) return <Shell><div className="px-4 pt-6"><SignCard /></div></Shell>;
  return (
    <Shell>
      <form className="space-y-3 px-4 pt-5" onSubmit={(e) => {
        e.preventDefault();
        saveProfile({ data: { name, bio, locale, theme: theme as "system" | "light" | "dark", tonAddress: ton, referral } }).then((res) => {
          if (!res.ok) toast(t("Проверьте адрес TON", "Check the TON address", "Sprawdź adres TON"));
          else {
            localStorage.setItem("vitrina-theme", theme);
            const dark = theme === "dark" || (theme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
            document.documentElement.dataset.theme = dark ? "dark" : "light";
            setLocale(locale);
            toast(t("Сохранено", "Saved", "Zapisane"));
          }
        }).catch(() => toast(t("Не вышло", "Failed", "Nie udało się")));
      }}>
        <Wordmark />
        <h1 className="font-display text-3xl">{t("Настройки", "Settings", "Ustawienia")}</h1>
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("Имя", "Name", "Imię")} />
        <textarea className="field min-h-20" value={bio} onChange={(e) => setBio(e.target.value)} placeholder={t("О себе", "About", "O sobie")} />
        <select className="field" value={theme} onChange={(e) => setTheme(e.target.value)}>
          <option value="system">{t("Как в системе", "System", "System")}</option>
          <option value="light">{t("Светлая", "Light", "Jasny")}</option>
          <option value="dark">{t("Тёмная", "Dark", "Ciemny")}</option>
        </select>
        <input className="field" value={ton} onChange={(e) => setTon(e.target.value)} placeholder={t("Адрес TON-кошелька", "TON wallet address", "Adres portfela TON")} />
        <input className="field" value={referral} onChange={(e) => setReferral(e.target.value)} placeholder={t("Код того, кто пригласил", "Inviter code", "Kod zapraszającego")} />
        <button className="btn w-full" type="submit">{t("Сохранить", "Save", "Zapisz")}</button>
        <p className="text-xs text-muted">{t("Адрес только записывается в профиль. Перевода при сохранении нет.", "The address is stored on the profile. Saving it sends nothing.", "Adres jest tylko zapisany. Zapis nic nie wysyła.")}</p>
        <LegalLinks />
      </form>
    </Shell>
  );
}

function LegalLinks() {
  const { locale } = useI18n();
  const [docs, setDocs] = useState<{ slug: string; title: string }[]>([]);
  useEffect(() => { listLegal({ data: { locale } }).then(setDocs).catch(() => undefined); }, [locale]);
  return (
    <ul className="space-y-1 text-sm">
      {docs.map((doc) => <li key={doc.slug}><Link className="underline" to="/legal/$slug" params={{ slug: doc.slug }}>{doc.title}</Link></li>)}
    </ul>
  );
}

export function LegalPage() {
  const { slug } = useParams({ from: "/legal/$slug" });
  const { locale } = useI18n();
  const [doc, setDoc] = useState<Awaited<ReturnType<typeof getLegal>> | undefined>(undefined);
  useEffect(() => { getLegal({ data: { slug, locale } }).then(setDoc).catch(() => setDoc(null)); }, [slug, locale]);
  return (
    <Shell>
      <article className="px-4 pt-5">
        <Wordmark />
        {!doc ? <Skeletons /> : (
          <>
            <h1 className="mt-4 font-display text-3xl">{doc.title}</h1>
            <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed">{doc.body}</p>
          </>
        )}
      </article>
    </Shell>
  );
}

export function SellPage() {
  const { t, locale } = useI18n();
  const { user, isPending } = useSigned();
  const [me, setMe] = useState<Awaited<ReturnType<typeof getMe>> | null>(null);
  const [shopName, setShopName] = useState("");
  const [slug, setSlug] = useState("");
  const [about, setAbout] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("25");
  const [kind, setKind] = useState<"digital" | "service">("service");
  const [categoryId, setCategoryId] = useState("custom");
  const [days, setDays] = useState(5);
  const [rights, setRights] = useState(false);
  const [imageUrl, setImageUrl] = useState("");
  const [cats, setCats] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    if (!user) return;
    getMe({ data: { locale, name: user.displayName ?? "" } }).then((value) => {
      setMe(value);
      if (value.shop) { setShopName(value.shop.name); setSlug(value.shop.slug); }
    }).catch(() => undefined);
    import("@/lib/marketplace/api").then(({ getHome }) => getHome({ data: { locale } })).then((home) => {
      setCats(home.categories.filter((c) => !c.parentId).map((c) => ({ id: c.id, name: c.name })));
    }).catch(() => undefined);
  }, [user, locale]);
  if (isPending) return <Shell><Skeletons /></Shell>;
  if (!user) return <Shell><div className="px-4 pt-6"><SignCard /></div></Shell>;
  return (
    <Shell>
      <div className="space-y-4 px-4 pt-5">
        <Wordmark />
        <h1 className="font-display text-3xl">{t("Объявление", "Listing", "Ogłoszenie")}</h1>
        <form className="card space-y-2 p-4" onSubmit={(e) => {
          e.preventDefault();
          saveShop({ data: { name: shopName, slug, description: about, rules: "", contact: "" } }).then((res) => toast(res.ok ? t("Магазин сохранён", "Shop saved", "Sklep zapisany") : res.error)).catch(() => undefined);
        }}>
          <h2 className="font-display text-xl">{t("Магазин", "Shop", "Sklep")}</h2>
          <input className="field" value={shopName} onChange={(e) => setShopName(e.target.value)} placeholder={t("Название", "Name", "Nazwa")} />
          <input className="field" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} placeholder="slug" />
          <textarea className="field min-h-20" value={about} onChange={(e) => setAbout(e.target.value)} placeholder={t("Описание", "Description", "Opis")} />
          <button className="btn w-full" type="submit">{me?.shop ? t("Обновить магазин", "Update shop", "Aktualizuj sklep") : t("Создать магазин", "Create shop", "Utwórz sklep")}</button>
        </form>
        <form className="card space-y-2 p-4" onSubmit={(e) => {
          e.preventDefault();
          if (!rights) { toast(t("Подтвердите права", "Confirm you have the rights", "Potwierdź prawa")); return; }
          saveListing({
            data: { title, description, categoryId, price, kind, days, rights: true, imageUrl, stock: kind === "digital" ? 10 : null, tags: "", terms: "", stages: "", extras: "" },
          }).then((res) => {
            if (!res.ok) toast(String(res.error));
            else toast(`${res.moderation}${res.reason ? `: ${res.reason}` : ""}`);
          }).catch(() => toast(t("Не вышло", "Failed", "Nie udało się")));
        }}>
          <h2 className="font-display text-xl">{t("Публикация", "Publish", "Publikacja")}</h2>
          <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("Название", "Title", "Tytuł")} />
          <textarea className="field min-h-24" value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t("Что входит, срок, правки. Минимум 20 символов.", "What is included. At least 20 characters.", "Co wchodzi w skład. Minimum 20 znaków.")} />
          <select className="field" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <input className="field" value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" aria-label="GRAM" />
            <select className="field" value={kind} onChange={(e) => setKind(e.target.value as "digital" | "service")}>
              <option value="service">{t("Услуга", "Service", "Usługa")}</option>
              <option value="digital">{t("Цифровой товар", "Digital good", "Dobro cyfrowe")}</option>
            </select>
          </div>
          <input className="field" type="number" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label={t("Срок, дни", "Days", "Dni")} />
          <label className="text-sm">{t("Обложка", "Cover", "Okładka")}
            <input className="mt-1 block w-full text-sm" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = () => setImageUrl(String(reader.result || ""));
              reader.readAsDataURL(file);
            }} />
          </label>
          <label className="flex min-h-11 items-start gap-2 text-sm">
            <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} />
            {t("Подтверждаю право распространять этот цифровой товар или оказывать услугу. Проверка файла это право не доказывает.", "I confirm I have the right to distribute this. A file check does not prove that right.", "Potwierdzam prawo do rozpowszechniania. Sprawdzenie pliku tego nie dowodzi.")}
          </label>
          <button className="btn w-full" type="submit">{t("Отправить на проверку", "Submit for review", "Wyślij do sprawdzenia")}</button>
        </form>
        <Mine />
      </div>
    </Shell>
  );
}

function Mine() {
  const { t } = useI18n();
  const [rows, setRows] = useState<Awaited<ReturnType<typeof myListings>>>([]);
  useEffect(() => { myListings().then(setRows).catch(() => undefined); }, []);
  if (!rows.length) return null;
  return (
    <ul className="space-y-2">
      {rows.map((row) => (
        <li key={row.id} className="card p-3 text-sm">
          <p>{row.title_ru}</p>
          <p className="text-muted">{row.moderation_status} · {gram(row.price_nano)} GRAM · {row.views}</p>
          {row.moderation_reason ? <p className="mt-1">{row.moderation_reason}</p> : null}
          <div className="mt-2 flex flex-wrap gap-2">
            <button className="btn-ghost btn" type="button" onClick={() => setListingState({ data: { id: row.id, state: row.status === "paused" ? "resume" : "pause" } }).then(() => myListings().then(setRows))}>{row.status === "paused" ? t("Вернуть", "Resume", "Wznów") : t("Пауза", "Pause", "Pauza")}</button>
            <button className="btn-ghost btn" type="button" onClick={() => highlightListing({ data: { id: row.id } }).then((res) => toast(res.ok ? res.note : t("Продвижение выключено или объявление не опубликовано", "Promotion is off or the listing is not live", "Promocja wyłączona albo ogłoszenie nie jest aktywne")))}>{t("Выделить", "Highlight", "Wyróżnij")}</button>
            <button className="btn-danger btn" type="button" onClick={() => {
              const body = window.prompt(t("Почему решение неверное?", "Why is the decision wrong?", "Dlaczego decyzja jest błędna?")) || "";
              if (body.trim().length < 10) return;
              appealListing({ data: { productId: row.id, body } }).then(() => toast(t("Апелляция отправлена", "Appeal sent", "Odwołanie wysłane")));
            }}>{t("Апелляция", "Appeal", "Odwołanie")}</button>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function SellerPage() {
  const { t } = useI18n();
  const { user, isPending } = useSigned();
  const [stats, setStats] = useState<Awaited<ReturnType<typeof sellerStats>> | null>(null);
  useEffect(() => { if (user) sellerStats().then(setStats).catch(() => undefined); }, [user]);
  if (isPending) return <Shell><Skeletons /></Shell>;
  if (!user) return <Shell><div className="px-4 pt-6"><SignCard /></div></Shell>;
  const chart = (stats?.series ?? []).slice(-8).map((p, i) => ({ name: String(i + 1), v: Number(formatGram(p.priceNano)) }));
  return (
    <Shell>
      <div className="space-y-3 px-4 pt-5">
        <Wordmark />
        <h1 className="font-display text-3xl">{t("Кабинет", "Desk", "Panel")}</h1>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div className="card p-3"><p className="text-muted">{t("Просмотры", "Views", "Wyświetlenia")}</p><p className="tabular-nums text-xl">{stats?.views ?? 0}</p></div>
          <div className="card p-3"><p className="text-muted">{t("Заказы", "Orders", "Zamówienia")}</p><p className="tabular-nums text-xl">{stats?.orders ?? 0}</p></div>
          <div className="card p-3"><p className="text-muted">{t("Завершено", "Completed", "Zakończone")}</p><p className="tabular-nums text-xl">{stats?.completed ?? 0}</p></div>
          <div className="card p-3"><p className="text-muted">{t("Возвраты", "Refunds", "Zwroty")}</p><p className="tabular-nums text-xl">{stats?.refunds ?? 0}</p></div>
        </div>
        <p className="text-sm tabular-nums">{t("Выручка завершённых", "Completed revenue", "Przychód zakończonych")}: {formatGram(stats?.revenueNano || "0")} GRAM</p>
        <p className="text-sm tabular-nums">{t("Средний чек", "Average", "Średnia")}: {formatGram(stats?.averageNano || "0")} GRAM</p>
        <div className="card h-48 p-2">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chart.length ? chart : [{ name: "—", v: 0 }]}>
              <XAxis dataKey="name" stroke="currentColor" fontSize={11} />
              <YAxis stroke="currentColor" fontSize={11} width={28} />
              <Bar dataKey="v" fill="currentColor" radius={6} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <FileBox />
      </div>
    </Shell>
  );
}

function FileBox() {
  const { t } = useI18n();
  const [productId, setProductId] = useState("");
  return (
    <form className="card space-y-2 p-4" onSubmit={(e) => e.preventDefault()}>
      <h2 className="font-display text-xl">{t("Файл товара", "Deliverable", "Plik")}</h2>
      <input className="field" value={productId} onChange={(e) => setProductId(e.target.value)} placeholder={t("ID объявления", "Listing id", "ID ogłoszenia")} />
      <input type="file" onChange={(e) => {
        const file = e.target.files?.[0];
        if (!file || !productId) return;
        const reader = new FileReader();
        reader.onload = () => {
          const raw = String(reader.result || "");
          const base64 = raw.includes(",") ? raw.split(",")[1] : raw;
          uploadDeliverable({ data: { productId, filename: file.name, mime: file.type || "application/octet-stream", base64 } })
            .then((res) => toast(res.ok ? `${res.status}. ${res.reason}` : res.error))
            .catch(() => toast(t("Не вышло", "Failed", "Nie udało się")));
        };
        reader.readAsDataURL(file);
      }} />
      <p className="text-xs text-muted">{t("Без ClamAV файл остаётся в карантине. Это не обещание найти все угрозы и не проверка авторских прав.", "Without ClamAV the file stays in quarantine. That is not a promise to find every threat, and it is not a copyright check.", "Bez ClamAV plik zostaje w kwarantannie. To nie obietnica wykrycia wszystkiego ani sprawdzenie praw.")}</p>
    </form>
  );
}

export function SupportPage() {
  const { t } = useI18n();
  const { user, isPending } = useSigned();
  const [kind, setKind] = useState<"payment" | "missing" | "refund" | "seller" | "buyer" | "suspicious" | "technical" | "other" | "orders">("payment");
  const [body, setBody] = useState("");
  const [orderId, setOrderId] = useState("");
  const [rows, setRows] = useState<Awaited<ReturnType<typeof myTickets>>>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [thread, setThread] = useState<Awaited<ReturnType<typeof ticketThread>> | null>(null);
  const [reply, setReply] = useState("");
  useEffect(() => { if (user) myTickets().then(setRows).catch(() => undefined); }, [user]);
  if (isPending) return <Shell><Skeletons /></Shell>;
  if (!user) return <Shell><div className="px-4 pt-6"><SignCard /></div></Shell>;
  const kinds = [
    ["orders", t("Мои заказы", "My orders", "Moje zamówienia")],
    ["payment", t("Проблема с оплатой", "Payment problem", "Problem z płatnością")],
    ["missing", t("Не пришёл товар", "Item did not arrive", "Towar nie dotarł")],
    ["refund", t("Запрос возврата", "Refund request", "Prośba o zwrot")],
    ["seller", t("Жалоба на продавца", "Report a seller", "Skarga na sprzedawcę")],
    ["buyer", t("Жалоба на покупателя", "Report a buyer", "Skarga na kupującego")],
    ["suspicious", t("Подозрительный товар", "Suspicious listing", "Podejrzane ogłoszenie")],
    ["technical", t("Техническая проблема", "Technical problem", "Problem techniczny")],
    ["other", t("Другое", "Other", "Inne")],
  ] as const;
  return (
    <Shell>
      <div className="space-y-3 px-4 pt-5">
        <Wordmark />
        <h1 className="font-display text-3xl">{t("Поддержка", "Support", "Wsparcie")}</h1>
        <p className="text-sm text-muted">{t("Бот и эта форма создают тикет. Деньги по неясному спору автоматически не двигаются.", "The bot and this form open a ticket. Unclear money disputes are not settled automatically.", "Bot i ten formularz tworzą zgłoszenie. Niejasne spory o pieniądze nie są rozstrzygane automatycznie.")}</p>
        <div className="flex flex-wrap gap-2">
          {kinds.map(([id, label]) => (
            <button key={id} type="button" className={`btn ${kind === id ? "" : "btn-ghost"}`} onClick={() => setKind(id)}>{label}</button>
          ))}
        </div>
        <input className="field" value={orderId} onChange={(e) => setOrderId(e.target.value)} placeholder={t("ID заказа, если есть", "Order id, if you have it", "ID zamówienia, jeśli jest")} />
        <textarea className="field min-h-24" value={body} onChange={(e) => setBody(e.target.value)} />
        <button className="btn w-full" type="button" onClick={() => createTicket({ data: { kind, body, orderId: orderId || undefined } }).then((res) => { toast(res.status); setBody(""); myTickets().then(setRows); }).catch(() => undefined)}>{t("Создать обращение", "Open a ticket", "Utwórz zgłoszenie")}</button>
        <ul className="space-y-2">
          {rows.map((row) => (
            <li key={row.id}>
              <button type="button" className="card w-full p-3 text-left text-sm" onClick={() => { setOpen(row.id); ticketThread({ data: { id: row.id } }).then(setThread); }}>
                <p>{row.kind} · {row.status}</p>
                <p className="text-muted">{row.body.slice(0, 140)}</p>
              </button>
            </li>
          ))}
        </ul>
        {open && thread && !thread.forbidden ? (
          <div className="card space-y-2 p-3">
            {thread.messages.map((m) => <p key={m.id} className="text-sm">{m.body}</p>)}
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); ticketReply({ data: { id: open, body: reply } }).then(() => { setReply(""); return ticketThread({ data: { id: open } }).then(setThread); }); }}>
              <input className="field" value={reply} onChange={(e) => setReply(e.target.value)} />
              <button className="btn" type="submit">{t("Ответить", "Reply", "Odpowiedz")}</button>
            </form>
          </div>
        ) : null}
      </div>
    </Shell>
  );
}

export function LoyaltyPage() {
  const { t } = useI18n();
  const { user, isPending } = useSigned();
  const [info, setInfo] = useState<Awaited<ReturnType<typeof loyaltyInfo>> | null>(null);
  useEffect(() => { if (user) loyaltyInfo().then(setInfo).catch(() => undefined); }, [user]);
  if (isPending) return <Shell><Skeletons /></Shell>;
  if (!user) return <Shell><div className="px-4 pt-6"><SignCard /></div></Shell>;
  return (
    <Shell>
      <div className="space-y-3 px-4 pt-5">
        <Wordmark />
        <h1 className="font-display text-3xl">{t("Лояльность", "Loyalty", "Lojalność")}</h1>
        <p className="text-sm">{t("Код", "Code", "Kod")}: {info?.referral_code}. {t("Промокод WELCOME10 — 10% один раз. Реферальное начисление 1% с первого завершённого заказа приглашённого, не больше 5 GRAM, один раз. Бонус нельзя генерировать бесконечно и нельзя вывести монетой.", "WELCOME10 is 10% once. A referral pays 1% of the invitee's first completed order, capped at 5 GRAM, once. Bonuses cannot be minted endlessly and cannot be withdrawn as coins.", "WELCOME10 to 10% raz. Polecenie to 1% pierwszego zakończonego zamówienia, maksymalnie 5 GRAM, raz.")}</p>
        <p className="tabular-nums">{formatGram(info?.bonus_nano || "0")} GRAM</p>
        <ul className="space-y-2 text-sm">
          {info?.ledger.map((row) => <li key={row.id} className="card p-3">{row.reason}: {formatGram(row.delta_nano)} GRAM</li>)}
        </ul>
        {info && info.ledger.length === 0 ? <Empty title={t("Начислений нет", "No entries", "Brak wpisów")} body={t("История появится после реального события.", "History appears after a real event.", "Historia pojawi się po prawdziwym zdarzeniu.")} /> : null}
      </div>
    </Shell>
  );
}

export function NotesPage() {
  const { t } = useI18n();
  const { user, isPending } = useSigned();
  const [rows, setRows] = useState<Awaited<ReturnType<typeof listNotes>> | null>(null);
  useEffect(() => {
    if (!user) return;
    listNotes().then((list) => { setRows(list); readNotes().catch(() => undefined); }).catch(() => setRows([]));
  }, [user]);
  if (isPending) return <Shell><Skeletons /></Shell>;
  if (!user) return <Shell><div className="px-4 pt-6"><SignCard /></div></Shell>;
  return (
    <Shell>
      <div className="px-4 pt-5">
        <Wordmark />
        <h1 className="mt-4 font-display text-3xl">{t("Уведомления", "Notices", "Powiadomienia")}</h1>
        {rows && rows.length === 0 ? <div className="mt-4"><Empty title={t("Тихо", "Quiet", "Cicho")} body={t("Здесь будут заказы и сообщения.", "Orders and messages will show up here.", "Tu będą zamówienia i wiadomości.")} /></div> : null}
        <ul className="mt-4 space-y-2">
          {rows?.map((row) => <li key={row.id} className="card p-3 text-sm"><p>{row.title}</p><p className="text-muted">{row.body}</p></li>)}
        </ul>
      </div>
    </Shell>
  );
}

export function AdminPage() {
  const { t } = useI18n();
  const { user, isPending } = useSigned();
  const [bundle, setBundle] = useState<Awaited<ReturnType<typeof adminBundle>> | null>(null);
  const [confirm, setConfirm] = useState("");
  const [cat, setCat] = useState("");
  function load() { adminBundle().then(setBundle).catch(() => undefined); }
  useEffect(() => { if (user) load(); }, [user]);
  if (isPending) return <Shell><Skeletons /></Shell>;
  if (!user) return <Shell><div className="px-4 pt-6"><SignCard /></div></Shell>;
  return (
    <Shell>
      <div className="space-y-3 px-4 pt-5">
        <Wordmark />
        <h1 className="font-display text-3xl">{t("Управление", "Control", "Zarządzanie")}</h1>
        {bundle && !bundle.allowed ? (
          <form className="card space-y-2 p-4" onSubmit={(e) => { e.preventDefault(); claimOwner({ data: { confirm } }).then((res) => { toast(res.ok ? t("Вы владелец", "You are the owner", "Jesteś właścicielem") : t("Не совпало или владелец уже есть", "It did not match, or an owner exists", "Nie pasuje albo właściciel już jest")); if (res.ok) load(); }); }}>
            <p className="text-sm">{t("Первый вход владельца: вставьте публичный адрес комиссии. Это не ключ и ничего не переводит.", "First owner claim: paste the public fee address. It is not a key and it sends nothing.", "Pierwsze przejęcie: wklej publiczny adres prowizji. To nie klucz i nic nie wysyła.")}</p>
            <input className="field" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder={FEE_WALLET} />
            <button className="btn w-full" type="submit">{t("Подтвердить", "Confirm", "Potwierdź")}</button>
          </form>
        ) : null}
        {bundle && bundle.allowed ? (
          <>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <Stat label={t("Люди", "People", "Ludzie")} value={String(bundle.users)} />
              <Stat label={t("Продавцы", "Sellers", "Sprzedawcy")} value={String(bundle.sellers)} />
              <Stat label={t("Заказы", "Orders", "Zamówienia")} value={String(bundle.orders)} />
              <Stat label={t("Завершено", "Completed", "Zakończone")} value={String(bundle.completed)} />
              <Stat label={t("Споры", "Disputes", "Spory")} value={String(bundle.disputes)} />
              <Stat label={t("Возвраты", "Refunds", "Zwroty")} value={String(bundle.refunds)} />
            </div>
            <p className="text-sm tabular-nums">{t("Комиссия с завершённых", "Fee on completed deals", "Prowizja z zakończonych")}: {formatGram(bundle.feeNano)} GRAM</p>
            <p className="text-xs text-muted">{t("Роль", "Role", "Rola")}: {bundle.role}. {t("Бот", "Bot", "Bot")}: {bundle.integrations.bot ? "on" : "off"}. RPC: {bundle.integrations.tonRpc ? "on" : "off"}. Escrow: {bundle.integrations.escrow ? "on" : "off"}. S3: {bundle.integrations.s3 ? "on" : "off"}. ClamAV: {bundle.integrations.clamav ? "on" : "off"}. {bundle.integrations.network}.</p>
            {bundle.role === "owner" ? (
              <button className="btn-ghost btn" type="button" onClick={() => adminAct({ data: { action: "promo", value: bundle.promoOn ? "false" : "true" } }).then(load)}>{bundle.promoOn ? t("Выключить продвижение", "Turn promotion off", "Wyłącz promocję") : t("Включить продвижение", "Turn promotion on", "Włącz promocję")}</button>
            ) : null}
            <h2 className="font-display text-2xl">{t("Очередь", "Queue", "Kolejka")}</h2>
            <ul className="space-y-2">
              {bundle.queue.map((item) => (
                <li key={item.id} className="card p-3 text-sm">
                  <p>{item.title_ru}</p>
                  <p className="text-muted">{item.moderation_status}. {item.moderation_reason}</p>
                  <div className="mt-2 flex gap-2">
                    <button className="btn" type="button" onClick={() => adminAct({ data: { action: "approve", id: item.id } }).then(load)}>{t("Принять", "Approve", "Akceptuj")}</button>
                    <button className="btn-danger btn" type="button" onClick={() => adminAct({ data: { action: "reject", id: item.id, value: "rules" } }).then(load)}>{t("Отклонить", "Reject", "Odrzuć")}</button>
                  </div>
                </li>
              ))}
            </ul>
            <h2 className="font-display text-2xl">{t("Люди", "People", "Ludzie")}</h2>
            <ul className="space-y-2 text-sm">
              {bundle.people.map((p) => (
                <li key={p.user_id} className="card p-3">
                  <p>{p.display_name} · {p.role || "user"} {p.banned ? "· ban" : ""}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button className="btn-ghost btn" type="button" onClick={() => adminAct({ data: { action: p.banned ? "unban" : "ban", id: p.user_id } }).then(load)}>{p.banned ? t("Разблокировать", "Unban", "Odblokuj") : t("Блок", "Ban", "Blokuj")}</button>
                    {bundle.role === "owner" ? <button className="btn-ghost btn" type="button" onClick={() => adminAct({ data: { action: "role", id: p.user_id, extra: "moderator" } }).then(load)}>moderator</button> : null}
                  </div>
                </li>
              ))}
            </ul>
            <h2 className="font-display text-2xl">{t("Баннеры", "Banners", "Banery")}</h2>
            {bundle.banners.map((b) => (
              <button key={b.id} className="btn-ghost btn w-full" type="button" onClick={() => adminAct({ data: { action: "banner", id: b.id } }).then(load)}>{b.title_ru} · {b.active ? "on" : "off"} · {b.is_ad ? t("реклама", "ad", "reklama") : ""}</button>
            ))}
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); adminAct({ data: { action: "category", extra: cat, value: cat } }).then(() => { setCat(""); load(); }); }}>
              <input className="field" value={cat} onChange={(e) => setCat(e.target.value)} placeholder={t("Новая категория", "New category", "Nowa kategoria")} />
              <button className="btn" type="submit">{t("Добавить", "Add", "Dodaj")}</button>
            </form>
            {bundle.audit.length ? <h2 className="font-display text-2xl">{t("Журнал сотрудников", "Staff log", "Dziennik")}</h2> : null}
            <ul className="text-xs text-muted">{bundle.audit.map((a, i) => <li key={`${a.action}-${i}`}>{a.action}: {a.detail}</li>)}</ul>
          </>
        ) : null}
      </div>
    </Shell>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="card p-3"><p className="text-muted">{label}</p><p className="tabular-nums text-xl">{value}</p></div>;
}
