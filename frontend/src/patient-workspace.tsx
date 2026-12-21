import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { clinicFetch } from './auth';
import { IntakeDetails } from './intake';
import { ClinicalRecords } from './clinical-records';
import { PaymentMethodSelect, paymentMethodLabel } from './payment-method';
import type { PaymentMethod } from './payment-method';
import { statuses } from './room-agenda';
import type { AppointmentStatus } from './room-agenda';

type Patient = { id: number; name: string; phone?: string; has_intake?: boolean };
type Procedure = { id: number; name: string; price?: number | string | null };
type TimelineItem = {
  id: number; starts_at: string; ends_at: string; professional: string; room: string;
  procedure: string; status: AppointmentStatus; notes: string;
};
type Charge = { id: number; title: string; amount: number; procedure?: string; paid_at?: string; payment_method?: PaymentMethod | null; created_at: string; quote_id?: number };
type PackageDiscountType = 'AMOUNT' | 'PERCENT';
type PatientPackage = {
  id: number; procedure_name: string; total_sessions: number;
  remaining_sessions: number; available_sessions: number; created_at: string;
  gross_amount?: number | null; discount_amount?: number | null; net_amount?: number | null;
};
type Quote = { id: number; title: string; description: string; amount: number; created_at: string; status: 'OPEN' | 'ACCEPTED' | 'DECLINED' };
type Plan = { content: string; updated_at?: string; updated_by?: string };
type DocumentItem = { id: number; title: string; filename: string; created_at: string; uploaded_by: string };
const sections = ['Informações e anamnese', 'Linha do tempo', 'Pacotes', 'Financeiro', 'Orçamentos', 'Prontuário', 'Documentos'] as const;
type Section = typeof sections[number];
const quoteStatus = { OPEN: 'Em aberto', ACCEPTED: 'Aceito', DECLINED: 'Recusado' };
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const instant = (value: string) => new Date(value).toLocaleString('pt-BR');
const appointmentDate = (value: string) => value.slice(0, 10).split('-').reverse().join('/') + ' às ' + value.slice(11, 16);

async function request<T>(path: string, method = 'GET', payload?: object, signal?: AbortSignal): Promise<T> {
  const body = payload instanceof FormData ? payload : payload ? JSON.stringify(payload) : undefined;
  const response = await clinicFetch(path, {
    method, body, signal, headers: typeof body === 'string' ? { 'Content-Type': 'application/json' } : undefined,
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.message || (response.status === 413 ? 'O arquivo deve ter até 10 MB.' :
      response.status === 400 ? 'Confira os dados informados.' : 'Não foi possível concluir a operação.'));
  }
  return response.status === 204 ? undefined as T : response.json();
}

function useSection<T>(path: string, refreshVersion = 0) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    request<T>(path, 'GET', undefined, controller.signal).then(setData).catch(failure => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  }, [path, revision, refreshVersion]);

  async function change(suffix: string, method: string, payload: object | undefined, success: string, reset?: HTMLFormElement) {
    if (busy) return;
    setBusy(true); setError(''); setFeedback('');
    try {
      await request(path + suffix, method, payload);
      reset?.reset();
      setFeedback(success); setRevision(value => value + 1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível salvar.');
    } finally { setBusy(false); }
  }

  return { data, error, busy, feedback, change };
}

function Panel({ title, children, error, feedback }: { title: string; children: ReactNode; error?: string; feedback?: string }) {
  return <section className="panel profile-panel"><h2>{title}</h2>
    {error && <p className="error" role="alert">{error}</p>}
    {feedback && <p className="notice" role="status">{feedback}</p>}
    {children}
  </section>;
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="profile-empty">{children}</p>;
}

function amountFields(form: HTMLFormElement) {
  const fields = new FormData(form);
  const title = String(fields.get('title') ?? '').trim();
  const amount = String(fields.get('amount') ?? '').trim().replace(',', '.');
  return { fields, title, amount };
}

