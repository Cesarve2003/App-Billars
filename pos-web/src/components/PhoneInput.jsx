import { useEffect, useRef } from 'react';
import { isPhoneDraft, isPhoneNumber } from '../input-validation.js';

export default function PhoneInput({ value, onChange, ...props }) {
  const ref = useRef(null);
  const error = value && !isPhoneNumber(value) ? 'Ingrese entre 7 y 15 dígitos; puede incluir +, espacios, paréntesis y guiones.' : '';
  useEffect(() => { ref.current?.setCustomValidity(error); }, [error]);
  return <input {...props} ref={ref} type="tel" inputMode="tel" autoComplete="tel" maxLength={40}
    value={value} onChange={(event) => {
      if (!isPhoneDraft(event.target.value)) { event.target.value = value; return; }
      onChange(event);
    }} />;
}
