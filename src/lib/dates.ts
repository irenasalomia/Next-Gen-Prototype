const TZ = "Europe/Bucharest";
type Lang = "en" | "ro";
const loc = (lang: Lang) => (lang === "ro" ? "ro-RO" : "en-GB");

export function eventDate(d: Date | string, lang: Lang = "en") {
  return new Intl.DateTimeFormat(loc(lang), {
    weekday: "short", day: "numeric", month: "long", year: "numeric",
    hour: "2-digit", minute: "2-digit", timeZone: TZ,
  }).format(new Date(d));
}

export function dayMonth(d: Date | string, lang: Lang = "en") {
  const parts = new Intl.DateTimeFormat(loc(lang), { day: "numeric", month: "short", timeZone: TZ }).formatToParts(new Date(d));
  return {
    day: parts.find((p) => p.type === "day")?.value ?? "",
    month: (parts.find((p) => p.type === "month")?.value ?? "").replace(".", "").toUpperCase(),
  };
}

export function timeOnly(d: Date | string, lang: Lang = "en") {
  return new Intl.DateTimeFormat(loc(lang), { hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(new Date(d));
}
