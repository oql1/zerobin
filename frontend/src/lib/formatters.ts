export function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleString("es-MX", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function formatRemainingTime(expiresAt: string | null): string {
  if (!expiresAt) return "Sin expiración";
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (diffMs <= 0) return "Expirado";

  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 60) return `Expira en ${Math.max(1, minutes)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Expira en ${hours} h`;
  const days = Math.floor(hours / 24);
  return `Expira en ${days} d`;
}


export function formatBytes(bytes: number): string {
  const units = ["B", "KiB", "MiB"];
  let index = 0;
  while (bytes >= 1024 && index < units.length - 1) {
    bytes /= 1024;
    index++;
  }
  return `${bytes.toLocaleString("es-MX", { maximumFractionDigits: 1 })} ${units[index]}`;
}
