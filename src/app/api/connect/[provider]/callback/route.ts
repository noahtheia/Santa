import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getConnector } from "@/lib/social/connectors";
import {
  appOrigin,
  callbackUrl,
  ConnectorError,
  oauthCookieName,
  oauthCookiePath,
} from "@/lib/social/oauth";
import { popupResultPage, type PopupResult } from "@/lib/social/popup";

const SavedSchema = z.object({ state: z.string().min(1), verifier: z.string().min(43) });

function readSaved(value: string | undefined) {
  if (!value) return undefined;
  try {
    const parsed = SavedSchema.safeParse(JSON.parse(value));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/** The provider sends the user back here, still inside the popup. */
export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/connect/[provider]/callback">,
) {
  const { provider } = await ctx.params;
  const origin = appOrigin(request);
  const connector = getConnector(provider);

  const finish = (result: PopupResult, status = 200) => {
    const response = new NextResponse(popupResultPage(result, origin), {
      status,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
    });
    // One-time use: clear the state + verifier whatever happened.
    response.cookies.set(oauthCookieName(provider), "", { path: oauthCookiePath(provider), maxAge: 0 });
    return response;
  };

  if (!connector?.configured()) {
    return finish({ ok: false, provider, error: "That account can't be connected yet." }, 404);
  }

  const params = request.nextUrl.searchParams;
  if (params.has("error")) {
    const error =
      params.get("error") === "access_denied"
        ? `You didn't connect ${connector.name}. No problem!`
        : `${connector.name} sign-in didn't finish. Please try again.`;
    return finish({ ok: false, provider, error });
  }

  const saved = readSaved(request.cookies.get(oauthCookieName(provider))?.value);
  const code = params.get("code");
  if (!saved || !code || params.get("state") !== saved.state) {
    return finish(
      { ok: false, provider, error: "That sign-in expired. Please try connecting again." },
      400,
    );
  }

  try {
    const insights = await connector.fetchInsights({
      code,
      codeVerifier: saved.verifier,
      redirectUri: callbackUrl(origin, provider),
    });
    return finish({ ok: true, provider, insights });
  } catch (err) {
    if (!(err instanceof ConnectorError)) console.error(`[connect ${provider}] failed:`, err);
    const error =
      err instanceof ConnectorError ? err.message : `Couldn't connect ${connector.name}. Please try again.`;
    return finish({ ok: false, provider, error }, 502);
  }
}
