import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Layers } from 'lucide-react';
import { api, apiErrorMessage } from '../services/api';
import { useLanguage } from '../contexts/LanguageContext';
import { useFormValidation } from '../contexts/useFormValidation';

export default function AuthView({ onSignedIn, connectionError }: {
  onSignedIn: () => Promise<void>;
  connectionError: string;
}) {
  const [allowSignup, setAllowSignup] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const { t } = useLanguage();
  const validation = useFormValidation();
  const minimumPasswordLength = 12;

  useEffect(() => {
    let active = true;
    api.authConfig().then(result => { if (active) setAllowSignup(result.allowSignup); }).catch(() => {});
    return () => { active = false; };
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const email = String(data.get('email')).trim();
    const password = String(data.get('password'));
    setError(null);
    setBusy(true);
    try {
      if (registering) await api.register(String(data.get('name')).trim(), email, password);
      else await api.login(email, password);
      await onSignedIn();
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="ui-page flex min-h-dvh items-center justify-center">
      <div className="ui-surface w-full max-w-md overflow-hidden">
        <div className="ui-divider flex items-center gap-2 border-b bg-[var(--ui-sidebar)] px-5 py-4 sm:px-6">
          <span className="ui-brand-icon"><Layers aria-hidden="true" className="h-4 w-4" /></span>
          <h1 className="ui-title">TaskFlow</h1>
        </div>
        <div className="p-5 sm:p-6">
          <h2 className="ui-title mb-4">{t(registering ? 'auth.register_title' : 'auth.sign_in_title')}</h2>
          <form key={registering ? 'register' : 'login'} className="space-y-3" onSubmit={submit} {...validation}>
            {registering && (
              <label className="ui-label block">{t('auth.name')}
                <input name="name" autoComplete="name" required maxLength={80} className="ui-field mt-1" />
              </label>
            )}
            <label className="ui-label block">{t('auth.email')}
              <input type="email" name="email" autoComplete="email" required maxLength={254} className="ui-field mt-1" />
            </label>
            <div>
              <label htmlFor="auth-password" className="ui-label block">{t('auth.password')}</label>
              <div className="relative mt-1">
                <input id="auth-password" type={showPassword ? 'text' : 'password'} name="password"
                  aria-describedby={registering ? 'auth-password-hint' : undefined}
                  autoComplete={registering ? 'new-password' : 'current-password'} required
                  minLength={registering ? minimumPasswordLength : undefined} maxLength={128} className="ui-field pe-11" />
                <button type="button" className="ui-button ui-button--quiet ui-icon-button absolute end-0 top-0"
                  aria-label={t(showPassword ? 'auth.hide_password' : 'auth.show_password')} aria-controls="auth-password"
                  onClick={() => setShowPassword(value => !value)}>
                  {showPassword ? <EyeOff aria-hidden="true" className="h-4 w-4" /> : <Eye aria-hidden="true" className="h-4 w-4" />}
                </button>
              </div>
              {registering && <span id="auth-password-hint" className="ui-meta mt-1 block">{t('auth.password_hint', { min: minimumPasswordLength })}</span>}
            </div>
            {(error != null || connectionError) && <p role="alert" className="ui-error">{error != null ? apiErrorMessage(error, t, 'error.sign_in') : connectionError}</p>}
            <button type="submit" disabled={busy} className="ui-button ui-button--primary w-full">
              {t(busy ? 'loading' : registering ? 'auth.register' : 'auth.sign_in')}
            </button>
          </form>
          {allowSignup && (
            <button type="button" disabled={busy} className="ui-button ui-button--quiet mt-2"
              onClick={() => { setRegistering(!registering); setShowPassword(false); setError(null); }}>
              {t(registering ? 'auth.back_to_sign_in' : 'auth.register_link')}
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
