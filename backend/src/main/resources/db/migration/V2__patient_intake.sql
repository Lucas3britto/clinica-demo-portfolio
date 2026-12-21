ALTER TABLE patients
    ADD COLUMN cpf varchar(11) UNIQUE,
    ADD COLUMN email varchar(254),
    ADD COLUMN birth_date date,
    ADD COLUMN marital_status varchar(32),
    ADD COLUMN occupation varchar(120),
    ADD COLUMN referral_source varchar(32),
    ADD COLUMN address_line varchar(200),
    ADD COLUMN address_city varchar(100),
    ADD COLUMN address_state varchar(2),
    ADD COLUMN address_postcode varchar(8);

CREATE TABLE intake_links (
    token_hash char(64) PRIMARY KEY,
    expires_at timestamptz NOT NULL,
    consumed_at timestamptz,
    patient_id bigint REFERENCES patients(id)
);

CREATE TABLE patient_intakes (
    patient_id bigint PRIMARY KEY REFERENCES patients(id),
    answers jsonb NOT NULL,
    submitted_at timestamptz NOT NULL DEFAULT now(),
    acknowledgement_version varchar(32) NOT NULL
);
