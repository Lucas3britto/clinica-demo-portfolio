ALTER TABLE patient_intakes
    ADD COLUMN signature jsonb,
    ADD CONSTRAINT privacy_acknowledgement_requires_signature
        CHECK (acknowledgement_version <> 'intake-v2' OR signature IS NOT NULL);
