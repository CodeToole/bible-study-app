import { useState } from 'react';
import { useAuth } from '../hooks/AuthContext';
import type { ResolvedTheme, ThemePreference } from '../hooks/useTheme';
import { OpenBookLogo } from './OpenBookLogo';
import { ThemeToggle } from './ThemeToggle';

interface SignInScreenProps {
  theme: {
    preference: ThemePreference;
    resolved: ResolvedTheme;
    toggle: () => void;
    setPreference: (next: ThemePreference) => void;
  };
}

export function SignInScreen({ theme }: SignInScreenProps) {
  const { signInWithGoogle, error } = useAuth();
  const [signingIn, setSigningIn] = useState(false);

  async function handleSignIn() {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } finally {
      setSigningIn(false);
    }
  }

  return (
    <main className="signin welcome">
      <div className="signin-theme">
        <ThemeToggle
          preference={theme.preference}
          resolved={theme.resolved}
          onToggle={theme.toggle}
          onUseSystem={() => theme.setPreference('system')}
        />
      </div>
      <section className="welcome-panel" aria-labelledby="welcome-title">
        <div className="welcome-emblem" aria-hidden="true">
          <span className="welcome-halo" />
          <OpenBookLogo size={150} className="welcome-book" />
        </div>
        <h1 id="welcome-title" className="welcome-title">
          Bible Study App
        </h1>
        <div className="gold-divider centered-divider" aria-hidden="true" />
        <p className="welcome-subtitle">Study the King James Bible with notes, highlights, and live presentation tools.</p>
        <button
          type="button"
          className="google-button welcome-google"
          onClick={() => void handleSignIn()}
          disabled={signingIn}
          aria-busy={signingIn}
        >
          <GoogleMark />
          {signingIn ? 'Signing in…' : 'Continue with Google'}
        </button>
        {error ? (
          <p className="form-error welcome-error" role="alert">
            {error}
          </p>
        ) : null}
      </section>
    </main>
  );
}

function GoogleMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3.1l5.7-5.7C34.2 6.1 29.4 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.7-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 16 19 12 24 12c3.1 0 5.8 1.2 8 3.1l5.7-5.7C34.2 6.1 29.4 4 24 4 16.3 4 9.6 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 10-2 13.6-5.2l-6.3-5.3C29.2 35.1 26.7 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.1-4.1 5.5l6.3 5.3C39.2 37.3 44 32 44 24c0-1.3-.1-2.7-.4-3.5z" />
    </svg>
  );
}
