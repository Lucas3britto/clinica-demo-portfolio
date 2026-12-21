import { DateField } from './date-field';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { clinicFetch } from './auth';

type Sale = {
  id: number; username: string; saleDate: string; description: string;
  amount: number; rate: number; commission: number;
};
type Data = { staff: string[]; sales: Sale[] };
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const percent = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const localToday = () => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

export function Commissions() {
  const today = localToday();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [data, setData] = useState<Data>();
  const [staff, setStaff] = useState('');
  const [amount, setAmount] = useState('');
  const [rate, setRate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, refresh] = useState(0);
  const active = data?.staff.includes(staff) ? staff : '';
  const sales = data?.sales.filter(sale => !active || sale.username === active) ?? [];
  const totals = sales.reduce((sum, sale) => ({
    amount: sum.amount + sale.amount, commission: sum.commission + sale.commission,
  }), { amount: 0, commission: 0 });

  useEffect(() => {
    const controller = new AbortController();
    clinicFetch('/finance/commissions?month=' + encodeURIComponent(month), { signal: controller.signal }).then(response => {
      if (!response.ok) throw new Error('Não foi possível carregar as comissões.');
      return response.json() as Promise<Data>;
    }).then(result => {
      if (!controller.signal.aborted) setData(result);
    }).catch(failure => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  }, [month, revision]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!active || busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const response = await clinicFetch('/finance/commissions', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: active, saleDate: fields.get('saleDate'), description: fields.get('description'),
          amount: Number(amount), rate: Number(rate),
        }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.message || 'Confira os dados da venda e tente novamente.');
      }
      form.reset();
      setAmount('');
      setRate('');
      setNotice('Venda adicionada ao cálculo de comissões.');
      refresh(value => value + 1);
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  return <section className="panel profile-panel">
    <div className="finance-heading">
      <h2>Comissões de vendas</h2>
      <DateField label="Competência" mode="month" value={month} max={today.slice(0, 7)} disabled={busy}
        required onChange={value => {
          if (!value || value > today.slice(0, 7) || value === month) return;
          setData(undefined); setError(''); setNotice(''); setMonth(value);
        }} />
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    {!data ? !error && <p role="status">Carregando comissões…</p> : <>
      <label className="finance-procedure">Esteticista<select value={active} disabled={busy} onChange={event => {
        setStaff(event.target.value); setNotice(''); setError(''); setAmount(''); setRate('');
      }}>
        <option value="">Todas as esteticistas</option>
        {data.staff.map(username => <option key={username}>{username}</option>)}
      </select></label>
      {active && <form key={active + month} className="body-section" onSubmit={add}>
        <h3>Lançar venda para {active}</h3>
        <div className="fields">
          <label>Descrição da venda<input name="description" maxLength={160} required /></label>
          <DateField label="Data da venda" name="saleDate" required min={month + '-01'}
            max={month === today.slice(0, 7) ? today : month + '-' + new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate()}
            defaultValue={month === today.slice(0, 7) ? today : month + '-01'} />
          <label>Valor da venda (R$)<input type="number" min=".01" max="9999999999.99" step=".01" required
            value={amount} onChange={event => setAmount(event.target.value)} /></label>
          <label>Percentual de comissão (%)<input type="number" min="0" max="100" step=".01" required
            value={rate} onChange={event => setRate(event.target.value)} /></label>
        </div>
        <div className="finance-heading">
          <p>Comissão estimada <strong>{brl.format(Number(amount) * Number(rate) / 100)}</strong></p>
          <button className="primary" disabled={busy}>{busy ? 'Salvando…' : 'Adicionar venda'}</button>
        </div>
      </form>}
      <dl className="finance-totals">
        <div><dt>Vendas lançadas</dt><dd>{brl.format(totals.amount)}</dd></div>
        <div><dt>Comissão total</dt><dd>{brl.format(totals.commission)}</dd></div>
      </dl>
      {sales.length ? <div className="table-wrap"><table>
        <thead><tr><th>Data</th><th>Esteticista</th><th>Venda</th><th>Valor</th><th>Percentual</th><th>Comissão</th></tr></thead>
        <tbody>{sales.map(sale => <tr key={sale.id}>
          <td>{sale.saleDate.split('-').reverse().join('/')}</td><td>{sale.username}</td><td>{sale.description}</td>
          <td>{brl.format(sale.amount)}</td><td>{percent.format(sale.rate)}%</td><td>{brl.format(sale.commission)}</td>
        </tr>)}</tbody>
      </table></div> : <p>{data.staff.length ? 'Nenhuma venda lançada para esta seleção no mês.' : 'Cadastre uma conta com perfil Esteticista para lançar vendas.'}</p>}
    </>}
  </section>;
}
