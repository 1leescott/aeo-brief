import { NextResponse } from "next/server";
import { parseBusinessType } from "@/lib/questions";
import { getDomainBusinessType, retargetUntouchedQuestions, setDomainBusinessType, snapshotsForDomain } from "@/lib/store";
import { BUSINESS_TYPES } from "@/lib/types";
import { getWorkspaceId } from "@/lib/workspace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: Request) {
  const workspaceId = await getWorkspaceId();
  let body: { domain?: string; businessType?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const domain = body.domain?.toLowerCase() ?? "";
  if (!domain || domain.length > 253) {
    return NextResponse.json({ error: "domain is required" }, { status: 400 });
  }
  if (!body.businessType || !BUSINESS_TYPES.includes(body.businessType as (typeof BUSINESS_TYPES)[number])) {
    return NextResponse.json({ error: "Invalid business type" }, { status: 400 });
  }
  const businessType = parseBusinessType(body.businessType);
  await setDomainBusinessType(workspaceId, domain, businessType);
  const snaps = await snapshotsForDomain(workspaceId, domain);
  const latest = snaps[snaps.length - 1];
  const questions = await retargetUntouchedQuestions(
    workspaceId,
    domain,
    latest?.niche ?? null,
    latest?.location ?? null,
    businessType,
  );
  return NextResponse.json({
    businessType: await getDomainBusinessType(workspaceId, domain, businessType),
    questions,
  });
}
