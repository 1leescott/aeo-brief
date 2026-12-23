import { randomUUID } from "node:crypto";
import { sql } from "./db";
import {
  EXAMPLE_DOMAIN,
  EXAMPLE_EARLIER,
  EXAMPLE_LATER,
  EXAMPLE_QUESTIONS,
  EXAMPLE_SEED_VERSION,
  EXAMPLE_WORKSPACE,
} from "./example-data";
import { blankQuestions, parseBusinessType } from "./questions";
import type { AuditResult, BusinessType, BuyerQuestion, SnapshotRow } from "./types";

type SnapshotDb = {
  id: string;
  workspace_id: string;
  domain: string;
  url: string;
  business_name: string | null;
  niche: string | null;
  location: string | null;
  business_type?: string | null;
  audited_at: string | Date;
  is_example: boolean;
  audit: AuditResult | string;
};

function parseAudit(value: AuditResult | string): AuditResult {
  return typeof value === "string" ? (JSON.parse(value) as AuditResult) : value;
}

function asIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapSnapshot(row: SnapshotDb): SnapshotRow {
  return {
    ...row,
    audited_at: asIso(row.audited_at),
    is_example: Boolean(row.is_example),
    business_type: row.business_type ?? null,
    audit: parseAudit(row.audit),
  };
}

export async function ensureWorkspace(id: string): Promise<void> {
  await sql("insert into workspaces (id) values ($1) on conflict (id) do nothing", [id]);
}

export async function ensureExampleData(): Promise<void> {
  await ensureWorkspace(EXAMPLE_WORKSPACE);
  const existing = await sql<{ audit: AuditResult | string }>(
    "select audit from snapshots where workspace_id = $1 and domain = $2 order by audited_at desc limit 1",
    [EXAMPLE_WORKSPACE, EXAMPLE_DOMAIN],
  );
  const current = existing[0] ? parseAudit(existing[0].audit) : null;
  const version = current && "seedVersion" in current ? Number((current as AuditResult & { seedVersion?: number }).seedVersion) : 0;
  if (existing.length > 0 && version === EXAMPLE_SEED_VERSION) return;

  await sql("delete from snapshots where workspace_id = $1 and domain = $2", [EXAMPLE_WORKSPACE, EXAMPLE_DOMAIN]);
  await sql("delete from buyer_questions where workspace_id = $1 and domain = $2", [EXAMPLE_WORKSPACE, EXAMPLE_DOMAIN]);

  for (const [audit, at] of [
    [EXAMPLE_EARLIER, "2026-11-18T16:12:00.000Z"],
    [EXAMPLE_LATER, "2026-12-16T15:40:00.000Z"],
  ] as const) {
    await sql(
      `insert into snapshots (id, workspace_id, domain, url, business_name, niche, location, business_type, audited_at, is_example, audit)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,true,$10::jsonb)`,
      [
        randomUUID(),
        EXAMPLE_WORKSPACE,
        EXAMPLE_DOMAIN,
        audit.input.url,
        audit.input.businessName,
        audit.input.niche,
        audit.input.location,
        "local_service",
        at,
        JSON.stringify({ ...audit, seedVersion: EXAMPLE_SEED_VERSION }),
      ],
    );
  }
  for (const q of EXAMPLE_QUESTIONS) {
    await sql(
      `insert into buyer_questions (id, workspace_id, domain, position, question, readiness, notes)
       values ($1,$2,$3,$4,$5,$6,$7)`,
      [randomUUID(), EXAMPLE_WORKSPACE, EXAMPLE_DOMAIN, q.position, q.question, q.readiness, q.notes],
    );
  }
}

export async function saveSnapshot(workspaceId: string, audit: AuditResult): Promise<SnapshotRow> {
  await ensureWorkspace(workspaceId);
  const id = randomUUID();
  await sql(
    `insert into snapshots (id, workspace_id, domain, url, business_name, niche, location, business_type, audited_at, is_example, audit)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,false,$10::jsonb)`,
    [
      id,
      workspaceId,
      audit.domain,
      audit.input.url,
      audit.input.businessName,
      audit.input.niche,
      audit.input.location,
      audit.input.businessType ?? "general",
      audit.fetchedAt,
      JSON.stringify(audit),
    ],
  );
  const businessType = parseBusinessType(audit.input.businessType);
  await setDomainBusinessType(workspaceId, audit.domain, businessType);
  await ensureQuestions(workspaceId, audit.domain, audit.input.niche, audit.input.location, businessType);
  await retargetUntouchedQuestions(workspaceId, audit.domain, audit.input.niche, audit.input.location, businessType);
  const rows = await sql<SnapshotDb>("select * from snapshots where id = $1", [id]);
  return mapSnapshot(rows[0]);
}

