CREATE TABLE procedure_pricing (
    procedure_id bigint PRIMARY KEY REFERENCES procedures(id),
    costs jsonb NOT NULL,
    fees numeric(5,2) NOT NULL CHECK (fees >= 0),
    margin numeric(5,2) NOT NULL CHECK (margin >= 0),
    CHECK (fees + margin < 100)
);
