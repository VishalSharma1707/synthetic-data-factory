-- Registry: what may be learned from or generated
CREATE TABLE source (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name          text NOT NULL UNIQUE,
    description   text NOT NULL DEFAULT '',
    kind          text NOT NULL CHECK (kind IN ('SAMPLE', 'SCHEMA_ONLY')),
    status        text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    created_by    text NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now(),
    decided_by    text,
    decided_at    timestamptz,
    decision_note text,
    -- Shown to the approver, e.g. orphan rows or personal columns left unmarked
    warnings      jsonb NOT NULL DEFAULT '[]',
    CHECK ((status = 'PENDING') = (decided_by IS NULL)),
    CHECK (decided_by <> created_by)
);

CREATE TABLE source_table (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    source_id     uuid NOT NULL REFERENCES source ON DELETE CASCADE,
    name          text NOT NULL,
    row_count     bigint CHECK (row_count >= 0),
    storage_key   text,                       -- where the sample file is kept; null for schema-only
    UNIQUE (source_id, name)
);

CREATE TABLE source_column (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    table_id      uuid NOT NULL REFERENCES source_table ON DELETE CASCADE,
    name          text NOT NULL,
    position      int  NOT NULL,
    data_type     text NOT NULL CHECK (data_type IN ('INTEGER', 'DECIMAL', 'TEXT', 'CATEGORY', 'BOOLEAN', 'DATE', 'TIMESTAMP')),
    nullable      boolean NOT NULL DEFAULT true,
    primary_key   boolean NOT NULL DEFAULT false,
    -- Personal columns are never learned from; a provider such as IN_NAME fills them.
    personal      boolean NOT NULL DEFAULT false,
    provider      text,
    rules         jsonb NOT NULL DEFAULT '{}',
    UNIQUE (table_id, name),
    UNIQUE (table_id, position)
);

CREATE TABLE source_relationship (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    child_column_id   uuid NOT NULL UNIQUE REFERENCES source_column ON DELETE CASCADE,
    parent_column_id  uuid NOT NULL REFERENCES source_column ON DELETE CASCADE,
    CHECK (child_column_id <> parent_column_id)
);

-- Generation: one job produces at most one dataset
CREATE TABLE generation_job (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    source_id     uuid NOT NULL REFERENCES source,
    mode          text NOT NULL CHECK (mode IN ('MODEL', 'RULES')),
    row_counts    jsonb NOT NULL,
    seed          bigint NOT NULL,
    status        text NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED')),
    error         text,
    requested_by  text NOT NULL,
    requested_at  timestamptz NOT NULL DEFAULT now(),
    started_at    timestamptz,
    finished_at   timestamptz
);
CREATE INDEX generation_job_queue ON generation_job (requested_at) WHERE status = 'QUEUED';

-- Catalogue: a dataset is visible to others only once PUBLISHED
CREATE TABLE dataset (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id        uuid NOT NULL UNIQUE REFERENCES generation_job,
    name          text NOT NULL,
    description   text NOT NULL DEFAULT '',   -- what it is for; given when submitted
    status        text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'SUBMITTED', 'PUBLISHED', 'REJECTED')),
    storage_key   text NOT NULL,
    checks        jsonb NOT NULL,             -- proof that keys, links and rules held when it was made
    created_by    text NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now(),
    submitted_at  timestamptz,
    decided_by    text,
    decided_at    timestamptz,
    decision_note text,
    CHECK ((status IN ('PUBLISHED', 'REJECTED')) = (decided_by IS NOT NULL)),
    -- Maker-checker, enforced even if application code is wrong
    CHECK (decided_by <> created_by)
);

CREATE TABLE evaluation_report (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    dataset_id    uuid NOT NULL REFERENCES dataset ON DELETE CASCADE,
    kind          text NOT NULL CHECK (kind IN ('UTILITY', 'PRIVACY')),
    passed        boolean NOT NULL,
    metrics       jsonb NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now(),
    UNIQUE (dataset_id, kind)
);

-- Audit: append-only
CREATE TABLE audit_event (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    occurred_at   timestamptz NOT NULL DEFAULT now(),
    actor         text NOT NULL,
    action        text NOT NULL,
    entity_type   text NOT NULL,
    entity_id     uuid,
    detail        jsonb NOT NULL DEFAULT '{}'
);

CREATE FUNCTION reject_audit_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'audit_event is append-only';
END $$;
CREATE TRIGGER audit_event_append_only BEFORE UPDATE OR DELETE ON audit_event
    FOR EACH ROW EXECUTE FUNCTION reject_audit_change();
