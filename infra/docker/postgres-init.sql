-- Runs once, when the postgres volume is first created.
-- One database per service (see docs/ARCHITECTURE.md).
CREATE DATABASE lifesure_users;
CREATE DATABASE lifesure_policies;
CREATE DATABASE lifesure_payments;
CREATE DATABASE lifesure_claims;
