import { DateField } from './date-field';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { clinicFetch } from './auth';

type AgendaBlock = {
  id: number;
  title: string;
  date: string | null;
  weekday: number | null;
  allDay: boolean;
  startsAt: string | null;
  endsAt: string | null;
  roomIds?: number[];
};

type Room = { id: number; name: string };

const weekdays = ['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'];
const endpoint = '/agenda-blocks';

function formatDate(value: string) {
  return value.split('-').reverse().join('/');
}

async function checkResponse(response: Response, fallback: string) {
  if (response.ok) return;
  const details = await response.json().catch(() => ({}));
  throw new Error(details.message || fallback);
}

export function AgendaBlocks({ date, rooms, onChange }: { date: string; rooms: Room[]; onChange: () => void }) {
  const [blocks, setBlocks] = useState<AgendaBlock[]>([]);
  const [editing, setEditing] = useState<AgendaBlock | null>();
  const [removing, setRemoving] = useState<AgendaBlock>();
  const [weekly, setWeekly] = useState(false);
  const [allDay, setAllDay] = useState(true);
  const [restrictRooms, setRestrictRooms] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  const roomNames = new Map(rooms.map(room => [room.id, room.name]));
  const unavailableRooms = (editing?.roomIds ?? [])
    .filter(id => !roomNames.has(id))
    .map(id => ({ id, name: 'Sala #' + id + ' (indisponível)' }));
  const selectableRooms = [...rooms, ...unavailableRooms];

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setLoadError('');
      try {
        const response = await clinicFetch(endpoint, { signal: controller.signal });
        await checkResponse(response, 'Não foi possível carregar os bloqueios.');
        const data: AgendaBlock[] = await response.json();
        if (!controller.signal.aborted) setBlocks(data);
      } catch (failure) {
        if (!controller.signal.aborted) {
          setLoadError(failure instanceof Error ? failure.message : 'Não foi possível carregar os bloqueios.');
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [reload]);

  function startEditing(block: AgendaBlock | null) {
    setWeekly(block?.weekday != null);
    setAllDay(block?.allDay ?? true);
    setRestrictRooms(Boolean(block?.roomIds?.length));
    setRemoving(undefined);
    setError('');
    setNotice('');
    setEditing(block);
  }

  async function mutate(path: string, options: RequestInit, success: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await clinicFetch(path, options);
      await checkResponse(response, 'Não foi possível atualizar os bloqueios.');
      setEditing(undefined);
      setRemoving(undefined);
      setNotice(success);
      setLoading(true);
      setReload(value => value + 1);
      onChange();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível atualizar os bloqueios.');
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const title = String(form.get('title') ?? '').trim();
    const startsAt = String(form.get('startsAt') ?? '');
    const endsAt = String(form.get('endsAt') ?? '');
    const roomIds = !allDay && restrictRooms ? form.getAll('roomIds').map(Number) : [];
    if (!title) {
      setError('Informe o título do bloqueio.');
      return;
    }
    if (!allDay && (!startsAt || !endsAt || endsAt <= startsAt)) {
      setError('O horário final deve ser posterior ao horário inicial no mesmo dia.');
      return;
    }
    if (!allDay && restrictRooms && roomIds.length === 0) {
      setError('Selecione pelo menos uma sala para bloquear.');
      return;
    }
    await mutate(editing ? endpoint + '/' + editing.id : endpoint, {
      method: editing ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title,
        ...(weekly ? { weekday: Number(form.get('weekday')) } : { date: form.get('date') }),
        allDay,
        roomIds,
        ...(!allDay && { startsAt, endsAt }),
      }),
    }, editing ? 'Bloqueio atualizado.' : 'Bloqueio criado.');
  }

  return <section className="panel profile-panel" aria-label="Bloqueios da agenda">
    <div className="profile-item-head">
      <h3>Bloqueios cadastrados</h3>
      <button type="button" className="primary" disabled={busy || loading} onClick={() => startEditing(null)}>+ Novo bloqueio</button>
    </div>
    {notice && <p role="status">{notice}</p>}
    {editing !== undefined && <form key={editing?.id ?? 'new'} className="profile-form" onSubmit={save}>
      <h3>{editing ? 'Editar bloqueio' : 'Novo bloqueio'}</h3>
      <label>Título<input name="title" defaultValue={editing?.title} required maxLength={150} autoFocus /></label>
      <div className="fields">
        <label>Frequência<select value={weekly ? 'weekly' : 'once'} onChange={event => setWeekly(event.target.value === 'weekly')}>
          <option value="once">Data específica</option>
          <option value="weekly">Toda semana</option>
        </select></label>
        {weekly ? <label>Dia da semana<select name="weekday" defaultValue={editing?.weekday ?? 1}>
          {weekdays.map((weekday, index) => <option key={weekday} value={index + 1}>{weekday}</option>)}
        </select></label> : <DateField label="Data" name="date" required defaultValue={editing?.date ?? date} />}
        <label>Período<select value={allDay ? 'day' : 'interval'} onChange={event => setAllDay(event.target.value === 'day')}>
          <option value="day">Dia inteiro</option>
          <option value="interval">Intervalo de horários</option>
        </select></label>
        {!allDay && <>
          <label>Início<input name="startsAt" type="time" required defaultValue={editing?.startsAt?.slice(0, 5)} /></label>
          <label>Fim<input name="endsAt" type="time" required defaultValue={editing?.endsAt?.slice(0, 5)} /></label>
        </>}
      </div>
      {!allDay && <label>Salas afetadas<select value={restrictRooms ? 'selected' : 'all'}
        onChange={event => setRestrictRooms(event.target.value === 'selected')}>
        <option value="all">Todas as salas</option>
        <option value="selected" disabled={selectableRooms.length === 0}>Selecionar salas</option>
      </select></label>}
      {!allDay && restrictRooms && <fieldset className="block-room-picker">
        <legend>Salas para bloquear</legend>
        <div className="block-room-grid">
        {selectableRooms.map(room => <label key={room.id}>
          <input type="checkbox" name="roomIds" value={room.id} defaultChecked={editing?.roomIds?.includes(room.id)} />
          <span>{room.name}</span>
        </label>)}
        </div>
      </fieldset>}
      {error && <p className="error" role="alert">{error}</p>}
      <footer>
        <button type="button" disabled={busy} onClick={() => setEditing(undefined)}>Cancelar</button>
        <button className="primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar bloqueio'}</button>
      </footer>
    </form>}
    {removing && <div className="profile-form" role="group" aria-label="Confirmar remoção de bloqueio">
      <p>Remover o bloqueio <strong>{removing.title}</strong>? {removing.weekday != null && 'A remoção vale para todas as repetições.'}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <footer>
        <button type="button" disabled={busy} onClick={() => setRemoving(undefined)}>Cancelar</button>
        <button type="button" className="danger-link" disabled={busy} onClick={() => void mutate(endpoint + '/' + removing.id, { method: 'DELETE' }, 'Bloqueio removido.')}>
          {busy ? 'Removendo…' : 'Confirmar remoção'}
        </button>
      </footer>
    </div>}
    {loading && <p role="status">Carregando bloqueios…</p>}
    {loadError && <div>
      <p className="error" role="alert">{loadError}</p>
      <button type="button" onClick={() => setReload(value => value + 1)}>Tentar novamente</button>
    </div>}
    {!loading && !loadError && !blocks.length && <p>Nenhum bloqueio cadastrado.</p>}
    {blocks.length > 0 && <div className="table-wrap"><table>
      <thead><tr><th scope="col">Bloqueio</th><th scope="col">Data ou frequência</th><th scope="col">Período</th><th scope="col">Salas</th><th scope="col">Ações</th></tr></thead>
      <tbody>{blocks.map(block => <tr key={block.id}>
        <td><strong>{block.title}</strong></td>
        <td>{block.date ? formatDate(block.date) : block.weekday && `${weekdays[block.weekday - 1]} · semanal`}</td>
        <td>{block.allDay ? 'Dia inteiro' : `${block.startsAt?.slice(0, 5)} às ${block.endsAt?.slice(0, 5)}`}</td>
        <td>{block.roomIds?.length
          ? block.roomIds.map(id => roomNames.get(id) ?? ('Sala #' + id + ' (indisponível)')).join(', ')
          : 'Todas as salas'}</td>
        <td><div className="actions">
          <button type="button" disabled={busy || loading} onClick={() => startEditing(block)} aria-label={'Editar ' + block.title}>Editar</button>
          <button type="button" className="danger-link" disabled={busy || loading} aria-label={'Remover ' + block.title} onClick={() => {
            setEditing(undefined);
            setError('');
            setNotice('');
            setRemoving(block);
          }}>Remover</button>
        </div></td>
      </tr>)}</tbody>
    </table></div>}
  </section>;
}
