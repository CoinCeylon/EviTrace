import React, { useState } from 'react';
import { loginStationUser, setStoredToken, STATION_CONFIG } from './api';
import type { HealthResponse, StationUser } from './types';

interface LoginPageProps {
  health: HealthResponse | null;
  onLoginSuccess: (user: StationUser) => void;
}

const DEMO_ACCOUNTS = [
  {
    role: 'ADMIN',
    username: 'admin',
    password: 'Admin@2026',
    title: 'Station Administrator',
    desc: 'Manage station users, bound Cardano key hashes, peer URLs & Registry init.',
  },
  {
    role: 'SUPERVISOR',
    username: 'supervisor',
    password: 'Supervisor@2026',
    title: 'Custody Supervisor',
    desc: 'Co-sign evidence mints/transfers and manage Supervisor Registry keys.',
  },
  {
    role: 'OFFICER',
    username: 'officer',
    password: 'Officer@2026',
    title: 'Investigating Officer',
    desc: 'Register evidence, hash digital files, dispatch & receive custody transfers.',
  },
  {
    role: 'TREASURY',
    username: 'treasury',
    password: 'Treasury@2026',
    title: 'Treasury Custodian',
    desc: 'Authorize Cardano fee funding and co-sign multi-signature transactions.',
  },
];

export function LoginPage({ health, onLoginSuccess }: LoginPageProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await loginStationUser(username.trim(), password);
      setStoredToken(res.token);
      onLoginSuccess(res.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={{ minHeight: '100vh', background: '#f3f5f9' }}>
      <header className="topbar">
        <div>
          <div className="brand-title">
            <h1>EviTrace Law Enforcement Portal</h1>
            <span className="station-pill">{STATION_CONFIG.institutionId}</span>
          </div>
          <div className="topbar-meta">
            {health?.institutionName || STATION_CONFIG.institutionName} · Neon DB:{' '}
            <strong>{health?.database || 'Connecting...'}</strong>
          </div>
        </div>
        <span className="status-chip">
          <span className={`dot ${health?.dbConnected ? 'ok' : 'warn'}`} />
          {health?.dbConnected ? 'Database Online' : 'Waking Render Server...'}
        </span>
      </header>

      <main className="container" style={{ maxWidth: '980px', marginTop: '2rem' }}>
        <div className="grid-2">
          <section className="card">
            <h2>Sign In to {STATION_CONFIG.institutionName}</h2>
            <p className="card-sub">
              Each station role opens a dedicated workspace bound to its authorized
              Cardano Preprod key hash.
            </p>

            {error ? (
              <div className="alert alert-error">
                <span>{error}</span>
              </div>
            ) : null}

            <form className="form-grid" onSubmit={(e) => void handleSubmit(e)}>
              <div className="field full">
                <label htmlFor="loginUser">Username</label>
                <input
                  id="loginUser"
                  required
                  autoComplete="username"
                  placeholder="admin / supervisor / officer / treasury"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>

              <div className="field full">
                <label htmlFor="loginPass">Password</label>
                <input
                  id="loginPass"
                  type="password"
                  required
                  autoComplete="current-password"
                  placeholder="••••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>

              <div className="field full">
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={submitting}
                >
                  {submitting ? 'Authenticating...' : 'Sign In to Role Portal'}
                </button>
              </div>
            </form>
          </section>

          <section className="card">
            <h2>Station Role Portals ({STATION_CONFIG.institutionId})</h2>
            <p className="card-sub">
              Click any role below to pre-fill its demo credentials, then sign in.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              {DEMO_ACCOUNTS.map((acc) => (
                <div
                  key={acc.role}
                  style={{
                    border: '1px solid #dbe2ec',
                    borderRadius: '9px',
                    padding: '0.75rem 0.9rem',
                    background: '#f8fafc',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.75rem',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>
                      <span className="badge badge-blue" style={{ marginRight: '0.45rem' }}>
                        {acc.role}
                      </span>
                      {acc.title}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: '#526071', marginTop: '0.2rem' }}>
                      {acc.desc}
                    </div>
                    <div className="mono" style={{ marginTop: '0.25rem', color: '#334155' }}>
                      user: {acc.username} · pass: {acc.password}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => {
                      setUsername(acc.username);
                      setPassword(acc.password);
                      setError(null);
                    }}
                  >
                    Select
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
