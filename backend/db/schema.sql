-- =====================================================================
--  Value Tracking Backend — PostgreSQL schema (v1)
--  Two worlds:
--    A) Knowledge catalog  (static, your IP: roles, tasks, weights)
--    B) Tenant data        (dynamic, per organization)
--    C) Events -> Value    (the core pipeline)
--  Every tenant table carries org_id so Row Level Security can be added
--  later without schema changes.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;   -- gen_random_uuid()

-- ---------- enums ----------------------------------------------------
CREATE TYPE role_category   AS ENUM ('PROFIT', 'NON_PROFIT');
CREATE TYPE task_layer      AS ENUM ('OPERATIVE', 'STRATEGIC', 'ADMIN');
CREATE TYPE event_source    AS ENUM ('EMAIL', 'CALENDAR', 'ERP_LOG', 'TASK_TOOL', 'MANUAL');
CREATE TYPE event_direction AS ENUM ('INBOUND', 'OUTBOUND', 'INTERNAL');
CREATE TYPE processing_state AS ENUM ('PENDING', 'PROCESSING', 'DONE', 'SKIPPED', 'FAILED');
CREATE TYPE value_status    AS ENUM ('PENDING_APPROVAL', 'APPROVED', 'DISPUTED', 'REJECTED');
CREATE TYPE loop_state      AS ENUM ('WAITING_FOR_US', 'WAITING_FOR_CLIENT', 'DELIVERED', 'CANCELLED');

-- =====================================================================
-- A) KNOWLEDGE CATALOG (global, not tenant-scoped)
-- =====================================================================
CREATE TABLE roles (
    id                          SERIAL PRIMARY KEY,
    code                        TEXT UNIQUE NOT NULL,          -- stable key, e.g. 'OPS_BOOKKEEPER'
    name                        TEXT NOT NULL,                 -- 'Operativni knjigovođa'
    category                    role_category NOT NULL,
    onet_soc_code               TEXT,                          -- e.g. '43-3031.00'
    base_hourly_cost_benchmark  NUMERIC(10,2)
);

