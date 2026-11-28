export function formatDate(value: string): string {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  return new Intl.DateTimeFormat("en-US", {
    month: "short", day: "numeric", year: "numeric",
    timeZone: dateOnly ? "UTC" : "America/Sao_Paulo",
  }).format(new Date(value));
}