function AmountInput() {
  return <label>Valor (R$)<input name="amount" inputMode="decimal" placeholder="0,00" required
    pattern="[0-9]{1,10}([,.][0-9]{1,2})?" /></label>;
}

function Timeline({ path, refreshVersion }: { path: string; refreshVersion: number }) {
  const { data, error } = useSection<TimelineItem[]>(path, refreshVersion);
  return <Panel title="Histórico de agendamentos" error={error}>
    {data?.length ? <ol className="profile-timeline">{data.map(item => <li key={item.id}>
      <div className="profile-item-head"><div><strong>{item.procedure}</strong><small>{appointmentDate(item.starts_at)} · {item.room}</small></div>
        <span className={'status ' + item.status}>{statuses[item.status]}</span></div>
      <small>Profissional: {item.professional}</small>
      {item.notes && <p className="profile-pre">{item.notes}</p>}
    </li>)}</ol> : !error && <Empty>{data ? 'Nenhum agendamento registrado.' : 'Carregando agendamentos…'}</Empty>}
  </Panel>;
}

function Packages({ path, procedures, refreshVersion }: {
  path: string; procedures: Procedure[]; refreshVersion: number;
}) {
  const state = useSection<PatientPackage[]>(path, refreshVersion);
  const [procedureId, setProcedureId] = useState('');
  const [sessions, setSessions] = useState('');
  const [discountType, setDiscountType] = useState<PackageDiscountType>('AMOUNT');
  const [discount, setDiscount] = useState('');
  const selected = procedures.find(item => String(item.id) === procedureId);
  const catalogPrice = selected?.price == null ? NaN : Number(selected.price);
  const unitPrice = Number.isFinite(catalogPrice) ? catalogPrice : null;
  const totalSessions = Number(sessions);
  const hasSessionCount = Number.isInteger(totalSessions) && totalSessions >= 1 && totalSessions <= 999;
  const grossCents = unitPrice != null && hasSessionCount ? Math.round(unitPrice * 100) * totalSessions : null;
  const discountValue = Number(discount);
  const discountUnits = Math.round(discountValue * 100);
  const discountCents = grossCents == null ? null
    : discountType === 'PERCENT'
      ? Math.floor(grossCents / 10_000) * discountUnits
        + Math.round((grossCents % 10_000) * discountUnits / 10_000)
      : discountUnits;
  const maxDiscount = discountType === 'PERCENT' ? 100 : grossCents == null ? undefined : grossCents / 100;
  const validDiscount = Number.isFinite(discountValue) && discountValue >= 0
    && (maxDiscount == null || discountValue <= maxDiscount);
  const canSave = grossCents != null && validDiscount;

  function reset() {
    setProcedureId('');
    setSessions('');
    setDiscountType('AMOUNT');
    setDiscount('');
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave) return;
    void state.change('', 'POST', { procedureId: Number(procedureId), totalSessions, discountType, discountValue },
      'Pacote cadastrado e valor lançado no Financeiro.', event.currentTarget);
  }

  return <Panel title="Pacotes de sessões" error={state.error} feedback={state.feedback}>
    {procedures.length > 0 ? <details className="profile-form"><summary>Novo pacote</summary><form onSubmit={submit} onReset={reset}>
      <div className="fields">
        <label>Procedimento<select required value={procedureId} onChange={event => setProcedureId(event.target.value)}>
          <option value="">Selecione</option>
          {procedures.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label>Quantidade de sessões<input type="number" min={1} max={999} step={1} required
          value={sessions} onChange={event => setSessions(event.target.value)} /></label>
        <label>Tipo de desconto<select value={discountType} onChange={event => {
          setDiscountType(event.target.value === 'PERCENT' ? 'PERCENT' : 'AMOUNT');
          setDiscount('');
        }}>
          <option value="AMOUNT">Em reais (R$)</option>
          <option value="PERCENT">Em porcentagem (%)</option>
        </select></label>
        <label>Desconto {discountType === 'PERCENT' ? '(%)' : '(R$)'}<input type="number" min={0} max={maxDiscount}
          step="0.01" inputMode="decimal" placeholder="0,00" value={discount}
          onChange={event => setDiscount(event.target.value)} /></label>
      </div>
      {selected && unitPrice == null && <small>Informe o valor avulso deste procedimento na aba Procedimentos.</small>}
      {!validDiscount && <p className="error" role="alert">{discountType === 'PERCENT'
        ? 'Informe um desconto entre 0% e 100%.' : 'Informe um desconto entre zero e o valor bruto.'}</p>}
      <div className="profile-totals" aria-live="polite">
        <div><small>Preço por sessão</small><strong>{unitPrice == null ? '—' : currency.format(unitPrice)}</strong></div>
        <div><small>Valor bruto</small><strong>{grossCents == null ? '—' : currency.format(grossCents / 100)}</strong></div>
        <div><small>Desconto</small><strong>{discountCents == null || !validDiscount ? '—' : currency.format(discountCents / 100)}</strong></div>
        <div><small>Total do pacote</small><strong>{grossCents == null || discountCents == null || !validDiscount
          ? '—' : currency.format((grossCents - discountCents) / 100)}</strong></div>
      </div>
      <button className="primary" disabled={state.busy || !canSave}>Cadastrar pacote</button>
    </form></details> : <p>Cadastre um procedimento ativo antes de criar um pacote.</p>}
    {state.data?.length ? <div className="table-wrap"><table>
      <thead><tr><th>Procedimento</th><th>Sessões</th><th>Restantes</th><th>Reservadas</th><th>Disponíveis</th>
        <th>Valor bruto</th><th>Desconto</th><th>Total do pacote</th></tr></thead>
      <tbody>{state.data.map(item => <tr key={item.id}>
        <td><strong>{item.procedure_name}</strong><small>Cadastrado em {instant(item.created_at)}</small></td>
        <td>{item.total_sessions}</td><td>{item.remaining_sessions}</td>
        <td>{item.remaining_sessions - item.available_sessions}</td><td>{item.available_sessions}</td>
        <td>{item.gross_amount == null ? '—' : currency.format(item.gross_amount)}</td>
        <td>{item.discount_amount == null ? '—' : currency.format(item.discount_amount)}</td>
        <td>{item.net_amount == null ? '—' : currency.format(item.net_amount)}</td>
      </tr>)}</tbody>
    </table></div> : !state.error && <Empty>{state.data ? 'Nenhum pacote cadastrado.' : 'Carregando pacotes…'}</Empty>}
  </Panel>;
}

