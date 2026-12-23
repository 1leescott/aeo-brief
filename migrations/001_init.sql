create table if not exists workspaces (
  id text primary key,
  created_at timestamptz not null default now()
);

create table if not exists snapshots (
  id text primary key,
  workspace_id text not null,
  domain text not null,
  url text not null,
  business_name text,
  niche text,
  location text,
  audited_at timestamptz not null default now(),
  is_example boolean not null default false,
  audit jsonb not null
);

create index if not exists snapshots_workspace_domain_audited
  on snapshots (workspace_id, domain, audited_at desc);

create table if not exists buyer_questions (
  id text primary key,
  workspace_id text not null,
  domain text not null,
  position int not null,
  question text not null,
  readiness text not null default 'Not Checked',
  notes text not null default '',
  unique (workspace_id, domain, position)
);
