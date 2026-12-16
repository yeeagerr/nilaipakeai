import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth-helpers";
import { saveGoogleIntegration } from "@/lib/google";

export async function GET(req: NextRequest) {
  const user = await getAuthenticatedUser();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

  if (!user) {
    return NextResponse.redirect(`${appUrl}/login`);
  }

  const code = req.nextUrl.searchParams.get("code");
  const stateRaw = req.nextUrl.searchParams.get("state");
  let returnTo = "/dashboard";

  if (stateRaw) {
    try {
      const parsed = JSON.parse(
        Buffer.from(stateRaw, "base64url").toString("utf8")
      ) as { userId?: string; returnTo?: string };
      if (parsed.returnTo && parsed.returnTo.startsWith("/")) {
        returnTo = parsed.returnTo;
      }
    } catch {
      // ignore invalid state returnTo
    }
  }

  if (!code) {
    return NextResponse.redirect(`${appUrl}${returnTo}?google=error`);
  }

  const clientId = process.env.AUTH_GOOGLE_ID;
  const clientSecret = process.env.AUTH_GOOGLE_SECRET;
  const redirectUri = `${appUrl}/api/google/callback`;

  if (!clientId || !clientSecret) {
    return NextResponse.redirect(`${appUrl}${returnTo}?google=unconfigured`);
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });

  if (!tokenRes.ok) {
    return NextResponse.redirect(`${appUrl}${returnTo}?google=token_error`);
  }

  const tokenData = (await tokenRes.json()) as {
    refresh_token?: string;
    scope?: string;
  };

  if (tokenData.refresh_token) {
    await saveGoogleIntegration({
      userId: user.id,
      refreshToken: tokenData.refresh_token,
      scopes: tokenData.scope ?? "https://www.googleapis.com/auth/drive.file",
    });
  }

  return NextResponse.redirect(`${appUrl}${returnTo}?google=connected`);
}
