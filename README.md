# Bitbucket MCP

A [Model Context Protocol](https://modelcontextprotocol.io) server that gives
an AI assistant **read-only** access to Bitbucket Cloud — browse repositories,
branches, files, code search, and pull requests.

All 14 tools are read-only: the server only issues `GET` requests to the
Bitbucket API and never modifies anything.

## Tools

| Tool | Description |
| --- | --- |
| `list_workspaces` | List workspaces you're a member of (use this to find workspace slugs) |
| `list_repositories` | List repositories in a workspace |
| `get_repository` | Get details of a repository |
| `list_branches` | List branches in a repository |
| `list_tags` | List tags in a repository |
| `compare_branches` | Diff two branches or commits |
| `get_file_tree` | List files/directories at a path |
| `read_file` | Read a single file's content |
| `read_multiple_files` | Read several files in one call |
| `search_code` | Search code across a repository |
| `list_pull_requests` | List pull requests (filter by state) |
| `get_pull_request` | Get details of a pull request |
| `get_pull_request_diff` | Get a pull request's diff |
| `list_pull_request_comments` | List comments on a pull request |

## Create a Bitbucket API token

Both install methods need a token. Bitbucket
[App Passwords are deprecated](https://www.atlassian.com/blog/bitbucket/bitbucket-cloud-transitions-to-api-tokens-enhancing-security-with-app-password-deprecation)
(removed mid-2026), so this server uses an Atlassian API token:

1. Go to <https://id.atlassian.com/manage-profile/security/api-tokens>
2. **Create API token with scopes** → app: **Bitbucket**
3. Grant read scopes (e.g. `read:repository:bitbucket`, `read:pullrequest:bitbucket`)
4. Copy the token. You'll pair it with your Atlassian account email.

Keep the token private — read scopes are all that's needed.

## Install (recommended): Claude Desktop extension

The easiest way — no terminal, no Node.js, no config files. Claude Desktop
runs the bundled extension with its own runtime.

1. Download `bitbucket-mcp.mcpb` from the
   [latest release](https://github.com/ia3-soft/bitbucket-mcp/releases).
2. In Claude Desktop: **Settings → Extensions → Install Extension…** and select
   the downloaded `.mcpb` file.
3. When prompted, enter your **Atlassian account email** and **API token**
   (stored securely in your OS keychain).
4. **Enable the extension** — it installs disabled by default, so flip its
   toggle **on** in **Settings → Extensions**. The server won't start until
   you do.
5. Ask Claude to "list my Bitbucket workspaces" to confirm it works.

## Install from source (developers)

Requires Node.js 20+.

```sh
git clone https://github.com/ia3-soft/bitbucket-mcp.git
cd bitbucket-mcp
npm install
```

Add the server to your MCP client's config. For Claude Desktop, edit
`claude_desktop_config.json` (Windows: `%APPDATA%\Claude\…`, macOS:
`~/Library/Application Support/Claude/…`) — use an **absolute path**:

```json
{
  "mcpServers": {
    "bitbucket": {
      "command": "npx",
      "args": ["-y", "tsx", "/absolute/path/to/bitbucket-mcp/src/local.ts"],
      "env": {
        "BITBUCKET_EMAIL": "you@example.com",
        "BITBUCKET_API_TOKEN": "your-api-token"
      }
    }
  }
}
```

Restart the client fully (quit, not just close the window).

> A Repository/Workspace Access Token works too — set `BITBUCKET_ACCESS_TOKEN`
> instead of the email/token pair.

### Testing with MCP Inspector

```sh
# PowerShell
$env:BITBUCKET_EMAIL = "you@example.com"
$env:BITBUCKET_API_TOKEN = "your-api-token"
npx @modelcontextprotocol/inspector npx tsx src/local.ts
```

Open the printed URL, click **Connect**, then **List Tools**.

### Scripts

```sh
npm test          # run the test suite
npm run typecheck # type-check both runtimes
npm run build     # bundle src/local.ts -> dist/local.js
npm run bundle    # build, then pack the .mcpb extension
```

## License

MIT
