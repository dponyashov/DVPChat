export function formatDateDivider(isoDate: string, locale: string): string {
  const date = new Date(isoDate);
  const now = new Date();

  const startOfDay = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

  const diffDays = Math.round(
    (startOfDay(now) - startOfDay(date)) / (1000 * 60 * 60 * 24),
  );

  if (diffDays === 0) return locale.startsWith("ru") ? "Сегодня" : "Today";
  if (diffDays === 1) return locale.startsWith("ru") ? "Вчера" : "Yesterday";

  return date.toLocaleDateString(locale.startsWith("ru") ? "ru-RU" : "en-US", {
    day: "numeric",
    month: "long",
    ...(date.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  });
}

export function isSameCalendarDay(aIso: string, bIso: string): boolean {
  const a = new Date(aIso);
  const b = new Date(bIso);
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}
