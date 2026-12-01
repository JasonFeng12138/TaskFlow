import type { FormEvent } from 'react';
import { useLanguage } from './LanguageContext';

export function useFormValidation() {
  const { t } = useLanguage();

  function onInvalid(event: FormEvent<HTMLFormElement>) {
    const field = event.target;
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
    const { valueMissing, typeMismatch, tooShort } = field.validity;
    if (valueMissing) field.setCustomValidity(t('validation.required'));
    else if (typeMismatch && field.type === 'email') field.setCustomValidity(t('validation.email'));
    else if (tooShort) field.setCustomValidity(t('validation.min_length', { min: field.minLength }));
    else field.setCustomValidity(t('validation.invalid'));
  }

  function onInput(event: FormEvent<HTMLFormElement>) {
    const field = event.target;
    if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) field.setCustomValidity('');
  }

  return { onInvalid, onInput };
}
