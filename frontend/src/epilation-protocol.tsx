import { FacialImage } from './facial-protocol';

const groups = [
  { key: 'skin', title: 'Fototipo da pele', choices: ['Tipo I', 'Tipo II', 'Tipo III', 'Tipo IV', 'Tipo V', 'Tipo VI'] },
  { key: 'color', title: 'Cor do pelo', choices: ['Preto', 'Castanho', 'Loiro', 'Ruivo', 'Grisalho', 'Branco'], offset: 0 },
  { key: 'thickness', title: 'Grossura do pelo', choices: ['Fino', 'Grosso'] },
  { key: 'quantity', title: 'Quantidade de pelos', choices: ['Pouco', 'Médio', 'Muito'], offset: 6 },
] as const;

type Group = typeof groups[number];
type GroupKey = Group['key'];
export type EpilationAssessment = Partial<Record<GroupKey, string>> & { previous?: 'Sim' | 'Não'; elapsed?: string };

function Illustration({ group, choice }: { group: Group; choice: string }) {
  if (group.key === 'skin') return <FacialImage group="Fototipo de Fitzpatrick" label={choice} />;
  if (group.key === 'thickness') return <span className="epilation-thickness" aria-hidden="true">
    <span className={choice === 'Grosso' ? 'thick' : undefined} />
  </span>;
  const index = group.offset + group.choices.findIndex(label => label === choice);
  return <span className="hair-illustration" aria-hidden="true">
    <img src="/scales/epilation.svg" alt="" style={{
      width: '300%', height: '300%', left: -(index % 3) * 100 + '%', top: -Math.floor(index / 3) * 100 + '%',
    }} />
  </span>;
}

export function epilationSummary(value: EpilationAssessment) {
  const lines = groups.flatMap(group => value[group.key] ? [group.title + ': ' + value[group.key]] : []);
  if (value.previous) lines.push('Depilação anterior: ' + value.previous);
  if (value.previous === 'Sim' && value.elapsed?.trim()) lines.push('Tempo desde a última depilação: ' + value.elapsed.trim());
  return lines;
}

export function EpilationRecordImages({ content }: { content: string }) {
  const section = content.split(/\r?\n\r?\n/).find(block => block.startsWith('Epilação\n') || block.startsWith('Epilação\r\n'));
  if (!section) return null;
  const lines = section.split(/\r?\n/);
  const selected = groups.flatMap(group => {
    const choice = group.choices.find(label => lines.includes(group.title + ': ' + label));
    return choice ? [{ group, choice }] : [];
  });
  if (!selected.length) return null;
  return <div className="hair-record-images" role="group" aria-label="Ilustrações da avaliação de epilação">
    {selected.map(({ group, choice }) => <figure key={group.key}>
      <Illustration group={group} choice={choice} />
      <figcaption><strong>{group.title}</strong><small>{choice}</small></figcaption>
    </figure>)}
  </div>;
}

export function EpilationProtocol({ value, change }: { value: EpilationAssessment; change: (value: EpilationAssessment) => void }) {
  return <div className="body-protocol hair-protocol">
    {groups.map(group => <fieldset key={group.key} className="hair-selection">
      <legend>{group.title}</legend>
      {group.key === 'skin' && <p className="epilation-hint">As imagens são ilustrativas. Considere a reação da pele ao sol ao registrar o fototipo.</p>}
      <div className="hair-grid epilation-grid">{group.choices.map(choice => <label key={choice} className="hair-card">
        <input type="radio" name={'epilation-' + group.key} checked={value[group.key] === choice}
          onChange={() => change({ ...value, [group.key]: choice })} />
        <Illustration group={group} choice={choice} />
        <span>{choice}</span>
      </label>)}</div>
      {value[group.key] && <button type="button" className="hair-clear"
        onClick={() => change({ ...value, [group.key]: undefined })}>Limpar seleção</button>}
    </fieldset>)}
    <fieldset className="hair-selection">
      <legend>Já realizou depilação anteriormente?</legend>
      <div className="epilation-history">{(['Sim', 'Não'] as const).map(option => <label key={option}>
        <input type="radio" name="epilation-history" checked={value.previous === option}
          onChange={() => change({ ...value, previous: option, elapsed: option === 'Sim' ? value.elapsed : undefined })} />
        {option}
      </label>)}</div>
      {value.previous === 'Sim' && <label>Há quanto tempo realizou a última depilação?
        <input maxLength={100} placeholder="Ex.: 3 semanas" value={value.elapsed ?? ''}
          onChange={event => change({ ...value, elapsed: event.target.value })} />
      </label>}
    </fieldset>
  </div>;
}
