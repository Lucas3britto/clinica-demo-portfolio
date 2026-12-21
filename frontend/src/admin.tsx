import { DateField } from './date-field';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { clinicFetch } from './auth';

export type AdminItem = { id: number; name: string; phone?: string; duration_minutes?: number };
type Catalog = 'PROFESSIONALS' | 'ROOMS' | 'PROCEDURES';
export type AdminTask =
  | { action: 'edit-patient' | 'archive-patient'; item: AdminItem }
  | { action: 'edit-resource' | 'archive-resource'; item: AdminItem; catalog: Catalog };
type TrashItem = AdminItem & { archived_at: string; archived_reason: string; archived_by: string };

async function request<T>(path: string, method = 'GET', data?: object, signal?: AbortSignal): Promise<T> {
  const response = await clinicFetch(path, {
    method, signal, ...(data && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message || (response.status === 403 ? 'Essa ação exige acesso de administrador.' :
      response.status === 400 ? 'Confira os campos informados.' : 'Não foi possível concluir a operação.'));
  }
  return response.status === 204 ? undefined as T : response.json();
}

const patientFields = [
  { key: 'cpf', label: 'CPF', max: 11, pattern: '[0-9]{11}' },
  { key: 'email', label: 'E-mail', max: 254, type: 'email' },
  { key: 'birthDate', column: 'birth_date', label: 'Nascimento', type: 'date' },
  { key: 'maritalStatus', column: 'marital_status', label: 'Estado civil', max: 32 },
  { key: 'occupation', label: 'Profissão', max: 120 },
  { key: 'referralSource', column: 'referral_source', label: 'Origem', max: 32 },
  { key: 'addressLine', column: 'address_line', label: 'Endereço', max: 200 },
  { key: 'addressCity', column: 'address_city', label: 'Cidade', max: 100 },
  { key: 'addressState', column: 'address_state', label: 'UF', max: 2, pattern: '[A-Z]{2}' },
  { key: 'addressPostcode', column: 'address_postcode', label: 'CEP', max: 8, pattern: '[0-9]{8}' },
];

export function AdminForm({ task, onDone, onBusy, close }: {
  task: AdminTask; onDone: (message: string) => void; onBusy: (busy: boolean) => void; close: () => void;
}) {
  const [details, setDetails] = useState<Record<string, unknown>>();
  const [loading, setLoading] = useState(task.action === 'edit-patient');
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { item, action } = task;
  const path = 'catalog' in task ? '/catalog/' + task.catalog + '/' + item.id : '/patients/' + item.id;

  useEffect(() => {
    if (action !== 'edit-patient') return;
    const controller = new AbortController();
    request<Record<string, unknown>>(path + '/edit', 'GET', undefined, controller.signal)
      .then(setDetails).catch(failure => {
        if (!controller.signal.aborted) { setError(failure.message); setLoadFailed(true); }
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [action, path]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const value = (key: string) => String(fields.get(key) ?? '').trim();
    const archive = action.startsWith('archive-');
    let data: Record<string, unknown> | undefined;
    if (action === 'archive-patient') {
      if (!value('reason')) { setError('Informe o motivo da exclusão.'); return; }
      data = { reason: value('reason') };
    } else if (action === 'edit-patient') {
      data = { name: value('name'), phone: value('phone') };
      for (const field of patientFields) data[field.key] = value(field.key) || null;
    } else if (action === 'edit-resource') {
      data = { name: value('name'), duration: task.catalog === 'PROCEDURES' ? Number(value('duration')) : null };
    }
    setBusy(true); onBusy(true); setError('');
    try {
      await request(path, archive ? 'DELETE' : 'PUT', data);
      onDone(action === 'archive-patient' ? 'Paciente enviado à lixeira.' : archive ? 'Cadastro excluído.' : 'Cadastro atualizado.');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Erro ao salvar.');
    } finally { setBusy(false); onBusy(false); }
  }

  if (loading) return <p role="status">Carregando cadastro…</p>;
  if (loadFailed) return <p className="error" role="alert">{error}</p>;

  return <form onSubmit={submit}>
    {action === 'archive-patient' && <>
      <p><strong>{item.name}</strong> sairá das buscas e da agenda. Horários pendentes em andamento ou futuros serão cancelados.</p>
      <label>Motivo da exclusão<textarea name="reason" rows={3} maxLength={500} required /></label>
    </>}
    {action === 'archive-resource' && <p>Excluir <strong>{item.name}</strong> dos cadastros disponíveis para agendamento?</p>}
    {action.startsWith('edit-') && <label>Nome<input name="name" required maxLength={160} defaultValue={item.name} /></label>}
    {action === 'edit-patient' && <div className="fields">
      <label>Telefone<input name="phone" type="tel" required maxLength={32} defaultValue={item.phone} /></label>
      {patientFields.map(field => field.type === 'date' ?
        <DateField key={field.key} label={field.label} name={field.key} defaultValue={String(details?.[field.column ?? field.key] ?? '').slice(0, 10)} /> :
        <label key={field.key}>{field.label}<input name={field.key} type={field.type ?? 'text'}
        maxLength={field.max} pattern={field.pattern} defaultValue={String(details?.[field.column ?? field.key] ?? '')} /></label>)}
    </div>}
    {action === 'edit-resource' && task.catalog === 'PROCEDURES' && <label>Duração em minutos
      <input type="number" name="duration" min={5} max={720} required defaultValue={item.duration_minutes} /></label>}
    {error && <p className="error" role="alert">{error}</p>}
    <footer><button type="button" onClick={close} disabled={busy}>Voltar</button>
      <button className={action.startsWith('archive-') ? 'danger' : 'primary'} disabled={busy}>
        {busy ? 'Salvando…' : action === 'archive-patient' ? 'Enviar à lixeira' : action === 'archive-resource' ? 'Excluir cadastro' : 'Salvar alterações'}
      </button></footer>
  </form>;
}

export function PatientTrash({ onRestored }: { onRestored: () => void }) {
  const [items, setItems] = useState<TrashItem[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    request<TrashItem[]>('/patients/trash', 'GET', undefined, controller.signal).then(setItems)
      .catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, []);

  async function restore(item: TrashItem) {
    if (busy) return;
    setBusy(true); setError('');
    try {
      await request('/patients/' + item.id + '/restore', 'PATCH');
      setItems(previous => previous?.filter(row => row.id !== item.id));
      onRestored();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível restaurar.');
    } finally { setBusy(false); }
  }

  return <div className="patient-trash">
    {error && <p role="alert" className="error">{error}</p>}
    {items?.length ? items.map(item => <article key={item.id}>
      <div><strong>{item.name}</strong><small>{item.phone} · {new Date(item.archived_at).toLocaleString('pt-BR')}</small>
        <p>{item.archived_reason}</p><small>Excluído por {item.archived_by}</small></div>
      <button disabled={busy} onClick={() => void restore(item)}>Restaurar</button>
    </article>) : <p>{items ? 'Nenhum paciente na lixeira.' : error ? '' : 'Carregando…'}</p>}
  </div>;
}
