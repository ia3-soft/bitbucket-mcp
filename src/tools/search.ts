import { BitbucketClient } from "../lib/bitbucket-client";
import type { BitbucketSearchResult } from "../lib/types";

interface RawSearchResult {
  file: { path: string };
  content_matches: Array<{
    lines: Array<{
      line: number;
      segments: Array<{ text: string }>;
    }>;
  }>;
}

export async function searchCode(
  client: BitbucketClient,
  workspace: string,
  repoSlug: string,
  query: string
): Promise<BitbucketSearchResult[]> {
  const data = await client.get<{ values: RawSearchResult[] }>(
    `/repositories/${workspace}/${repoSlug}/search/code`,
    { search_query: query, pagelen: "20" }
  );

  return data.values.map((match) => ({
    file: match.file.path,
    lines: match.content_matches.flatMap((cm) =>
      cm.lines.map((l) => ({
        line: l.line,
        text: l.segments.map((s) => s.text).join(""),
      }))
    ),
  }));
}
