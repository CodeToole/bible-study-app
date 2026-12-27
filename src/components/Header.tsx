import { BookOpen, LogOut, Presentation } from 'lucide-react';
import { useAuth } from '../hooks/AuthContext';

export type AppMode = 'study' | 'teach';

interface HeaderProps {
  mode: AppMode;
  onModeChange: (mode: AppMode) => void;
}

export function Header({ mode, onModeChange }: HeaderProps) {
  const { user, signOut } = useAuth();
  const name = user?.displayName || user?.email || 'Signed in';

  return (
    <header className="app-header">
      <div className="brand">
        <BookOpen size={22} aria-hidden="true" />
        <span>Bible Study App</span>
      </div>
      <nav className="mode-tabs" aria-label="App mode">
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
    </header>
  );
}
