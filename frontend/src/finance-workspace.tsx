import { DateField } from './date-field';
import { Commissions } from './commissions';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { clinicFetch } from './auth';
import { paymentMethodLabel } from './payment-method';
import type { PaymentMethod } from './payment-method';

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const currentMonth = () => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit',
}).format(new Date());
type Procedure = { id: number; name: string };
type Month = {
  month: string; paid: number; outstanding: number; openQuotes: number; saleDiscounts: number;
  paymentMethods: { method: PaymentMethod | null; amount: number }[];
};

async function financeRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await clinicFetch('/finance/' + path, options);
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.message || 'Não foi possível concluir esta operação.');
  }
  return response.status === 204 ? undefined as T : response.json();
}

function MonthlyFinance() {
  const [month, setMonth] = useState(currentMonth);
  const [result, setResult] = useState<Month>();
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setResult(undefined);
    setError('');
    financeRequest<Month>('monthly?month=' + encodeURIComponent(month), { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setResult(data); })
      .catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [month]);

  return <section className="panel profile-panel">
    <div className="finance-heading">
      <div><h2>Fechamento mensal</h2><p>{month === currentMonth() ? 'Mês em andamento' : 'Posição ao final do mês'}</p></div>
      <DateField label="Competência" mode="month" value={month} max={currentMonth()} required onChange={setMonth} />
    </div>
    {error ? <p className="error" role="alert">{error}</p> : !result ? <p role="status">Carregando fechamento…</p> :
      <>
        <dl className="finance-totals">
          <div><dt>Valor geral pago</dt><dd>{money.format(result.paid)}</dd><small>Recebido no mês</small></div>
          <div><dt>Valor em aberto</dt><dd>{money.format(result.outstanding)}</dd><small>Saldo acumulado até o período</small></div>
          <div><dt>Orçamentos em aberto</dt><dd>{money.format(result.openQuotes)}</dd><small>Propostas ainda sem resolução</small></div>
          <div><dt>Descontos aplicados</dt><dd>{money.format(result.saleDiscounts)}</dd><small>Redução no valor das vendas e pacotes do mês</small></div>
        </dl>
        <h3>Recebimentos por método de pagamento</h3>
        {result.paymentMethods.length ? <div className="table-wrap"><table>
          <thead><tr><th scope="col">Método</th><th scope="col">Recebido</th></tr></thead>
          <tbody>{result.paymentMethods.map(item => <tr key={item.method ?? 'legacy'}>
            <td>{item.method ? paymentMethodLabel(item.method) : 'Não informado'}</td>
            <td>{money.format(item.amount)}</td>
          </tr>)}</tbody>
        </table></div> : <p>Nenhum recebimento registrado neste mês.</p>}
      </>}
  </section>;
}

const categories = {
  MATERIAL: 'Insumos e produtos', CONSUMABLE: 'Descartáveis e EPIs', LABOR: 'Mão de obra',
  EQUIPMENT: 'Equipamento e manutenção', ROOM: 'Sala e infraestrutura', OVERHEAD: 'Rateio de despesas fixas', OTHER: 'Outros custos',
};
type Cost = { category: keyof typeof categories; name: string; quantity: number; unitCost: number };
type Pricing = { costs: Cost[]; fees: number; margin: number };
type Draft = Omit<Pricing, 'costs'> & { costs: (Cost & { key: number })[] };
let nextCostKey = 0;

