# Bitbucket MCP

A [Model Context Protocol](https://modelcontextprotocol.io) server that gives
an AI assistant **read-only** access to Bitbucket Cloud — browse repositories,
branches, files, code search, and pull requests. It works with any MCP client
that can launch a local (stdio) server, such as Claude Desktop.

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

## Requirements

- Node.js 20 or newer
- A Bitbucket Cloud account
- An MCP client that runs local stdio servers (e.g. Claude Desktop)

## Setup

### 1. Clone and install

```sh
git clone https://github.com/<owner>/bitbucket-mcp.git
cd bitbucket-mcp
npm install
```

### 2. Create an API token

Bitbucket [App Passwords are deprecated](https://www.atlassian.com/blog/bitbucket/bitbucket-cloud-transitions-to-api-tokens-enhancing-security-with-app-password-deprecation)
(removed mid-2026), so this server uses tokens. Pick one of the two options
below. Read scopes are all that's needed; never commit the token.

**Option A — Atlassian API token (simplest):**

1. Go to <https://id.atlassian.com/manage-profile/security/api-tokens>
2. **Create API token with scopes** → app: **Bitbucket**
3. Grant read scopes (e.g. `read:repository:bitbucket`, `read:pullrequest:bitbucket`)
4. Copy the token — you'll use it with your account email.

**Option B — Repository/Workspace Access Token (most scoped):**

1. In Bitbucket: **Repository (or Workspace) settings → Access tokens → Create**
2. Grant read scopes only
3. Copy the token — no email needed.

### 3. Add the server to your MCP client

Configuration differs per client, but they all need the same thing: a command
to launch the server (`npx tsx <path>/src/local.ts`, using an **absolute
path**) and the credentials as environment variables.

Provide credentials for **one** of the auth options:

- Option A: `BITBUCKET_EMAIL` + `BITBUCKET_API_TOKEN`
- Option B: `BITBUCKET_ACCESS_TOKEN`

#### Claude Desktop

Edit `claude_desktop_config.json`:

- **Windows:** `%APPDATA%\Claude\claude_desktop_config.json`
- **macOS:** `~/Library/Application Support/Claude/claude_desktop_config.json`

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

Then **fully quit and restart** Claude Desktop (not just close the window).
Ask it to "list my Bitbucket workspaces" to confirm it works.

## Testing with MCP Inspector

To exercise the server without an MCP client:

```sh
# PowerShell
$env:BITBUCKET_EMAIL = "you@example.com"
$env:BITBUCKET_API_TOKEN = "your-api-token"
npx @modelcontextprotocol/inspector npx tsx src/local.ts
```

```sh
# bash
BITBUCKET_EMAIL=you@example.com BITBUCKET_API_TOKEN=your-api-token \
  npx @modelcontextprotocol/inspector npx tsx src/local.ts
```

Open the printed URL, click **Connect**, then **List Tools**.

## Development

```sh
npm test          # run the test suite
npm run typecheck # type-check both runtimes
```

## License

MIT
