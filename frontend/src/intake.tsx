import { DateField } from './date-field';
import { useCallback, useEffect, useRef, useState } from 'react';
import { clinicFetch } from './auth';
import type { FormEvent } from 'react';
import { hasSignature, SignaturePad } from './signature';
import type { Signature } from './signature';

type Question = { id: string; label: string; options: string[] | null; required: boolean };
type Intake = Record<string, unknown> & { questions: Question[]; answers: Record<string, string>; signature: Signature | null; submitted_at: string; acknowledgement_version: string; image_authorized: boolean | null };
const states = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
const marital = ['Solteiro(a)', 'Casado(a)', 'Divorciado(a)', 'Viúvo(a)', 'União estável'];
const referrals = ['Instagram', 'Facebook', 'Panfleto', 'Indicação', 'Outro'];

async function request<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
  const response = await clinicFetch(path, {
    signal, cache: 'no-store', ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.message || (response.status === 400 ? 'Confira os campos informados.' : 'Não foi possível acessar o sistema.'));
  }
  const content = await response.text();
  return content ? JSON.parse(content) as T : undefined as T;
}

export function IntakeLink({ onCompleted }: { onCompleted: () => void }) {
  const [token, setToken] = useState('');
  const [completed, setCompleted] = useState(false);
  const started = useRef(false);
  const link = token ? new URL('/cadastro/' + token, window.location.origin).href : '';
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const create = useCallback(async () => {
    setBusy(true); setNotice('');
    try {
      const { token } = await request<{ token: string }>('/intake-links', {});
      setToken(token);
    } catch (failure) {
      setNotice(failure instanceof Error ? failure.message : 'Falha ao gerar o link.');
    } finally { setBusy(false); }
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void create();
  }, [create]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setNotice('Link copiado.');
    } catch { setNotice('Selecione o endereço e copie manualmente.'); }
  }

  return <div className="intake-link">
    {!completed && (!link ? <button onClick={() => void create()} disabled={busy}>{busy ? 'Gerando…' : 'Gerar link de cadastro'}</button> :
      <><label>Link individual<input readOnly value={link} onFocus={event => event.target.select()} /></label>
        <div className="intake-link-actions"><button className="primary" onClick={() => void copy()}>Copiar link</button>
          <a href={link} target="_blank" rel="noreferrer">Abrir formulário</a></div>
        <small>Válido por 7 dias e para um único preenchimento concluído.</small></>)}
    {notice && !completed && <small role="status">{notice}</small>}
    {token && <IntakeForm token={token} onCompleted={() => {
      setCompleted(true);
      onCompleted();
    }} />}
  </div>;
}

