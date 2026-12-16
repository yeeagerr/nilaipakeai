import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { getGoogleAccessToken } from "@/lib/google";

/**
 * Incremental OAuth connect for narrow Google Drive/Sheets scope (`drive.file`).
 */
export async function GET(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const integration = await prisma.integration.findUnique({
    where: { userId_provider: { userId: user.id, provider: "google" } },
    select: { scopes: true, updatedAt: true },
  });

  let pickerToken: string | null = null;
  if (req.nextUrl.searchParams.get("token") === "1" && integration) {
    pickerToken = await getGoogleAccessToken(user.id).catch(() => null);
  }

  return NextResponse.json({
    connected: Boolean(integration),
    scopes: integration?.scopes ?? null,
    pickerToken,
  });
}

export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const clientId = process.env.AUTH_GOOGLE_ID;
  if (!clientId) {
    return NextResponse.json(
      { error: "AUTH_GOOGLE_ID belum dikonfigurasi." },
      { status: 400 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as { returnTo?: string };
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const redirectUri = `${appUrl}/api/google/callback`;
  const state = Buffer.from(
    JSON.stringify({ userId: user.id, returnTo: body.returnTo || "/dashboard" })
  ).toString("base64url");

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    access_type: "offline",
    prompt: "consent",
    scope: "https://www.googleapis.com/auth/drive.file",
    state,
  });

  return NextResponse.json({
    authUrl: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
  });
}
