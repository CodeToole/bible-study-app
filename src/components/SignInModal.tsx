import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useAuth } from '../hooks/AuthContext';
import { OpenBookLogo } from './OpenBookLogo';

export type SignInReason = 'general' | 'highlight' | 'note' | 'commentary' | 'saved-notes' | 'teach';

const COPY: Record<SignInReason, { title: string; body: string }> = {
  general: {
    title: 'Sign in to save notes & highlights',
    body: 'Sign in with Google to keep your highlights, notes, and study commentaries saved to your account and available whenever you come back.',
  },
  highlight: {
    title: 'Sign in to save highlights',
    body: 'Highlights are saved to your Google account so they stay with you. You can keep reading and listening without signing in.',
  },
  note: {
    title: 'Sign in to save notes',
    body: 'Notes are saved to your Google account so they stay with you. Your draft stays here while you sign in.',
  },
  commentary: {
    title: 'Sign in to save study notes',
    body: 'Saved Study Notes & Commentary sync to your Google account. Your draft stays here, and you can still parse, copy, share, print, and use Podium Mode without signing in.',
  },
  'saved-notes': {
    title: 'Sign in to see your saved study notes',
    body: 'Saved Study Notes & Commentary are stored in your Google account. You can keep composing, parsing, and presenting without signing in.',
  },
  teach: {
    title: 'Sign in to use Teach Mode',
    body: 'Teach Mode keeps your presentation schedules in your Google account. Sign in with Google to continue to Teach Mode.',
  },
};

interface SignInModalProps {
  reason: SignInReason;
  onClose: () => void;
}

export function SignInModal({ reason, onClose }: SignInModalProps) {
  const { signInWithGoogle, error, clearError } = useAuth();
  const [signingIn, setSigningIn] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const copy = COPY[reason];

  useEffect(() => {
    clearError();
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.querySelector<HTMLButtonElement>('.google-button')?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
    // Run once when the prompt opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSignIn() {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } finally {
      setSigningIn(false);
    }
  }

  return (
    <div className="modal-backdrop signin-backdrop" role="presentation" onClick={onClose}>
      <div
        ref={dialogRef}
        className="modal signin-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="signin-modal-title"
        aria-describedby="signin-modal-body"
        onClick={(event) => event.stopPropagation()}
      >
        <button type="button" className="ghost signin-modal-close" onClick={onClose} aria-label="Close sign-in prompt">
          <X size={18} />
        </button>
        <div className="signin-modal-emblem" aria-hidden="true">
          <OpenBookLogo size={64} className="welcome-book" />
        </div>
        <h2 id="signin-modal-title" className="signin-modal-title">
          {copy.title}
        </h2>
        <div className="gold-divider centered-divider" aria-hidden="true" />
        <p id="signin-modal-body" className="muted signin-modal-body">
          {copy.body}
        </p>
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
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <button type="button" className="ghost signin-modal-dismiss" onClick={onClose}>
          Continue reading without signing in
        </button>
      </div>
    </div>
  );
}

export function GoogleMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3.1l5.7-5.7C34.2 6.1 29.4 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.7-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 16 19 12 24 12c3.1 0 5.8 1.2 8 3.1l5.7-5.7C34.2 6.1 29.4 4 24 4 16.3 4 9.6 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 10-2 13.6-5.2l-6.3-5.3C29.2 35.1 26.7 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.1-4.1 5.5l6.3 5.3C39.2 37.3 44 32 44 24c0-1.3-.1-2.7-.4-3.5z" />
    </svg>
  );
}
