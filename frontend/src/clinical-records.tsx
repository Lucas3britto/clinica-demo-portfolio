import { DateField } from './date-field';
import { EpilationRecordImages } from './epilation-protocol';
import { InjectionRecord, parseInjectionMap } from './injectable-map';
import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { clinicFetch } from './auth';
import { HairRecordImages } from './hair-protocol';
import { BodyRecordImages } from './body-protocol';
import { FacialRecordImages } from './facial-protocol';

const kinds = {
  EVOLUTION: 'Evolução clínica', ASSESSMENT: 'Avaliação', PROCEDURE: 'Registro de procedimento',
  PRESCRIPTION: 'Registro de prescrição', MEDICAL_NOTE: 'Registro de atestado',
};
type Kind = keyof typeof kinds;
type Choice = { id: number; name: string };
type Entry = {
  id: number; kind: Kind; title: string; content: string; occurred_at: string; professional_id: number | null;
  professional: string | null; created_by: string; created_at: string; pinned_at?: string; archived_at?: string;
  photo_document_id?: number; photo_content_type?: string; appointment_id?: number; document_id?: number; document_title?: string; content_type?: string;
};
type Note = { id: number; entry_id: number; content: string; created_by: string; created_at: string };
type RecordData = {
  entries: Entry[];
  notes: Note[];
  appointments: { id: number; starts_at: string; procedure: string }[];
  documents: { id: number; title: string }[];
};

const clinicalDate = (value: string) => value.slice(0, 10).split('-').reverse().join('/') + ' às ' + value.slice(11, 16);
const currentDateTime = () => {
  const date = new Date();
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

function ComparedImage({ patientId, entry, alt }: { patientId: number; entry: Entry; alt: string }) {
  const [source, setSource] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!entry.document_id || !entry.content_type?.startsWith('image/')) return;
    const controller = new AbortController();
    let url = '';
    clinicFetch('/patients/' + patientId + '/documents/' + entry.document_id, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error();
        return response.blob();
      }).then(blob => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(new Blob([blob], { type: entry.content_type }));
        setSource(url);
      }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [patientId, entry.document_id, entry.content_type]);
  if (failed) return <small>Imagem indisponível.</small>;
  return source ? <img className="clinical-image" src={source} alt={alt} /> : null;
}

function RecordText({ entry, notes, patientId }: { entry: Entry; notes: Note[]; patientId: number }) {
  const injection = parseInjectionMap(entry.content);
  return <>
    <strong>{entry.title}</strong>
    <small>{kinds[entry.kind]} · {clinicalDate(entry.occurred_at)}{entry.professional ? ' · ' + entry.professional : ''}</small>
    <p className="profile-pre">{injection ? entry.content.replace(/^Mapa de injetáveis \(v1\): .*\r?\n?/m, '') : entry.content}</p>
    {injection && <InjectionRecord map={injection} />}
    <HairRecordImages content={entry.content} />
    <BodyRecordImages content={entry.content} />
    <FacialRecordImages content={entry.content} />
    <EpilationRecordImages content={entry.content} />
    {entry.photo_document_id && <div>
      <ComparedImage patientId={patientId} entry={{ ...entry, document_id: entry.photo_document_id, content_type: entry.photo_content_type }} alt="Registro fotográfico" />
      <a href={'/api/patients/' + patientId + '/documents/' + entry.photo_document_id} download>Baixar registro fotográfico</a>
    </div>}
    {notes.map(note => <div className="clinical-note" key={note.id}>
      <small>{note.created_by} · {new Date(note.created_at).toLocaleString('pt-BR')}</small>
      <p className="profile-pre">{note.content}</p>
    </div>)}
  </>;
}

