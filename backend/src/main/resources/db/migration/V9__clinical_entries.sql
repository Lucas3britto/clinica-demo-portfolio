ALTER TABLE patient_documents ADD CONSTRAINT patient_documents_id_patient_unique UNIQUE (id, patient_id);
ALTER TABLE appointments ADD CONSTRAINT appointments_id_patient_unique UNIQUE (id, patient_id);

CREATE TABLE patient_clinical_entries (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    patient_id bigint NOT NULL REFERENCES patients,
    professional_id bigint NOT NULL REFERENCES professionals,
    appointment_id bigint,
    document_id bigint,
    kind varchar(20) NOT NULL CHECK (kind IN ('EVOLUTION', 'ASSESSMENT', 'PROCEDURE', 'PRESCRIPTION', 'MEDICAL_NOTE')),
    title varchar(160) NOT NULL,
    content varchar(10000) NOT NULL,
    occurred_at timestamp NOT NULL,
    created_by varchar(120) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    pinned_at timestamptz,
    archived_at timestamptz,
    FOREIGN KEY (appointment_id, patient_id) REFERENCES appointments(id, patient_id),
    FOREIGN KEY (document_id, patient_id) REFERENCES patient_documents(id, patient_id)
);

CREATE TABLE patient_clinical_notes (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    entry_id bigint NOT NULL REFERENCES patient_clinical_entries,
    content varchar(2500) NOT NULL,
    created_by varchar(120) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX clinical_entries_patient_date ON patient_clinical_entries(patient_id, occurred_at DESC);
CREATE INDEX clinical_notes_entry ON patient_clinical_notes(entry_id, id);
