import { useEffect, useRef } from 'react';
import { isNumericDraft, normalizeNumericInput, numericInputError } from '../input-validation.js';

export default function NumericInput({ value, onChange, min = 0, max = 1000000000, step = '1',
  inputMode: _inputMode, onKeyDown, onPaste, maxLength = 16, ...props }) {
  const ref = useRef(null);
  const decimal = Number(step) < 1;
  const error = numericInputError(String(value), { decimal, min, max });
  // type="number" acepta exponentes; usar texto y validar rangos con la API nativa del formulario.
  useEffect(() => { ref.current?.setCustomValidity(error); }, [error]);

  return <input {...props} ref={ref} type="text" inputMode={decimal ? 'decimal' : 'numeric'}
    autoComplete="off" maxLength={maxLength} value={value}
    title={decimal ? 'Solo números y hasta dos decimales; puede usar punto o coma.' : 'Solo números enteros, sin letras ni signos.'}
    onKeyDown={(event) => {
      onKeyDown?.(event);
      if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key.length === 1
        && !(decimal ? /[\d.,]/ : /\d/).test(event.key)) event.preventDefault();
    }}
    onPaste={(event) => {
      onPaste?.(event);
      const input = event.currentTarget;
      const text = normalizeNumericInput(event.clipboardData.getData('text'));
      const next = input.value.slice(0, input.selectionStart) + text + input.value.slice(input.selectionEnd);
      if (!isNumericDraft(text, decimal) || !isNumericDraft(next, decimal)) event.preventDefault();
    }}
    onChange={(event) => {
      const next = normalizeNumericInput(event.target.value);
      if (!isNumericDraft(next, decimal)) { event.target.value = String(value); return; }
      event.target.value = next;
      event.target.setCustomValidity(numericInputError(next, { decimal, min, max }));
      onChange?.(event);
    }} />;
}
