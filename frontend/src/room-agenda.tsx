export type AppointmentStatus = 'SCHEDULED' | 'CONFIRMED' | 'ARRIVED' | 'COMPLETED' | 'CANCELED';
export type Appointment = {
  id: number; room_id: number; package_id?: number | null; starts_at: string; ends_at: string; patient: string; professional: string;
  room: string; procedure: string; status: AppointmentStatus; notes: string;
};
export const statuses: Record<AppointmentStatus, string> = {
  SCHEDULED: 'Agendado', CONFIRMED: 'Confirmado', ARRIVED: 'Chegou', COMPLETED: 'Concluído', CANCELED: 'Cancelado',
};
export type AgendaRoom = { id: number; name: string };
export type AgendaBlock = { id: number; title: string; allDay: boolean; roomIds?: number[]; startsAt?: string | null; endsAt?: string | null };

const step = 30;
const minutePixels = 1.4;
const timeLabel = (minute: number) => String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0');

function localMinutes(value: string, date: string) {
  const appointmentDate = value.slice(0, 10);
  if (appointmentDate < date) return 0;
  if (appointmentDate > date) return 1440;
  return Number(value.slice(11, 13)) * 60 + Number(value.slice(14, 16));
}

export function RoomAgenda({ date, rooms, appointments, blocks, onSlot, onAppointment }: {
  date: string;
  rooms: AgendaRoom[];
  appointments: Appointment[];
  blocks: AgendaBlock[];
  onSlot: (room: AgendaRoom, time: string) => void;
  onAppointment: (item: Appointment) => void;
}) {
  if (!rooms.length) return <p className="empty">Cadastre salas em Minha clínica para montar a grade.</p>;
  const visible = appointments.filter(item => item.status !== 'CANCELED');
  const start = Math.min(7 * 60, ...visible.map(item => Math.floor(localMinutes(item.starts_at, date) / step) * step));
  const end = Math.max(20 * 60, ...visible.map(item => Math.ceil(localMinutes(item.ends_at, date) / step) * step));
  const slots = Array.from({ length: (end - start) / step }, (_, index) => start + index * step);
  const range = (item: Appointment) => ({ begin: localMinutes(item.starts_at, date), finish: localMinutes(item.ends_at, date) });

  return <div className="agenda-scroll" tabIndex={0} aria-label="Grade diária por sala">
    <div className="room-grid" style={{ gridTemplateColumns: '64px repeat(' + rooms.length + ', minmax(126px, 1fr))' }}>
      <div className="room-grid-label">Horário</div>
      {rooms.map(room => <div className="room-grid-label" key={room.id}>{room.name}</div>)}
      <div className="time-rail">
        {slots.map(minute => <div className="time-tick" key={minute} style={{ height: step * minutePixels }}>{timeLabel(minute)}</div>)}
      </div>
      {rooms.map(room => {
        const items = visible.filter(item => item.room_id === room.id);
        return <div className="room-lane" key={room.id} aria-label={room.name}>
          {slots.map(minute => {
            const occupied = items.some(item => {
              const { begin, finish } = range(item);
              return begin <= minute && finish > minute;
            });
            const time = timeLabel(minute);
            const blocked = blocks.find(block => (!block.roomIds?.length || block.roomIds.includes(room.id)) && (block.allDay ||
              (block.startsAt && block.endsAt && time >= block.startsAt.slice(0, 5) && time < block.endsAt.slice(0, 5))));
            return <button key={minute} type="button" className={blocked ? 'room-slot slot-blocked' : 'room-slot'} style={{ height: step * minutePixels }}
              disabled={occupied || Boolean(blocked)} onClick={() => onSlot(room, time)} title={blocked?.title}
              aria-label={blocked ? 'Horário bloqueado ' + time + ' em ' + room.name + ' · ' + blocked.title : 'Agendar ' + time + ' em ' + room.name}><span aria-hidden="true">+</span></button>;
          })}
          {items.map(item => {
            const { begin, finish } = range(item);
            const time = timeLabel(begin) + '–' + timeLabel(finish);
            const label = time + ' · ' + item.patient + ' · ' + item.procedure + ' · ' + item.professional + ' · ' + statuses[item.status];
            const height = (finish - begin) * minutePixels;
            return <button type="button" key={item.id} className={'calendar-booking ' + item.status}
              style={{ top: (begin - start) * minutePixels, height }}
              onClick={() => onAppointment(item)} aria-label={label} title={label}>
              <strong>{item.patient}</strong>
              {height >= 30 && <small>{time} · {statuses[item.status]}</small>}
              {height >= 53 && <small>{item.procedure}</small>}
            </button>;
          })}
        </div>;
      })}
    </div>
  </div>;
}
