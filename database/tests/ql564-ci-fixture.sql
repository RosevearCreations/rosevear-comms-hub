-- Isolated CI database only. No production credentials or rows.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
INSERT INTO auth.users VALUES ('12345678-1234-4123-8123-123456789abc');
GRANT USAGE ON SCHEMA public TO anon,authenticated,service_role;