function Finance({ path, procedures, refreshVersion }: { path: string; procedures: Procedure[]; refreshVersion: number }) {
  const state = useSection<Charge[]>(path, refreshVersion);
  const [receiving, setReceiving] = useState<number>();
  const sum = (paid: boolean) => (state.data ?? []).filter(item => Boolean(item.paid_at) === paid)
    .reduce((total, item) => total + Math.round(Number(item.amount) * 100), 0) / 100;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const { fields, title, amount } = amountFields(form);
    const procedure = fields.get('procedureId');
    void state.change('', 'POST', { title, amount, procedureId: procedure ? Number(procedure) : null }, 'Cobrança lançada.', form);
  }

  function receive(event: FormEvent<HTMLFormElement>, id: number) {
    event.preventDefault();
    const paymentMethod = new FormData(event.currentTarget).get('paymentMethod');
    if (typeof paymentMethod !== 'string' || !paymentMethod) return;
    void state.change('/' + id + '/pay', 'PATCH', { paymentMethod }, 'Pagamento registrado.');
  }

  return <Panel title="Financeiro do paciente" error={state.error} feedback={state.feedback}>
    <div className="profile-totals"><div><small>Total pago</small><strong>{state.data ? currency.format(sum(true)) : '—'}</strong></div>
      <div><small>Em aberto</small><strong>{state.data ? currency.format(sum(false)) : '—'}</strong></div></div>
    <details className="profile-form"><summary>Nova cobrança</summary><form onSubmit={submit}>
      <label>Descrição<input name="title" maxLength={160} required /></label>
      <div className="fields"><label>Procedimento (opcional)<select name="procedureId">
        <option value="">Selecione</option>{procedures.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label><AmountInput /></div>
      <button className="primary" disabled={state.busy}>Lançar cobrança</button>
    </form></details>
    {state.data?.length ? <div className="table-wrap"><table><thead><tr>
      <th>Cobrança</th><th>Valor</th><th>Situação</th><th>Ações</th>
    </tr></thead><tbody>{state.data.map(item => <tr key={item.id}>
      <td><strong>{item.title}</strong><small>{item.procedure || (item.quote_id ? 'Orçamento aceito' : instant(item.created_at))}</small></td>
      <td>{currency.format(item.amount)}</td><td><span className={'status ' + (item.paid_at ? 'COMPLETED' : 'SCHEDULED')}>{item.paid_at ? 'Pago' : 'Em aberto'}</span>
        {item.paid_at && <><small>{instant(item.paid_at)}</small><small>{paymentMethodLabel(item.payment_method)}</small></>}</td>
      <td>{!item.paid_at && (receiving === item.id ? <form onSubmit={event => receive(event, item.id)}>
        <PaymentMethodSelect disabled={state.busy} autoFocus />
        <div className="actions">
          <button className="primary" type="submit" disabled={state.busy}>Confirmar recebimento</button>
          <button type="button" onClick={() => setReceiving(undefined)} disabled={state.busy}>Cancelar</button>
        </div>
      </form> : <button type="button" disabled={state.busy} onClick={() => setReceiving(item.id)}>Marcar como pago</button>)}</td>
    </tr>)}</tbody></table></div> : !state.error && <Empty>{state.data ? 'Nenhuma cobrança registrada.' : 'Carregando cobranças…'}</Empty>}
  </Panel>;
}

