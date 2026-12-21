import { DateField } from './date-field';
import { AgendaBlocks } from './agenda-blocks';
import { AgendaCalendar, nationalHoliday } from './agenda-calendar';
import { AppointmentProcedureSelect } from './appointment-package';
import { ThemeToggle } from './theme-toggle';
import { FinanceWorkspace } from './finance-workspace';
import { ProcedureCatalog } from './procedure-catalog';
import { StaffAccountForm } from './staff-account';
import { useCallback, useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import { clinicFetch, StaffAccess } from './auth';
import { AdminForm, PatientTrash } from './admin';
import type { AdminTask } from './admin';
import { RoomAgenda, statuses } from './room-agenda';
import type { Appointment, AppointmentStatus as Status, AgendaRoom, AgendaBlock } from './room-agenda';
import { IntakeForm, IntakeLink } from './intake';
import { PatientWorkspace } from './patient-workspace';
import { NewVisitPatient, PersonalizedSale, ProtocolWorkspace, QuickMenu } from './quick-actions';
import type { QuickPerson } from './quick-actions';

type Item = { id: number; name: string; phone?: string; duration_minutes?: number; has_intake?: boolean };
type Catalog = 'PROFESSIONALS' | 'ROOMS' | 'PROCEDURES';
type Modal = 'appointment' | Catalog | 'reschedule' | 'cancel';
const catalogs: Record<Catalog, string> = { PROFESSIONALS: 'Profissionais', ROOMS: 'Salas', PROCEDURES: 'Procedimentos' };
const singular: Record<Catalog, string> = { PROFESSIONALS: 'Profissional', ROOMS: 'Sala', PROCEDURES: 'Procedimento' };
const blankCatalog: Record<Catalog, Item[]> = { PROFESSIONALS: [], ROOMS: [], PROCEDURES: [] };
const localDate = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

async function api<T>(path: string, method = 'GET', body?: object, signal?: AbortSignal): Promise<T> {
  const response = await clinicFetch(path, {
    method, signal, ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.message || (response.status === 400 ? 'Confira os campos informados.' : 'Não foi possível consultar o servidor.'));
  }
  return response.status === 204 ? undefined as T : response.json();
}

function Dialog({ title, close, children, wide = false }: { title: string; close: () => void; children: ReactNode; wide?: boolean }) {
  const mount = useCallback((element: HTMLDialogElement | null) => {
    if (!element) return;
    const opener = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      queueMicrotask(() => {
        if (opener instanceof HTMLElement && opener.isConnected && !document.querySelector('dialog[open]')) opener.focus();
      });
    };
  }, []);
  return <dialog ref={mount} className={wide ? 'dialog-wide' : undefined}
    onCancel={event => { event.preventDefault(); close(); }} aria-label={title}>
    <div className="dialog-head"><h2>{title}</h2><button className="close" onClick={close} aria-label="Fechar">×</button></div>
    <div className="dialog-content">{children}</div>
  </dialog>;
}

