import { NextResponse } from "next/server";
import { CREDIT_PACKS } from "@/lib/server-supabase";

export async function GET() {
  return NextResponse.json(CREDIT_PACKS);
}
