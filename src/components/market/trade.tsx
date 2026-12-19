import { Link, useParams } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { useCart } from "@/lib/marketplace/cart";
import {
  acceptProposal,
  addReview,
  claimDownload,
  createOrder,
  createTask,
  getOrder,
  getProduct,
  getTask,
  listMessages,
  listTasks,
  myOrders,
  orderAction,
  proposeTask,
  sendMessage,
} from "@/lib/marketplace/api";
import { applyDiscount, formatGram, splitFee } from "@/lib/marketplace/money";
import { gram } from "./cards";
import { Empty, Shell, SignCard, Skeletons, Wordmark, useI18n } from "./shell";

const REASONS: Record<string, [string, string, string]> = {
  escrow_not_deployed: ["Эскроу в testnet ещё не развёрнут. Оплата не подтверждена.", "Testnet escrow is not deployed. Payment is not confirmed.", "Escrow w testnecie nie jest wdrożone. Płatność niepotwierdzona."],
  mainnet_disabled: ["Mainnet выключен до отдельного решения владельца.", "Mainnet is off until the owner decides.", "Mainnet jest wyłączony."],
  not_matched: ["Транзакция не совпала с суммой и адресом эскроу.", "The transaction did not match the escrow amount and address.", "Transakcja nie pasuje do kwoty i adresu escrow."],
  rpc_error: ["Индексатор TON не ответил. Статус не изменён.", "The TON indexer did not answer. Status unchanged.", "Indekser TON nie odpowiedział. Status bez zmian."],
  bad_tx: ["Некорректный идентификатор транзакции.", "Bad transaction id.", "Zły identyfikator transakcji."],
  state: ["Это действие сейчас недоступно.", "That action is not available now.", "Ta akcja jest teraz niedostępna."],
  self: ["Нельзя купить собственное объявление.", "You cannot buy your own listing.", "Nie kupisz własnego ogłoszenia."],
  promo: ["Промокод не подходит.", "That promo code does not apply.", "Kod nie pasuje."],
};

function reason(locale: "ru" | "en" | "pl", code: string) {
  const row = REASONS[code];
  if (!row) return code;
  return locale === "en" ? row[1] : locale === "pl" ? row[2] : row[0];
}

export function CheckoutPage() {
  const { id } = useParams({ from: "/checkout/$id" });
  const { locale, t } = useI18n();
  const { user, isPending } = useCurrentUserState();
  const [product, setProduct] = useState<Awaited<ReturnType<typeof getProduct>> | undefined>(undefined);
  const [promo, setPromo] = useState("");
  const [bonus, setBonus] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    getProduct({ data: { id, locale } }).then(setProduct).catch(() => setProduct(null));
  }, [id, locale]);
  if (isPending || product === undefined) return <Shell><Skeletons /></Shell>;
  if (!user) return <Shell><div className="px-4 pt-6"><SignCard /></div></Shell>;
  if (!product || !("card" in product) || !product.card) return <Shell><div className="px-4 pt-6"><Empty title={t("Нет такого товара", "No such listing", "Nie ma takiego ogłoszenia")} body="" /></div></Shell>;
  const card = product.card;
  const price = gram(card.priceNano, card.discountBps);
  let fee = "—";
  let seller = "—";
  try {
    const nano = applyDiscount(BigInt(card.priceNano), card.discountBps);
    const split = splitFee(nano);
    fee = formatGram(split.fee);
    seller = formatGram(split.seller);
  } catch {
    /* price stays as the listing label */
  }
  return (
    <Shell>
      <div className="space-y-4 px-4 pt-5">
        <Wordmark />
        <h1 className="font-display text-3xl">{t("Заказ", "Order", "Zamówienie")}</h1>
        <div className="card p-4">
          <p>{card.title}</p>
          <p className="mt-1 tabular-nums">{price} GRAM</p>
          <p className="mt-2 text-sm tabular-nums text-muted">{t("После завершения: продавец", "On completion: seller", "Po zakończeniu: sprzedawca")} {seller} · {t("площадка", "platform", "platforma")} {fee}</p>
          <p className="mt-2 text-sm text-muted">{t("Комиссия 3% считается от суммы к оплате и фиксируется только после завершения, не в момент выдачи файла. Промокод WELCOME10 — 10%, один раз на аккаунт.", "The 3% fee is calculated on the payable amount and booked only after completion, not when a file is sent. WELCOME10 is 10%, once per account.", "Prowizja 3% liczona jest od kwoty i księgowana dopiero po zakończeniu. WELCOME10 to 10%, raz na konto.")}</p>
        </div>
        <input className="field" placeholder={t("Промокод", "Promo code", "Kod")} value={promo} onChange={(e) => setPromo(e.target.value)} />
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={bonus} onChange={(e) => setBonus(e.target.checked)} />
          {t("Списать бонус, не больше 20%. Это скидка в учёте, не вывод монет.", "Use bonus, up to 20%. It is an account discount, not a coin withdrawal.", "Użyj bonusu, do 20%. To rabat na koncie, nie wypłata monet.")}
        </label>
        <button
          className="btn w-full"
          type="button"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            createOrder({ data: { productId: id, promo, useBonus: bonus, idempotency: crypto.randomUUID() } })
              .then((res) => {
                if (!res.ok) toast(reason(locale, res.error));
                else window.location.href = `/orders/${res.id}`;
              })
              .catch(() => toast(t("Не вышло", "Failed", "Nie udało się")))
              .finally(() => setBusy(false));
          }}
        >
          {t("Создать заказ", "Create order", "Utwórz zamówienie")}
        </button>
        <p className="text-xs text-muted">{t("Нажатие не переводит деньги и не помечает оплату успешной.", "This does not move coins and does not mark a payment as successful.", "To nie przesyła monet i nie oznacza płatności jako udanej.")}</p>
      </div>
    </Shell>
  );
}

