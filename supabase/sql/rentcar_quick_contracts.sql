-- 롯데·SK 빠른 계약 저장 테이블
-- 2026-12-14 화성렌트카 개편 — 종이 계약서 대신 차량·고객·날짜·시간·서명만 저장합니다.
-- 화성렌트카 앱은 로그인(초대 코드) 없이 쓰는 구조라, 기존 rentcar_* 테이블과 같은 방식으로
-- anon 키에 읽기/쓰기를 열어 둡니다. (주소를 아는 사람은 접근 가능 — 외부 공개 전 Auth 도입 검토)

create table if not exists public.rentcar_quick_contracts (
  id          uuid primary key default gen_random_uuid(),
  branch      text not null check (branch in ('롯데', 'SK')),
  plate       text default '',
  model       text default '',
  fuel        text default '',
  customer    text not null default '',
  phone       text default '',
  out_date    date,
  out_time    text default '',
  in_date     date,
  in_time     text default '',
  signature   text default '',   -- 서명 PNG data URL
  memo        text default '',
  created_by  text default '',
  created_at  timestamptz not null default now()
);

create index if not exists rentcar_quick_contracts_branch_idx
  on public.rentcar_quick_contracts (branch, created_at desc);

alter table public.rentcar_quick_contracts enable row level security;

drop policy if exists rentcar_quick_contracts_read on public.rentcar_quick_contracts;
drop policy if exists rentcar_quick_contracts_insert on public.rentcar_quick_contracts;
drop policy if exists rentcar_quick_contracts_update on public.rentcar_quick_contracts;
drop policy if exists rentcar_quick_contracts_delete on public.rentcar_quick_contracts;

create policy rentcar_quick_contracts_read on public.rentcar_quick_contracts
  for select to anon, authenticated using (true);
create policy rentcar_quick_contracts_insert on public.rentcar_quick_contracts
  for insert to anon, authenticated with check (true);
create policy rentcar_quick_contracts_update on public.rentcar_quick_contracts
  for update to anon, authenticated using (true) with check (true);
create policy rentcar_quick_contracts_delete on public.rentcar_quick_contracts
  for delete to anon, authenticated using (true);
