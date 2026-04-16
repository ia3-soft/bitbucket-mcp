import { describe, it, expect, vi } from "vitest";
import { searchCode } from "../../src/tools/search";
import { BitbucketClient } from "../../src/lib/bitbucket-client";

vi.mock("../../src/lib/bitbucket-client");

function mockClient(overrides: Partial<BitbucketClient> = {}): BitbucketClient {
  return { get: vi.fn(), getRaw: vi.fn(), ...overrides } as unknown as BitbucketClient;
}

describe("searchCode", () => {
  it("returns formatted search results", async () => {
    const client = mockClient({
      get: vi.fn().mockResolvedValue({
        values: [
          {
            file: { path: "src/index.ts" },
            content_matches: [
              {
                lines: [
                  { line: 10, segments: [{ text: "const foo = 'bar';" }] },
                  { line: 11, segments: [{ text: "export default foo;" }] },
                ],
              },
            ],
          },
        ],
      }),
    });

    const result = await searchCode(client, "ws", "repo", "foo");

    expect(client.get).toHaveBeenCalledWith(
      "/repositories/ws/repo/search/code",
      { search_query: "foo", pagelen: "20" }
    );
    expect(result).toHaveLength(1);
    expect(result[0].file).toBe("src/index.ts");
    expect(result[0].lines).toHaveLength(2);
    expect(result[0].lines[0].line).toBe(10);
  });
});
