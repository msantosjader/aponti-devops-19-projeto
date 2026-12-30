const dateTime = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** Data da API (ISO, UTC) no horário de quem está vendo. */
export function formatDateTime(iso: string | null, empty = '—'): string {
  return iso ? dateTime.format(new Date(iso)) : empty;
}

export function formatDuration(seconds: number | null): string {
  if (seconds === null) return 'em andamento';
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}min ${String(seconds % 60).padStart(2, '0')}s`;
}

export function formatNumber(value: number | null): string {
  return value === null ? '—' : value.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
}

export function formatPhone(phone: string | null): string {
  if (!phone) return '—';
  const match = /^(\d{2})(\d{4,5})(\d{4})$/.exec(phone);
  return match ? `(${match[1]}) ${match[2]}-${match[3]}` : phone;
}
