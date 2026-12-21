import { DateField } from './date-field';
import { EpilationProtocol, epilationSummary } from './epilation-protocol';
import type { EpilationAssessment } from './epilation-protocol';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { clinicFetch } from './auth';
import { PaymentMethodSelect } from './payment-method';
import { emptyHair, HairProtocol } from './hair-protocol';
import type { HairAssessment } from './hair-protocol';
import { BodyProtocol, bodySummary } from './body-protocol';
import type { BodyAssessment } from './body-protocol';
import { FacialProtocol, facialSummary } from './facial-protocol';
import type { FacialAssessment } from './facial-protocol';
import { InjectionEditor, injectionSummary } from './injectable-map';
import type { InjectionMap } from './injectable-map';

export type QuickPerson = { id: number; name: string; phone?: string };
type Choice = { id: number; name: string };
type Item = { procedure: string; label: string; quantity: string; price: string; discount: string };
const emptyItem = (): Item => ({ procedure: '', label: '', quantity: '1', price: '', discount: '' });
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const money = (value: string) => value.trim().replace(',', '.');
const cents = (value: string) => Math.round(Number(money(value)) * 100);

async function send(path: string, payload: object | FormData) {
  const multipart = payload instanceof FormData;
  const response = await clinicFetch(path, {
    method: 'POST', headers: multipart ? undefined : { 'Content-Type': 'application/json' },
    body: multipart ? payload : JSON.stringify(payload),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.message || 'Confira os campos e tente salvar novamente.');
  }
}

export function QuickMenu({ schedule, sale, visit, account }: { schedule: () => void; sale: () => void; visit?: () => void; account?: () => void }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const select = (action: () => void) => {
    if (menu.current) {
      menu.current.querySelector('summary')?.focus();
      menu.current.open = false;
    }
    action();
  };
  return <details className="quick-menu" ref={menu} onKeyDown={event => {
    if (event.key === 'Escape' && menu.current) {
      menu.current.open = false;
      menu.current.querySelector('summary')?.focus();
    }
  }} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
  }}>
    <summary className="primary">+ Novo</summary>
    <div className="quick-options">
      <button onClick={() => select(schedule)}>Novo agendamento</button>
      <button onClick={() => select(sale)}>Nova venda personalizada</button>
      {visit && <button onClick={() => select(visit)}>Novo atendimento</button>}
      {account && <button onClick={() => select(account)}>Contas de acesso</button>}
    </div>
  </details>;
}

export function NewVisitPatient({ patients, onContinue, close }: {
  patients: QuickPerson[]; onContinue: (patient: QuickPerson) => void; close: () => void;
}) {
  const [patientId, setPatientId] = useState('');
  return <form onSubmit={event => {
    event.preventDefault();
    const patient = patients.find(item => String(item.id) === patientId);
    if (patient) onContinue(patient);
  }}>
    <label>Paciente<select value={patientId} onChange={event => setPatientId(event.target.value)} required>
      <option value="">Selecione</option>
      {patients.map(item => <option key={item.id} value={item.id}>{item.name}{item.phone && ' · ' + item.phone}</option>)}
    </select></label>
    <footer><button type="button" onClick={close}>Voltar</button><button className="primary" disabled={!patientId}>Continuar</button></footer>
  </form>;
}

