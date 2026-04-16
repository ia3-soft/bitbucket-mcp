import { describe, it, expect, vi } from "vitest";
import { getFileTree, readFile, readMultipleFiles } from "../../src/tools/files";
import { BitbucketClient } from "../../src/lib/bitbucket-client";

vi.mock("../../src/lib/bitbucket-client");

function mockClient(overrides: Partial<BitbucketClient> = {}): BitbucketClient {
  return { get: vi.fn(), getRaw: vi.fn(), ...overrides } as unknown as BitbucketClient;
}

describe("getFileTree", () => {
  it("returns directory entries", async () => {
    const client = mockClient({
      get: vi.fn().mockResolvedValue({
        values: [
          { type: "commit_directory", path: "src", size: 0 },
          { type: "commit_file", path: "README.md", size: 1024 },
        ],
      }),
    });

    const result = await getFileTree(client, "ws", "repo", "", "main");

    expect(client.get).toHaveBeenCalledWith("/repositories/ws/repo/src/main/", { pagelen: "100" });
    expect(result).toHaveLength(2);
    expect(result[0].type).toBe("commit_directory");
    expect(result[1].path).toBe("README.md");
  });
});

describe("readFile", () => {
  it("returns file content as string", async () => {
    const client = mockClient({
      getRaw: vi.fn().mockResolvedValue("export const hello = 'world';"),
    });

    const result = await readFile(client, "ws", "repo", "src/index.ts", "main");

    expect(client.getRaw).toHaveBeenCalledWith("/repositories/ws/repo/src/main/src/index.ts");
    expect(result).toBe("export const hello = 'world';");
  });
});

describe("readMultipleFiles", () => {
  it("returns results for all files, including failures", async () => {
    const client = mockClient({
      getRaw: vi
        .fn()
        .mockResolvedValueOnce("file1 content")
        .mockRejectedValueOnce(new Error("Not found: /path"))
        .mockResolvedValueOnce("file3 content"),
    });

    const result = await readMultipleFiles(client, "ws", "repo", ["a.ts", "b.ts", "c.ts"], "main");

    expect(result).toHaveLength(3);
    expect(result[0]).toEqual({ path: "a.ts", content: "file1 content", error: null });
    expect(result[1]).toEqual({ path: "b.ts", content: null, error: "Not found: /path" });
    expect(result[2]).toEqual({ path: "c.ts", content: "file3 content", error: null });
  });
});
