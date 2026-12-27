import { useState, type FormEvent } from 'react';
import { Lock } from 'lucide-react';

interface TeacherGateProps {
  onUnlock: (code: string) => Promise<string | null>;
}

export function TeacherGate({ onUnlock }: TeacherGateProps) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const message = await onUnlock(code);
      if (message) setError(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="gate">
      <div className="signin-card">
        <div className="brand-mark" aria-hidden="true">
          <Lock size={28} />
        </div>
        <h1>Teach Mode</h1>
        <p>
          Teach Mode is for teachers. Enter the teacher invite code, or sign in with an account that has the
          <code> teacher </code>
          custom claim.
        </p>
        <form onSubmit={(event) => void submit(event)}>
          <label>
            Teacher invite code
            <input
              type="password"
              value={code}
              autoComplete="off"
              onChange={(event) => setCode(event.target.value)}
            />
          </label>
          <button type="submit" className="primary" disabled={busy || code.trim().length === 0}>
            Unlock Teach Mode
          </button>
        </form>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <p className="muted small">
          The invite code is a starter gate for the free Spark plan. It is checked in the browser, so it is a
          convenience lock rather than strong security. It can be replaced later with Firebase custom claims.
        </p>
      </div>
    </section>
  );
}