export function ClinicalRecords({ patientId, patientName, professionals, treatment }: {
  patientId: number; patientName: string; professionals: Choice[]; treatment: ReactNode;
}) {
  const [data, setData] = useState<RecordData>();
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [noteEntry, setNoteEntry] = useState<number>();
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [filterProfessional, setFilterProfessional] = useState('');
  const [filterKind, setFilterKind] = useState('');
  const [archive, setArchive] = useState(false);
  const [comparison, setComparison] = useState<[number, number]>();
  const [print, setPrint] = useState<Entry>();
  const [overlay, setOverlay] = useState(50);
  const path = '/patients/' + patientId + '/clinical-entries';

  useEffect(() => {
    const controller = new AbortController();
    clinicFetch(path, { signal: controller.signal }).then(response => {
      if (!response.ok) throw new Error('Não foi possível carregar o prontuário.');
      return response.json();
    }).then(setData).catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [path, revision]);

  useEffect(() => {
    if (!print) return;
    const close = () => setPrint(undefined);
    window.addEventListener('afterprint', close);
    const frame = requestAnimationFrame(() => window.print());
    return () => { cancelAnimationFrame(frame); window.removeEventListener('afterprint', close); };
  }, [print]);

  async function save(suffix: string, method: string, body: object, notice: string, done?: () => void) {
    if (busy) return;
    setBusy(true); setError(''); setFeedback('');
    try {
      const response = await clinicFetch(path + suffix, {
        method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.message || 'Confira os campos e tente novamente.');
      }
      done?.(); setFeedback(notice); setRevision(value => value + 1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível salvar.');
    } finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const text = (key: string) => String(fields.get(key) ?? '').trim();
    void save('', 'POST', { title: text('title'), content: text('content'), kind: text('kind'), occurredAt: text('occurredAt'),
      professionalId: Number(text('professionalId')), appointmentId: Number(text('appointmentId')) || null,
      documentId: Number(text('documentId')) || null }, 'Registro adicionado ao prontuário.', () => setEditing(false));
  }

  const all = data?.entries ?? [];
  const visible = all.filter(item =>
    Boolean(item.archived_at) === archive &&
    (!filterProfessional || String(item.professional_id) === filterProfessional) &&
    (!filterKind || item.kind === filterKind) &&
    (!start || item.occurred_at.slice(0, 10) >= start) && (!end || item.occurred_at.slice(0, 10) <= end));
  const filterProfessionals = [...new Map([...professionals, ...all.flatMap(item => item.professional_id != null && item.professional ? [{ id: item.professional_id, name: item.professional }] : [])].map(item => [item.id, item])).values()];
  const compareChoices = all.filter(item => Boolean(item.archived_at) === archive);
  const compared = (comparison ?? []).map(id => compareChoices.find(item => item.id === id));
  const notes = (id: number) => data?.notes.filter(note => note.entry_id === id) ?? [];
  const attachment = (entry: Entry) => entry.document_id && <a
    href={'/api/patients/' + patientId + '/documents/' + entry.document_id} download>{entry.document_title || 'Baixar anexo'}</a>;

  return <div className="clinical-workspace">
    <section className="panel profile-panel">
      <div className="profile-item-head"><h2>Registros clínicos</h2>
        <button className="primary" onClick={() => setEditing(value => !value)} aria-expanded={editing}>{editing ? 'Fechar formulário' : '+ Novo registro'}</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {feedback && <p className="notice" role="status">{feedback}</p>}
      {editing && <form className="clinical-editor" onSubmit={submit}>
        <div className="fields">
          <label>Tipo de registro<select name="kind">{Object.entries(kinds).map(([code, label]) => <option value={code} key={code}>{label}</option>)}</select></label>
          <DateField label="Data e hora" name="occurredAt" mode="datetime-local" defaultValue={currentDateTime()} required />
          <label>Profissional<select name="professionalId" required defaultValue=""><option value="" disabled>Selecione</option>
            {professionals.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label>Agendamento (opcional)<select name="appointmentId"><option value="">Sem vínculo</option>
            {data?.appointments.map(item => <option value={item.id} key={item.id}>{clinicalDate(item.starts_at)} · {item.procedure}</option>)}</select></label>
        </div>
        <label>Título<input name="title" maxLength={160} required /></label>
        <label>Descrição clínica<textarea name="content" maxLength={10000} rows={5} required /></label>
        <label>Documento já anexado (opcional)<select name="documentId"><option value="">Sem anexo</option>
          {data?.documents.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        <button className="primary" disabled={busy}>Salvar registro clínico</button>
      </form>}
      <div className="clinical-filters" aria-label="Filtros do prontuário">
        <DateField label="De" value={start} max={end || undefined} onChange={setStart} />
        <DateField label="Até" value={end} min={start || undefined} onChange={setEnd} />
        <label>Profissional<select value={filterProfessional} onChange={event => setFilterProfessional(event.target.value)}>
          <option value="">Todas</option>{filterProfessionals.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Tipo<select value={filterKind} onChange={event => setFilterKind(event.target.value)}><option value="">Todos</option>
          {Object.entries(kinds).map(([code, label]) => <option value={code} key={code}>{label}</option>)}</select></label>
        <label>Exibir<select value={archive ? 'archive' : 'active'} onChange={event => {
          setArchive(event.target.value === 'archive'); setComparison(undefined); setNoteEntry(undefined);
        }}><option value="active">Ativos</option><option value="archive">Arquivados</option></select></label>
      </div>
      {comparison && <section className="clinical-comparison">
        <div className="profile-item-head"><h3>Comparar registros</h3><button onClick={() => setComparison(undefined)}>Fechar comparação</button></div>
        <div className="fields">{comparison.map((id, index) => <div key={index}>
          <label>{index === 0 ? 'Primeiro registro' : 'Segundo registro'}<select value={id} onChange={event => {
            const next: [number, number] = [...comparison];
            next[index] = Number(event.target.value); setComparison(next);
          }}><option value={0}>Selecione</option>{compareChoices.filter(item => item.id !== comparison[1 - index])
            .map(item => <option key={item.id} value={item.id}>{clinicalDate(item.occurred_at)} · {item.title}</option>)}</select></label>
          {compared[index] && <article>
            <RecordText patientId={patientId} entry={compared[index]} notes={notes(compared[index].id)} />
            <ComparedImage key={compared[index].id} patientId={patientId} entry={compared[index]} alt={compared[index].document_title ?? 'Imagem do atendimento'} />
            {attachment(compared[index])}
          </article>}
        </div>)}</div>
        {compared[0]?.content_type?.startsWith('image/') && compared[1]?.content_type?.startsWith('image/') && <details>
          <summary>Sobrepor imagens</summary>
          <div className="clinical-overlay">
            <ComparedImage key={compared[0].id} patientId={patientId} entry={compared[0]} alt="Imagem do primeiro registro" />
            <div style={{ clipPath: 'inset(0 ' + (100 - overlay) + '% 0 0)' }}>
              <ComparedImage key={compared[1].id} patientId={patientId} entry={compared[1]} alt="Imagem do segundo registro" />
            </div>
          </div>
          <label>Posição da sobreposição<input type="range" min={0} max={100} value={overlay}
            onChange={event => setOverlay(Number(event.target.value))} /></label>
        </details>}
      </section>}
      {visible.length ? <div className="profile-records">{visible.map(entry => <article key={entry.id}>
        <div className="profile-item-head"><span className="status">{kinds[entry.kind]}</span>
          {entry.pinned_at && <span className="status CONFIRMED">Fixado</span>}</div>
        <RecordText patientId={patientId} entry={entry} notes={notes(entry.id)} />
        {attachment(entry)}
        <div className="actions">
          {entry.archived_at ? <button disabled={busy} onClick={() => void save('/' + entry.id, 'PATCH', { action: 'RESTORE' }, 'Registro restaurado.')}>Restaurar</button> : <>
            <button disabled={busy} onClick={() => void save('/' + entry.id, 'PATCH',
              { action: entry.pinned_at ? 'UNPIN' : 'PIN' }, entry.pinned_at ? 'Registro desafixado.' : 'Registro fixado.')}>{entry.pinned_at ? 'Desafixar' : 'Fixar'}</button>
            <button onClick={() => setNoteEntry(noteEntry === entry.id ? undefined : entry.id)}>Adicionar nota</button>
            <button className="danger-link" disabled={busy} onClick={() => {
              if (window.confirm('Arquivar este registro clínico?')) {
                void save('/' + entry.id, 'PATCH', { action: 'ARCHIVE' }, 'Registro arquivado.');
              }
            }}>Arquivar</button>
          </>}
          <button disabled={compareChoices.length < 2} onClick={() => setComparison([entry.id, 0])}>Comparar</button>
          <button onClick={() => setPrint(entry)}>Imprimir / salvar PDF</button>
        </div>
        {noteEntry === entry.id && <form onSubmit={event => {
          event.preventDefault();
          const content = String(new FormData(event.currentTarget).get('note') ?? '').trim();
          void save('/' + entry.id + '/notes', 'POST', { content }, 'Nota adicionada.', () => setNoteEntry(undefined));
        }}><label>Nota clínica<textarea name="note" rows={3} maxLength={2500} required /></label>
          <button className="primary" disabled={busy}>Salvar nota</button></form>}
      </article>)}</div> : !error && <p className="profile-empty">{data ? 'Nenhum registro para os filtros selecionados.' : 'Carregando prontuário…'}</p>}
    </section>
    <details className="clinical-treatment">
      <summary>Plano de tratamento</summary>
      {treatment}
    </details>
    {print && createPortal(<article className="clinical-print">
      <h1>Registro clínico</h1><p>Paciente: {patientName}</p><RecordText patientId={patientId} entry={print} notes={notes(print.id)} />
      {print.document_title && <p>Documento vinculado: {print.document_title}</p>}
    </article>, document.body)}
  </div>;
}