CREATE TABLE task_definitions (
    id                  SERIAL PRIMARY KEY,
    code                TEXT UNIQUE NOT NULL,                  -- 'VAT_RETURN_SUBMIT' — what the LLM returns
    role_id             INT  NOT NULL REFERENCES roles(id),
    onet_task_id        TEXT,                                  -- O*NET Task ID (provenance only)
    title               TEXT NOT NULL,                         -- 'Predaja PDV obrasca'
    description         TEXT NOT NULL,                         -- what the classifier reads
    signals             JSONB NOT NULL DEFAULT '[]',           -- hints: ["PDV", ".xml", "ePorezna"]
    complexity_weight   NUMERIC(3,2) NOT NULL CHECK (complexity_weight BETWEEN 1.0 AND 5.0),
    standard_minutes    NUMERIC(6,1) NOT NULL CHECK (standard_minutes > 0), -- 1 unit at weight -> minutes
    volume_unit         TEXT NOT NULL DEFAULT 'item',          -- 'document', 'invoice', 'employee'...
    layer               task_layer NOT NULL,
    is_active           BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE INDEX ON task_definitions (role_id) WHERE is_active;

CREATE TABLE kpi_definitions (
    id                   SERIAL PRIMARY KEY,
    role_id              INT NOT NULL REFERENCES roles(id),
    name                 TEXT NOT NULL,
    calculation_formula  JSONB NOT NULL      -- e.g. {"type":"ratio","num":"approved","den":"total"}
);

-- =====================================================================
-- B) TENANT DATA
-- =====================================================================
CREATE TABLE organizations (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name        TEXT NOT NULL,
    industry    TEXT,
    own_domains JSONB NOT NULL DEFAULT '[]',   -- ["firma.hr"] -> anything else is external
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE users (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id                UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    email                 TEXT NOT NULL,
    full_name             TEXT,
    hourly_internal_cost  NUMERIC(10,2) NOT NULL,
    UNIQUE (org_id, email)
);

CREATE TABLE user_roles (
    user_id                UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id                INT  NOT NULL REFERENCES roles(id),
    allocation_percentage  NUMERIC(5,2) NOT NULL CHECK (allocation_percentage > 0 AND allocation_percentage <= 100),
    PRIMARY KEY (user_id, role_id)
);

CREATE TABLE clients (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id                  UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name                    TEXT NOT NULL,
    domain_keywords         JSONB NOT NULL DEFAULT '[]',  -- ["klijent.hr", "12345678901"]
    monthly_retainer_value  NUMERIC(12,2) NOT NULL DEFAULT 0,
    expected_scope_points   NUMERIC(10,2) NOT NULL DEFAULT 0,
    is_active               BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE INDEX ON clients USING GIN (domain_keywords);

-- =====================================================================
-- C) EVENTS -> VALUE
-- =====================================================================
CREATE TABLE raw_events (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id           UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id          UUID REFERENCES users(id),
    source           event_source NOT NULL,
    external_id      TEXT,                       -- Graph message id / Jira key -> idempotency
    thread_key       TEXT,                       -- conversation / ticket id -> open loops
    direction        event_direction,
    occurred_at      TIMESTAMPTZ NOT NULL,
    metadata         JSONB NOT NULL,             -- ANONYMIZED: subject, domains, attachment names, counts
    state            processing_state NOT NULL DEFAULT 'PENDING',
    attempts         INT NOT NULL DEFAULT 0,
    last_error       TEXT,
    received_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (org_id, source, external_id)
);
-- the worker's queue: "give me PENDING rows, oldest first"
CREATE INDEX raw_events_queue ON raw_events (occurred_at) WHERE state = 'PENDING';

CREATE TABLE value_entries (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id               UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    raw_event_id         UUID NOT NULL REFERENCES raw_events(id) ON DELETE CASCADE,
    user_id              UUID REFERENCES users(id),
    client_id            UUID REFERENCES clients(id),           -- NULL = internal / NON_PROFIT work
    task_definition_id   INT  NOT NULL REFERENCES task_definitions(id),
    volume               NUMERIC(10,2) NOT NULL DEFAULT 1,
    weight_snapshot      NUMERIC(3,2)  NOT NULL,                -- weight at scoring time (catalog may change)
    calculated_points    NUMERIC(10,2) NOT NULL,                -- weight_snapshot * volume
    estimated_minutes    NUMERIC(10,1) NOT NULL,                -- standard_minutes * volume
    confidence           NUMERIC(3,2)  NOT NULL,                -- 0..1 from classifier
    classifier_version   TEXT NOT NULL,                         -- prompt+model version, for audit/re-runs
    rationale            TEXT,
    status               value_status NOT NULL DEFAULT 'PENDING_APPROVAL',
    occurred_at          TIMESTAMPTZ NOT NULL,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (raw_event_id, task_definition_id)
);
CREATE INDEX ON value_entries (org_id, client_id, occurred_at);
CREATE INDEX ON value_entries (org_id, user_id, occurred_at);

-- Module 3: expectation vs delivery ("open loops")
CREATE TABLE work_loops (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id             UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    thread_key         TEXT NOT NULL,
    client_id          UUID REFERENCES clients(id),
    owner_user_id      UUID REFERENCES users(id),
    state              loop_state NOT NULL,
    opened_at          TIMESTAMPTZ NOT NULL,
    state_since        TIMESTAMPTZ NOT NULL,
    our_minutes        NUMERIC(12,1) NOT NULL DEFAULT 0,   -- time spent in WAITING_FOR_US
    client_minutes     NUMERIC(12,1) NOT NULL DEFAULT 0,   -- time spent in WAITING_FOR_CLIENT
    closed_at          TIMESTAMPTZ,
    UNIQUE (org_id, thread_key)
);
CREATE INDEX ON work_loops (org_id, state);
