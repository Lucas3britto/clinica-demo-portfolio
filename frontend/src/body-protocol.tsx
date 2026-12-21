import { bodyFolds, bodyMassIndex, bodyPerimeters, foldMedian, petroskiSiri, positive, striaeRegions } from './body-measurements';

const illustrations = {
  Biotipo: { Androide: 0, Ginoide: 1 },
  'Grau de celulite': { 'Grau I': 2, 'Grau II': 3, 'Grau III': 4, 'Grau IV': 5 },
  Estrias: { Rubra: 6, Alba: 7 },
  'Teste de diástase': { Negativo: 8, Positivo: 9 },
  'Tipo de diástase': { 'Supraumbilical': 10, 'Infraumbilical': 11 },
} as const;
type Group = keyof typeof illustrations;
export type BodyAssessment = Record<string, string>;
const groups = Object.keys(illustrations) as Group[];
const foldKey = (site: string, index: number) => 'Dobra ' + site + ' ' + index;
const perimeterKey = (site: string) => 'Perimetria ' + site;
const striaeKey = (site: string, field: string) => site + ' · ' + field;
const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const quantities = ['Nenhuma', 'Poucas', 'Moderadas', 'Muitas'];
const erythema = ['Ausente', 'Leve', 'Moderado', 'Intenso'];
const petroskiSites = ['Tricipital', 'Subescapular', 'Ilíaca', 'Panturrilha'];
const readFold = (value: BodyAssessment, site: string) => [1, 2, 3].map(index => value[foldKey(site, index)]);
const measurements = (value: BodyAssessment) => {
  const weight = positive(value['Peso (kg)']);
  const height = positive(value['Altura (cm)']);
  const age = positive(value.Idade);
  return { bmi: bodyMassIndex(weight, height), age,
    petroski: petroskiSiri(value['Equação de Petróski'], age, weight, height,
      petroskiSites.map(site => foldMedian(readFold(value, site)))) };
};

function BodyImage({ index }: { index: number }) {
  return <span className="hair-illustration" aria-hidden="true"><img src="/scales/corporal.svg" alt=""
    style={{ width: '400%', height: '300%', left: -(index % 4) * 100 + '%', top: -Math.floor(index / 4) * 100 + '%' }} /></span>;
}

function ChoiceCards({ group, value, choose }: { group: Group; value: string; choose: (item: string) => void }) {
  return <fieldset className="hair-selection">
    <legend>{group}</legend>
    <div className="hair-grid body-choice-grid">{Object.entries(illustrations[group]).map(([name, index]) => <label className="hair-card" key={name}>
      <input type="radio" name={'body-' + group} checked={value === name} onChange={() => choose(name)} />
      <BodyImage index={index} /><span>{name}</span>
    </label>)}</div>
    {value && <button type="button" className="hair-clear" onClick={() => choose('')}>Limpar seleção de {group.toLowerCase()}</button>}
  </fieldset>;
}

export function bodySummary(value: BodyAssessment): string[] {
  const lines: string[] = [];
  const add = (key: string) => {
    const text = value[key]?.trim();
    if (text) lines.push(key + ': ' + text);
  };
  groups.forEach(add);
  ['Observações (biotipo)', 'Peso (kg)', 'Altura (cm)', 'Equação de Petróski', 'Idade',
    'Observações (celulite)', 'Observações (estrias)', 'Observações (diástase)'].forEach(add);
  const { bmi, age, petroski } = measurements(value);
  if (bmi) {
    lines.push('IMC: ' + decimal.format(bmi.imc) + ' kg/m²');
    if (!age || (age >= 20 && age <= 59)) {
      lines.push('Classificação do IMC (adultos): ' + bmi.classification, 'Risco associado ao IMC: ' + bmi.risk);
    }
  }
  if (petroski) lines.push('Gordura corporal estimada (Petróski + Siri): ' + decimal.format(petroski.fat) + '%');
  for (const site of bodyFolds) {
    const readings = readFold(value, site);
    const median = foldMedian(readings);
    if (readings.some(reading => reading)) {
      lines.push('Dobras, ' + site + ' (mm): ' + readings.map(reading => reading || '—').join(' / ') +
        (median === null ? '' : ' · Mediana ' + decimal.format(median) + ' mm'));
    }
  }
  for (const site of bodyPerimeters) {
    const reading = value[perimeterKey(site)];
    if (reading) lines.push(perimeterKey(site) + ': ' + reading + ' mm');
  }
  for (const site of striaeRegions) {
    add(striaeKey(site, 'Quantidade'));
    add(striaeKey(site, 'Eritema'));
  }
  return lines;
}

