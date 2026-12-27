import { BookOpen, Home, LogIn, LogOut, Presentation } from 'lucide-react';
import { useAuth } from '../hooks/AuthContext';
import type { ResolvedTheme, ThemePreference } from '../hooks/useTheme';
import { OpenBookLogo } from './OpenBookLogo';
import { ThemeToggle } from './ThemeToggle';

export type AppMode = 'home' | 'study' | 'teach';

interface HeaderProps {
  mode: AppMode;
  onModeChange: (mode: AppMode) => void;
  themePreference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  onToggleTheme: () => void;
  onUseSystemTheme: () => void;
  /** Opens the sign-in prompt for guests. */
  onSignIn?: () => void;
}

export function Header({ mode, onModeChange, themePreference, resolvedTheme, onToggleTheme, onUseSystemTheme, onSignIn }: HeaderProps) {
  const { user, signOut } = useAuth();
  const name = user?.displayName || user?.email || 'Signed in';

  return (
    <header className="app-header">
      <button type="button" className="brand brand-button" onClick={() => onModeChange('home')} aria-label="Bible Study App home" title="Home">
        <OpenBookLogo size={34} className="brand-logo" />
        <span>Bible Study App</span>
      </button>
      <nav className="mode-tabs" aria-label="App mode">
        <button
          type="button"
          className={mode === 'home' ? 'tab active' : 'tab'}
          aria-pressed={mode === 'home'}
          onClick={() => onModeChange('home')}
        >
          <Home size={16} aria-hidden="true" />
          Home
        </button>
        <button
          type="button"
          className={mode === 'study' ? 'tab active' : 'tab'}
          aria-pressed={mode === 'study'}
          onClick={() => onModeChange('study')}
        >
          <BookOpen size={16} aria-hidden="true" />
          Study
        </button>
        <button
          type="button"
          className={mode === 'teach' ? 'tab active' : 'tab'}
          aria-pressed={mode === 'teach'}
          onClick={() => onModeChange('teach')}
        >
          <Presentation size={16} aria-hidden="true" />
          Teach
        </button>
      </nav>
      <ThemeToggle
        preference={themePreference}
        resolved={resolvedTheme}
        onToggle={onToggleTheme}
        onUseSystem={onUseSystemTheme}
      />
      {!user ? (
        <div className="user-chip guest-chip">
          <button type="button" className="guest-signin" onClick={onSignIn}>
            <LogIn size={16} aria-hidden="true" />
            Sign in
          </button>
        </div>
      ) : (
      <div className="user-chip">
        {user?.photoURL ? (
          <img src={user.photoURL} alt="" className="avatar" referrerPolicy="no-referrer" />
        ) : (
          <span className="avatar fallback" aria-hidden="true">
            {name.slice(0, 1).toUpperCase()}
          </span>
        )}
        <span className="user-name">{name}</span>
        <button type="button" className="ghost" onClick={() => void signOut()}>
          <LogOut size={16} aria-hidden="true" />
          Sign out
        </button>
      </div>
      )}
    </header>
  );
}
