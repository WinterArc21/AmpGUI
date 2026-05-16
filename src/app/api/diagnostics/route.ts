import { NextResponse } from "next/server";
import { ampDiagnostics } from "@/lib/amp";

export const runtime = "nodejs";

export async function GET() {
  try {
    return NextResponse.json(ampDiagnostics());
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to load diagnostics" },
      { status: 500 }
    );
  }
}