const STEPS = ["WAITING_FOR_PAYMENT", "PAID", "ACCEPTED", "IN_PROGRESS", "WAITING_FOR_REVIEW", "COMPLETED"] as const;

function stepLabel(status: string, t: (ru: string, en: string, pl: string) => string) {
  if (status === "WAITING_FOR_PAYMENT") return t("Оплата", "Pay", "Płatność");
  if (status === "PAID") return t("Оплачен", "Paid", "Opłacone");
  if (status === "ACCEPTED") return t("Принят", "Accepted", "Przyjęte");
  if (status === "IN_PROGRESS") return t("В работе", "Working", "W toku");
  if (status === "WAITING_FOR_REVIEW") return t("Приёмка", "Review", "Odbiór");
  if (status === "COMPLETED") return t("Готово", "Done", "Gotowe");
  if (status === "CANCELLED") return t("Отменён", "Cancelled", "Anulowane");
  if (status === "REFUNDED") return t("Возврат", "Refunded", "Zwrot");
  if (status === "DISPUTED") return t("Спор", "Dispute", "Spór");
  return status;
}

export function CartPage() {
  const { locale, t } = useI18n();
  const { user, isPending } = useCurrentUserState();
  const cart = useCart();
  const [promo, setPromo] = useState("");
  const [bonus, setBonus] = useState(false);
  const [busy, setBusy] = useState(false);
  const total = cart.lines.reduce((sum, line) => {
    try {
      return sum + applyDiscount(BigInt(line.priceNano), line.discountBps);
    } catch {
      return sum;
    }
  }, 0n);
  async function checkout() {
    if (!user) {
      toast(t("Войдите, чтобы оформить", "Sign in to check out", "Zaloguj się, aby zamówić"));
      return;
    }
    const lines = [...cart.lines];
    if (!lines.length) return;
    setBusy(true);
    let first = "";
    let promoLeft = promo.trim();
    let bonusLeft = bonus;
    const problems: string[] = [];
    for (const line of lines) {
      let res = await createOrder({
        data: { productId: line.id, promo: promoLeft, useBonus: bonusLeft, idempotency: crypto.randomUUID() },
      });
      if (!res.ok && (res.error === "promo" || res.error === "bonus") && (promoLeft || bonusLeft)) {
        res = await createOrder({ data: { productId: line.id, idempotency: crypto.randomUUID() } });
      }
      if (!res.ok) {
        problems.push(`${line.title}: ${reason(locale, res.error)}`);
        continue;
      }
      cart.remove(line.id);
      promoLeft = "";
      bonusLeft = false;
      if (!first) first = res.id;
    }
    setBusy(false);
    if (problems[0]) toast(problems[0]);
    if (first && problems.length === 0) window.location.href = `/orders/${first}`;
    else if (first) window.location.href = "/orders";
  }
  if (isPending) return <Shell><Skeletons /></Shell>;
  return (
    <Shell>
      <div className="space-y-4 px-4 pt-5">
        <Wordmark />
        <h1 className="font-display text-3xl">{t("Корзина", "Cart", "Koszyk")}</h1>
        {cart.lines.length === 0 ? (
          <Empty title={t("Корзина пуста", "Cart is empty", "Koszyk jest pusty")} body={t("Добавьте объявление с его страницы.", "Add a listing from its page.", "Dodaj ogłoszenie z jego strony.")} />
        ) : null}
        <ul className="space-y-2">
          {cart.lines.map((line) => (
            <li key={line.id} className="card flex gap-3 p-3">
              {line.imageUrl ? <img src={line.imageUrl} alt="" className="size-16 rounded-xl object-cover" /> : null}
              <div className="min-w-0 flex-1">
                <Link to="/product/$id" params={{ id: line.id }} className="line-clamp-2 text-sm">{line.title}</Link>
                <p className="text-xs text-muted">{line.shopName}{line.sample ? ` · ${t("образец", "sample", "próbka")}` : ""}</p>
                <p className="tabular-nums text-sm">{gram(line.priceNano, line.discountBps)} GRAM</p>
              </div>
              <button type="button" className="btn-ghost btn px-3" onClick={() => cart.remove(line.id)}>{t("Убрать", "Remove", "Usuń")}</button>
            </li>
          ))}
        </ul>
        {cart.lines.length > 0 ? (
          <>
            <p className="tabular-nums">{t("Сумма по витрине", "Listed total", "Suma z witryny")} {formatGram(total)} GRAM</p>
            <p className="text-sm text-muted">{t("Промокод и бонус применяются к первому заказу. Каждый товар становится отдельным заказом. Деньги здесь не списываются.", "The promo and bonus apply to the first order. Each item becomes its own order. No coins move here.", "Kod i bonus dotyczą pierwszego zamówienia. Każda pozycja to osobne zamówienie. Monet tu nie ruszamy.")}</p>
            {!user ? <SignCard /> : null}
            {user ? (
              <>
                <input className="field" placeholder={t("Промокод", "Promo code", "Kod")} value={promo} onChange={(e) => setPromo(e.target.value)} />
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="checkbox" checked={bonus} onChange={(e) => setBonus(e.target.checked)} />
                  {t("Списать бонус с первого заказа, не больше 20%", "Use bonus on the first order, up to 20%", "Użyj bonusu na pierwszym zamówieniu, do 20%")}
                </label>
                <button className="btn w-full" type="button" disabled={busy} onClick={() => checkout().catch(() => toast(t("Не вышло", "Failed", "Nie udało się")))}>
                  {t("Создать заказы", "Create orders", "Utwórz zamówienia")}
                </button>
              </>
            ) : null}
          </>
        ) : (
          <Link to="/catalog" search={{ q: "", category: "", sort: "new" }} className="btn w-full">{t("В каталог", "Browse catalog", "Do katalogu")}</Link>
        )}
      </div>
    </Shell>
  );
}