export function IntakeForm({ token, onCompleted }: { token: string; onCompleted?: () => void }) {
  const [questions, setQuestions] = useState<Question[]>();
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [signature, setSignature] = useState<Signature>([]);
  const path = '/public/intake/' + encodeURIComponent(token);

  useEffect(() => {
    const controller = new AbortController();
    request<Question[]>(path, undefined, controller.signal).then(setQuestions).catch(failure => {
      if (!controller.signal.aborted) setLoadError(failure.message);
    });
    return () => controller.abort();
  }, [path]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !questions) return;
    if (!hasSignature(signature)) {
      setError('Desenhe sua assinatura antes de enviar.');
      document.getElementById('intake-signature')?.scrollIntoView({ block: 'center' });
      return;
    }
    const fields = new FormData(event.currentTarget);
    const value = (key: string) => String(fields.get(key) ?? '').trim();
    const digits = (key: string) => value(key).replace(/\D/g, '');
    const answers = Object.fromEntries(questions.map(question => [question.id, value('answer-' + question.id)]));
    setError(''); setBusy(true);
    try {
      await request(path, {
        name: value('name'), phone: value('phone'), cpf: digits('cpf'), email: value('email'),
        birthDate: value('birthDate'), maritalStatus: value('maritalStatus'), occupation: value('occupation'),
        referralSource: value('referralSource'), addressLine: value('addressLine'), addressCity: value('addressCity'),
        addressState: value('addressState'), addressPostcode: digits('addressPostcode'), answers,
        acknowledged: fields.has('acknowledged'), signature,
        imageAuthorized: value('imageAuthorization') === 'yes', imageTermsAcknowledged: fields.has('imageTermsAcknowledged'),
      });
      setDone(true);
      onCompleted?.();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível concluir o cadastro.');
    } finally { setBusy(false); }
  }

  const Container = onCompleted ? 'section' : 'main';
  return <Container className="intake-page">
    <header className="intake-header"><span className="logo" aria-hidden="true">+</span><div><h1>Cadastro e anamnese</h1><p>Clínica Demonstração (exemplo fictício)</p></div></header>
    {done ? <section className="panel intake-block" role="status"><h2>Cadastro recebido</h2><p>Suas informações foram enviadas à clínica.</p></section>
      : loadError ? <section className="panel intake-block"><p role="alert">{loadError}</p></section>
      : !questions ? <p role="status">Carregando o formulário…</p>
      : <form onSubmit={submit}>
        <section className="panel intake-block"><h2>Seus dados</h2>
          <div className="fields">
            <label>Nome completo<input name="name" autoComplete="name" maxLength={160} required /></label>
            <label>Telefone<input name="phone" type="tel" autoComplete="tel" maxLength={32} required /></label>
            <label>CPF<input name="cpf" inputMode="numeric" pattern="[0-9]{11}" title="Informe 11 números" maxLength={11} required /></label>
            <DateField label="Data de nascimento" name="birthDate" autoComplete="bday" min="1900-01-01" max={new Date().toLocaleDateString('sv-SE')} required />
            <label>E-mail<input name="email" type="email" autoComplete="email" maxLength={254} /></label>
            <label>Estado civil<select name="maritalStatus" defaultValue=""><option value="">Selecione</option>{marital.map(item => <option key={item}>{item}</option>)}</select></label>
            <label>Profissão<input name="occupation" maxLength={120} /></label>
            <label>Como nos conheceu?<select name="referralSource" defaultValue=""><option value="">Selecione</option>{referrals.map(item => <option key={item}>{item}</option>)}</select></label>
          </div>
        </section>
        <section className="panel intake-block"><h2>Endereço</h2>
          <label>Rua, número e complemento<input name="addressLine" autoComplete="street-address" maxLength={200} required /></label>
          <div className="fields"><label>Cidade<input name="addressCity" autoComplete="address-level2" maxLength={100} required /></label>
            <label>UF<select name="addressState" autoComplete="address-level1" defaultValue="" required><option value="" disabled>Selecione</option>{states.map(item => <option key={item}>{item}</option>)}</select></label>
            <label>CEP<input name="addressPostcode" autoComplete="postal-code" inputMode="numeric" maxLength={9} pattern="[0-9]{5}-?[0-9]{3}" required /></label></div>
        </section>
        <section className="panel intake-block"><h2>Anamnese estética</h2>
          <div className="fields">{questions.map(question => <label key={question.id}>{question.label}
            {question.options ? <select name={'answer-' + question.id} defaultValue="" required={question.required}>
              <option value="" disabled>Selecione</option>{question.options.map(option => <option key={option}>{option}</option>)}</select>
              : <textarea name={'answer-' + question.id} maxLength={2000} rows={3} required={question.required} />}</label>)}</div>
        </section>
        <section className="panel intake-block"><h2>Privacidade e tratamento de dados</h2>
          <details className="privacy-notice">
            <summary>Ler o aviso de privacidade</summary>
            <p>A Clínica Demonstração (exemplo fictício) recebe os dados de identificação, contato, saúde e assinatura informados nesta ficha para registrar seu cadastro, preparar o atendimento e manter o histórico relacionado.</p>
            <p>As informações de saúde destinam-se aos profissionais envolvidos no atendimento. Para solicitar acesso ou correção dos dados ou esclarecer dúvidas sobre o tratamento, fale com a clínica pelo canal em que recebeu este formulário.</p>
          </details>
          <label className="ack"><input type="checkbox" name="acknowledged" required />Li o aviso de privacidade e confirmo a veracidade das informações prestadas.</label>
        </section>
        <section className="panel intake-block"><h2>Autorização de uso de imagem</h2>
          <p>Você autoriza a Clínica Demonstração (exemplo fictício) a usar fotos e vídeos em que você apareça para divulgação da clínica? A escolha é opcional e a recusa não afeta seu atendimento.</p>
          <details className="privacy-notice">
            <summary>Ler as condições de uso de imagem</summary>
            <p>Se você autorizar, a Clínica Demonstração (exemplo fictício) poderá usar essas imagens em canais próprios de divulgação, como o site e as redes sociais da clínica. Para revogar a autorização para novos usos, fale com a clínica pelo canal em que recebeu esta ficha.</p>
          </details>
          <fieldset className="image-options"><legend>Escolha uma opção</legend>
            <label className="ack"><input type="radio" name="imageAuthorization" value="yes" required />Autorizo o uso da minha imagem para divulgação.</label>
            <label className="ack"><input type="radio" name="imageAuthorization" value="no" required />Não autorizo o uso da minha imagem para divulgação.</label>
          </fieldset>
          <label className="ack"><input type="checkbox" name="imageTermsAcknowledged" required />Li as condições de uso de imagem e entendi que posso recusar a divulgação.</label>
        </section>
        <section className="panel intake-block" id="intake-signature"><h2>Assinatura do cliente</h2>
          <p>Assine no campo abaixo com o dedo, uma caneta digital ou o mouse.</p>
          <SignaturePad value={signature} onChange={setSignature} />
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary" disabled={busy}>{busy ? 'Enviando…' : 'Enviar cadastro'}</button>
        </section>
      </form>}
  </Container>;
}

