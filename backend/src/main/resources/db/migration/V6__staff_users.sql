CREATE TABLE staff_users (
    username varchar(120) PRIMARY KEY,
    password_hash varchar(100) NOT NULL,
    enabled boolean NOT NULL DEFAULT true
);
