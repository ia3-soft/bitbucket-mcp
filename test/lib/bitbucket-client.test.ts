// test/lib/bitbucket-client.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { BitbucketClient } from "../../src/lib/bitbucket-client";

describe("BitbucketClient", () => {
  let client: BitbucketClient;

  beforeEach(() => {
    client = new BitbucketClient("test-access-token");
  });

  describe("get", () => {
    it("sends GET request with auth header", async () => {
      const mockResponse = { values: [], page: 1, size: 0 };
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response(JSON.stringify(mockResponse), { status: 200 })
        )
      );

      const result = await client.get("/repositories/myworkspace");

      expect(fetch).toHaveBeenCalledWith(
        "https://api.bitbucket.org/2.0/repositories/myworkspace",
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: "Bearer test-access-token",
          }),
        })
      );
      expect(result).toEqual(mockResponse);
    });

    it("throws on 401 with 'token_expired' code", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response(JSON.stringify({ error: { message: "Access token expired" } }), { status: 401 })
        )
      );

      await expect(client.get("/repositories/myworkspace")).rejects.toThrow("token_expired");
    });

    it("throws on 404 with descriptive message", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response(JSON.stringify({ error: { message: "Repository not found" } }), { status: 404 })
        )
      );

      await expect(client.get("/repositories/myworkspace/nonexistent")).rejects.toThrow(
        "Not found: /repositories/myworkspace/nonexistent"
      );
    });

    it("throws on 429 with rate limit info", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response("", { status: 429, headers: { "Retry-After": "60" } })
        )
      );

      await expect(client.get("/repositories/myworkspace")).rejects.toThrow(
        "Rate limited. Retry after 60 seconds."
      );
    });
  });

  describe("getRaw", () => {
    it("returns raw text content", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response("console.log('hello');", { status: 200 })
        )
      );

      const result = await client.getRaw("/repositories/ws/repo/src/main/index.ts");

      expect(result).toBe("console.log('hello');");
    });
  });
});
