import { useEffect, useState } from 'react';
import { clinicFetch } from './auth';

type EligiblePackage = { id: number; procedure_id: number; available_sessions: number };
type Procedure = { id: number; name: string; duration_minutes?: number };

export function AppointmentProcedureSelect({ patient, procedures }: { patient: string; procedures: Procedure[] }) {
  const [options, setOptions] = useState<EligiblePackage[]>();
  const [failed, setFailed] = useState(false);
  const [request, retry] = useState(0);
  const [procedure, setProcedure] = useState('');
  const [selection, setSelection] = useState('');

  useEffect(() => {
    if (!patient) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ patientId: patient });
    clinicFetch('/appointment-packages?' + query, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error('Consulta de pacotes indisponível.');
      const data: EligiblePackage[] = await response.json();
      if (!controller.signal.aborted) setOptions(data);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [patient, request]);

  const eligible = procedures.filter(item => options?.some(pack => pack.procedure_id === item.id));
  const forProcedure = (id: string) => options?.filter(pack => String(pack.procedure_id) === id) ?? [];
  const packages = forProcedure(procedure);

  return <>
    <div>
      <label>Procedimento<select name="procedure" required value={procedure} disabled={!patient}
        onChange={event => {
          const selectedProcedure = event.target.value;
          const choices = forProcedure(selectedProcedure);
          setProcedure(selectedProcedure);
          setSelection(choices.length === 1 ? String(choices[0].id) : '');
        }} aria-invalid={failed || undefined}>
        <option value="">{!patient ? 'Selecione o paciente' : failed ? 'Consulta indisponível' : !options
          ? 'Carregando procedimentos…' : eligible.length ? 'Selecione' : 'Nenhum procedimento disponível'}</option>
        {eligible.map(item => <option key={item.id} value={item.id}>
          {item.name}{item.duration_minutes ? ' · ' + item.duration_minutes + ' min' : ''}
        </option>)}
      </select></label>
      {failed && <button type="button" onClick={() => { setFailed(false); retry(count => count + 1); }}>Tentar novamente</button>}
      {patient && options && !eligible.length && <small>Adicione um pacote com sessões disponíveis na ficha do paciente.</small>}
    </div>
    {procedure && <label>Pacote de sessões
      <select name="packageId" required value={selection} onChange={event => setSelection(event.target.value)}>
        <option value="" disabled>Selecione o pacote</option>
        {packages.map(item => <option key={item.id} value={item.id}>
          Pacote #{item.id} · {item.available_sessions} {item.available_sessions === 1 ? 'sessão disponível' : 'sessões disponíveis'}
        </option>)}
      </select>
      <small>A sessão será descontada ao concluir o atendimento na agenda.</small>
    </label>}
  </>;
}
