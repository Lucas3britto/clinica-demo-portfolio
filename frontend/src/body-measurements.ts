export const bodyFolds = ['Tricipital', 'Subescapular', 'Bicipital', 'Axilar', 'Ilíaca', 'Supraespinhal', 'Abdominal', 'Coxa', 'Panturrilha'];
export const bodyPerimeters = ['Braço', 'Braço contraído', 'Tórax', 'Quadril', 'Coxa mediana', 'Panturrilha', 'Cintura', 'Úmero', 'Fêmur'];
export const striaeRegions = ['Abdome', 'Mamas', 'Membros inferiores', 'Glúteos/quadril'];

export function positive(value?: string) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

export function bodyMassIndex(weight: number | null, height: number | null) {
  if (!weight || !height) return null;
  const imc = Math.round(weight / (height / 100) ** 2 * 100) / 100;
  const [classification, risk] = imc < 18.5 ? ['Abaixo do peso', 'Baixo'] :
    imc < 25 ? ['Eutrofia', 'Médio'] : imc < 30 ? ['Sobrepeso', 'Pouco elevado'] :
    imc < 35 ? ['Obesidade grau I', 'Elevado'] : imc < 40 ? ['Obesidade grau II', 'Muito elevado'] :
    ['Obesidade grau III', 'Muitíssimo elevado'];
  return { imc, classification, risk };
}

export function foldMedian(values: (string | undefined)[]) {
  const measurements = values.map(positive).filter((number): number is number => number !== null);
  return measurements.length === 3 ? measurements.sort((a, b) => a - b)[1] : null;
}

export function petroskiSiri(variant: string, age: number | null, weight: number | null, height: number | null,
                              folds: (number | null)[]) {
  const maxAge = variant === 'Feminina' ? 51 : variant === 'Masculina' ? 61 : 0;
  if (!age || !Number.isInteger(age) || age < 18 || age > maxAge || folds.length !== 4 || folds.some(v => !v)) return null;
  const sum = folds.reduce<number>((total, fold) => total + (fold ?? 0), 0);
  let density: number;
  if (variant === 'Feminina') {
    if (!weight || !height) return null;
    density = 1.02902361 - 0.00067159 * sum + 0.00000242 * sum ** 2 -
      0.00026073 * age - 0.00056009 * weight + 0.00054649 * height;
  } else {
    density = 1.10726863 - 0.00081201 * sum + 0.00000212 * sum ** 2 - 0.00041761 * age;
  }
  const fat = 495 / density - 450;
  return Number.isFinite(fat) && fat > 0 && fat < 100 ? { density, fat } : null;
}
