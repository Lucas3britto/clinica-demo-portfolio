ALTER TABLE agenda_blocks
    ADD COLUMN room_ids bigint[] NOT NULL DEFAULT ARRAY[]::bigint[],
    ADD CONSTRAINT agenda_blocks_all_day_global CHECK (NOT all_day OR cardinality(room_ids) = 0);

CREATE OR REPLACE FUNCTION reject_appointment_during_agenda_block() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF NEW.starts_at IS NOT DISTINCT FROM OLD.starts_at
           AND NEW.ends_at IS NOT DISTINCT FROM OLD.ends_at
           AND NEW.room_id IS NOT DISTINCT FROM OLD.room_id THEN
            RETURN NEW;
        END IF;
    END IF;

    IF NEW.status = 'CANCELED' THEN
        RETURN NEW;
    END IF;

    PERFORM pg_advisory_xact_lock(372341, 19);

    IF EXISTS (
        SELECT 1
        FROM generate_series(NEW.starts_at::date::timestamp,
                             NEW.ends_at::date::timestamp, interval '1 day') AS days(day_start)
        JOIN agenda_blocks AS block
          ON block.block_date = days.day_start::date
             OR block.weekday = EXTRACT(ISODOW FROM days.day_start)
        WHERE (cardinality(block.room_ids) = 0 OR NEW.room_id = ANY(block.room_ids))
          AND NEW.starts_at < CASE WHEN block.all_day THEN days.day_start + interval '1 day'
                                   ELSE days.day_start::date + block.ends_at END
          AND NEW.ends_at > days.day_start::date + COALESCE(block.starts_at, time '00:00')
    ) THEN
        RAISE EXCEPTION 'Horário bloqueado na agenda.'
            USING ERRCODE = '23P01', CONSTRAINT = 'agenda_block_conflict';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER appointments_reject_agenda_block ON appointments;

CREATE TRIGGER appointments_reject_agenda_block
BEFORE INSERT OR UPDATE OF starts_at, ends_at, room_id ON appointments
FOR EACH ROW EXECUTE FUNCTION reject_appointment_during_agenda_block();
