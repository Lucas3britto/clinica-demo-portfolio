import type { CSSProperties } from 'react';

export const hairScales = {
  'Escala de Savin': {
    asset: '/scales/savin.svg', columns: 3, rows: 3,
    stages: ['I-1', 'I-2', 'I-3', 'I-4', 'II-1', 'II-2', 'III', 'Avançado', 'Frontal'],
  },
  'Escala de Norwood-Hamilton': {
    asset: '/scales/norwood-hamilton.svg', columns: 4, rows: 3,
    stages: ['Tipo I', 'Tipo II', 'Tipo IIa', 'Tipo IIIa', 'Tipo III', 'Tipo III Vértice',
      'Tipo IV', 'Tipo IVa', 'Tipo V', 'Tipo Va', 'Tipo VI', 'Tipo VII'],
  },
  'Alopecia areata': {
    asset: '/scales/alopecia-areata.svg', columns: 4, rows: 2,
    stages: ['Unifocal', 'Total (couro cabeludo)', 'Multifocal', 'Difusa', 'Ofiásica', 'Reticular', 'Universal'],
  },
};
type Scale = keyof typeof hairScales;
export type HairAssessment = { selections: Partial<Record<Scale, string>>; notes: string };
export const emptyHair: HairAssessment = { selections: {}, notes: '' };

export function HairProtocol({ value, change }: {
  value: HairAssessment; change: (value: HairAssessment) => void;
}) {
  const scales = Object.keys(hairScales) as Scale[];

  function choose(scale: Scale, stage: string) {
    const selections = { ...value.selections };
    if (stage) selections[scale] = stage;
    else delete selections[scale];
    change({ ...value, selections });
  }

  return <div className="hair-protocol">
    {scales.map(scale => {
      const group = hairScales[scale];

      return <fieldset className="hair-selection" key={scale}>
        <legend>{scale}</legend>
        <div className="hair-grid">{group.stages.map(stage => {
          return <label className="hair-card" key={stage}>
            <input type="radio" name={'hair-classification-' + scale} value={stage}
              checked={value.selections[scale] === stage} onChange={() => choose(scale, stage)} />
            <HairIllustration scale={scale} stage={stage} />
            <span>{stage}</span>
          </label>;
        })}</div>
        {value.selections[scale] && <button className="hair-clear" type="button"
          onClick={() => choose(scale, '')}>Limpar seleção de {scale}</button>}
      </fieldset>;
    })}
    <label>Observações<textarea rows={3} maxLength={2500} value={value.notes}
      onChange={event => change({ ...value, notes: event.target.value })} /></label>
  </div>;
}

function HairIllustration({ scale, stage }: { scale: Scale; stage: string }) {
  const { asset, columns, rows, stages } = hairScales[scale];
  const index = stages.indexOf(stage);
  const style: CSSProperties = {
    width: columns * 100 + '%',
    height: rows * 100 + '%',
    left: -(index % columns) * 100 + '%',
    top: -Math.floor(index / columns) * 100 + '%',
  };
  return <span className="hair-illustration" aria-hidden="true"><img src={asset} alt="" style={style} /></span>;
}

export function hairRecordSelections(content: string): { scale: Scale; stage: string }[] {
  const lines = content.split(/\r?\n/);
  const start = lines.indexOf('Capilar');
  if (start < 0) return [];

  const scales = Object.keys(hairScales) as Scale[];
  const selections = new Map<Scale, string>();
  let legacyScale: Scale | undefined;

  for (const line of lines.slice(start + 1)) {
    const separator = line.indexOf(': ');
    if (separator < 0) break;
    const key = line.slice(0, separator);
    const stage = line.slice(separator + 2).trim();
    const scale = scales.find(item => item === key);

    if (scale && hairScales[scale].stages.includes(stage)) {
      selections.set(scale, stage);
    } else if (key === 'Escala') {
      legacyScale = scales.find(item => item === stage);
    } else if (key === 'Classificação' && legacyScale && hairScales[legacyScale].stages.includes(stage)) {
      selections.set(legacyScale, stage);
    } else {
      break;
    }
  }

  return scales.flatMap(scale => {
    const stage = selections.get(scale);
    return stage ? [{ scale, stage }] : [];
  });
}

export function HairRecordImages({ content }: { content: string }) {
  const selections = hairRecordSelections(content);
  if (!selections.length) return null;

  return <div className="hair-record-images" role="group" aria-label="Ilustrações da avaliação capilar">
    {selections.map(({ scale, stage }) => <figure key={scale}>
      <HairIllustration scale={scale} stage={stage} />
      <figcaption><strong>{scale}</strong><small>{stage}</small></figcaption>
    </figure>)}
  </div>;
}
