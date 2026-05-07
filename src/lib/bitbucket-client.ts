// src/lib/bitbucket-client.ts

const BASE_URL = "https://api.bitbucket.org/2.0";

export class BitbucketApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string
  ) {
    super(message);
    this.name = "BitbucketApiError";
  }
}

export class BitbucketClient {
  private authHeader: string;

  constructor(token: string, authType: "bearer" | "basic" = "bearer") {
    this.authHeader = authType === "basic"
      ? `Basic ${token}`
      : `Bearer ${token}`;
  }

  async get<T = unknown>(path: string, params?: Record<string, string>): Promise<T> {
    const url = new URL(`${BASE_URL}${path}`);
    if (params) {
      for (const [key, value] of Object.entries(params)) {
        url.searchParams.set(key, value);
      }
    }

    const response = await fetch(url.toString(), {
      headers: {
        Authorization: this.authHeader,
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      await this.handleError(response, path);
    }

    return response.json() as Promise<T>;
  }

  async getRaw(path: string): Promise<string> {
    const url = `${BASE_URL}${path}`;
    const response = await fetch(url, {
      headers: {
        Authorization: this.authHeader,
      },
    });

    if (!response.ok) {
      await this.handleError(response, path);
    }

    return response.text();
  }

  private async handleError(response: Response, path: string): Promise<never> {
    if (response.status === 401) {
      throw new BitbucketApiError("token_expired", 401, "token_expired");
    }

    if (response.status === 404) {
      throw new BitbucketApiError(`Not found: ${path}`, 404, "not_found");
    }

    if (response.status === 403) {
      throw new BitbucketApiError(`Access denied: ${path}`, 403, "forbidden");
    }

    if (response.status === 429) {
      const retryAfter = response.headers.get("Retry-After") || "unknown";
      throw new BitbucketApiError(
        `Rate limited. Retry after ${retryAfter} seconds.`,
        429,
        "rate_limited"
      );
    }

    const body = await response.text().catch(() => "");
    throw new BitbucketApiError(
      `Bitbucket API error (${response.status}): ${body}`,
      response.status,
      "api_error"
    );
  }
}
