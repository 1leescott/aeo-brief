alter table snapshots add column if not exists business_type text;

create table if not exists domain_settings (
  workspace_id text not null,
  domain text not null,
  business_type text not null default 'general',
  updated_at timestamptz not null default now(),
  primary key (workspace_id, domain)
);
