import { NextRequest, NextResponse } from "next/server";
import { exportThread } from "@/lib/amp";

export const runtime = "nodejs";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    const force = req.nextUrl.searchParams.get("refresh") === "1";
    const startedAt = performance.now();
    const exported = await exportThread(id, { force });
    const res = NextResponse.json(exported);
    res.headers.set("Server-Timing", `amp;dur=${(performance.now() - startedAt).toFixed(1)}`);
    return res;
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to export thread" },
      { status: 500 }
    );
  }
}