export async function listDomains(workspaceId: string): Promise<
  { domain: string; latestAt: string; count: number; isExample: boolean; businessName: string | null }[]
> {
  await ensureExampleData();
  const rows = await sql<{
    domain: string;
    latest_at: string | Date;
    count: string;
    is_example: boolean;
    business_name: string | null;
  }>(
    `select domain,
            max(audited_at) as latest_at,
            count(*)::text as count,
            bool_or(is_example) as is_example,
            max(business_name) as business_name
       from snapshots
      where workspace_id = $1 or workspace_id = $2
      group by domain
      order by bool_or(is_example) desc, max(audited_at) desc`,
    [workspaceId, EXAMPLE_WORKSPACE],
  );
  return rows.map((r) => ({
    domain: r.domain,
    latestAt: asIso(r.latest_at),
    count: Number(r.count),
    isExample: Boolean(r.is_example),
    businessName: r.business_name,
  }));
}

export async function snapshotsForDomain(workspaceId: string, domain: string): Promise<SnapshotRow[]> {
  await ensureExampleData();
  const example = domain === EXAMPLE_DOMAIN;
  const rows = await sql<SnapshotDb>(
    `select * from snapshots
      where domain = $1 and (workspace_id = $2 or ($3 and workspace_id = $4))
      order by audited_at asc`,
    [domain, workspaceId, example, EXAMPLE_WORKSPACE],
  );
  return rows.map(mapSnapshot);
}

export async function getSnapshot(workspaceId: string, id: string): Promise<SnapshotRow | null> {
  await ensureExampleData();
  const rows = await sql<SnapshotDb>(
    `select * from snapshots where id = $1 and (workspace_id = $2 or workspace_id = $3)`,
    [id, workspaceId, EXAMPLE_WORKSPACE],
  );
  return rows[0] ? mapSnapshot(rows[0]) : null;
}

export async function ensureQuestions(
  workspaceId: string,
  domain: string,
  niche: string | null,
  location: string | null,
  businessType?: string | null,
): Promise<BuyerQuestion[]> {
  const existing = await sql<BuyerQuestion & { position: number }>(
    `select id, position, question, readiness, notes from buyer_questions
      where workspace_id = $1 and domain = $2 order by position`,
    [workspaceId, domain],
  );
  if (existing.length >= 8) {
    return existing.map((q) => ({
      id: q.id,
      position: q.position,
      question: q.question,
      readiness: q.readiness as BuyerQuestion["readiness"],
      notes: q.notes,
    }));
  }
  const blanks = blankQuestions(niche, location, businessType);
  for (const q of blanks) {
    await sql(
      `insert into buyer_questions (id, workspace_id, domain, position, question, readiness, notes)
       values ($1,$2,$3,$4,$5,$6,$7)
       on conflict (workspace_id, domain, position) do nothing`,
      [randomUUID(), workspaceId, domain, q.position, q.question, q.readiness, q.notes],
    );
  }
  return ensureQuestions(workspaceId, domain, niche, location, businessType);
}

export async function getQuestions(workspaceId: string, domain: string): Promise<BuyerQuestion[]> {
  await ensureExampleData();
  if (domain !== EXAMPLE_DOMAIN) {
    const snaps = await snapshotsForDomain(workspaceId, domain);
    const latest = snaps[snaps.length - 1];
    const businessType = await getDomainBusinessType(workspaceId, domain, latest?.business_type ?? latest?.audit.input.businessType);
    await ensureQuestions(workspaceId, domain, latest?.niche ?? null, latest?.location ?? null, businessType);
  }
  const rows = await sql<BuyerQuestion>(
    `select id, position, question, readiness, notes from buyer_questions
      where workspace_id = $1 and domain = $2 order by position`,
    [workspaceId, domain],
  );
  return rows.map((q) => ({
    id: q.id,
    position: Number(q.position),
    question: q.question,
    readiness: q.readiness,
    notes: q.notes,
  }));
}

