ALTER TABLE patient_charges
    ADD COLUMN payment_method varchar(20),
    ADD CONSTRAINT patient_charges_payment_method_check CHECK (
        payment_method IS NULL OR (
            paid_at IS NOT NULL AND payment_method IN ('PIX', 'CASH', 'DEBIT_CARD', 'CREDIT_CARD', 'PAYMENT_LINK')
        )
    );
