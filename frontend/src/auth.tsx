import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';

type Session = { authenticated: boolean; username: string; admin: boolean; csrfToken: string; csrfHeader: string };
let current: Session | undefined;

async function loadSession(signal?: AbortSignal): Promise<Session> {
  const response = await fetch('/api/auth/session', { cache: 'no-store', signal });
  if (!response.ok) throw new Error('Não foi possível acessar o servidor.');
  const session: Session = await response.json();
  if (!signal?.aborted) current = session;
  return session;
}

export async function clinicFetch(path: string, options: RequestInit = {}) {
  const method = options.method ?? 'GET';
  const headers = new Headers(options.headers);
  const publicForm = path.startsWith('/public/intake/');
  const authRequest = path.startsWith('/auth/');
  if (method !== 'GET' && !publicForm && current) {
    headers.set(current.csrfHeader, current.csrfToken);
  }
  const response = await fetch('/api' + path, { ...options, cache: 'no-store', headers });
  if (response.status === 401 && !publicForm && !authRequest) {
    window.dispatchEvent(new Event('clinic-session-expired'));
  }
  return response;
}

export function StaffAccess({ children }: { children: (username: string, logout: () => void, admin: boolean) => ReactNode }) {
  const [session, setSession] = useState<Session>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let controller: AbortController;
    const check = (expired = false) => {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      if (expired) setSession(undefined);
      loadSession(signal).then(value => {
        if (!signal.aborted) {
          setSession(value);
          if (expired && !value.authenticated) setError('Sua sessão terminou. Entre novamente.');
        }
      }).catch(failure => { if (!signal.aborted) setError(failure.message); });
    };
    const onExpired = () => check(true);
    check();
    window.addEventListener('clinic-session-expired', onExpired);
    return () => {
      controller?.abort();
      window.removeEventListener('clinic-session-expired', onExpired);
    };
  }, []);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    const fields = new FormData(event.currentTarget);
    try {
      const attempt = () => clinicFetch('/auth/login', {
        method: 'POST',
        body: new URLSearchParams({ username: String(fields.get('username')), password: String(fields.get('password')) }),
      });
      let response = await attempt();
      if (response.status === 403) {
        await loadSession();
        response = await attempt();
      }
      if (!response.ok) {
        throw new Error(response.status === 401 ? 'Usuário ou senha incorretos.' : 'Não foi possível entrar.');
      }
      setSession(await loadSession());
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível entrar.');
    } finally { setBusy(false); }
  }

  async function logout() {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const response = await clinicFetch('/auth/logout', { method: 'POST' });
      const latest = await loadSession();
      setSession(latest);
      if (!response.ok && latest.authenticated) throw new Error('Não foi possível sair. Tente novamente.');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível sair.');
    } finally { setBusy(false); }
  }

  if (session?.authenticated) return <>
    {error && <p className="error session-error" role="alert">{error}</p>}
    {children(session.username, () => void logout(), session.admin)}
  </>;

  return <main className="login-page">
    <section className="panel login-card">
      <div className="login-brand"><span className="logo" aria-hidden="true">+</span><strong>Clínica Demo · Portfólio</strong></div>
      <h1>Entrar no sistema</h1>
      <p>Acesso da equipe da clínica.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {session ? <form onSubmit={login}>
        <label>Usuário<input name="username" autoComplete="username" autoCapitalize="none" maxLength={120} required /></label>
        <label>Senha<input name="password" type="password" autoComplete="current-password" required /></label>
        <button className="primary" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
      </form> : error ? <button onClick={() => window.location.reload()}>Tentar novamente</button> :
        <p role="status">Carregando…</p>}
    </section>
  </main>;
}
