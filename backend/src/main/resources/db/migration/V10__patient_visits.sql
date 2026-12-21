ALTER TABLE appointments DROP CONSTRAINT appointments_status_check;
ALTER TABLE appointments ADD CONSTRAINT appointments_status_check
    CHECK (status IN ('SCHEDULED','CONFIRMED','ARRIVED','IN_PROGRESS','COMPLETED','CANCELED'));
CREATE TABLE patient_visits (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    patient_id bigint NOT NULL REFERENCES patients,
    professional_id bigint NOT NULL REFERENCES professionals,
    appointment_id bigint UNIQUE,
    template varchar(20) NOT NULL CHECK (template IN ('ANAMNESIS','HAIR','BODY','EPILATION','FACIAL','INJECTABLES','PLAN')),
    content varchar(8000) NOT NULL DEFAULT '',
    materials varchar(1800) NOT NULL DEFAULT '',
    started_at timestamp NOT NULL DEFAULT (now() AT TIME ZONE 'America/Sao_Paulo'),
    finished_at timestamptz,
    entry_id bigint REFERENCES patient_clinical_entries,
    FOREIGN KEY (appointment_id, patient_id) REFERENCES appointments(id, patient_id)
);
CREATE UNIQUE INDEX patient_visits_open ON patient_visits(patient_id) WHERE finished_at IS NULL;
