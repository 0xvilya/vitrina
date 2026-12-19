import type { Locale } from "./types";

export function tr(locale: Locale, ru: string, en: string, pl: string): string {
  if (locale === "en") return en;
  if (locale === "pl") return pl;
  return ru;
}

export const LOCALES: Locale[] = ["ru", "en", "pl"];
