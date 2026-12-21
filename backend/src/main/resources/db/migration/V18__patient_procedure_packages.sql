ALTER TABLE procedures
    ADD COLUMN description varchar(1000) NOT NULL DEFAULT '',
    ADD COLUMN price numeric(12,2) CHECK (price >= 0),
    ADD COLUMN session_count integer NOT NULL DEFAULT 1 CHECK (session_count BETWEEN 1 AND 999);

CREATE TABLE patient_procedure_packages (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    patient_id bigint NOT NULL REFERENCES patients(id),
    procedure_id bigint NOT NULL REFERENCES procedures(id),
    total_sessions integer NOT NULL CHECK (total_sessions BETWEEN 1 AND 999),
    remaining_sessions integer NOT NULL CHECK (remaining_sessions BETWEEN 0 AND total_sessions),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (id, patient_id, procedure_id)
);

CREATE INDEX patient_procedure_packages_patient_procedure
    ON patient_procedure_packages(patient_id, procedure_id, id);

ALTER TABLE appointments
    ADD COLUMN package_id bigint,
    ADD CONSTRAINT appointments_patient_procedure_package
        FOREIGN KEY (package_id, patient_id, procedure_id)
        REFERENCES patient_procedure_packages(id, patient_id, procedure_id);

CREATE INDEX appointments_package_pending ON appointments(package_id)
    WHERE package_id IS NOT NULL AND status IN ('SCHEDULED', 'CONFIRMED', 'ARRIVED');
