import { NextResponse } from "next/server";
import { getQuestionsForView, updateQuestion } from "@/lib/store";
import { getWorkspaceId } from "@/lib/workspace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const workspaceId = await getWorkspaceId();
  const domain = new URL(request.url).searchParams.get("domain")?.toLowerCase() ?? "";
  if (!domain || domain.length > 253) {
    return NextResponse.json({ error: "domain is required" }, { status: 400 });
  }
  const questions = await getQuestionsForView(workspaceId, domain);
  return NextResponse.json({ questions });
}

export async function PATCH(request: Request) {
  const workspaceId = await getWorkspaceId();
  let body: { domain?: string; id?: string; question?: string; readiness?: string; notes?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const domain = body.domain?.toLowerCase() ?? "";
  const id = body.id ?? "";
  if (!domain || !id) return NextResponse.json({ error: "domain and id are required" }, { status: 400 });
  try {
    const updated = await updateQuestion(workspaceId, domain, id, {
      question: body.question,
      readiness: body.readiness,
      notes: body.notes,
    });
    if (!updated) return NextResponse.json({ error: "Question not found" }, { status: 404 });
    return NextResponse.json({ question: updated });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Update failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
