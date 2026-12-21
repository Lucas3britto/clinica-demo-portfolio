CREATE TABLE agenda_blocks (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title varchar(150) NOT NULL CHECK (length(trim(title)) > 0),
    block_date date,
    weekday smallint CHECK (weekday BETWEEN 1 AND 7),
    all_day boolean NOT NULL,
    starts_at time,
    ends_at time,
    CHECK (num_nonnulls(block_date, weekday) = 1),
    CHECK (
        (all_day AND starts_at IS NULL AND ends_at IS NULL)
        OR (NOT all_day AND starts_at IS NOT NULL AND ends_at IS NOT NULL AND ends_at > starts_at)
    )
);

-- This installation has one clinic. Both writers share the transaction lock.
CREATE FUNCTION lock_agenda_block_changes() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_advisory_xact_lock(372341, 19);
    RETURN NULL;
END;
$$;

CREATE TRIGGER agenda_blocks_write_lock
BEFORE INSERT OR UPDATE OR DELETE ON agenda_blocks
FOR EACH STATEMENT EXECUTE FUNCTION lock_agenda_block_changes();

CREATE FUNCTION reject_appointment_during_agenda_block() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF NEW.starts_at IS NOT DISTINCT FROM OLD.starts_at
           AND NEW.ends_at IS NOT DISTINCT FROM OLD.ends_at THEN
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
        WHERE NEW.starts_at < CASE WHEN block.all_day THEN days.day_start + interval '1 day'
                                   ELSE days.day_start::date + block.ends_at END
          AND NEW.ends_at > days.day_start::date + COALESCE(block.starts_at, time '00:00')
    ) THEN
        RAISE EXCEPTION 'Horário bloqueado na agenda.'
            USING ERRCODE = '23P01', CONSTRAINT = 'agenda_block_conflict';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER appointments_reject_agenda_block
BEFORE INSERT OR UPDATE OF starts_at, ends_at ON appointments
FOR EACH ROW EXECUTE FUNCTION reject_appointment_during_agenda_block();