function ProcedurePricing({ procedure }: { procedure: Procedure }) {
  const [draft, setDraft] = useState<Draft>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    financeRequest<Pricing>('pricing/' + procedure.id, { signal: controller.signal })
      .then(result => {
        if (!controller.signal.aborted) setDraft({ ...result, costs: result.costs.map(cost => ({ ...cost, key: nextCostKey++ })) });
      }).catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [procedure.id]);

  if (!draft) return error ? <p className="error" role="alert">{error}</p> : <p role="status">Carregando precificação…</p>;
  const directCost = draft.costs.reduce((sum, row) => sum + row.quantity * row.unitCost, 0);
  const divisor = 1 - (draft.fees + draft.margin) / 100;
  const breakEven = draft.fees < 100 ? directCost / (1 - draft.fees / 100) : 0;
  const ceilingCent = (amount: number) => Math.ceil(amount * 100 - 1e-7) / 100;
  const change = (key: number, patch: Partial<Cost>) => {
    setNotice('');
    setDraft(previous => previous && { ...previous, costs: previous.costs.map(cost => cost.key === key ? { ...cost, ...patch } : cost) });
  };
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || busy) return;
    setError('');
    setNotice('');
    if (divisor <= 0) { setError('Taxas e margem devem somar menos de 100%.'); return; }
    setBusy(true);
    try {
      await financeRequest('pricing/' + procedure.id, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...draft, costs: draft.costs.map(({ key, ...cost }) => cost) }),
      });
      setNotice('Precificação salva para ' + procedure.name + '.');
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  return <form onSubmit={save}>
    <p>Informe os custos de uma sessão. Para despesas compartilhadas, lance a parcela que corresponde ao procedimento.</p>
    {draft.costs.map((cost, index) => <fieldset className="body-section" key={cost.key}>
      <legend>Custo {index + 1}</legend>
      <div className="fields">
        <label>Categoria<select value={cost.category} onChange={event => change(cost.key, { category: event.target.value as Cost['category'] })}>
          {Object.entries(categories).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
        <label>Descrição<input maxLength={120} required value={cost.name} onChange={event => change(cost.key, { name: event.target.value })} /></label>
        <label>Quantidade por sessão<input type="number" min="0.0001" max="9999999.9999" step=".0001" required value={cost.quantity || ''}
          onChange={event => change(cost.key, { quantity: Number(event.target.value) })} /></label>
        <label>Custo unitário (R$)<input type="number" min="0" max="99999999.9999" step=".0001" required value={cost.unitCost}
          onChange={event => change(cost.key, { unitCost: Number(event.target.value) })} /></label>
      </div>
      <div className="finance-heading"><p>Subtotal <strong>{money.format(cost.quantity * cost.unitCost)}</strong></p>
        <button type="button" onClick={() => { setNotice(''); setDraft({ ...draft, costs: draft.costs.filter(item => item.key !== cost.key) }); }}>Remover custo</button></div>
    </fieldset>)}
    <button type="button" disabled={draft.costs.length >= 50} onClick={() => {
      setNotice('');
      setDraft({ ...draft, costs: [...draft.costs, { key: nextCostKey++, category: 'MATERIAL', name: '', quantity: 1, unitCost: 0 }] });
    }}>+ Adicionar custo</button>
    <div className="fields">
      <label>Taxas sobre a venda (%)<input type="number" min="0" max="99.99" step=".01" required value={draft.fees}
        onChange={event => { setNotice(''); setDraft({ ...draft, fees: Number(event.target.value) }); }} />
        <small>Some impostos, taxa do meio de pagamento e comissão sobre a venda.</small></label>
      <label>Margem desejada sobre o preço (%)<input type="number" min="0" max="99.99" step=".01" required value={draft.margin}
        onChange={event => { setNotice(''); setDraft({ ...draft, margin: Number(event.target.value) }); }} /></label>
    </div>
    <dl className="finance-totals">
      <div><dt>Custo por sessão</dt><dd>{money.format(directCost)}</dd></div>
      <div><dt>Preço mínimo com taxas</dt><dd>{money.format(ceilingCent(breakEven))}</dd></div>
      <div><dt>Preço sugerido com margem</dt><dd>{divisor > 0 ? money.format(ceilingCent(directCost / divisor)) : '—'}</dd></div>
    </dl>
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    <button className="primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar precificação'}</button>
  </form>;
}

export function FinanceWorkspace({ procedures }: { procedures: Procedure[] }) {
  const [view, setView] = useState<'month' | 'pricing' | 'commissions'>('month');
  const [selected, setSelected] = useState('');
  const procedure = procedures.find(item => String(item.id) === selected);
  return <div className="patient-workspace">
    <nav className="profile-nav" aria-label="Áreas do financeiro">
      <button onClick={() => setView('month')} aria-current={view === 'month' ? 'page' : undefined}>Fechamento mensal</button>
      <button onClick={() => setView('pricing')} aria-current={view === 'pricing' ? 'page' : undefined}>Precificação</button>
      <button onClick={() => setView('commissions')} aria-current={view === 'commissions' ? 'page' : undefined}>Comissões</button>
    </nav>
    {view === 'month' ? <MonthlyFinance /> : view === 'commissions' ? <Commissions /> : <section className="panel profile-panel">
      <h2>Precificação por procedimento</h2>
      <label className="finance-procedure">Procedimento<select value={selected} onChange={event => setSelected(event.target.value)}>
        <option value="">Selecione</option>{procedures.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      {procedure && <ProcedurePricing key={procedure.id} procedure={procedure} />}
    </section>}
  </div>;
}
