const TZ = "Europe/Bucharest";

export function eventDate(d: Date | string) {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short", day: "numeric", month: "long", year: "numeric",
    hour: "2-digit", minute: "2-digit", timeZone: TZ,
  }).format(new Date(d));
}

export function dayMonth(d: Date | string) {
  const parts = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: TZ }).formatToParts(new Date(d));
  return {
    day: parts.find((p) => p.type === "day")?.value ?? "",
    month: (parts.find((p) => p.type === "month")?.value ?? "").toUpperCase(),
  };
}

export function timeOnly(d: Date | string) {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(new Date(d));
}