export function PersonalizedSale({ patients, professionals, procedures, today, close, done, onBusy }: {
  patients: QuickPerson[]; professionals: Choice[]; procedures: Choice[]; today: string;
  close: () => void; done: () => void; onBusy: (busy: boolean) => void;
}) {
  const [items, setItems] = useState<Item[]>([emptyItem()]);
  const [discount, setDiscount] = useState('');
  const [paid, setPaid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const adjust = (index: number, patch: Partial<Item>) =>
    setItems(rows => rows.map((row, rowIndex) => rowIndex === index ? { ...row, ...patch } : row));
  const subtotal = (item: Item) => Number(item.quantity) * (cents(item.price) - cents(item.discount));
  const total = (items.reduce((sum, item) => sum + subtotal(item), 0) - cents(discount)) / 100;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) ?? '').trim();
    setBusy(true); onBusy(true); setError('');
    try {
      await send('/personalized-sales', {
        patientId: Number(value('patient')), sellerId: Number(value('seller')), category: value('category'),
        saleDate: value('date'), title: value('title'), paid,
        paymentMethod: paid ? value('paymentMethod') : null, discount: money(discount) || '0',
        items: items.map(item => ({
          procedureId: Number(item.procedure) || null,
          label: procedures.find(procedure => String(procedure.id) === item.procedure)?.name || item.label.trim(),
          quantity: Number(item.quantity), unitPrice: money(item.price), unitDiscount: money(item.discount) || '0',
        })),
      });
      done();
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); onBusy(false); }
  }

  return <form className="quick-sale" onSubmit={submit}>
    <div className="fields">
      <label>Cliente<select name="patient" required defaultValue=""><option value="">Selecione</option>
        {patients.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>Vendedor<select name="seller" required defaultValue=""><option value="">Selecione</option>
        {professionals.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>Categoria<input name="category" maxLength={80} required list="sale-categories" />
        <datalist id="sale-categories"><option value="Procedimentos" /><option value="Produtos" /><option value="Pacotes" /></datalist></label>
      <DateField label="Data da venda" name="date" max={today} defaultValue={today} required />
    </div>
    <label>Descrição<input name="title" maxLength={160} defaultValue="Venda personalizada" required /></label>
    <h3>Procedimentos e produtos</h3>
    {items.map((item, index) => <fieldset className="sale-item" key={index}><legend>Item {index + 1}</legend>
      <label>Procedimento ou produto<select value={item.procedure} onChange={event => adjust(index, { procedure: event.target.value })}>
        <option value="">Produto ou item avulso</option>{procedures.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
      {!item.procedure && <label>Nome do item<input maxLength={160} value={item.label} required onChange={event => adjust(index, { label: event.target.value })} /></label>}
      <div className="fields">
        <label>Quantidade<input type="number" min={1} max={999} required value={item.quantity} onChange={event => adjust(index, { quantity: event.target.value })} /></label>
        <label>Valor unitário (R$)<input inputMode="decimal" pattern="[0-9]{1,8}([,.][0-9]{1,2})?" required value={item.price} onChange={event => adjust(index, { price: event.target.value })} /></label>
        <label>Desconto unitário (R$)<input inputMode="decimal" pattern="[0-9]{1,8}([,.][0-9]{1,2})?" value={item.discount} onChange={event => adjust(index, { discount: event.target.value })} /></label>
        <p>Total do item <strong>{brl.format(subtotal(item) / 100 || 0)}</strong></p>
      </div>
      {items.length > 1 && <button type="button" onClick={() => setItems(rows => rows.filter((_, rowIndex) => rowIndex !== index))}>Remover item</button>}
    </fieldset>)}
    <button type="button" disabled={items.length >= 30} onClick={() => setItems(rows => [...rows, emptyItem()])}>+ Adicionar item</button>
    <div className="fields">
      <label>Desconto geral (R$)<input inputMode="decimal" pattern="[0-9]{1,10}([,.][0-9]{1,2})?" value={discount} onChange={event => setDiscount(event.target.value)} /></label>
      <label>Recebimento<select value={paid ? 'paid' : 'open'} onChange={event => setPaid(event.target.value === 'paid')} disabled={busy}>
        <option value="open">Em aberto</option><option value="paid">Recebido</option>
      </select></label>
      {paid && <PaymentMethodSelect disabled={busy} />}
    </div>
    <p>Total da venda <strong>{brl.format(total || 0)}</strong></p>
    {error && <p role="alert" className="error">{error}</p>}
    <footer><button type="button" disabled={busy} onClick={close}>Voltar</button><button className="primary" disabled={busy}>Salvar venda</button></footer>
  </form>;
}

type Field = string | { label: string; options: string[] } | { label: string; type: 'number' | 'date' };
const protocols: Record<string, Field[]> = {
  Anamnese: ['Queixa principal', 'Histórico da afecção atual', 'Antecedentes pessoais', 'Histórico familiar', 'Condições e hábitos de vida'],
  Capilar: [],
  Corporal: [],
  Epilação: [],
  Facial: [],
  Injetáveis: ['Marca', 'Número do lote', { label: 'Data de diluição', type: 'date' },
    'Volume de diluição', { label: 'Data de validade', type: 'date' }, 'Relatório'],
  'Plano de tratamento': ['Plano de tratamento', 'Exames laboratoriais'],
};

export function ProtocolWorkspace({ patient, close, done }: {
  patient: QuickPerson; close: () => void; done: () => void;
}) {
  const [section, setSection] = useState('Anamnese');
  const [hair, setHair] = useState<HairAssessment>(emptyHair);
  const [body, setBody] = useState<BodyAssessment>({});
  const [epilation, setEpilation] = useState<EpilationAssessment>({});
  const [facial, setFacial] = useState<FacialAssessment>({});
  const [files, setFiles] = useState<{photo?: File; document?: File}>({});
  const [pendingPoint, setPendingPoint] = useState(false);
  const [injection, setInjection] = useState<InjectionMap>();
  const [suggested, setSuggested] = useState<InjectionMap['model']>();
  useEffect(() => {
    const controller = new AbortController();
    clinicFetch('/patients/' + patient.id + '/intake', { signal: controller.signal })
      .then(response => response.ok ? response.json() : undefined)
      .then(data => {
        const sex = data?.answers?.sex;
        if (!controller.signal.aborted && (sex === 'Feminino' || sex === 'Masculino')) setSuggested(sex);
      }).catch(() => {});
    return () => controller.abort();
  }, [patient.id]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const keyFor = (protocol: string, label: string) => protocol + '|' + label;
  const labelFor = (field: Field) => typeof field === 'string' ? field : field.label;

  async function finish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (pendingPoint) {
      setError('Salve ou cancele a edição do ponto antes de finalizar.');
      return;
    }
    if (epilation.previous === 'Sim' && !epilation.elapsed?.trim()) {
      setSection('Epilação');
      setError('Informe há quanto tempo foi a última depilação.');
      return;
    }
    const content = Object.entries(protocols).flatMap(([name, fields]) => {
      if (name === 'Capilar') {
        const entries = Object.entries(hair.selections).map(([scale, stage]) => scale + ': ' + stage);
        const notes = hair.notes.trim();
        if (notes) entries.push('Observações: ' + notes);
        return entries.length ? ['Capilar\n' + entries.join('\n')] : [];
      }
      if (name === 'Corporal') {
        const entries = bodySummary(body);
        return entries.length ? ['Corporal\n' + entries.join('\n')] : [];
      }
      if (name === 'Epilação') {
        const entries = epilationSummary(epilation);
        return entries.length ? ['Epilação\n' + entries.join('\n')] : [];
      }
      if (name === 'Facial') {
        const entries = facialSummary(facial);
        return entries.length ? ['Facial\n' + entries.join('\n')] : [];
      }
      const entries = fields.flatMap(field => {
        const label = labelFor(field);
        const value = values[keyFor(name, label)]?.trim();
        return value ? [label + ': ' + value] : [];
      });
      if (name === 'Injetáveis') entries.unshift(...injectionSummary(injection));
      return entries.length ? [name + '\n' + entries.join('\n')] : [];
    }).join('\n\n');
    const hasFiles = Boolean(files.photo || files.document);
    if ((!content && !hasFiles) || content.length > 10000) {
      setError(!content ? 'Preencha ao menos um campo de um protocolo.' : 'O registro não pode ultrapassar 10.000 caracteres.');
      return;
    }
    setBusy(true); setError('');
    try {
      const date = new Date();
      const occurredAt = new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 19);
      const entry = {
        kind: 'PROCEDURE', title: 'Atendimento clínico',
        content: content || 'Plano de tratamento – arquivos anexados', occurredAt,
      };
      let payload: typeof entry | FormData = entry;
      if (hasFiles) {
        payload = new FormData();
        payload.append('entry', new Blob([JSON.stringify(entry)], { type: 'application/json' }));
        if (files.photo) payload.append('photo', files.photo);
        if (files.document) payload.append('document', files.document);
      }
      await send('/patients/' + patient.id + '/clinical-entries', payload);
      done();
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }
  return <div className="patient-workspace">
    <button disabled={busy} onClick={close}>Voltar</button>
    <header><h1>Novo atendimento</h1><p>{patient.name}</p></header>
    <nav className="profile-nav" aria-label="Protocolos do atendimento">{Object.keys(protocols).map(name =>
      <button key={name} aria-current={section === name ? 'page' : undefined} onClick={() => setSection(name)}>{name}</button>)}</nav>
    <section className="panel profile-panel"><h2>{section}</h2>
      <form onSubmit={finish}>
        <div hidden={section !== 'Injetáveis'}><InjectionEditor map={injection} suggested={suggested} change={setInjection} pending={setPendingPoint} /></div>
        {section === 'Capilar' ? <HairProtocol value={hair} change={setHair} /> :
        section === 'Corporal' ? <BodyProtocol value={body} change={setBody} /> :
        section === 'Epilação' ? <EpilationProtocol value={epilation} change={setEpilation} /> :
        section === 'Facial' ? <FacialProtocol value={facial} change={setFacial} /> :
        <div className="fields">{protocols[section].map(field => {
          const label = labelFor(field);
          const key = keyFor(section, label);
          const value = values[key] ?? '';
          const update = (newValue: string) => setValues(previous => ({ ...previous, [key]: newValue }));
          if (typeof field === 'object' && 'type' in field && field.type === 'date') {
            return <DateField key={key} label={label} value={value} onChange={update} />;
          }
          return <label key={key}>{label}
            {typeof field === 'object' && 'options' in field ? <select value={value} onChange={event => update(event.target.value)}>
              <option value="">Selecione</option>{field.options.map(option => <option key={option}>{option}</option>)}</select> :
              typeof field === 'object' ? <input type="number" min="0.01" step="0.01" value={value} onChange={event => update(event.target.value)} /> :
                <textarea rows={2} maxLength={2500} value={value} onChange={event => update(event.target.value)} />}
          </label>;
        })}</div>}
        {section === 'Plano de tratamento' && <div className="fields">
          {([
            ['photo', 'Registro fotográfico', 'image/png,image/jpeg', 'PNG ou JPEG'],
            ['document', 'Ficha, contratos e documentos', 'application/pdf,image/png,image/jpeg', 'PDF, PNG ou JPEG'],
          ] as const).map(([key, label, accept, formats]) => <div key={key}>
            <label>{label}<input type="file" accept={accept} disabled={busy} onChange={event => {
              const file = event.target.files?.[0];
              if (!file) return;
              event.target.value = '';
              if (file.size > 10 * 1024 * 1024) {
                setError('Cada arquivo pode ter até 10 MB.');
                return;
              }
              setError('');
              setFiles(previous => ({ ...previous, [key]: file }));
            }} /></label>
            <small>{formats} · até 10 MB</small>
            {files[key] && <p>{files[key].name}{' '}
              <button type="button" disabled={busy} onClick={() => setFiles(previous => ({ ...previous, [key]: undefined }))}>
                Remover arquivo
              </button>
            </p>}
          </div>)}
        </div>}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>Finalizar atendimento</button>
      </form>
    </section>
  </div>;
}
