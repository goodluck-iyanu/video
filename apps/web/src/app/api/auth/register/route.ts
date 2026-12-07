import { NextResponse } from "next/server";

export async function POST(req: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json({ mode: "client_signup" }, { status: 200 });
  }

  let body: { email?: string; password?: string; display_name?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const email = (body.email ?? "").trim().toLowerCase();
  const password = body.password ?? "";
  const displayName = (body.display_name ?? "").trim();

  if (!email || password.length < 6) {
    return NextResponse.json(
      { error: "Valid email and password (min 6 chars) are required." },
      { status: 400 }
    );
  }

  const resp = await fetch(`${supabaseUrl.replace(/\/$/, "")}/auth/v1/admin/users`, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: displayName },
    }),
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    return NextResponse.json(
      { error: data.msg || data.message || "Unable to create user" },
      { status: resp.status }
    );
  }

  return NextResponse.json({ mode: "admin_autoconfirmed", user_id: data.id }, { status: 201 });
}