export function IntakeDetails({ id }: { id: number }) {
  const [data, setData] = useState<Intake>();
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    request<Intake>('/patients/' + id + '/intake', undefined, controller.signal).then(setData).catch(failure => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  }, [id]);

  if (error) return <p className="error" role="alert">{error}</p>;
  if (!data) return <p role="status">Carregando ficha…</p>;
  const fields = [
    ['CPF', data.cpf], ['Telefone', data.phone], ['E-mail', data.email], ['Nascimento', typeof data.birth_date === 'string' ? data.birth_date.slice(0, 10).split('-').reverse().join('/') : data.birth_date],
    ['Estado civil', data.marital_status], ['Profissão', data.occupation], ['Origem', data.referral_source],
    ['Endereço', data.address_line], ['Cidade', data.address_city], ['UF', data.address_state], ['CEP', data.address_postcode],
  ];
  return <div className="intake-details"><h3>Dados cadastrais</h3>
    <dl>{fields.map(([label, value]) => <div key={String(label)}><dt>{String(label)}</dt><dd>{value ? String(value) : '—'}</dd></div>)}</dl>
    <h3>Privacidade e assinatura</h3>
    {data.signature ? <>
      <p>Ciência do aviso de privacidade registrada no envio em {new Date(data.submitted_at).toLocaleString('pt-BR')}.</p>
      <SignaturePad value={data.signature} />
    </> : <p>Ficha recebida antes da inclusão do aviso de privacidade e da assinatura.</p>}
    <h3>Uso de imagem</h3>
    <p>{data.image_authorized === true ? 'Autorizado pelo cliente.' : data.image_authorized === false ?
      'Não autorizado pelo cliente.' : 'Sem resposta registrada nesta ficha.'}</p>
    <h3>Anamnese estética</h3>
    <dl>{data.questions.filter(question => data.answers[question.id]).map(question =>
      <div key={question.id}><dt>{question.label}</dt><dd>{data.answers[question.id]}</dd></div>)}</dl>
  </div>;
}
