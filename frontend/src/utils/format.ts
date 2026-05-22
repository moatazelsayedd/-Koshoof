// src/utils/format.ts

import { Lang } from '../i18n';

/**
 * Converts a number or string containing numbers to Arabic numerals
 * if the current language is 'ar'.
 */
export function formatNumber(input: number | string, lang: Lang): string {
  const str = String(input);
  const arabicNumerals = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return str.replace(/[0-9]/g, (digit) => arabicNumerals[parseInt(digit)]);
}

/**
 * Formats a percentage string with localized numerals and '%' sign.
 */
export function formatPercent(value: number, lang: Lang): string {
  const formatted = formatNumber(Math.round(value), lang);
  return `${formatted}٪`;
}

/** Parse API datetimes: SQLite/legacy values are UTC but often lack a Z suffix. */
export function parseUtcDate(dateStr: string | Date): Date {
  if (dateStr instanceof Date) return dateStr;
  const s = String(dateStr).trim();
  if (!s) return new Date(NaN);
  if (/[zZ]|[+-]\d{2}:\d{2}$/.test(s)) return new Date(s);
  return new Date(`${s}Z`);
}

/**
 * Formats a UTC instant in Egypt local time (Africa/Cairo).
 */
export function formatDate(dateStr: string | Date, lang: Lang, includeTime = false): string {
  try {
    const d = parseUtcDate(dateStr);
    if (isNaN(d.getTime())) return '—';

    const locale = lang === 'ar' ? 'ar-EG' : 'en-US';
    const options: Intl.DateTimeFormatOptions = {
      timeZone: 'Africa/Cairo',
      ...(includeTime
        ? { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }
        : { year: 'numeric', month: 'short', day: 'numeric' }),
    };

    return d.toLocaleString(locale, options);
  } catch {
    return String(dateStr);
  }
}

