import type { ChangeEvent } from 'react';

/** Arabic-Indic and Persian digits to 0-9. One character for one, so carets stay put. */
export const westernDigits = (value: string) =>
  value.replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15));

/** For number and code entry: also accept the Arabic decimal separator. */
export const entryDigits = (value: string) => westernDigits(value).replaceAll('٫', '.');

/** Normalize an input while typing or pasting without moving the caret. */
export function readEntry(event: ChangeEvent<HTMLInputElement>) {
  const input = event.currentTarget;
  const next = entryDigits(input.value);
  if (next !== input.value) {
    const { selectionStart, selectionEnd } = input;
    input.value = next;
    input.setSelectionRange(selectionStart, selectionEnd);
  }
  return next;
}
