ALTER TABLE patient_intakes
    ADD COLUMN image_authorized boolean,
    ADD COLUMN image_terms_version varchar(32),
    ADD CONSTRAINT image_decision_requires_terms
        CHECK ((image_authorized IS NULL) = (image_terms_version IS NULL));
