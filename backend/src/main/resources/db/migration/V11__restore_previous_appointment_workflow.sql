-- Preserve visit rows and clinical entries while restoring the previous agenda workflow.
UPDATE appointments SET status = 'ARRIVED' WHERE status = 'IN_PROGRESS';
ALTER TABLE appointments DROP CONSTRAINT appointments_status_check;
ALTER TABLE appointments ADD CONSTRAINT appointments_status_check
    CHECK (status IN ('SCHEDULED','CONFIRMED','ARRIVED','COMPLETED','CANCELED'));
