ALTER TABLE appointments DROP CONSTRAINT appointments_status_check;
ALTER TABLE appointments ADD CONSTRAINT appointments_status_check
    CHECK (status IN ('SCHEDULED', 'CONFIRMED', 'ARRIVED', 'COMPLETED', 'CANCELED'));

CREATE TABLE patient_quotes (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    patient_id bigint NOT NULL REFERENCES patients,
    title varchar(160) NOT NULL,
    description varchar(4000) NOT NULL,
    amount numeric(12,2) NOT NULL CHECK (amount > 0),
    status varchar(12) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ACCEPTED', 'DECLINED')),
    created_at timestamptz NOT NULL DEFAULT now(),
    resolved_at timestamptz
);

CREATE TABLE patient_charges (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    patient_id bigint NOT NULL REFERENCES patients,
    procedure_id bigint REFERENCES procedures,
    quote_id bigint UNIQUE REFERENCES patient_quotes,
    title varchar(160) NOT NULL,
    amount numeric(12,2) NOT NULL CHECK (amount > 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    paid_at timestamptz
);

CREATE TABLE patient_treatment_plans (
    patient_id bigint PRIMARY KEY REFERENCES patients,
    content varchar(10000) NOT NULL,
    updated_by varchar(120) NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE patient_documents (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    patient_id bigint NOT NULL REFERENCES patients,
    title varchar(160) NOT NULL,
    filename varchar(200) NOT NULL,
    content_type varchar(32) NOT NULL,
    contents bytea NOT NULL CHECK (octet_length(contents) BETWEEN 1 AND 10485760),
    uploaded_by varchar(120) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX appointments_patient_date ON appointments(patient_id, starts_at DESC);
CREATE INDEX patient_quotes_recent ON patient_quotes(patient_id, id DESC);
CREATE INDEX patient_charges_recent ON patient_charges(patient_id, id DESC);
CREATE INDEX patient_documents_recent ON patient_documents(patient_id, id DESC);
