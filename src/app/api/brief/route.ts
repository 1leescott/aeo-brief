import { NextResponse } from "next/server";
import { decisionBriefMarkdown, latestPair } from "@/lib/brief";
import { buildChangeBrief } from "@/lib/diff";
import { getQuestionsForView, snapshotsForDomain } from "@/lib/store";
import { getWorkspaceId } from "@/lib/workspace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const workspaceId = await getWorkspaceId();
  const domain = new URL(request.url).searchParams.get("domain")?.toLowerCase() ?? "";
  if (!domain) return NextResponse.json({ error: "domain is required" }, { status: 400 });
  const snaps = await snapshotsForDomain(workspaceId, domain);
  if (snaps.length === 0) return NextResponse.json({ error: "No snapshots for this domain" }, { status: 404 });
  const latest = snaps[snaps.length - 1];
  const pair = latestPair(snaps);
  const brief = pair ? buildChangeBrief(pair.earlier, pair.later) : null;
  const questions = await getQuestionsForView(workspaceId, domain);
  const markdown = decisionBriefMarkdown({
    domain,
    latest,
    previous: pair?.earlier ?? null,
    brief,
    questions,
  });
  return NextResponse.json({ markdown, brief, latestId: latest.id });
}
