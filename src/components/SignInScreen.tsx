import { useState } from 'react';
import { useAuth } from '../hooks/AuthContext';
import type { ResolvedTheme, ThemePreference } from '../hooks/useTheme';
import { GoogleMark } from './SignInModal';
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
