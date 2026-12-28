create schema if not exists boutique;
revoke all on schema boutique from public;

create table boutique.store (
 id integer primary key check (id=1),
 version integer not null default 1,
 content jsonb not null
);
create table boutique.limits(bucket text primary key, attempts integer not null, expires timestamptz not null);
alter table boutique.store enable row level security;
alter table boutique.limits enable row level security;
