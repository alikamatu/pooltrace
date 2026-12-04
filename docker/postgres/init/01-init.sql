-- Ensure UTC timezone and UUID extension support for PoolTrace PostgreSQL
ALTER DATABASE pooltrace SET timezone TO 'UTC';
CREATE EXTENSION IF NOT EXISTS pgcrypto;