export async function updateQuestion(
  workspaceId: string,
  domain: string,
  id: string,
  patch: { question?: string; readiness?: string; notes?: string },
): Promise<BuyerQuestion | null> {
  if (domain === EXAMPLE_DOMAIN) {
    // Example worksheet is editable in the visitor workspace copy.
  }
  const allowed = new Set(["High", "Moderate", "Low", "Not Checked"]);
  if (patch.readiness && !allowed.has(patch.readiness)) {
    throw new Error("Invalid readiness value");
  }
  const current = await sql<BuyerQuestion>(
    `select id, position, question, readiness, notes from buyer_questions where id = $1 and workspace_id = $2 and domain = $3`,
    [id, workspaceId, domain],
  );
  if (!current[0] && domain === EXAMPLE_DOMAIN) {
    await copyExampleQuestions(workspaceId);
    return updateQuestion(workspaceId, domain, id, patch);
  }
  if (!current[0]) return null;
  const next = {
    question: patch.question?.slice(0, 400) ?? current[0].question,
    readiness: patch.readiness ?? current[0].readiness,
    notes: patch.notes?.slice(0, 2000) ?? current[0].notes,
  };
  await sql(
    `update buyer_questions set question = $1, readiness = $2, notes = $3 where id = $4 and workspace_id = $5`,
    [next.question, next.readiness, next.notes, id, workspaceId],
  );
  return { id, position: Number(current[0].position), ...next, readiness: next.readiness as BuyerQuestion["readiness"] };
}

export async function copyExampleQuestions(workspaceId: string): Promise<void> {
  await ensureWorkspace(workspaceId);
  const existing = await sql<{ n: string }>(
    "select count(*)::text as n from buyer_questions where workspace_id = $1 and domain = $2",
    [workspaceId, EXAMPLE_DOMAIN],
  );
  if (Number(existing[0]?.n ?? 0) >= 8) return;
  const source = await getQuestions(EXAMPLE_WORKSPACE, EXAMPLE_DOMAIN);
  for (const q of source) {
    await sql(
      `insert into buyer_questions (id, workspace_id, domain, position, question, readiness, notes)
       values ($1,$2,$3,$4,$5,$6,$7)
       on conflict (workspace_id, domain, position) do nothing`,
      [randomUUID(), workspaceId, EXAMPLE_DOMAIN, q.position, q.question, q.readiness, q.notes],
    );
  }
}

export async function getDomainBusinessType(
  workspaceId: string,
  domain: string,
  fallback?: string | null,
): Promise<BusinessType> {
  const rows = await sql<{ business_type: string }>(
    "select business_type from domain_settings where workspace_id = $1 and domain = $2",
    [workspaceId, domain],
  );
  return parseBusinessType(rows[0]?.business_type ?? fallback ?? "general");
}

export async function setDomainBusinessType(
  workspaceId: string,
  domain: string,
  businessType: BusinessType,
): Promise<void> {
  await ensureWorkspace(workspaceId);
  await sql(
    `insert into domain_settings (workspace_id, domain, business_type, updated_at)
     values ($1,$2,$3,now())
     on conflict (workspace_id, domain) do update set business_type = excluded.business_type, updated_at = now()`,
    [workspaceId, domain, businessType],
  );
}

export async function retargetUntouchedQuestions(
  workspaceId: string,
  domain: string,
  niche: string | null,
  location: string | null,
  businessType: BusinessType,
): Promise<BuyerQuestion[]> {
  const current = await getQuestions(workspaceId, domain);
  const untouched = current.length === 8 && current.every((q) => q.readiness === "Not Checked" && !q.notes.trim());
  if (!untouched) return current;
  const blanks = blankQuestions(niche, location, businessType);
  for (const q of blanks) {
    await sql(
      `update buyer_questions set question = $1 where workspace_id = $2 and domain = $3 and position = $4`,
      [q.question, workspaceId, domain, q.position],
    );
  }
  return getQuestions(workspaceId, domain);
}

export async function getQuestionsForView(workspaceId: string, domain: string): Promise<BuyerQuestion[]> {
  if (domain === EXAMPLE_DOMAIN) {
    await copyExampleQuestions(workspaceId);
    return getQuestions(workspaceId, domain);
  }
  return getQuestions(workspaceId, domain);
}
