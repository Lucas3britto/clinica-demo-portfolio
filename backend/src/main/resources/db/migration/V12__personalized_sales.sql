CREATE TABLE personalized_sales (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    charge_id bigint NOT NULL UNIQUE REFERENCES patient_charges,
    seller_id bigint NOT NULL REFERENCES professionals,
    category varchar(80) NOT NULL,
    sale_date date NOT NULL,
    items jsonb NOT NULL,
    discount numeric(12,2) NOT NULL CHECK (discount >= 0)
);
