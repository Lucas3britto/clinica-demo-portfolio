const phototypes = [
  'Sempre queima, nunca bronzeia', 'Queima com facilidade, bronzeia pouco',
  'Pode queimar levemente, bronzeia gradualmente', 'Queima raramente, bronzeia com facilidade',
  'Queima muito raramente, bronzeia intensamente', 'Queima excepcionalmente, pele naturalmente muito pigmentada',
];
const roman = ['I', 'II', 'III', 'IV', 'V', 'VI'];
const imageGroups: Record<string, { asset: 'a' | 'b'; offset: number; labels: string[] }> = {
  'Fototipo de Fitzpatrick': { asset: 'a', offset: 0, labels: roman.map(type => 'Tipo ' + type) },
  'Cicatriz de acne': { asset: 'a', offset: 6, labels: ['Icepick', 'Boxcar', 'Rolling', 'Hipertrófica'] },
  'Subtipo de rosácea': { asset: 'a', offset: 10, labels: ['Eritematotelangiectásica', 'Papulopustulosa', 'Fimatosa', 'Ocular'] },
  'Discromia facial': { asset: 'b', offset: 0, labels: ['Testa, nariz e queixo', 'Maçãs do rosto', 'Queixo'] },
  'Hiperpigmentação periocular': { asset: 'b', offset: 3, labels: roman.map((_, i) => 'Tipo ' + (i + 1)) },
};
const acne = ['Comedoniana', 'Papulopustulosa', 'Nodulocística', 'Conglobata', 'Fulminante']
  .map((name, i) => 'Grau ' + roman[i] + ' · ' + name);
const baumann = [
  [['O','Oleosa'],['D','Seca']], [['S','Sensível'],['R','Resistente']],
  [['P','Pigmentada'],['N','Não pigmentada']], [['W','Propensa a rugas'],['T','Firme']],
].reduce<{code: string; terms: string[]}[]>((result, group) =>
  result.flatMap(({code,terms}) => group.map(([letter,term]) => ({code: code+letter, terms: [...terms,term]}))),
  [{code:'',terms:[]}]);

export type FacialAssessment = Record<string, string>;

export function FacialImage({ group, label }: { group: string; label: string }) {
  const item = imageGroups[group];
  const columns = item.asset === 'a' ? 4 : 3;
  const index = item.offset + item.labels.indexOf(label);
  return <span className="hair-illustration" aria-hidden="true">
    <img src={'/scales/facial-' + item.asset + '.svg'} alt=""
      style={{width: columns*100+'%', height:columns*100+'%', left: -(index%columns)*100+'%', top:-Math.floor(index/columns)*100+'%'}} />
  </span>;
}

export function facialSummary(value: FacialAssessment) {
  return [...Object.keys(imageGroups), ...Object.keys(value).filter(key => !Object.hasOwn(imageGroups, key))]
    .flatMap(key => value[key]?.trim() ? [key + ': ' + value[key].trim()] : []);
}

export function FacialRecordImages({ content }: {content: string}) {
  const lines = content.split(/\r?\n/);
  const start = lines.indexOf('Facial');
  if (start < 0) return null;
  const end = lines.indexOf('', start + 1);
  const chosen = lines.slice(start + 1, end < 0 ? undefined : end).flatMap(line => {
    const split = line.indexOf(': ');
    if (split < 0) return [];
    const group = line.slice(0,split), label = line.slice(split+2);
    return Object.hasOwn(imageGroups, group) && imageGroups[group].labels.includes(label) ? [{group,label}] : [];
  });
  if (!chosen.length) return null;
  return <div className="hair-record-images" role="group" aria-label="Ilustrações da avaliação facial">
    {chosen.map(({group,label}) => <figure key={group}><FacialImage group={group} label={label} />
      <figcaption><strong>{group}</strong><small>{label}</small></figcaption></figure>)}
  </div>;
}

export function FacialProtocol({ value, change }: { value: FacialAssessment; change: (value: FacialAssessment) => void }) {
  const set = (key: string, text: string) => change({
    ...value, [key]: text, ...((key === 'Subtipo de rosácea' && !text) ? { 'Grau de rosácea': '' } : {}),
  });
  const text = (label: string, key = label) => <label>{label}<textarea rows={3} maxLength={1500}
    aria-label={key} value={value[key] ?? ''} onChange={event => set(key,event.target.value)} /></label>;
  const select = (key: string, options: string[]) => <label>{key}<select value={value[key] ?? ''}
    onChange={event => set(key,event.target.value)}><option value="">Selecione</option>
    {options.map(option => <option key={option}>{option}</option>)}</select></label>;
  const cards = (group: string) => <fieldset className="hair-selection">
    <legend>{group}</legend>
    <div className="hair-grid facial-options">{(imageGroups[group]?.labels ?? acne).map((label,index) => <label className="hair-card" key={label}>
      <input type="radio" name={'facial-' + group} checked={value[group] === label} onChange={() => set(group,label)} />
      {imageGroups[group] && <FacialImage group={group} label={label} />}
      <span>{label}</span>
      {group === 'Fototipo de Fitzpatrick' && <small>{phototypes[index]}</small>}
    </label>)}</div>
    {value[group] && <button type="button" className="hair-clear" onClick={() => set(group,'')}>Limpar seleção</button>}
  </fieldset>;

  return <div className="hair-protocol body-protocol">
    <section className="body-section">{cards('Fototipo de Fitzpatrick')}
      <small>Ilustrações de referência. A classificação considera a reação da pele ao sol.</small>
      {text('Observações', 'Observações (Fitzpatrick)')}</section>
    <section className="body-section">{select('Tipo de pele de Baumann', baumann.map(item => item.code + ' · ' + item.terms.join(', ')))}
      {text('Observações', 'Observações (Baumann)')}</section>
    <section className="body-section">{cards('Grau de acne')}{text('Localização anatômica','Localização anatômica (acne)')}</section>
    <section className="body-section">{cards('Cicatriz de acne')}{text('Localização anatômica','Localização anatômica (cicatriz)')}</section>
    <section className="body-section">{cards('Subtipo de rosácea')}
      {value['Subtipo de rosácea'] && select('Grau de rosácea',['Leve','Moderado','Grave'])}
      {text('Observações','Observações (rosácea)')}</section>
    <section className="body-section">{cards('Discromia facial')}{text('Tipo de discromia')}{text('Observações', 'Observações (discromia)')}</section>
    <section className="body-section">{cards('Hiperpigmentação periocular')}{text('Observações', 'Observações (hiperpigmentação)')}</section>
  </div>;
}
