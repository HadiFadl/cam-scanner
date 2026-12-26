import translations from "./messages.json";

export type Locale = "en" | "fr" | "ar";
export const locales = {
  en: "English",
  fr: "Français",
  ar: "العربية",
} as const;
let locale: Locale = "en";
let numbers = new Intl.NumberFormat(locale);
let dates = new Intl.DateTimeFormat(locale, {
  dateStyle: "medium",
  timeStyle: "short",
});

export function parseLocale(value?: string | null): Locale {
  return value === "ar" || value === "fr" ? value : "en";
}

export function applyLocale(value?: string | null) {
  locale = parseLocale(value);
  numbers = new Intl.NumberFormat(locale);
  dates = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  document.documentElement.lang = locale;
  document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
}

export function tr(message: string, values?: Record<string, string | number>) {
  const entry = (translations as Record<string, { fr: string; ar: string }>)[
    message
  ];
  const text = locale === "en" ? message : (entry?.[locale] ?? message);
  return values
    ? text.replace(/\{(\w+)\}/g, (token, key: string) => {
        const value = values[key];
        if (typeof value === "number") return numbers.format(value);
        return value === undefined
          ? token
          : locale === "ar"
            ? "\u2068" + value + "\u2069"
            : value;
      })
    : text;
}

export function displayDate(value: number) {
  return dates.format(value);
}
