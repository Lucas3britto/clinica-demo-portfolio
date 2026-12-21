ALTER TABLE patient_clinical_entries
    ADD COLUMN photo_document_id bigint REFERENCES patient_documents(id);
