// Small display helpers shared by every app.

export type Urgency = 'STANDARD' | 'URGENT' | 'CRITICAL';

export const urgencyClass = (urgency: string | null | undefined) => (urgency ?? 'STANDARD').toLowerCase();

export const urgencyLabel = (urgency: string | null | undefined) => {
  const value = (urgency ?? 'STANDARD').toLowerCase();
  return value.charAt(0).toUpperCase() + value.slice(1);
};

// "12 min", "1h 05m"
export function waited(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return '';
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
}

export function minutesSince(iso: string | Date | null | undefined): number {
  if (!iso) return 0;
  return Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
}

export function clock(iso: string | Date | null | undefined): string {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function dateTime(iso: string | Date | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' })} ${clock(d)}`;
}

// "Michael Test" -> "MT"
export const initials = (name: string | null | undefined) =>
  (name ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('');

export const sexShort = (sex: string | null | undefined) => (sex === 'MALE' ? 'M' : sex === 'FEMALE' ? 'F' : '');

// "RIGID_ABDOMEN" -> "Rigid abdomen"
export const enumLabel = (value: string | null | undefined) => {
  const text = (value ?? '').toLowerCase().replaceAll('_', ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export const percent = (share: number | null | undefined) => `${Math.round((share ?? 0) * 100)}%`;