function App({ username, logout, admin }: { username: string; logout: () => void; admin: boolean }) {
  const [appointmentPatient, setAppointmentPatient] = useState('');
  const [showBlocks, setShowBlocks] = useState(false);
  const [dayBlocks, setDayBlocks] = useState<{date: string; items: AgendaBlock[]}>();
  const [blockLoadError, setBlockLoadError] = useState('');
  const [page, setPage] = useState('Agenda');
  const [quickModal, setQuickModal] = useState<'sale' | 'visit' | 'account'>();
  const [quickBusy, setQuickBusy] = useState(false);
  const [protocolPatient, setProtocolPatient] = useState<{ patient: QuickPerson }>();
  const [protocolRevision, setProtocolRevision] = useState(0);
  const [adminTask, setAdminTask] = useState<AdminTask>();
  const [adminBusy, setAdminBusy] = useState(false);
  const [showTrash, setShowTrash] = useState(false);
  const [agendaView, setAgendaView] = useState<'grid' | 'list'>('grid');
  const [slot, setSlot] = useState<{ room: AgendaRoom; time: string }>();
  const [booking, setBooking] = useState<Appointment>();
  const [showIntakeLink, setShowIntakeLink] = useState(false);
  const [patientDetails, setPatientDetails] = useState<Item>();
  const [date, setDate] = useState(localDate);
  const [professional, setProfessional] = useState('0');
  const [room, setRoom] = useState('0');
  const [catalog, setCatalog] = useState(blankCatalog);
  const [patients, setPatients] = useState<Item[]>([]);
  const [agenda, setAgenda] = useState<Appointment[]>([]);
  const [query, setQuery] = useState('');
  const [modal, setModal] = useState<Modal>();
  const [selected, setSelected] = useState<Appointment>();
  const [version, refresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [agendaError, setAgendaError] = useState('');
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const read = <T,>(path: string) => api<T>(path, 'GET', undefined, controller.signal);
    Promise.all([read<Item[]>('/patients'), read<Item[]>('/catalog/PROFESSIONALS'),
      read<Item[]>('/catalog/ROOMS'), read<Item[]>('/catalog/PROCEDURES')])
      .then(([patients, professionals, rooms, procedures]) => {
        setPatients(patients);
        setCatalog({ PROFESSIONALS: professionals, ROOMS: rooms, PROCEDURES: procedures });
        setError('');
      }).catch(() => { if (!controller.signal.aborted) setError('Não foi possível carregar os cadastros. Verifique o backend e o banco.'); });
    return () => controller.abort();
  }, [version]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setAgendaError('');
    api<Appointment[]>('/appointments?' + new URLSearchParams({ date, professionalId: professional, roomId: room }), 'GET', undefined, controller.signal)
      .then(setAgenda).catch(() => { if (!controller.signal.aborted) setAgendaError('Não foi possível carregar a agenda.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [date, professional, room, version]);


  useEffect(() => {
    if (page !== 'Agenda') return;
    const controller = new AbortController();
    setBlockLoadError('');
    api<AgendaBlock[]>('/agenda-blocks?date=' + encodeURIComponent(date), 'GET', undefined, controller.signal)
      .then(items => { if (!controller.signal.aborted) setDayBlocks({date, items}); })
      .catch(() => { if (!controller.signal.aborted) setBlockLoadError('Não foi possível consultar os bloqueios.'); });
    return () => controller.abort();
  }, [page, date, version]);
  useEffect(() => {
    if (page !== 'Pacientes') return;
    const onFocus = () => refresh(value => value + 1);
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [page]);

  const open = (kind: Modal, appointment?: Appointment) => {
    setAppointmentPatient('');
    setBooking(undefined); setSlot(undefined); setSelected(appointment); setFormError(''); setNotice(''); setModal(kind);
  };
  const close = () => { if (!busy) setModal(undefined); };
  async function change(path: string, method: string, body: object, message: string, nextDate?: string) {
    setBusy(true); setFormError(''); setNotice('');
    try {
      await api(path, method, body);
      if (nextDate) { setDate(nextDate); setProfessional('0'); setRoom('0'); }
      setModal(undefined); setBooking(undefined); setNotice(message); refresh(value => value + 1);
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : 'Não foi possível salvar.';
      if (modal) setFormError(message); else setAgendaError(message);
    } finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const get = (name: string) => String(fields.get(name) ?? '').trim();
    if (modal === 'appointment') {
      void change('/appointments', 'POST', {
        patientId: Number(get('patient')), professionalId: Number(get('professional')), roomId: Number(get('room')),
        procedureId: Number(get('procedure')), packageId: Number(get('packageId')) || null, startsAt: get('day') + 'T' + get('time'), notes: get('notes'),
      }, 'Agendamento criado.', get('day'));
    } else if (modal === 'reschedule' && selected) {
      void change('/appointments/' + selected.id + '/reschedule', 'PATCH',
        { startsAt: get('day') + 'T' + get('time') }, 'Agendamento atualizado.', get('day'));
    } else if (modal === 'cancel' && selected) {
      void updateStatus(selected, 'CANCELED');
    } else if (modal && modal in catalogs) {
      void change('/catalog/' + modal, 'POST', { name: get('name'), duration: Number(get('duration')) }, 'Cadastro salvo.');
    }
  }

  const updateStatus = (item: Appointment, status: Status) =>
    change('/appointments/' + item.id + '/status', 'PATCH', { status }, 'Status atualizado.');

  function shiftDay(offset: number) {
    const next = new Date(date + 'T12:00:00Z');
    next.setUTCDate(next.getUTCDate() + offset);
    setDate(next.toISOString().slice(0, 10));
  }

  const dateLabel = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(date + 'T12:00:00Z'));
  const blocks = dayBlocks?.date === date ? dayBlocks.items.filter(block => room === '0' || !block.roomIds?.length || block.roomIds.includes(Number(room))) : [];
  const agendaContext = page === 'Agenda' && !protocolPatient;
  const appointmentReady = patients.length > 0 && Object.values(catalog).every(items => items.length > 0);
  const filteredPatients = patients.filter(item => (item.name + ' ' + item.phone).toLocaleLowerCase('pt-BR').includes(query.trim().toLocaleLowerCase('pt-BR')));
  const modalTitle = modal === 'appointment' ? 'Novo agendamento' :
    modal === 'reschedule' ? 'Reagendar atendimento' : modal === 'cancel' ? 'Cancelar agendamento' :
    modal ? 'Cadastrar ' + singular[modal].toLowerCase() : '';
  const select = (name: string, label: string, items: Item[], initial = '', onChange?: (value: string) => void) => <label>{label}
    <select name={name} required defaultValue={initial} onChange={onChange && (event => onChange(event.target.value))}><option value="" disabled>Selecione</option>
      {items.map(item => <option value={item.id} key={item.id}>{item.name}{item.phone ? ' · ' + item.phone : item.duration_minutes ? ' · ' + item.duration_minutes + ' min' : ''}</option>)}
    </select>
  </label>;

  const bookingActions = (item: Appointment) => admin && <>
    {item.status === 'ARRIVED' && <button disabled={busy} onClick={() => void updateStatus(item, 'COMPLETED')}>Concluir atendimento</button>}
    {item.status === 'SCHEDULED' && <button disabled={busy} onClick={() => void updateStatus(item, 'CONFIRMED')}>Confirmar</button>}
    {['SCHEDULED', 'CONFIRMED'].includes(item.status) && <>
      <button disabled={busy} onClick={() => void updateStatus(item, 'ARRIVED')}>Registrar chegada</button>
      <button disabled={busy} onClick={() => open('reschedule', item)}>Reagendar</button>
      <button disabled={busy} className="danger-link" onClick={() => open('cancel', item)}>Cancelar</button>
    </>}
  </>;

  return <div className="layout">
    <aside><div className="brand"><span className="logo" aria-hidden="true">+</span><div>Sistema Integrado<small>Gestão de clínica</small></div></div>
      <nav aria-label="Principal">{[['Agenda', '▦'], ['Pacientes', '◎'], ['Financeiro', '＄'], ['Procedimentos', '≡'], ['Minha clínica', '⚙']].filter(([item]) => admin || item === 'Agenda' || item === 'Pacientes').map(([item, icon]) =>
        <button key={item} className={page === item ? 'active' : ''} aria-current={page === item ? 'page' : undefined}
          onClick={() => { setPage(item); setProtocolPatient(undefined); setPatientDetails(undefined); setNotice(''); if (item === 'Pacientes') refresh(value => value + 1); }}><span aria-hidden="true">{icon}</span>{item}</button>)}</nav><div className="staff-account"><span>{username}{admin ? ' · Administrador' : ' · Esteticista'}</span><button onClick={logout}>Sair</button></div>
    </aside>
    <main>
      <div className="global-tools" role="group" aria-label="Ações rápidas">
        <ThemeToggle />
        <QuickMenu schedule={() => open('appointment')} sale={() => setQuickModal('sale')} visit={admin ? () => setQuickModal('visit') : undefined} account={admin ? () => setQuickModal('account') : undefined} />
      </div>
      {notice && <p role="status" className="notice">{notice}</p>}
      {protocolPatient ? <ProtocolWorkspace key={protocolRevision} patient={protocolPatient.patient}
      close={() => setProtocolPatient(undefined)} done={() => { setProtocolPatient(current => current === protocolPatient ? undefined : current); setNotice('Atendimento salvo no prontuário.'); }} /> : <>
    {!patientDetails && <div className="page-head"><div><h1>{page === 'Agenda' ? 'Agenda da clínica' : page}</h1>
      <p>{page === 'Agenda' ? 'Organize os horários e acompanhe a chegada dos pacientes.' :
        page === 'Pacientes' ? 'Consulte e cadastre pacientes.' : page === 'Procedimentos' ? 'Configure o valor avulso e a duração de cada procedimento.' : 'Configure os recursos disponíveis para agendamento.'}</p></div>
      {page === 'Pacientes' && <div className="intake-link-actions">
        {admin && <button onClick={() => setShowTrash(true)}>Lixeira</button>}
        <button className="primary" onClick={() => setShowIntakeLink(true)}>+ Novo paciente</button>
      </div>}
    </div>}
    {error && <div role="alert" className="error">{error} <button onClick={() => refresh(value => value + 1)}>Tentar novamente</button></div>}
    {page === 'Agenda' && <>
      <div className="stats">{([['Agendamentos', null], ['Confirmados', 'CONFIRMED'], ['Chegaram', 'ARRIVED']] as const).map(([label, status]) =>
        <article key={label}><span>{label}</span><strong>{loading || agendaError ? '–' : agenda.filter(item => status ? item.status === status : item.status !== 'CANCELED').length}</strong></article>)}</div>
      <section className="panel"><div className="panel-head"><div><h2>Horários do dia</h2><p className="date-label">{dateLabel}</p>{nationalHoliday(date) && <small className="agenda-holiday-label">{nationalHoliday(date)}</small>}</div>
        <div className="date-controls"><button onClick={() => shiftDay(-1)} aria-label="Dia anterior">‹</button>
          <AgendaCalendar value={date} change={setDate} />
          <button onClick={() => shiftDay(1)} aria-label="Próximo dia">›</button><button onClick={() => setDate(localDate())}>Hoje</button></div></div>
        <div className="filters"><select aria-label="Filtrar por profissional" value={professional} onChange={event => setProfessional(event.target.value)}>
          <option value="0">Todos os profissionais</option>{catalog.PROFESSIONALS.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
          <select aria-label="Filtrar por sala" value={room} onChange={event => setRoom(event.target.value)}>
          <option value="0">Todas as salas</option>{catalog.ROOMS.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
        <div className="calendar-views" role="group" aria-label="Exibição da agenda">
          <button type="button" aria-pressed={agendaView === 'grid'} onClick={() => setAgendaView('grid')}>Por sala</button>
          <button type="button" aria-pressed={agendaView === 'list'} onClick={() => setAgendaView('list')}>Lista</button>
          {admin && <button type="button" onClick={() => setShowBlocks(true)}>Bloqueios da agenda</button>}
        </div>
        {blocks.length > 0 && <ul className="agenda-day-blocks" aria-label="Bloqueios do dia">
          {blocks.map(block => <li key={block.id}><strong>{block.title}</strong>{' · '}{block.allDay
            ? 'Dia inteiro' : block.startsAt?.slice(0, 5) + '–' + block.endsAt?.slice(0, 5)}{' · '}{block.roomIds?.length ? catalog.ROOMS.filter(item => block.roomIds?.includes(item.id)).map(item => item.name).join(', ') || 'Salas selecionadas' : 'Todas as salas'}</li>)}
        </ul>}
        {blockLoadError && <p role="alert" className="error inside">{blockLoadError}</p>}
        {agendaError && <p role="alert" className="error inside">{agendaError}</p>}
        {loading ? <p className="empty">Carregando agenda…</p> : agendaView === 'grid' ? <RoomAgenda date={date}
          rooms={catalog.ROOMS.filter(item => room === '0' || String(item.id) === room)}
          appointments={agenda} blocks={blocks} onAppointment={item => { setAgendaError(''); setBooking(item); }}
          onSlot={(room, time) => { open('appointment'); setSlot({ room, time }); }} />
          : agenda.length ? <div className="table-wrap"><table>
          <thead><tr><th>Horário</th><th>Paciente e procedimento</th><th>Profissional e sala</th><th>Status</th>{admin && <th>Ações</th>}</tr></thead>
          <tbody>{agenda.map(item => <tr key={item.id}><td className="time">{item.starts_at.slice(11, 16)}–{item.ends_at.slice(11, 16)}</td>
            <td><strong>{item.patient}</strong><small>{item.procedure}</small>{item.notes && <small>{item.notes}</small>}</td>
            <td>{item.professional}<small>{item.room}</small></td><td><span className={'status ' + item.status}>{statuses[item.status]}</span></td>
            {admin && <td className="actions">{bookingActions(item)}</td>}</tr>)}</tbody></table></div> : !agendaError && <div className="empty"><span aria-hidden="true">▦</span><h3>Nenhum horário agendado</h3><p>{appointmentReady ? 'Adicione um horário ou altere os filtros da agenda.' : 'Cadastre um paciente, um profissional, uma sala e um procedimento para começar.'}</p></div>}
      </section></>}
    {page === 'Pacientes' && !patientDetails && <section className="panel"><div className="panel-head"><h2>Pacientes cadastrados</h2>
      <div className="intake-link-actions"><input placeholder="Nome ou telefone" aria-label="Buscar paciente" value={query} onChange={event => setQuery(event.target.value)} /><button onClick={() => refresh(value => value + 1)}>Atualizar lista</button></div></div>
      {filteredPatients.length ? <div className="table-wrap"><table><thead><tr><th>Nome</th><th>Telefone</th>{admin && <><th>Cadastro</th><th>Ações</th></>}</tr></thead>
        <tbody>{filteredPatients.map(item => <tr key={item.id}><td>{item.name}</td><td>{item.phone}</td>{admin && <td><button onClick={() => { setNotice(''); setPatientDetails(item); }}>Abrir paciente</button></td>}{admin && <td><div className="actions"><button onClick={() => setAdminTask({ action: 'edit-patient', item })}>Editar</button><button className="danger-link" onClick={() => setAdminTask({ action: 'archive-patient', item })}>Excluir</button></div></td>}</tr>)}</tbody></table></div> :
        <p className="empty">{query ? 'Nenhum paciente encontrado.' : 'Nenhum paciente cadastrado.'}</p>}</section>}
    {page === 'Pacientes' && patientDetails && <PatientWorkspace key={patientDetails.id} patient={patientDetails}
      procedures={catalog.PROCEDURES} professionals={catalog.PROFESSIONALS} refreshVersion={version} close={() => setPatientDetails(undefined)} />}
    {admin && page === 'Financeiro' && <FinanceWorkspace procedures={catalog.PROCEDURES} />}
    {admin && page === 'Procedimentos' && <ProcedureCatalog procedures={catalog.PROCEDURES}
      onArchive={item => setAdminTask({ action: 'archive-resource', catalog: 'PROCEDURES', item })}
      onSaved={message => { setNotice(message); refresh(value => value + 1); }} />}
    {admin && page === 'Minha clínica' && <div className="catalog">{(['PROFESSIONALS', 'ROOMS'] as const).map(kind => <section className="panel" key={kind}>
      <div className="panel-head"><h2>{catalogs[kind]}</h2>{admin && <button onClick={() => open(kind)}>+ Adicionar</button>}</div>
      {catalog[kind].length ? <ul>{catalog[kind].map(item => <li key={item.id}><div>{item.name}{item.duration_minutes && <small>{item.duration_minutes} min</small>}</div>
      {admin && <div className="actions"><button onClick={() => setAdminTask({ action: 'edit-resource', catalog: kind, item })}>Editar</button>
        <button className="danger-link" onClick={() => setAdminTask({ action: 'archive-resource', catalog: kind, item })}>Excluir</button></div>}</li>)}</ul> :
        <p className="empty">Nenhum cadastro.</p>}
    </section>)}</div>}
    </>}</main>
    {admin && showBlocks && <Dialog wide title="Bloqueios da agenda" close={() => setShowBlocks(false)}>
      <AgendaBlocks date={date} rooms={catalog.ROOMS} onChange={() => refresh(value => value + 1)} />
    </Dialog>}
    {admin && quickModal === 'account' && <Dialog wide title="Contas de acesso" close={() => { if (!quickBusy) setQuickModal(undefined); }}>
      <StaffAccountForm onBusy={setQuickBusy} />
    </Dialog>}
    {quickModal === 'sale' && <Dialog wide title="Nova venda personalizada" close={() => { if (!quickBusy) setQuickModal(undefined); }}>
      <PersonalizedSale patients={patients} professionals={catalog.PROFESSIONALS} procedures={catalog.PROCEDURES} today={localDate()}
        onBusy={setQuickBusy} close={() => setQuickModal(undefined)}
        done={() => { setQuickModal(undefined); setNotice('Venda registrada no financeiro do paciente.'); refresh(value => value + 1); }} />
    </Dialog>}
    {quickModal === 'visit' && <Dialog title="Novo atendimento" close={() => setQuickModal(undefined)}>
      <NewVisitPatient patients={patients} close={() => setQuickModal(undefined)}
        onContinue={patient => {
          if (protocolPatient && !window.confirm('Já há um atendimento aberto. Deseja descartar os dados não salvos e abrir outro?')) return;
          setQuickModal(undefined); setNotice(''); setProtocolPatient({ patient }); setProtocolRevision(value => value + 1);
        }} />
    </Dialog>}
    {showIntakeLink && <Dialog title="Novo paciente" close={() => setShowIntakeLink(false)} wide>
      <IntakeLink onCompleted={() => refresh(value => value + 1)} />
    </Dialog>}

    {admin && showTrash && <Dialog title="Lixeira de pacientes" close={() => setShowTrash(false)}>
      <PatientTrash onRestored={() => { setNotice('Paciente restaurado. Os horários cancelados continuam cancelados.'); refresh(value => value + 1); }} />
    </Dialog>}
    {admin && adminTask && <Dialog title={adminTask.action.startsWith('edit-') ? 'Editar cadastro' : 'Excluir cadastro'}
      close={() => { if (!adminBusy) setAdminTask(undefined); }}>
      <AdminForm task={adminTask} onBusy={setAdminBusy} close={() => setAdminTask(undefined)} onDone={message => {
        if (adminTask.action === 'archive-resource') {
          if (adminTask.catalog === 'ROOMS' && room === String(adminTask.item.id)) setRoom('0');
          if (adminTask.catalog === 'PROFESSIONALS' && professional === String(adminTask.item.id)) setProfessional('0');
        }
        setAdminTask(undefined); setNotice(message); refresh(value => value + 1);
      }} />
    </Dialog>}
    {booking && <Dialog title={booking.patient} close={() => { if (!busy) setBooking(undefined); }}>
      <div className="booking-detail">
        <p>{booking.procedure} · {booking.room}</p>
        {booking.package_id && <p>Pacote de sessões #{booking.package_id}</p>}
        <p>Profissional: <strong>{booking.professional}</strong></p>
        <p>{booking.starts_at.slice(11, 16)}–{booking.ends_at.slice(11, 16)} · {statuses[booking.status]}</p>
        {booking.notes && <p>{booking.notes}</p>}
        {agendaError && <p className="error" role="alert">{agendaError}</p>}
        <div className="actions">{bookingActions(booking)}</div>
      </div>
    </Dialog>}
    {modal && <Dialog wide={modal === 'appointment' || modal === 'reschedule'} title={modalTitle} close={close}><form onSubmit={submit}>
      {modal === 'appointment' && (appointmentReady ? <div className="fields">
        {select('patient', 'Paciente', patients, '', setAppointmentPatient)}{select('professional', 'Profissional', catalog.PROFESSIONALS, agendaContext && professional !== '0' ? professional : '')}
        {select('room', 'Sala', catalog.ROOMS, slot ? String(slot.room.id) : agendaContext && room !== '0' ? room : '')}<AppointmentProcedureSelect key={appointmentPatient} patient={appointmentPatient} procedures={catalog.PROCEDURES} />
      </div> : <p>Cadastre um paciente, um profissional, uma sala e um procedimento antes de agendar.</p>)}
      {(modal === 'reschedule' || (modal === 'appointment' && appointmentReady)) && <div className="fields">
        <DateField label="Data" name="day" defaultValue={selected?.starts_at.slice(0, 10) ?? (agendaContext ? date : localDate())} required />
        <label>Horário<input type="time" name="time" defaultValue={selected?.starts_at.slice(11, 16) ?? slot?.time ?? '09:00'} required /></label>
      </div>}
      {modal === 'appointment' && appointmentReady && <label>Observações<textarea name="notes" maxLength={1000} rows={3} /></label>}
      {modal === 'cancel' && <p>Cancelar o horário de {selected?.patient}?</p>}
      {(modal in catalogs) && <label>Nome<input name="name" required maxLength={160} autoFocus /></label>}
      {modal === 'PROCEDURES' && <label>Duração em minutos<input name="duration" type="number" min={5} max={720} defaultValue={30} required /></label>}
      {formError && <p role="alert" className="error">{formError}</p>}
      <footer><button type="button" onClick={close} disabled={busy}>Voltar</button>
        {(modal !== 'appointment' || appointmentReady) && <button className={modal === 'cancel' ? 'danger' : 'primary'} disabled={busy}>
          {busy ? 'Salvando…' : modal === 'cancel' ? 'Cancelar horário' : 'Salvar'}</button>}</footer>
    </form></Dialog>}
  </div>;
}
const intakePath = window.location.pathname.match(/^\/cadastro(?:\/([^/]*))?\/?$/);
document.body.insertAdjacentHTML('afterbegin', '<aside class="portfolio-notice" role="note">PORTFÓLIO · Somente leitura · Dados fictícios. Não insira dados pessoais ou de saúde. Textos e diagramas sem finalidade clínica.</aside>');
createRoot(document.getElementById('root')!).render(intakePath ? <IntakeForm token={intakePath[1] || 'invalido'} /> : <StaffAccess>{(username, logout, admin) => <App username={username} logout={logout} admin={admin} />}</StaffAccess>);
