import { NextResponse } from "next/server";
import { runAudit } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { saveSnapshot } from "@/lib/store";
import { SsrfError, normalizePublicUrl } from "@/lib/ssrf";
import { getWorkspaceId } from "@/lib/workspace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 90;

export async function POST(request: Request) {
  const workspaceId = await getWorkspaceId();
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!rateLimit(`${workspaceId}:${ip}`)) {
    return NextResponse.json(
      { error: "Audit limit reached. Wait a few minutes before running another live fetch." },
      { status: 429 },
    );
  }

  let body: {
    url?: string;
    businessName?: string;
    niche?: string;
    location?: string;
    businessType?: string;
    checkSubpages?: boolean;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Send a JSON body with a url." }, { status: 400 });
  }

  const url = typeof body.url === "string" ? body.url : "";
  try {
    normalizePublicUrl(url);
  } catch (error) {
    const message = error instanceof SsrfError ? error.message : "Invalid URL";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  try {
    const audit = await runAudit({
      url,
      businessName: typeof body.businessName === "string" ? body.businessName.slice(0, 160) : null,
      niche: typeof body.niche === "string" ? body.niche.slice(0, 120) : null,
      location: typeof body.location === "string" ? body.location.slice(0, 120) : null,
      businessType: typeof body.businessType === "string" ? body.businessType : null,
      checkSubpages: body.checkSubpages !== false,
    });
    const snapshot = await saveSnapshot(workspaceId, audit);
    return NextResponse.json({ snapshotId: snapshot.id, domain: snapshot.domain, audit });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Audit failed";
    const status = error instanceof SsrfError ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