export function OrdersPage() {
  const { t } = useI18n();
  const { user, isPending } = useCurrentUserState();
  const [rows, setRows] = useState<Awaited<ReturnType<typeof myOrders>> | null>(null);
  useEffect(() => {
    if (!user) return;
    myOrders().then(setRows).catch(() => setRows([]));
  }, [user]);
  if (isPending) return <Shell><Skeletons /></Shell>;
  if (!user) return <Shell><div className="px-4 pt-6"><SignCard /></div></Shell>;
  return (
    <Shell>
      <div className="px-4 pt-5">
        <Wordmark />
        <h1 className="mt-4 font-display text-3xl">{t("Заказы", "Orders", "Zamówienia")}</h1>
        {!rows ? <Skeletons /> : null}
        {rows && rows.length === 0 ? <div className="mt-4"><Empty title={t("Заказов нет", "No orders", "Brak zamówień")} body={t("Выберите объявление в каталоге.", "Pick a listing in the catalog.", "Wybierz ogłoszenie w katalogu.")} /></div> : null}
        <ul className="mt-4 space-y-2">
          {rows?.map((row) => (
            <li key={row.id}>
              <Link to="/orders/$id" params={{ id: row.id }} className="card block p-4">
                <p>{row.title}</p>
                <p className="mt-1 text-sm text-muted">{stepLabel(row.status, t)} · {formatGram(row.price_nano)} GRAM · {row.role === "buyer" ? t("покупка", "buy", "zakup") : t("продажа", "sale", "sprzedaż")}</p>
              </Link>
            </li>
          ))}
        </ul>
        <Link to="/tasks" className="btn-ghost btn mt-4 w-full">{t("Биржа заданий", "Task board", "Giełda zleceń")}</Link>
      </div>
    </Shell>
  );
}

