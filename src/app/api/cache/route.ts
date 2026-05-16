import { NextResponse } from "next/server";
import { clearThreadCache } from "@/lib/amp";

export const runtime = "nodejs";

export async function DELETE() {
  try {
    clearThreadCache();
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to clear cache" },
      { status: 500 }
    );
  }
}
