import { useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';

const products = [
  { name: 'Toxina botulínica', color: '#7939d3', unit: 'U' },
  { name: 'Ácido hialurônico', color: '#cc2457', unit: 'mL' },
  { name: 'Fio de PDO', color: '#087c50', unit: 'fio(s)' },
];
const views = ['Frente', 'Voltado à esquerda', 'Voltado à direita'];
type Model = 'Feminino' | 'Masculino';
type Point = { view: number; product: number; x: number; y: number; amount: number };
export type InjectionMap = { model: Model; points: Point[] };
const marker = 'Mapa de injetáveis (v1): ';
const validAmount = (value: number, product: number) => Number.isFinite(value) && value > 0 &&
  (product !== 2 || Number.isInteger(value));
const display = (value: number) => Number(value.toFixed(4)).toLocaleString('pt-BR', { maximumFractionDigits: 4 });

function Face({ map, view, show, add, edit, children }: {
  map: InjectionMap; view: number; show: boolean;
  add?: (x: number, y: number) => void; edit?: (index: number) => void; children?: ReactNode;
}) {
  function mark(event: MouseEvent<HTMLButtonElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.detail ? (event.clientX - rect.left) / rect.width * 100 : 50;
    const y = event.detail ? (event.clientY - rect.top) / rect.height * 100 : 50;
    add?.(Math.round(x * 100) / 100, Math.round(y * 100) / 100);
  }
  const imageStyle = { backgroundPosition: (view * 50) + '% ' + (map.model === 'Masculino' ? '100%' : '0%') };
  return <div className="injection-face" style={imageStyle}>
    {add ? <button type="button" className="injection-surface" onClick={mark} aria-label={'Marcar ponto no molde ' + views[view]} /> :
      <span role="img" aria-label={map.model + ' · ' + views[view]} />}
    {show && map.points.map((point, index) => {
      if (point.view !== view) return null;
      const product = products[point.product];
      const label = 'Ponto ' + (index + 1) + ' · ' + product.name + ' · ' + display(point.amount) + ' ' + product.unit;
      const style = { left: point.x + '%', top: point.y + '%', backgroundColor: product.color };
      const caption = display(point.amount);
      return edit ? <button key={index} type="button" style={style} className="injection-point" aria-label={label}
        onClick={() => edit(index)}>{caption}</button> :
        <span key={index} style={style} className="injection-point" aria-label={label}>{caption}</span>;
    })}
    {children}
  </div>;
}

export function injectionSummary(map: InjectionMap | undefined) {
  return map?.points.length ? [marker + JSON.stringify(map)] : [];
}

export function parseInjectionMap(content: string): InjectionMap | undefined {
  const line = content.split(/\r?\n/).find(value => value.startsWith(marker));
  if (!line) return;
  try {
    const map = JSON.parse(line.slice(marker.length)) as InjectionMap;
    if (!['Feminino', 'Masculino'].includes(map.model) || !Array.isArray(map.points) || !map.points.length ||
      !map.points.every(point => point && Number.isInteger(point.product) && Number.isInteger(point.view) && products[point.product] && views[point.view] &&
        [point.x, point.y].every(axis => Number.isFinite(axis) && axis >= 0 && axis <= 100) &&
        validAmount(point.amount, point.product))) return;
    return map;
  } catch { return; }
}

export function InjectionRecord({ map }: { map: InjectionMap }) {
  return <section aria-label="Mapa de injetáveis" className="injection-record">
    {views.map((label, view) => map.points.some(point => point.view === view) &&
      <figure key={label}><Face map={map} view={view} show /><figcaption>{label}</figcaption></figure>)}
    <ol>{map.points.map((point, index) => <li key={index}>
      {views[point.view]} · {products[point.product].name} · {display(point.amount)} {products[point.product].unit}
    </li>)}</ol>
  </section>;
}

export function InjectionEditor({ map, suggested, change, pending }: {
  map?: InjectionMap; suggested?: Model; change: (map: InjectionMap) => void; pending: (value: boolean) => void;
}) {
  const [view, setView] = useState(0);
  const [product, setProduct] = useState(0);
  const [show, setShow] = useState(true);
  const [draft, updateDraft] = useState<{ point: Point; index?: number; quantity: string }>();
  function setDraft(value: typeof draft) {
    updateDraft(value);
    pending(Boolean(value));
  }
  const model = map?.model ?? suggested;
  const points = map?.points ?? [];
  const quantity = Number(draft?.quantity.replace(',', '.'));
  const canSave = Boolean(draft && /^\d+(?:[,.]\d{1,4})?$/.test(draft.quantity) && validAmount(quantity, draft.point.product));
  function savePoint() {
    if (!model || !draft || !canSave) return;
    const point = { ...draft.point, amount: quantity };
    change({ model, points: draft.index === undefined ? [...points, point] :
      points.map((old, index) => index === draft.index ? point : old) });
    setDraft(undefined);
  }
  function open(index: number) {
    const point = points[index];
    setView(point.view);
    setDraft({ point, index, quantity: String(point.amount) });
  }
  return <section className="body-section">
    <h3>Mapa facial de injetáveis</h3>
    <p>{model ? 'Molde anatômico: ' + model : 'Para abrir o mapa, informe o sexo na ficha de anamnese do paciente.'}</p>
    <div className="injection-products" role="group" aria-label="Produto a registrar">
      {products.map((item, index) => <button type="button" key={item.name} aria-pressed={product === index}
        onClick={() => setProduct(index)}><span style={{ background: item.color }} />{item.name} · {display(points.reduce(
          (total, point) => point.product === index ? total + point.amount : total, 0))} {item.unit}</button>)}
    </div>
    {model && <>
      <div className="injection-products" role="group" aria-label="Vista do molde">{views.map((label, index) =>
        <button type="button" key={label} aria-pressed={view === index} onClick={() => { setView(index); setDraft(undefined); }}>{label}</button>)}</div>
      <p>Selecione o produto e clique no molde para registrar uma marcação. Clique em um ponto salvo para editar.</p>
      <Face map={{model, points}} view={view} show={show} add={(x, y) => setDraft({
        point: {view, product, x, y, amount: 0}, quantity: '',
      })} edit={open}>
      {draft && <span aria-hidden="true" className="injection-point" style={{left: draft.point.x + '%', top: draft.point.y + '%', backgroundColor: products[draft.point.product].color}}>•</span>}
      {draft && <div className="injection-editor" style={{ left: Math.min(65, Math.max(35, draft.point.x)) + '%', top: draft.point.y + '%', transform: draft.point.y > 55 ? 'translate(-50%, calc(-100% - 12px))' : 'translate(-50%, 12px)' }}>
        <label>Quantidade de {products[draft.point.product].name} ({products[draft.point.product].unit})
          <input autoFocus inputMode="decimal" value={draft.quantity} onKeyDown={event => {
            if (event.key === 'Escape') { event.preventDefault(); setDraft(undefined); }
            if (event.key === 'Enter') { event.preventDefault(); savePoint(); }
          }} onChange={event => setDraft({ ...draft, quantity: event.target.value })} />
        </label>
        <button type="button" disabled={!canSave} onClick={savePoint}>Salvar ponto</button>
        {draft.index !== undefined && <button type="button" onClick={() => {
          change({model, points: points.filter((_, index) => index !== draft.index)}); setDraft(undefined);
        }}>Remover ponto</button>}
        <button type="button" onClick={() => setDraft(undefined)}>Cancelar edição</button>
      </div>}
      </Face>
      <label className="injection-toggle"><input type="checkbox" role="switch" checked={show} onChange={event => setShow(event.target.checked)} />Exibir marcações</label>
      {show && points.length > 0 && <ol>{points.map((point, index) => <li key={index}>
        <button type="button" onClick={() => open(index)}>Editar ponto {index + 1} · {views[point.view]} · {products[point.product].name} · {display(point.amount)} {products[point.product].unit}</button>
      </li>)}</ol>}
    </>}
  </section>;
}
