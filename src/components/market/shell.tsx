import { Link, useRouterState } from "@tanstack/react-router";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Heart, House, LayoutGrid, Receipt, ShoppingBag, UserRound } from "lucide-react";
import { SignInGate } from "@/lib/auth/gates";
import { signIn, GROK_PROVIDERS } from "@/lib/auth/client";
import { useCart } from "@/lib/marketplace/cart";
import { tr } from "@/lib/marketplace/i18n";
import type { Locale } from "@/lib/marketplace/types";

type I18nValue = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (ru: string, en: string, pl: string) => string;
};

const I18n = createContext<I18nValue | null>(null);

export function useI18n(): I18nValue {
  const value = useContext(I18n);
  if (!value) throw new Error("i18n");
  return value;
}

function readLocale(): Locale {
  if (typeof localStorage === "undefined") return "ru";
  const saved = localStorage.getItem("vitrina-locale");
  return saved === "en" || saved === "pl" ? saved : "ru";
}

export function MarketProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("ru");
  useEffect(() => {
    setLocaleState(readLocale());
    const theme = localStorage.getItem("vitrina-theme") || "system";
    const dark =
      theme === "dark" ||
      (theme !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.documentElement.lang = readLocale();
    const tg = (window as unknown as { Telegram?: { WebApp?: { ready: () => void; expand: () => void; colorScheme?: string; setHeaderColor?: (color: string) => void; setBackgroundColor?: (color: string) => void; disableVerticalSwipes?: () => void } } }).Telegram?.WebApp;
    tg?.ready();
    tg?.expand();
    tg?.disableVerticalSwipes?.();
    tg?.setHeaderColor?.(dark ? "#101318" : "#f3efe6");
    tg?.setBackgroundColor?.(dark ? "#101318" : "#f3efe6");
    if (!localStorage.getItem("vitrina-theme") && (tg?.colorScheme === "dark" || tg?.colorScheme === "light")) {
      document.documentElement.dataset.theme = tg.colorScheme;
    }
  }, []);
  const value = useMemo<I18nValue>(
    () => ({
      locale,
      setLocale: (next) => {
        localStorage.setItem("vitrina-locale", next);
        document.documentElement.lang = next;
        setLocaleState(next);
      },
      t: (ru, en, pl) => tr(locale, ru, en, pl),
    }),
    [locale],
  );
  return <I18n.Provider value={value}>{children}</I18n.Provider>;
}

export function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto min-h-screen w-full max-w-lg pb-28 md:max-w-3xl">
      {children}
      <Nav />
    </div>
  );
}

function Nav() {
  const { t } = useI18n();
  const path = useRouterState({ select: (s) => s.location.pathname });
  useEffect(() => {
    const tg = (
      window as unknown as {
        Telegram?: {
          WebApp?: {
            BackButton?: {
              show: () => void;
              hide: () => void;
              onClick: (fn: () => void) => void;
              offClick: (fn: () => void) => void;
            };
          };
        };
      }
    ).Telegram?.WebApp;
    const button = tg?.BackButton;
    if (!button) return;
    const back = () => window.history.back();
    if (path === "/") button.hide();
    else {
      button.show();
      button.onClick(back);
    }
    return () => button.offClick(back);
  }, [path]);
  const items = [
    { to: "/", label: t("Главная", "Home", "Start"), icon: House, match: (p: string) => p === "/" },
    { to: "/catalog", label: t("Каталог", "Catalog", "Katalog"), icon: LayoutGrid, match: (p: string) => p.startsWith("/catalog") || p.startsWith("/product") || p.startsWith("/shop") },
    { to: "/orders", label: t("Заказы", "Orders", "Zamówienia"), icon: Receipt, match: (p: string) => p.startsWith("/orders") },
    { to: "/favorites", label: t("Избранное", "Saved", "Zapisane"), icon: Heart, match: (p: string) => p.startsWith("/favorites") },
    { to: "/profile", label: t("Профиль", "Profile", "Profil"), icon: UserRound, match: (p: string) => p.startsWith("/profile") || p.startsWith("/settings") || p.startsWith("/admin") || p.startsWith("/seller") },
  ] as const;
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg/95 backdrop-blur">
      <div className="mx-auto grid max-w-lg grid-cols-5 pb-[env(safe-area-inset-bottom)] md:max-w-3xl">
        {items.map((item) => {
          const on = item.match(path);
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] ${on ? "text-accent" : "text-muted"}`}
            >
              <Icon size={20} strokeWidth={on ? 2.2 : 1.7} />
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

export function Wordmark() {
  const { t } = useI18n();
  const { lines } = useCart();
  return (
    <div className="flex items-center justify-between gap-3">
      <Link to="/" className="font-display text-3xl tracking-tight">Vitrina</Link>
      <div className="flex items-center gap-2">
        <span className="text-[11px] uppercase tracking-[0.16em] text-muted">GRAM · TON</span>
        <Link to="/cart" className="btn-ghost btn relative px-3" aria-label={t("Корзина", "Cart", "Koszyk")}>
          <ShoppingBag size={18} />
          {lines.length > 0 ? (
            <span className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-accent text-[10px] text-accent-fg">
              {lines.length}
            </span>
          ) : null}
        </Link>
      </div>
    </div>
  );
}

export function Skeletons() {
  return (
    <div className="space-y-3 px-4 pt-4">
      <div className="skel h-12" />
      <div className="skel h-36" />
      <div className="grid grid-cols-2 gap-3">
        <div className="skel h-48" />
        <div className="skel h-48" />
      </div>
    </div>
  );
}

export function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="card px-5 py-8 text-center">
      <h2 className="font-display text-2xl">{title}</h2>
      <p className="mt-2 text-sm text-muted">{body}</p>
    </div>
  );
}

export function SignCard() {
  const { t } = useI18n();
  return (
    <SignInGate
      fallback={
        <div className="card space-y-3 p-5">
          <h2 className="font-display text-2xl">{t("Вход", "Sign in", "Logowanie")}</h2>
          <p className="text-sm text-muted">
            {t(
              "Каталог открыт. Заказ, магазин и переписка привязаны к вашему аккаунту.",
              "The catalog is open. Orders, your shop and chat stay on your account.",
              "Katalog jest otwarty. Zamówienia, sklep i czat są na koncie.",
            )}
          </p>
          <div className="flex flex-col gap-2">
            {GROK_PROVIDERS.map((p) => (
              <button key={p.providerId} type="button" className="btn" onClick={() => signIn(p.providerId, { callbackURL: "/" })}>
                {p.label}
              </button>
            ))}
          </div>
        </div>
      }
    >
      <Empty title={t("Вы уже вошли", "You are in", "Jesteś zalogowany")} body="" />
    </SignInGate>
  );
}