export function BodyRecordImages({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  const start = lines.indexOf('Corporal');
  if (start < 0) return null;
  const sections = lines.slice(start + 1);
  const chosen: { group: Group; label: string; index: number }[] = [];
  for (const line of sections) {
    const separator = line.indexOf(': ');
    if (separator < 0) break;
    const group = groups.find(item => item === line.slice(0, separator));
    if (!group) break;
    const label = line.slice(separator + 2);
    const index = Object.entries(illustrations[group]).find(([key]) => key === label)?.[1];
    if (index !== undefined) chosen.push({ group, label, index });
  }
  if (!chosen.length) return null;
  return <div className="hair-record-images" role="group" aria-label="Ilustrações da avaliação corporal">
    {chosen.map(({ group, label, index }) => <figure key={group}>
      <BodyImage index={index} /><figcaption><strong>{group}</strong><small>{label}</small></figcaption>
    </figure>)}
  </div>;
}

export function BodyProtocol({ value, change }: { value: BodyAssessment; change: (value: BodyAssessment) => void }) {
  const { bmi, age, petroski } = measurements(value);
  const set = (key: string, text: string) => change({ ...value, [key]: text });
  const number = (key: string, title = key, unit = '', integer = false) => <input
    aria-label={title} type="number" min={integer ? '1' : '0.01'} step={integer ? '1' : '0.01'}
    value={value[key] ?? ''} placeholder={unit || undefined} onChange={event => set(key, event.target.value)} />;
  const options = (key: string, values: string[]) => <select aria-label={key} value={value[key] ?? ''} onChange={event => set(key, event.target.value)}>
    <option value="">Selecione</option>{values.map(item => <option key={item}>{item}</option>)}
  </select>;
  const notes = (key: string) => <label>{key}<textarea rows={3} maxLength={1500}
    value={value[key] ?? ''} onChange={event => set(key, event.target.value)} /></label>;
  const cards = (group: Group) => <ChoiceCards group={group} value={value[group] ?? ''} choose={choice => {
    if (group === 'Teste de diástase' && choice !== 'Positivo') {
      change({ ...value, [group]: choice, 'Tipo de diástase': '' });
    } else set(group, choice);
  }} />;

  return <div className="hair-protocol body-protocol">
    <section className="body-section">{cards('Biotipo')}{notes('Observações (biotipo)')}</section>
    <section className="body-section"><h3>Cálculo de IMC</h3>
      <div className="fields"><label>Peso (kg){number('Peso (kg)')}</label><label>Altura (cm){number('Altura (cm)')}</label></div>
      <div className="body-results">
        <div><small>IMC</small><strong>{bmi ? decimal.format(bmi.imc) + ' kg/m²' : '—'}</strong></div>
        <div><small>Classificação do IMC</small><strong>{bmi && (!age || (age >= 20 && age <= 59)) ? bmi.classification : '—'}</strong></div>
        <div><small>Risco associado ao IMC</small><strong>{bmi && (!age || (age >= 20 && age <= 59)) ? bmi.risk : '—'}</strong></div>
      </div>
      <small>Faixas de referência para adultos de 20 a 59 anos. O grau indica risco associado à faixa de IMC.</small>
    </section>
    <section className="body-section"><h3>Adipometria · Petróski</h3>
      <div className="fields"><label>Equação de Petróski{options('Equação de Petróski', ['Feminina', 'Masculina'])}</label>
        <label>Idade em anos{number('Idade', 'Idade em anos', '', true)}</label></div>
      <div className="table-wrap"><table className="body-table">
        <thead><tr><th>Dobra</th><th>1ª medida</th><th>2ª medida</th><th>3ª medida</th><th>Mediana</th></tr></thead>
        <tbody>{bodyFolds.map(site => {
          const median = foldMedian(readFold(value, site));
          return <tr key={site}><th scope="row">{site}</th>{[1, 2, 3].map(index => <td key={index}>
            {number(foldKey(site, index), site + ' · ' + index + 'ª medida (mm)', 'mm')}</td>)}
            <td>{median === null ? '—' : decimal.format(median) + ' mm'}</td></tr>;
        })}</tbody>
      </table></div>
      <p>Gordura corporal estimada <strong>{petroski ? decimal.format(petroski.fat) + '%' : '—'}</strong></p>
      <small>O cálculo usa as medianas de Tricipital, Subescapular, Ilíaca (suprailíaca) e Panturrilha (medial). Informe três medidas por dobra e a idade. A equação feminina usa também peso e altura. Faixas do protocolo: 18–51 anos na feminina e 18–61 na masculina.</small>
    </section>
    <section className="body-section"><h3>Perimetria</h3>
      <div className="fields">{bodyPerimeters.map(site => <label key={site}>{site} (mm){number(perimeterKey(site), site + ' (mm)', 'mm')}</label>)}</div>
    </section>
    <section className="body-section">{cards('Grau de celulite')}{notes('Observações (celulite)')}</section>
    <section className="body-section">{cards('Estrias')}{notes('Observações (estrias)')}
      <h3>Quantificação de estrias</h3>
      <div className="table-wrap"><table className="body-table">
        <thead><tr><th>Região</th><th>Quantidade</th><th>Eritema</th></tr></thead>
        <tbody>{striaeRegions.map(site => <tr key={site}><th scope="row">{site}</th>
          <td>{options(striaeKey(site, 'Quantidade'), quantities)}</td><td>{options(striaeKey(site, 'Eritema'), erythema)}</td>
        </tr>)}</tbody>
      </table></div>
    </section>
    <section className="body-section">{cards('Teste de diástase')}
      {value['Teste de diástase'] === 'Positivo' && cards('Tipo de diástase')}
      {notes('Observações (diástase)')}
    </section>
  </div>;
}
