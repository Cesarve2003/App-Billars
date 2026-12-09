export function normalizeNumericInput(value) {
  return String(value).replace(',', '.').replace(/^\./, '0.');
}

export function isNumericDraft(value, decimal = false) {
  return (decimal ? /^\d*(?:\.\d{0,2})?$/ : /^\d*$/).test(value);
}

export function numericInputError(value, { decimal = false, min = 0, max = 1000000000 } = {}) {
  if (value === '') return '';
  if (!(decimal ? /^\d+(?:\.\d{1,2})?$/ : /^\d+$/).test(value)) {
    return decimal ? 'Ingrese un importe con hasta dos decimales.' : 'Ingrese solo números enteros.';
  }
  const number = Number(value);
  if (!Number.isFinite(number) || number < Number(min) || number > Number(max)) {
    return `Ingrese un valor entre ${min} y ${max}.`;
  }
  return '';
}

export const isPhoneDraft = (value) => /^\+?[\d ()-]*$/.test(value);
export const isPhoneNumber = (value) => isPhoneDraft(value) && /^\+?[\d(]/.test(value)
  && value.replace(/\D/g, '').length >= 7 && value.replace(/\D/g, '').length <= 15;
