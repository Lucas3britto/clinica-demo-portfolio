ALTER TABLE patient_charges
    ADD COLUMN package_charge boolean NOT NULL DEFAULT false,
    DROP CONSTRAINT patient_charges_amount_check,
    ADD CONSTRAINT patient_charges_amount_check
        CHECK (amount > 0 OR (amount = 0 AND package_charge AND paid_at IS NOT NULL));

ALTER TABLE patient_procedure_packages
    ADD COLUMN charge_id bigint UNIQUE REFERENCES patient_charges(id),
    ADD COLUMN unit_price numeric(12,2),
    ADD COLUMN gross_amount numeric(15,2),
    ADD COLUMN discount_type varchar(7),
    ADD COLUMN discount_value numeric(15,2),
    ADD COLUMN discount_amount numeric(15,2),
    ADD COLUMN net_amount numeric(12,2),
    ADD CONSTRAINT patient_package_billing_snapshot CHECK (
        (charge_id IS NULL AND unit_price IS NULL AND gross_amount IS NULL AND discount_type IS NULL
         AND discount_value IS NULL AND discount_amount IS NULL AND net_amount IS NULL)
        OR
        (charge_id IS NOT NULL AND unit_price IS NOT NULL AND gross_amount IS NOT NULL
         AND discount_type IS NOT NULL AND discount_value IS NOT NULL
         AND discount_amount IS NOT NULL AND net_amount IS NOT NULL
         AND unit_price >= 0 AND gross_amount = unit_price * total_sessions
         AND discount_type IN ('AMOUNT', 'PERCENT') AND discount_value >= 0
         AND discount_amount BETWEEN 0 AND gross_amount
         AND net_amount = gross_amount - discount_amount)
    );
