import { NextRequest, NextResponse } from "next/server";
import { listThreads } from "@/lib/amp";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const force = req.nextUrl.searchParams.get("refresh") === "1";
    const startedAt = performance.now();
    const threads = await listThreads({ force });
    const res = NextResponse.json(threads);
    res.headers.set("Server-Timing", `amp;dur=${(performance.now() - startedAt).toFixed(1)}`);
    return res;
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to list threads" },
      { status: 500 }
    );
  }
}
