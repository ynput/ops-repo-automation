# Update Addon Docs

`update_addon_docs.yml` opens a pull request on the documentation site
([ayon-documentation](https://github.com/ynput/ayon-documentation), AYONpedia)
that brings the pages of an addon up to a new release. One pull request per
release, not one per feature.

The update itself is done by [Claude Code](https://github.com/anthropics/claude-code-action)
following the section **Updating an addon page after a release** of the
`AGENTS.md` in the docs repository. The rules live there, next to the pages, so
the workflow only prepares the inputs, runs the checks and opens the pull request.

## Flow

1. **Trigger**: a release is published in the addon repository (caller template
   `caller_workflows/addon_repo_update_docs.yml`), or the workflow is run by hand.
2. **Find the pages**: the pages whose front matter has `addon_repo: <repo name>`,
   and the version they describe (`addon_version`). Nothing happens when no page
   matches or the pages already describe the release.
3. **Inputs for Claude**: the docs repository at the root, the addon checked out
   at the release tag with its full history in `.addon-src/`, and the notes of
   every release since the documented version in `.docs-update/release_notes.md`.
4. **Update**: Claude Code edits `website/` only. It can read files, run
   `git diff/log/show` on the addon and run the docs checks; nothing else. It
   writes a summary to `.docs-update/summary.md`.
5. **Checks**: `check_addon_pages`, `check_anchors` and `check_icons` run again.
   A failing check doesn't stop the pull request; it is listed in its description.
6. **Pull request**: a draft pull request from `docs/<addon>-<tag>` to the docs
   base branch, with the summary and the check results. Running it again for the
   same release updates the same branch and pull request.

Nothing is merged automatically: a person reviews the pull request against the release.

## Setup

| What | Where |
|---|---|
| `CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY` | Organization secret (or a secret of each addon repository). One is enough; see [Credentials](#credentials) |
| `YNPUT_BOT_TOKEN` | Already used by the release workflows. It needs read access to the addon repository (private ones included) and write access to `ayon-documentation` |
| `CI_USER`, `CI_EMAIL` | Already used by the release workflows |
| Caller workflow | Copy `caller_workflows/addon_repo_update_docs.yml` to `.github/workflows/` of the addon repository |

The caller reacts to `release: published`. GitHub doesn't start workflows for
events caused by the default `GITHUB_TOKEN`, so this works because
`release_trigger.yml` creates releases with `YNPUT_BOT_TOKEN`.

## Credentials

The workflow passes Claude Code one credential:

- **`CLAUDE_CODE_OAUTH_TOKEN`**, when it is set: a token of a Claude subscription
  (Pro, Max, Team or Enterprise), created with `claude setup-token`. Runs cost
  nothing beyond the subscription, but they count against that person's usage
  limits, together with their own Claude Code use, and stop working when the
  token or the seat goes away. A run that hits the usage limit fails; run it
  again later.
- **`ANTHROPIC_API_KEY`** otherwise: a key from the Claude Console, billed per
  token. Meant for when the automation is adopted, since it belongs to the
  organization and not to one person.

Removing `CLAUDE_CODE_OAUTH_TOKEN` moves every run to the API key, without a
change to the workflow.

## Running it by hand

Run **Update Addon Docs** from the Actions tab of this repository, or of the
addon repository with the caller, and give the tag. Before AYONpedia is merged
to `main`, set `docs_base_branch` to `ayonpedia`.

## Private addons

The addon pages of private addons have `addon_private: true`, and the README of
the docs repository says what can be published about them. Claude follows those
rules; the reviewer checks that no link to the private repository and no
internal detail made it into the pull request.

## Cost

Each run is one Claude Code session: reading the release notes, the diff and
the pages, then editing. With a subscription token it costs nothing beyond the
subscription. With an API key, estimated on the default model
(`claude-sonnet-5-5`, $2 / $10 per million input / output tokens, $0.10 for
cached input):

| Release | Turns | Context per turn | Estimate per run |
|---|---|---|---|
| Small (a patch with a few changes) | ~20 | 30–60K tokens | $0.30–0.60 |
| Typical | 30–40 | 50–100K tokens | $0.60–1.00 |
| Large (a big diff, many pages) | up to 60 | 100–150K tokens | $1.50–2.50 |

Most of the context is read again from the prompt cache on each turn, which is
cheap; the output (and thinking) is the larger part. Claude Opus costs about
twice as much. At 30–60 addon releases a month that is about $20–60 a month.
`max_turns` (default 60) caps a run. These are estimates: the run log reports
the real tokens and cost of each run.

## To verify on the first run

- Whether `claude-code-action` works with `github_token` set to the bot token
  in automation mode, without the Claude GitHub App installed on the addon
  repository, and whether `id-token: write` is still needed then.
- The default `model`.
- That the allowed tools are enough for the update, and no more.
