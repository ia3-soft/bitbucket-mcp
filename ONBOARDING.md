# Bitbucket MCP — Team Onboarding

A local MCP server that lets Claude Code read/write Bitbucket pipeline
variables, inspect pipeline runs, and create pull requests — without anyone
ever pasting an API token into a chat window.

> **TL;DR** — Install once, configure with your own Bitbucket API token,
> then ask Claude in plain English to manage secrets and pipelines.

---

## Why this exists

Before this MCP, anything that touched Bitbucket had to be done manually in
the UI or by pasting tokens directly into Claude. That's slow, error-prone,
and leaks credentials. With the MCP installed, Claude can do all of it for
you safely:

- "What's failing on intake-form's last pipeline?"
- "Set `SMTP_PASSWORD` on doctor-portal Production, secured"
- "Open a PR from `MED-201-foo` to dev, reviewer hugohenry-garon"

---

## One-time setup (per developer)

### 1. Create a Bitbucket API token

1. Go to https://id.atlassian.com/manage-profile/security/api-tokens
2. Click **Create API token with scopes**
3. Name it `bitbucket-mcp` (or anything memorable)
4. Choose app: **Bitbucket**
5. Tick exactly these scopes:

   | Scope | What it allows | Required for |
   |---|---|---|
   | `read:repository:bitbucket` | Address repos by slug | All tools |
   | `read:pipeline:bitbucket` | List variables, list pipelines | Read tools |
   | `admin:pipeline:bitbucket` | Create/update/delete variables | Write tools |
   | `write:pullrequest:bitbucket` | Open pull requests | `create_pull_request` |

6. Copy the token (`ATATT3...`) somewhere safe — **it won't be shown again**.

> **If you only need read access**, drop the last two scopes. You can still
> list variables, see pipeline status, and list PRs — just not modify or create.

### 2. Install the MCP

```bash
git clone https://bitbucket.org/bamboosoftpanda/bamboosoft-bitbucket-mcp.git
cd bamboosoft-bitbucket-mcp
npm install
npm run build
```

You'll have a `dist/index.js` ready to run. **Don't move it** — note the
absolute path.

### 3. Wire it into Claude Code

The cleanest way: use the `claude mcp` CLI. Replace the path and your token.

```bash
claude mcp add bitbucket \
  -s user \
  -e "BITBUCKET_EMAIL=you@bamboosoft.ca" \
  -e "BITBUCKET_API_TOKEN=ATATT3...your-token..." \
  -e "BITBUCKET_WORKSPACE=bamboosoftpanda" \
  -- node "C:/path/to/bamboosoft-bitbucket-mcp/dist/index.js"
```

`-s user` makes it available in every project. Drop to `-s project` if you
only want it in the current repo.

> **Where does this go?** Into `~/.claude.json` (Windows: `C:\Users\you\.claude.json`).
> Your token lives there in plain text on your local disk — same as `~/.aws/credentials`
> or `~/.netrc`. Keep that file out of version control.

### 4. Restart Claude Code

```bash
claude mcp list   # should show: bitbucket - ✓ Connected
```

In a fresh Claude Code session, the tools appear as `mcp__bitbucket__*`.
Type `/mcp` inside Claude to confirm.

---

## How to use it

You don't call tools directly — just describe what you want and Claude
picks the right tool. Some recipes:

### Inspect a deployment environment

> "Show me the Production variables for eligard-doctor-portal"

> "Is SMTP_PASSWORD set on intake-form Staging?"

### Add or update a secret

> "Add `MIMECAST_API_KEY` to doctor-portal Staging, secured, value abc123"

> "Update `SMTP_FROM_DISPLAY_NAME` on intake-form Production to 'Eligard Intake Form (Prod)'"

Claude will use `set_variable`, which is idempotent — same operation works
for both create and update.

### Clean up

> "Delete all Mailgun-prefixed variables in doctor-portal Staging"

Claude confirms the keys before deleting.

### Watch CI

> "What's the latest pipeline on doctor-portal main?"

> "Show me the failing step on build #847"

### Open a PR

> "Open a PR from `MED-149-setup-mailgun-pour-intakeform-et` to `dev` on
> eligard-doctor-portal, title `MED-149 SMTP email module`, reviewers
> hugohenry-garon and another-teammate"

Reviewers are specified by Bitbucket username — the MCP resolves them to
account UUIDs automatically.

---

## Tool reference

| Tool | What it does |
|---|---|
| `list_repositories` | Repos in a workspace |
| `list_environments` | Test/Staging/Production deployment environments for a repo |
| `list_variables` | All variables in a scope (`repository` or `deployment` + env name) |
| `get_variable` | One variable by key |
| `set_variable` | Create or update a variable; supports `secured: true` for secrets |
| `delete_variable` | Delete by key |
| `list_pipelines` | Recent pipeline runs (state, branch, trigger) |
| `get_pipeline` | One run with all step statuses |
| `create_pull_request` | Open a PR with reviewers (by username) |
| `list_pull_requests` | Filter PRs by state |

All tools accept an optional `workspace` parameter; if omitted, they fall
back to the `BITBUCKET_WORKSPACE` env var you configured.

---

## Security guarantees

| Concern | Mitigation |
|---|---|
| Token in chat transcript | Never happens — it's read from your local Claude config env vars at process start. |
| Token in shared repo | The MCP source has no token; each developer adds their own to their personal `~/.claude.json`. |
| Secured variables exposed | Bitbucket's API never returns secured values; `list_variables`/`get_variable` always show `<secured>`. |
| Audit trail | Every mutation goes through your individual token, so Bitbucket's audit log attributes changes correctly. Don't share tokens between people. |
| Over-scoped tokens | Recommend granting only the scopes you actually need. Read-only is sufficient for most day-to-day use. |
| Token rotation | Rotate the token in Atlassian, run `claude mcp remove bitbucket -s user` then `claude mcp add ...` again with the new value. |

**If your token ever appears in a chat, screenshot, or log: rotate it
immediately.**

---

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `claude mcp list` shows the server but it isn't connected | Path typo or `npm run build` not run | `cd` into the repo, `npm run build`, then `claude mcp list` again |
| `HTTP 401` | Wrong email or wrong/expired token | Verify `BITBUCKET_EMAIL` is your **Atlassian** account email (not Bitbucket username) |
| `HTTP 403 — credentials lack one or more required privilege scopes` | Token missing a scope | Recreate the token with the scopes listed above |
| `HTTP 404` on a repo | Slug typo OR your token's account doesn't have access to that repo | Confirm in Bitbucket UI that you can see the repo with that account |
| Tool not visible in Claude | MCP servers load at session start | Restart Claude Code |
| `Variable already exists` style error from `set_variable` | Shouldn't happen — the tool is idempotent | Report it; it's a bug |

---

## Updating

When the MCP repo gets updates:

```bash
cd bamboosoft-bitbucket-mcp
git pull
npm install
npm run build
```

No need to re-register — Claude points at the `dist/index.js` path which
stays the same.

---

## Removing

```bash
claude mcp remove bitbucket -s user
```

---

## Contributing

PRs welcome to add tools (e.g. workspace-level variables, pipeline-trigger,
log-fetching). Source is small (`src/index.ts` + `src/client.ts`) — adding
a tool is roughly 20 lines of TypeScript.

Run the smoke test before submitting:

```bash
npm run build
node scripts/smoke.mjs
```

---

## Maintainers

- Hugo (`hugo@bamboosoft.ca`) — original author
