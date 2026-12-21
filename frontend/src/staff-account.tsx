import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { clinicFetch } from './auth';

type Account = { username: string; role: 'ADMIN' | 'ESTHETICIAN' };
const path = '/admin/staff-accounts';
const roleLabel = { ADMIN: 'Admin', ESTHETICIAN: 'Esteticista' };

export function StaffAccountForm({ onBusy }: { onBusy: (busy: boolean) => void }) {
  const [accounts, setAccounts] = useState<Account[]>();
  const [loadError, setLoadError] = useState('');
  const [editing, setEditing] = useState<Account>();
  useEffect(() => {
    const controller = new AbortController();
    clinicFetch(path, { signal: controller.signal }).then(response => {
      if (!response.ok) throw new Error('Não foi possível carregar as contas.');
      return response.json() as Promise<Account[]>;
    }).then(setAccounts).catch(() => {
      if (!controller.signal.aborted) setLoadError('Não foi possível carregar as contas.');
    });
    return () => controller.abort();
  }, []);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const username = String(data.get('username')).trim().toLowerCase();
    const password = String(data.get('password'));
    setError('');
    setMessage('');
    if (password !== data.get('confirmation')) {
      setError('A confirmação deve ser igual à senha.');
      return;
    }
    if ((!editing || password) && (password.trim().length === 0 || password.length < 12)) {
      setError('A senha precisa ter pelo menos 12 caracteres.');
      return;
    }
    if (new TextEncoder().encode(password).length > 72) {
      setError('A senha pode ter até 72 bytes.');
      return;
    }
    setBusy(true);
    onBusy(true);
    try {
      const response = await clinicFetch(editing ? path + '/' + encodeURIComponent(editing.username) : path, {
        method: editing ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, role: data.get('role') }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.message || 'Confira os campos e tente novamente.');
      }
      form.reset();
      const account: Account = editing ? await response.json() : { username, role: data.get('role') as Account['role'] };
      setAccounts(previous => [...(previous ?? []).filter(item => item.username !== editing?.username), account]
        .sort((a, b) => a.username.localeCompare(b.username)));
      setEditing(undefined);
      setMessage(editing ? 'Conta atualizada para ' + username + '.' : 'Conta criada para ' + username + '.');
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }

  function select(account?: Account) {
    setEditing(account);
    setMessage('');
    setError('');
  }

  return <div className="account-manager">
    <section className="account-list" aria-label="Contas cadastradas">
      <h3>Contas cadastradas</h3>
      {loadError ? <p role="alert">{loadError}</p> : !accounts ? <p role="status">Carregando…</p> :
        accounts.length ? <ul>{accounts.map(account => <li key={account.username}>
          <div><strong>{account.username}</strong><small>{roleLabel[account.role]}</small></div>
          <button type="button" disabled={busy} onClick={() => select(account)} aria-label={'Editar ' + account.username}>Editar</button>
        </li>)}</ul> : <p>Nenhuma conta cadastrada.</p>}
    </section>
    <section className="account-editor">
    <h3>{editing ? 'Editar conta de ' + editing.username : 'Criar conta de acesso'}</h3>
    <form key={editing?.username ?? 'new'} onSubmit={create}>
      <div className="fields">
        <label>Nome de usuário
          <input name="username" defaultValue={editing?.username} autoComplete="off" autoCapitalize="none" spellCheck={false}
            required minLength={3} maxLength={120} pattern="[a-zA-Z0-9][a-zA-Z0-9_.@+\-]{2,119}"
            title="Use letras sem acento, números ou os caracteres . _ @ + -" />
        </label>
        {!editing && <label>Perfil
          <select name="role" defaultValue="ESTHETICIAN">
            <option value="ESTHETICIAN">Esteticista</option>
            <option value="ADMIN">Admin</option>
          </select>
        </label>}
        <label>{editing ? 'Nova senha' : 'Senha'}
          <input name="password" type="password" autoComplete="new-password" required={!editing} minLength={12} maxLength={72} />
          <small>{editing ? 'Deixe em branco para manter a senha atual. Nova senha: mínimo de 12 caracteres e até 72 bytes.' : 'Mínimo de 12 caracteres'}</small>
        </label>
        <label>Confirmar senha
          <input name="confirmation" type="password" autoComplete="new-password" required={!editing} minLength={12} maxLength={72} />
        </label>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      {message && <p role="status">{message}</p>}
      <footer>
      {editing && <button type="button" disabled={busy} onClick={() => select()}>Voltar à criação</button>}
      <button className="primary" disabled={busy || !accounts}>{busy ? 'Salvando…' : editing ? 'Salvar alterações' : 'Criar conta'}</button>
      </footer>
    </form>
    </section>
  </div>;
}
