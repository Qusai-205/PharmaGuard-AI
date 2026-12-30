import { useEffect, useState } from 'react';
import { readEntry } from '../lib/digits';

type Props = { value: number; min: number; max: number; integer?: boolean; testId: string; onCommit: (value: number) => void };

// A text box, because number inputs render localized digits on Arabic pages.
export function NumberField({ value, min, max, integer, testId, onCommit }: Props) {
  const [text, setText] = useState(String(value));
  useEffect(() => { setText((current) => Number(current) === value && current !== '' ? current : String(value)); }, [value]);
  const bound = (number: number) => Math.max(min, Math.min(max, integer ? Math.round(number) : number));
  return <input type="text" dir="ltr" inputMode={integer ? 'numeric' : 'decimal'} autoComplete="off" data-testid={testId}
    value={text}
    onChange={(event) => {
      const next = readEntry(event);
      if (!/^\d*\.?\d*$/.test(next)) return;
      const number = Number(next);
      if (next === '' || next === '.') { setText(next); return; }
      setText(number > max ? String(max) : next);
      onCommit(bound(number));
    }}
    onBlur={() => setText(String(value))} />;
}
