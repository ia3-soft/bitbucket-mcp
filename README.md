# bamboosoft-bitbucket-mcp

An MCP server for Bitbucket Cloud. Lets Claude (Code, Desktop, etc.) read/write
pipeline variables, inspect pipeline runs, and create pull requests — without
any team member ever pasting their API token into a chat.

## Tools exposed

| Tool | Purpose |
|---|---|
| `list_repositories` | List all repos in a workspace |
| `list_environments` | List deployment environments (Test/Staging/Production) for a repo |
| `list_variables` | List repo-level OR deployment-level pipeline variables |
| `get_variable` | Read a single variable (secured values returned masked) |
| `set_variable` | Create or update a variable (idempotent) |
| `delete_variable` | Delete a variable by key |
| `list_pipelines` | Recent pipeline runs (state, result, branch, trigger) |
| `get_pipeline` | One pipeline run with all steps and statuses |
| `create_pull_request` | Open a PR with title, branches, description, and reviewers (by username) |
| `list_pull_requests` | List PRs by state |

## Setup (per developer)

### 1. Get a Bitbucket API token

[Atlassian → Personal settings → API tokens with scopes → Create API token](https://id.atlassian.com/manage-profile/security/api-tokens).

Required scopes:

- `read:repository:bitbucket`
- `read:pipeline:bitbucket`
- `admin:pipeline:bitbucket` *(only if you want to write/delete variables)*
- `write:pullrequest:bitbucket` *(only if you want to create PRs)*

Save the token securely (1Password, OS keychain) — treat it like a password.

### 2. Install

```bash
git clone <this-repo>
cd bamboosoft-bitbucket-mcp
npm install
npm run build
```

This produces `dist/index.js` which is the MCP entry point.

### 3. Wire it into Claude Code

Add to `.claude/settings.local.json` (per-user) **or** the project's `.claude/settings.json`:

```json
{
  "mcpServers": {
    "bitbucket": {
      "command": "node",
      "args": ["C:/Users/<you>/Bamboo/bamboosoft-bitbucket-mcp/dist/index.js"],
      "env": {
        "BITBUCKET_EMAIL": "you@bamboosoft.ca",
        "BITBUCKET_API_TOKEN": "ATATT3...your-token...",
        "BITBUCKET_WORKSPACE": "bamboosoftpanda"
      }
    }
  }
}
```

For Claude Desktop, the same shape goes in `claude_desktop_config.json`.

`BITBUCKET_WORKSPACE` is optional — if set, tools default to it when no
workspace argument is passed.

### 4. Restart Claude

After adding the server, restart Claude Code (`/mcp` shows registered servers).
Tools will appear as `mcp__bitbucket__list_pipelines`, etc.

## Usage examples

> "Show me the staging variables for eligard-doctor-portal"

> "What's the latest pipeline run on intake-form's main branch?"

> "Set SMTP_PASSWORD on intake-form's Staging environment to <value>, secured"

> "Open a PR from `MED-200-fix-login` to `dev` on eligard-doctor-portal titled 'MED-200 fix login redirect', with hugohenry-garon as reviewer"

## Security notes

- **Tokens never enter chat.** They're read from env vars defined in your local
  Claude config file, which lives outside any git repo.
- **Secured variables remain secured.** The Bitbucket API never returns values
  for secured variables — `list_variables` and `get_variable` will always show
  `<secured>` for them.
- **Audit trail.** Every variable mutation is logged on Bitbucket's audit log
  under your account. Use individual tokens, not shared ones, so changes are
  attributable.
- **Rotate immediately** if a token ever appears in a chat transcript, screenshot,
  or shared log.
- **Scope minimization.** Only grant `admin:pipeline:bitbucket` to developers
  who need to manage secrets. Read-only is fine for most.

## Troubleshooting

- `HTTP 401` — wrong email/token combo. Verify `BITBUCKET_EMAIL` matches your
  Atlassian account email (not Bitbucket username).
- `HTTP 403 — credentials lack one or more required privilege scopes` — the
  token is missing a scope. Recreate with the scopes listed above.
- `HTTP 404` on a workspace or repo — slug typo, or your token's repo access
  doesn't include it.

## License

MIT.
