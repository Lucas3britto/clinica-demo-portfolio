import { useState } from 'react';
import type { FormEvent } from 'react';
import { clinicFetch } from './auth';

export type ProcedureItem = {
  id: number;
  name: string;
  description?: string;
  duration_minutes?: number;
  price?: string | number | null;
};

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function ProcedureCatalog({ procedures, onArchive, onSaved }: {
  procedures: ProcedureItem[];
  onArchive: (procedure: ProcedureItem) => void;
  onSaved: (message: string) => void;
}) {
  const [editing, setEditing] = useState<ProcedureItem | null>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function select(procedure?: ProcedureItem | null) {
    setEditing(procedure);
    setError('');
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) ?? '').trim();
    const payload = {
      name: value('name'),
      description: value('description'),
      price: value('price').replace(',', '.'),
      duration: Number(value('duration')),
    };

    setBusy(true);
    setError('');
    try {
      const response = await clinicFetch('/catalog/PROCEDURES' + (editing ? '/' + editing.id : ''), {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const details = await response.json().catch(() => ({}));
        throw new Error(details.message || 'Não foi possível salvar o procedimento.');
      }
      onSaved(editing ? 'Procedimento atualizado.' : 'Procedimento cadastrado.');
      setEditing(undefined);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Erro ao salvar o procedimento.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel profile-panel" aria-label="Catálogo de procedimentos">
    <div className="profile-item-head">
      <h2>Catálogo de procedimentos</h2>
      <button className="primary" type="button" disabled={busy} onClick={() => select(null)}>+ Novo procedimento</button>
    </div>
    {editing !== undefined && <form className="profile-form" key={editing?.id ?? 'new'} onSubmit={save}>
      <h3>{editing ? 'Editar procedimento' : 'Novo procedimento'}</h3>
      <label>Nome<input name="name" required maxLength={160} defaultValue={editing?.name} autoFocus /></label>
      <label>Descrição<textarea name="description" rows={3} maxLength={1000} defaultValue={editing?.description} /></label>
      <div className="fields">
        <label>Valor avulso (R$)<input name="price" inputMode="decimal" placeholder="0,00" required
          pattern="[0-9]{1,10}([,.][0-9]{1,2})?" defaultValue={editing?.price == null ? '' : String(editing.price).replace('.', ',')} /></label>
        <label>Duração por sessão (min)<input name="duration" type="number" min={5} max={720} step={1}
          defaultValue={editing?.duration_minutes ?? 30} required /></label>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <footer>
        <button type="button" disabled={busy} onClick={() => select()}>Cancelar</button>
        <button className="primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar procedimento'}</button>
      </footer>
    </form>}
    {procedures.length ? <div className="table-wrap"><table>
      <thead><tr><th scope="col">Procedimento</th><th scope="col">Valor avulso</th><th scope="col">Duração</th><th scope="col">Ações</th></tr></thead>
      <tbody>{procedures.map(procedure => <tr key={procedure.id}>
        <td><strong>{procedure.name}</strong>{procedure.description && <small className="profile-pre">{procedure.description}</small>}</td>
        <td>{procedure.price == null ? 'Sem valor cadastrado' : currency.format(Number(procedure.price))}</td>
        <td>{procedure.duration_minutes != null ? procedure.duration_minutes + ' min' : '—'}</td>
        <td><div className="actions">
          <button type="button" disabled={busy} onClick={() => select(procedure)} aria-label={'Editar ' + procedure.name}>Editar</button>
          <button className="danger-link" type="button" disabled={busy} onClick={() => onArchive(procedure)}
            aria-label={'Excluir ' + procedure.name}>Excluir</button>
        </div></td>
      </tr>)}</tbody>
    </table></div> : <p className="profile-empty">Nenhum procedimento cadastrado.</p>}
  </section>;
}
