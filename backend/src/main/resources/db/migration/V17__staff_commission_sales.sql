CREATE TABLE staff_commission_sales (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username varchar(120) NOT NULL REFERENCES staff_users(username) ON UPDATE CASCADE,
    sale_date date NOT NULL,
    description varchar(160) NOT NULL,
    amount numeric(12,2) NOT NULL CHECK (amount > 0),
    rate numeric(5,2) NOT NULL CHECK (rate BETWEEN 0 AND 100),
    commission numeric(12,2) NOT NULL CHECK (commission = round(amount * rate / 100, 2)),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX staff_commission_sales_date ON staff_commission_sales(sale_date DESC, id DESC);
CREATE INDEX staff_commission_sales_username ON staff_commission_sales(username);