function Quotes({ path }: { path: string }) {
  const state = useSection<Quote[]>(path);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const { fields, title, amount } = amountFields(form);
    void state.change('', 'POST', { title, amount, description: String(fields.get('description') ?? '').trim() },
      'Orçamento registrado.', form);
  }
  function decide(item: Quote, status: 'ACCEPTED' | 'DECLINED') {
    const accept = status === 'ACCEPTED';
    if (!window.confirm(accept ? 'Aceitar o orçamento e lançar a cobrança em aberto?' : 'Registrar a recusa deste orçamento?')) return;
    void state.change('/' + item.id + '/decision', 'PATCH', { status },
      accept ? 'Orçamento aceito. A cobrança está no Financeiro.' : 'Recusa registrada.');
  }

  return <Panel title="Orçamentos e propostas de pacote" error={state.error} feedback={state.feedback}>
    <details className="profile-form"><summary>Novo orçamento</summary><form onSubmit={submit}>
      <div className="fields"><label>Nome da proposta ou pacote<input name="title" maxLength={160} required /></label><AmountInput /></div>
      <label>Procedimentos, sessões e condições<textarea name="description" maxLength={4000} rows={4} required /></label>
      <button className="primary" disabled={state.busy}>Salvar orçamento</button>
    </form></details>
    {state.data?.length ? <div className="profile-records">{state.data.map(item => <article key={item.id}>
      <div className="profile-item-head"><div><strong>{item.title}</strong><small>{instant(item.created_at)}</small></div>
        <span className={'status ' + (item.status === 'ACCEPTED' ? 'COMPLETED' : item.status === 'DECLINED' ? 'CANCELED' : '')}>{quoteStatus[item.status]}</span></div>
      <p className="profile-pre">{item.description}</p><strong>{currency.format(item.amount)}</strong>
      {item.status === 'OPEN' && <div className="actions">
        <button disabled={state.busy} onClick={() => decide(item, 'ACCEPTED')}>Aceitar</button>
        <button className="danger-link" disabled={state.busy} onClick={() => decide(item, 'DECLINED')}>Registrar recusa</button>
      </div>}
    </article>)}</div> : !state.error && <Empty>{state.data ? 'Nenhum orçamento registrado.' : 'Carregando orçamentos…'}</Empty>}
  </Panel>;
}

