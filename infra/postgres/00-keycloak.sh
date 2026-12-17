#!/bin/sh
# Runs once, when the database volume is first created.
set -e
psql -v ON_ERROR_STOP=1 -v pw="$KEYCLOAK_DB_PASSWORD" -U "$POSTGRES_USER" -d "$POSTGRES_DB" <<'SQL'
CREATE ROLE keycloak LOGIN PASSWORD :'pw';
CREATE DATABASE keycloak OWNER keycloak;
SQL
