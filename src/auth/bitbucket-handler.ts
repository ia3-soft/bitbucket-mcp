import type { Env } from "../lib/types";

const BITBUCKET_AUTHORIZE_URL = "https://bitbucket.org/site/oauth2/authorize";
const BITBUCKET_TOKEN_URL = "https://bitbucket.org/site/oauth2/access_token";

export class BitbucketAuthHandler {
  static async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/bitbucket/authorize") {
      return BitbucketAuthHandler.authorize(request, env);
    }

    if (url.pathname === "/bitbucket/callback") {
      return BitbucketAuthHandler.callback(request, env);
    }

    if (url.pathname === "/") {
      return new Response("Bitbucket MCP Server", { status: 200 });
    }

    return new Response("Not Found", { status: 404 });
  }

  private static async authorize(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const state = url.searchParams.get("state") || "";

    const params = new URLSearchParams({
      client_id: env.BITBUCKET_CLIENT_ID,
      response_type: "code",
      state,
    });

    return Response.redirect(`${BITBUCKET_AUTHORIZE_URL}?${params.toString()}`);
  }

  private static async callback(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state") || "";

    if (!code) {
      return new Response("Missing authorization code", { status: 400 });
    }

    const credentials = btoa(`${env.BITBUCKET_CLIENT_ID}:${env.BITBUCKET_CLIENT_SECRET}`);
    const tokenResponse = await fetch(BITBUCKET_TOKEN_URL, {
      method: "POST",
      headers: {
        Authorization: `Basic ${credentials}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
      }),
    });

    if (!tokenResponse.ok) {
      const error = await tokenResponse.text();
      return new Response(`Token exchange failed: ${error}`, { status: 500 });
    }

    const tokens = (await tokenResponse.json()) as {
      access_token: string;
      refresh_token: string;
      expires_in: number;
      scopes: string;
    };

    await env.OAUTH_KV.put(
      `pending:${state}`,
      JSON.stringify({
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        expiresAt: Date.now() + tokens.expires_in * 1000,
      }),
      { expirationTtl: 600 }
    );

    const callbackUrl = new URL("/callback", url.origin);
    callbackUrl.searchParams.set("state", state);
    callbackUrl.searchParams.set("code", code);

    return Response.redirect(callbackUrl.toString());
  }

  static async refreshToken(
    refreshToken: string,
    env: Env
  ): Promise<{ accessToken: string; refreshToken: string; expiresAt: number }> {
    const credentials = btoa(`${env.BITBUCKET_CLIENT_ID}:${env.BITBUCKET_CLIENT_SECRET}`);
    const response = await fetch(BITBUCKET_TOKEN_URL, {
      method: "POST",
      headers: {
        Authorization: `Basic ${credentials}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }),
    });

    if (!response.ok) {
      throw new Error("Token refresh failed — user must reconnect.");
    }

    const tokens = (await response.json()) as {
      access_token: string;
      refresh_token: string;
      expires_in: number;
    };

    return {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresAt: Date.now() + tokens.expires_in * 1000,
    };
  }
}