function Treatment({ path }: { path: string }) {
  const state = useSection<Plan>(path);
  return <Panel title="Plano de tratamento" error={state.error} feedback={state.feedback}>
    {state.data ? <form onSubmit={event => {
      event.preventDefault();
      const content = String(new FormData(event.currentTarget).get('plan') ?? '').trim();
      void state.change('', 'PUT', { content }, 'Plano de tratamento salvo.');
    }}>
      {state.data.updated_at && <small>Atualizado em {instant(state.data.updated_at)} por {state.data.updated_by}</small>}
      <label>Objetivos, procedimentos e acompanhamento<textarea name="plan" rows={10}
        maxLength={10000} required defaultValue={state.data.content} /></label>
      <button className="primary" disabled={state.busy}>Salvar plano de tratamento</button>
    </form> : !state.error && <Empty>Carregando plano de tratamento…</Empty>}
  </Panel>;
}

function Documents({ path }: { path: string }) {
  const state = useSection<DocumentItem[]>(path);
  return <Panel title="Documentos e formulários" error={state.error} feedback={state.feedback}>
    <details className="profile-form"><summary>Anexar documento</summary><form onSubmit={event => {
      event.preventDefault();
      const form = event.currentTarget;
      void state.change('', 'POST', new FormData(form), 'Documento anexado.', form);
    }}>
      <label>Título do documento<input name="title" required maxLength={160} placeholder="Ex.: autorização médica" /></label>
      <label>Arquivo<input name="file" type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" required /></label>
      <small>PDF, PNG ou JPEG de até 10 MB.</small>
      <button className="primary" disabled={state.busy}>Enviar documento</button>
    </form></details>
    {state.data?.length ? <div className="profile-records">{state.data.map(item => <article key={item.id}>
      <div className="profile-item-head"><div><strong>{item.title}</strong><small>{item.filename}</small>
        <small>Anexado em {instant(item.created_at)} por {item.uploaded_by}</small></div>
        <a href={'/api' + path + '/' + item.id} download>Baixar</a>
      </div>
    </article>)}</div> : !state.error && <Empty>{state.data ? 'Nenhum documento anexado.' : 'Carregando documentos…'}</Empty>}
  </Panel>;
}

export function PatientWorkspace({ patient, procedures, professionals, refreshVersion, close }: { patient: Patient; procedures: Procedure[]; professionals: Procedure[]; refreshVersion: number; close: () => void }) {
  const [section, setSection] = useState<Section>('Informações e anamnese');
  const base = '/patients/' + patient.id;
  return <div className="patient-workspace">
    <button onClick={close}>Voltar para pacientes</button>
    <header><h1>{patient.name}</h1>{patient.phone && <p>{patient.phone}</p>}</header>
    <nav className="profile-nav" aria-label="Seções do paciente">
      {sections.map(item => <button key={item} onClick={() => setSection(item)}
        aria-current={section === item ? 'page' : undefined}>{item}</button>)}
    </nav>
    {section === 'Informações e anamnese' && <Panel title="Ficha de anamnese">
      {patient.has_intake ? <IntakeDetails id={patient.id} /> : <Empty>Este cadastro ainda não possui ficha de anamnese.</Empty>}
    </Panel>}
    {section === 'Linha do tempo' && <Timeline path={base + '/timeline'} refreshVersion={refreshVersion} />}
    {section === 'Pacotes' && <Packages path={base + '/packages'} procedures={procedures} refreshVersion={refreshVersion} />}
    {section === 'Financeiro' && <Finance path={base + '/charges'} procedures={procedures} refreshVersion={refreshVersion} />}
    {section === 'Orçamentos' && <Quotes path={base + '/quotes'} />}
    {section === 'Prontuário' && <ClinicalRecords patientId={patient.id} patientName={patient.name}
      professionals={professionals} treatment={<Treatment path={base + '/treatment-plan'} />} />}
    {section === 'Documentos' && <Documents path={base + '/documents'} />}
  </div>;
}