export function OrderPage() {
  const { id } = useParams({ from: "/orders/$id" });
  const { locale, t } = useI18n();
  const { user, isPending } = useCurrentUserState();
  const [order, setOrder] = useState<Awaited<ReturnType<typeof getOrder>> | undefined>(undefined);
  const [messages, setMessages] = useState<Awaited<ReturnType<typeof listMessages>>>([]);
  const [text, setText] = useState("");
  const [tx, setTx] = useState("");
  const [note, setNote] = useState("");
  const [stars, setStars] = useState(5);
  const [review, setReview] = useState("");
  async function reload() {
    const next = await getOrder({ data: { id } });
    setOrder(next);
    if (next && !("forbidden" in next && next.forbidden)) {
      setMessages(await listMessages({ data: { orderId: id } }));
    }
  }
  useEffect(() => {
    if (!user) return;
    reload().catch(() => setOrder(null));
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      listMessages({ data: { orderId: id } }).then(setMessages).catch(() => undefined);
    }, 12000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, user]);
  if (isPending || order === undefined) return <Shell><Skeletons /></Shell>;
  if (!user) return <Shell><div className="px-4 pt-6"><SignCard /></div></Shell>;
  if (!order || ("forbidden" in order && order.forbidden)) return <Shell><div className="px-4 pt-6"><Empty title={t("Нет доступа", "No access", "Brak dostępu")} body={t("Чат и заказ видны только сторонам.", "Only the parties can open this order.", "Zamówienie widzą tylko strony.")} /></div></Shell>;
  const row = order;
  async function act(action: "cancel" | "submit_tx" | "accept" | "start" | "deliver" | "confirm" | "dispute" | "resolve_refund" | "resolve_release") {
    const res = await orderAction({ data: { id, action, txHash: tx, note } });
    if (!res.ok) toast(reason(locale, "error" in res ? res.error : "state"));
    else toast(res.status);
    await reload();
  }
  const fee = formatGram(row.fee_nano);
  const seller = formatGram(row.seller_nano);
  return (
    <Shell>
      <div className="space-y-3 px-4 pt-5">
        <Wordmark />
        <h1 className="font-display text-3xl">{row.title}</h1>
        {["CANCELLED", "REFUNDED", "DISPUTED"].includes(row.status) ? (
          <p className="text-sm text-danger">{stepLabel(row.status, t)}</p>
        ) : (
          <ol className="flex gap-2 overflow-x-auto pb-1 text-xs">
            {STEPS.map((step) => {
              const on = STEPS.indexOf(step) <= STEPS.indexOf(row.status as (typeof STEPS)[number]);
              return (
                <li key={step} className={`shrink-0 rounded-full border px-3 py-2 ${on ? "border-accent text-accent" : "border-line text-muted"}`}>
                  {stepLabel(step, t)}
                </li>
              );
            })}
          </ol>
        )}
        {row.is_sample ? <p className="text-sm text-muted">{t("Продавец этого объявления — образец платформы. Студия не исполнит заказ.", "The seller on this listing is a platform sample. The studio will not fulfill it.", "Sprzedawca tego ogłoszenia to próbka platformy.")}</p> : null}
        <div className="card grid grid-cols-2 gap-2 p-4 text-sm">
          <p><span className="text-muted">{t("Статус", "Status", "Status")}</span><br />{row.status}</p>
          <p><span className="text-muted">{t("Сделка", "Deal", "Transakcja")}</span><br />{row.deal_status}</p>
          <p className="tabular-nums"><span className="text-muted">{t("К оплате", "Payable", "Do zapłaty")}</span><br />{formatGram(row.price_nano)} GRAM</p>
          <p className="tabular-nums"><span className="text-muted">{t("Комиссия / продавец", "Fee / seller", "Prowizja / sprzedawca")}</span><br />{fee} / {seller}</p>
        </div>
        <p className="text-xs text-muted">{t("97% продавцу и 3% площадке записываются при завершении. Отмена и возврат комиссию не начисляют. Сеть — testnet.", "97% to the seller and 3% to the platform are booked on completion. Cancel and refund book no fee. Network: testnet.", "97% dla sprzedawcy i 3% dla platformy po zakończeniu. Anulowanie i zwrot nie naliczają prowizji. Sieć: testnet.")}</p>
        {row.status === "WAITING_FOR_PAYMENT" && row.you === "buyer" ? (
          <div className="card space-y-3 p-4">
            <p className="text-sm">{t("Оплата в TON testnet. Контракт эскроу на сервере не задан, поэтому отправлять монеты пока некуда. Кошелёк комиссии — не адрес сделки.", "Pay on TON testnet. The escrow contract is not configured, so there is nowhere to send coins yet. The fee wallet is not the deal address.", "Płatność w TON testnet. Kontrakt escrow nie jest ustawiony, więc nie ma dokąd wysłać monet. Portfel prowizji to nie adres transakcji.")}</p>
            <dl className="space-y-2 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted">{t("Сумма", "Amount", "Kwota")}</dt>
                <dd className="tabular-nums">{formatGram(row.price_nano)} GRAM</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted">{t("Сеть", "Network", "Sieć")}</dt>
                <dd>TON testnet</dd>
              </div>
              <div>
                <dt className="text-muted">{t("Комментарий к переводу", "Transfer comment", "Komentarz przelewu")}</dt>
                <dd className="mt-1 break-all">{row.id}</dd>
              </div>
            </dl>
            <button className="btn-ghost btn w-full" type="button" onClick={() => navigator.clipboard.writeText(formatGram(row.price_nano)).then(() => toast(t("Сумма скопирована", "Amount copied", "Kwota skopiowana"))).catch(() => undefined)}>{t("Скопировать сумму", "Copy amount", "Kopiuj kwotę")}</button>
            <button className="btn-ghost btn w-full" type="button" onClick={() => navigator.clipboard.writeText(row.id).then(() => toast(t("Номер скопирован", "Order id copied", "Numer skopiowany"))).catch(() => undefined)}>{t("Скопировать номер заказа", "Copy order id", "Kopiuj numer zamówienia")}</button>
            <input className="field" value={tx} onChange={(e) => setTx(e.target.value)} placeholder="tx hash" />
            <button className="btn w-full" type="button" onClick={() => act("submit_tx")}>{t("Проверить оплату", "Check payment", "Sprawdź płatność")}</button>
            {row.pay_note ? <p className="text-sm text-danger">{reason(locale, row.pay_note)}</p> : null}
            <button className="btn-ghost btn w-full" type="button" onClick={() => act("cancel")}>{t("Отменить", "Cancel", "Anuluj")}</button>
          </div>
        ) : null}
        {row.you === "seller" && row.status === "PAID" ? <button className="btn w-full" type="button" onClick={() => act("accept")}>{t("Принять", "Accept", "Przyjmij")}</button> : null}
        {row.you === "seller" && row.status === "ACCEPTED" ? <button className="btn w-full" type="button" onClick={() => act("start")}>{t("В работу", "Start", "Do pracy")}</button> : null}
        {row.you === "seller" && row.kind === "service" && ["PAID", "ACCEPTED", "IN_PROGRESS"].includes(row.status) ? <button className="btn w-full" type="button" onClick={() => act("deliver")}>{t("Сдать работу", "Deliver", "Oddaj")}</button> : null}
        {row.you === "buyer" && row.status === "WAITING_FOR_REVIEW" ? <button className="btn w-full" type="button" onClick={() => act("confirm")}>{t("Подтвердить получение", "Confirm receipt", "Potwierdź odbiór")}</button> : null}
        {["PAID", "ACCEPTED", "IN_PROGRESS", "WAITING_FOR_REVIEW"].includes(row.status) ? (
          <div className="space-y-2">
            <textarea className="field min-h-20" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("Комментарий к спору", "Dispute note", "Komentarz do sporu")} />
            <button className="btn-danger btn w-full" type="button" onClick={() => act("dispute")}>{t("Открыть спор", "Open a dispute", "Otwórz spór")}</button>
          </div>
        ) : null}
        {row.delivery && row.you === "buyer" && row.delivery.token ? (
          <button className="btn w-full" type="button" onClick={() => {
            claimDownload({ data: { token: row.delivery!.token } }).then(async (file) => {
              if (!file.ok) { toast(reason(locale, file.error)); return; }
              const bin = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
              const url = URL.createObjectURL(new Blob([bin], { type: file.mime }));
              const a = document.createElement("a");
              a.href = url;
              a.download = file.filename;
              a.click();
              URL.revokeObjectURL(url);
            }).catch(() => toast(t("Не вышло", "Failed", "Nie udało się")));
          }}>{t("Скачать файл", "Download", "Pobierz")} ({row.delivery.downloads}/{row.delivery.max_downloads})</button>
        ) : null}
        {row.status === "COMPLETED" && row.you === "buyer" ? (
          <form className="card space-y-2 p-4" onSubmit={(e) => {
            e.preventDefault();
            addReview({ data: { orderId: id, rating: stars, body: review } }).then((res) => toast(res.ok ? t("Отзыв сохранён", "Review saved", "Opinia zapisana") : t("Отзыв уже есть или заказ не завершён", "Review exists or the order is not complete", "Opinia już jest albo zamówienie nie jest zakończone"))).catch(() => undefined);
          }}>
            <label className="text-sm">{t("Оценка", "Rating", "Ocena")}
              <input className="field mt-1" type="number" min={1} max={5} value={stars} onChange={(e) => setStars(Number(e.target.value))} />
            </label>
            <textarea className="field min-h-20" value={review} onChange={(e) => setReview(e.target.value)} />
            <button className="btn w-full" type="submit">{t("Оставить отзыв", "Leave a review", "Zostaw opinię")}</button>
          </form>
        ) : null}
        <section>
          <h2 className="font-display text-2xl">{t("Переписка", "Chat", "Rozmowa")}</h2>
          <ul className="mt-2 space-y-2">
            {messages.map((m) => (
              <li key={m.id} className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${m.sender_id === user.id ? "ml-auto bg-accent text-accent-fg" : "card"}`}>
                <p>{m.body}</p>
                <p className="mt-1 text-[10px] opacity-70">{m.read_at ? t("прочитано", "read", "przeczytane") : ""}</p>
              </li>
            ))}
          </ul>
          <form className="mt-2 flex gap-2" onSubmit={(e) => {
            e.preventDefault();
            const body = text.trim();
            if (!body) return;
            sendMessage({ data: { orderId: id, body } }).then(() => { setText(""); return listMessages({ data: { orderId: id } }).then(setMessages); }).catch(() => toast(t("Не отправлено", "Not sent", "Nie wysłano")));
          }}>
            <input className="field" value={text} onChange={(e) => setText(e.target.value)} placeholder={t("Сообщение", "Message", "Wiadomość")} />
            <button className="btn" type="submit">{t("Ок", "Send", "Wyślij")}</button>
          </form>
        </section>
        <details className="text-sm">
          <summary className="min-h-11 cursor-pointer">{t("Журнал", "Log", "Dziennik")}</summary>
          <ul className="mt-2 space-y-1 text-muted">
            {row.events.map((ev, i) => <li key={`${ev.type}-${i}`}>{ev.type}: {ev.detail}</li>)}
          </ul>
        </details>
      </div>
    </Shell>
  );
}

export function TasksPage() {
  const { t, locale } = useI18n();
  const { user, isPending } = useCurrentUserState();
  const [rows, setRows] = useState<Awaited<ReturnType<typeof listTasks>> | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [budget, setBudget] = useState("50");
  const [days, setDays] = useState(7);
  useEffect(() => { listTasks({ data: { locale } }).then(setRows).catch(() => setRows([])); }, [locale]);
  return (
    <Shell>
      <div className="space-y-3 px-4 pt-5">
        <Wordmark />
        <h1 className="font-display text-3xl">{t("Биржа заданий", "Task board", "Giełda zleceń")}</h1>
        {!isPending && user ? (
          <form className="card space-y-2 p-4" onSubmit={(e) => {
            e.preventDefault();
            createTask({ data: { title, description, budget, days, categoryId: "custom" } }).then((res) => {
              if (!res.ok) toast(reason(locale, res.error));
              else { toast(res.moderation); setTitle(""); setDescription(""); listTasks({ data: { locale } }).then(setRows); }
            }).catch(() => undefined);
          }}>
            <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("Что нужно", "What you need", "Czego potrzebujesz")} />
            <textarea className="field min-h-24" value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t("Подробности, без запрещённых товаров", "Details, no prohibited goods", "Szczegóły, bez towarów zakazanych")} />
            <div className="grid grid-cols-2 gap-2">
              <input className="field" value={budget} onChange={(e) => setBudget(e.target.value)} inputMode="decimal" aria-label="GRAM" />
              <input className="field" type="number" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label={t("Дни", "Days", "Dni")} />
            </div>
            <button className="btn w-full" type="submit">{t("Опубликовать задание", "Post a task", "Opublikuj zlecenie")}</button>
          </form>
        ) : <SignCard />}
        <ul className="space-y-2">
          {rows?.map((row) => (
            <li key={row.id}><Link to="/tasks/$id" params={{ id: row.id }} className="card block p-4"><p>{row.title}</p><p className="text-sm text-muted">{formatGram(row.budget_nano)} GRAM · {row.days} {t("дн.", "days", "dni")} · {row.offers}</p></Link></li>
          ))}
        </ul>
      </div>
    </Shell>
  );
}

export function TaskPage() {
  const { id } = useParams({ from: "/tasks/$id" });
  const { locale, t } = useI18n();
  const { user, isPending } = useCurrentUserState();
  const [task, setTask] = useState<Awaited<ReturnType<typeof getTask>> | undefined>(undefined);
  const [price, setPrice] = useState("40");
  const [days, setDays] = useState(5);
  const [pitch, setPitch] = useState("");
  function load() { getTask({ data: { id } }).then(setTask).catch(() => setTask(null)); }
  useEffect(() => { if (user) load(); }, [user, id]);
  if (isPending) return <Shell><Skeletons /></Shell>;
  if (!user) return <Shell><div className="px-4 pt-6"><SignCard /></div></Shell>;
  if (task === undefined) return <Shell><Skeletons /></Shell>;
  if (!task) return <Shell><div className="px-4 pt-6"><Empty title={t("Нет задания", "No task", "Brak zlecenia")} body="" /></div></Shell>;
  return (
    <Shell>
      <div className="space-y-3 px-4 pt-5">
        <Wordmark />
        <h1 className="font-display text-3xl">{task.title}</h1>
        <p className="text-sm leading-relaxed">{task.description}</p>
        <p className="tabular-nums">{formatGram(task.budget_nano)} GRAM · {task.days} {t("дн.", "days", "dni")} · {task.status}</p>
        <ul className="space-y-2">
          {task.offers.map((offer) => (
            <li key={offer.id} className="card p-3 text-sm">
              <p>{offer.name} · {formatGram(offer.price_nano)} GRAM · {offer.days}d</p>
              <p className="mt-1">{offer.pitch}</p>
              {task.yours && task.status === "open" ? <button className="btn mt-2" type="button" onClick={() => acceptProposal({ data: { proposalId: offer.id } }).then((res) => { if (res.ok) window.location.href = `/orders/${res.orderId}`; else toast(reason(locale, res.error)); })}>{t("Выбрать", "Choose", "Wybierz")}</button> : null}
            </li>
          ))}
        </ul>
        {!task.yours && task.status === "open" ? (
          <form className="card space-y-2 p-4" onSubmit={(e) => { e.preventDefault(); proposeTask({ data: { taskId: id, price, days, pitch } }).then((res) => { if (!res.ok) toast(reason(locale, res.error)); else { toast(t("Предложение отправлено", "Offer sent", "Oferta wysłana")); load(); } }); }}>
            <input className="field" value={price} onChange={(e) => setPrice(e.target.value)} />
            <input className="field" type="number" value={days} onChange={(e) => setDays(Number(e.target.value))} />
            <textarea className="field min-h-20" value={pitch} onChange={(e) => setPitch(e.target.value)} placeholder={t("Как сделаете", "How you would do it", "Jak to zrobisz")} />
            <button className="btn w-full" type="submit">{t("Предложить", "Offer", "Zaproponuj")}</button>
          </form>
        ) : null}
      </div>
    </Shell>
  );
}
