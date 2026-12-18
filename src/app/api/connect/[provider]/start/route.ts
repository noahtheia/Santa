import { NextResponse, type NextRequest } from "next/server";
import { getConnector } from "@/lib/social/connectors";
import {
  appOrigin,
  callbackUrl,
  oauthCookieName,
  oauthCookiePath,
  pkceChallenge,
  randomToken,
} from "@/lib/social/oauth";
import { popupResultPage } from "@/lib/social/popup";

/** Opened in a popup: remember state + PKCE verifier, then send the user to the provider. */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/connect/[provider]/start">) {
  const { provider } = await ctx.params;
  const origin = appOrigin(request);
  const connector = getConnector(provider);

  if (!connector?.configured()) {
    return new NextResponse(
      popupResultPage({ ok: false, provider: "unknown", error: "That account can't be connected yet." }, origin),
      { status: 404, headers: { "content-type": "text/html; charset=utf-8" } },
    );
  }

  const state = randomToken();
  const verifier = randomToken();
  const response = NextResponse.redirect(
    connector.authorizeUrl({
      state,
      codeChallenge: pkceChallenge(verifier),
      redirectUri: callbackUrl(origin, provider),
    }),
  );
  response.cookies.set(oauthCookieName(provider), JSON.stringify({ state, verifier }), {
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https:"),
    path: oauthCookiePath(provider),
    maxAge: 10 * 60,
  });
  return response;
}
