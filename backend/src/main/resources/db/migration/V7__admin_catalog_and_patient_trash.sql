ALTER TABLE staff_users ADD COLUMN is_admin boolean NOT NULL DEFAULT false;
UPDATE staff_users SET is_admin = true WHERE username = 'admin';

ALTER TABLE patients
    ADD COLUMN archived_at timestamptz,
    ADD COLUMN archived_reason varchar(500),
    ADD COLUMN archived_by varchar(120),
    ADD CONSTRAINT patient_archive_metadata
        CHECK (
            (archived_at IS NULL AND archived_reason IS NULL AND archived_by IS NULL)
            OR (archived_at IS NOT NULL AND archived_reason IS NOT NULL AND archived_by IS NOT NULL)
        );

ALTER TABLE rooms ADD COLUMN archived_at timestamptz;
ALTER TABLE professionals ADD COLUMN archived_at timestamptz;
ALTER TABLE procedures ADD COLUMN archived_at timestamptz;

ALTER TABLE rooms DROP CONSTRAINT rooms_name_key;
ALTER TABLE professionals DROP CONSTRAINT professionals_name_key;
ALTER TABLE procedures DROP CONSTRAINT procedures_name_key;
CREATE UNIQUE INDEX rooms_active_name ON rooms(name) WHERE archived_at IS NULL;
CREATE UNIQUE INDEX professionals_active_name ON professionals(name) WHERE archived_at IS NULL;
CREATE UNIQUE INDEX procedures_active_name ON procedures(name) WHERE archived_at IS NULL;
