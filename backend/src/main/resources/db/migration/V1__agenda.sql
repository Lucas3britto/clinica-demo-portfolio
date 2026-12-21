CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE patients (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name varchar(160) NOT NULL,
    phone varchar(32) NOT NULL
);

CREATE TABLE professionals (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name varchar(160) NOT NULL UNIQUE
);

CREATE TABLE rooms (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name varchar(160) NOT NULL UNIQUE
);

CREATE TABLE procedures (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name varchar(160) NOT NULL UNIQUE,
    duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 5 AND 720)
);

CREATE TABLE appointments (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    patient_id bigint NOT NULL REFERENCES patients,
    professional_id bigint NOT NULL REFERENCES professionals,
    room_id bigint NOT NULL REFERENCES rooms,
    procedure_id bigint NOT NULL REFERENCES procedures,
    starts_at timestamp NOT NULL,
    ends_at timestamp NOT NULL,
    status varchar(20) NOT NULL DEFAULT 'SCHEDULED'
        CHECK (status IN ('SCHEDULED', 'CONFIRMED', 'ARRIVED', 'CANCELED')),
    notes varchar(1000) NOT NULL DEFAULT '',
    CHECK (ends_at > starts_at),
    EXCLUDE USING gist (professional_id WITH =, tsrange(starts_at, ends_at) WITH &&)
        WHERE (status <> 'CANCELED'),
    EXCLUDE USING gist (room_id WITH =, tsrange(starts_at, ends_at) WITH &&)
        WHERE (status <> 'CANCELED'),
    EXCLUDE USING gist (patient_id WITH =, tsrange(starts_at, ends_at) WITH &&)
        WHERE (status <> 'CANCELED')
);

CREATE INDEX appointments_starts_at_idx ON appointments (starts_at);
