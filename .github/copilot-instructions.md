# Copilot instructions for msfs2024-vfrnav-efb

## Pull requests: create with VS Code tooling, always link to the chat

Pull requests are first-class artifacts of the chat session that produced them. An unlinked PR is
an incomplete result: the user has to hunt for it instead of seeing it attach to the conversation.

### Creation

- Create pull requests only through an approval-gated tool of the VS Code chat that shows a
  creation form for the user to review and submit. After the form is shown, stop pushing and
  claiming: do not claim the PR exists until the submission result comes back.
- A pending creation form is not a reason to end the turn. Right after the form is shown — not
  only after the user submits, and never waiting for a "link it" prompt — start waiting for the
  pull request to appear: if the approval tool later delivers the submission result, use it;
  otherwise (the tool returns `awaiting_user_submission`, and the submitted result may not be
  delivered to the agent at all) run a read-only `gh` polling loop until the pull request for the
  current branch is available. Poll with a command such as `gh pr list --head <branch> --state
  open --json number,title,url` (or `gh pr view <branch> --json number,title,url`) with a short
  sleep between attempts and a bounded timeout (about 10 minutes). The loop only observes: never
  create, edit or merge through `gh` or the API.
- The moment the wait finds the pull request (or the tool returns the submission result),
  immediately register it on the chat with `add_artifact_or_reference` and report its status.
  If the timeout expires and no pull request exists, stop and say so — the branch and commit are
  already pushed — without retrying the creation or asking the user to paste the link.
- In Agent sessions, use the user-configured GitHub MCP server
  `io.github.github/github-mcp-server` and its approval-gated `create_pull_request` tool
  (qualified name `io-github-github-github-mcp-server-create_pull_request`). The built-in
  `github-mcp-server` is read-only and does not expose `create_pull_request`. The GitHub Pull
  Requests extension's `create_pull_request` is only exposed in a standard VS Code editor
  window, not in the Agents window.
- Never create pull requests through direct tools or shell/API shortcuts (GitKraken's
  `pull_request_create`, `gh pr create`, `git request-pull`, raw REST calls with curl or fetch,
  ...): they bypass the user's approval and leave no trace in the chat. Only fall back to one of
  them when the user explicitly asks you to for that PR; even then, link the PR as below.
- If the session has no approval-gated creation tool, ask the user how to proceed (open it from
  the Pull Requests view, or authorize a fallback) and link the PR once it exists.
- This applies to every repository touched by the session, including submodules
  (`alx-home/ts-utils`, `JSProCpp`, `JSProNet`, ...) and helper repositories
  (`alx-home/msfs2024-vfrnav-efb-github-pages`).

### Linking (never skip)

- As soon as a pull request is created (including one the user opened for you), or as soon as
  the `gh` poll started right after the creation form is shown sees it, or as soon as you learn
  about one you are working on, register it on the chat with `add_artifact_or_reference`:

  ```json
  {
    "items": [
      {
        "type": "pullRequest",
        "label": "PR #<number> — <title>",
        "isArtifact": true,
        "link": "https://github.com/<owner>/<repo>/pull/<number>"
      }
    ]
  }
  ```

- Use `isArtifact: true` for PRs created or modified in this session; use `isArtifact: false`
  only for PRs merely referenced. Batch several PRs (app + submodule) in one call.
- Link every PR, not just the main one. A merged submodule PR is still linked.
- Do not wait for the end of the task to link. Link immediately, and re-link any PR that was
  created outside the current turn but belongs to the work (for example after a restart).
- Before finishing a turn that created or updated a PR, verify it is in the chat artifacts
  (`list_artifacts_and_references` if unsure). If it is missing, add it before replying.
- In the final reply, include the PR URL as a Markdown link and state that it was linked to the
  chat.

### Never merge a pull request yourself

- Merging a pull request is the user's decision alone. The assistant must **never** merge a PR
  it opened or any other PR, nor enable auto-merge, no matter how green the checks are, how
  obvious the fix is, or how the user phrased the request.
- This bans every route to a merge: `gh pr merge`, `gh api`/GraphQL `mergePullRequest`,
  `enablePullRequestAutoMerge`, the GitHub MCP `merge_pull_request` tool, the GitHub Pull
  Requests view "Merge" button, and pushing straight to the base branch to bypass review.
- Do not enable auto-merge or arm a merge queue entry either: that is still deciding to merge.
- After the PR is created (or updated) and linked, stop and report its status: checks, review
  state, mergeability and URL. Wait for the user to merge it and say so. Only then can
  post-merge work (cleanup, follow-ups, deleting the branch) start.
- If asked to "get it merged" or "finish it", the most you may do is make the PR ready: fix
  checks, resolve conflicts, request review. The merge click stays with the user.

### After creation

- Rebases, force-pushes and follow-up commits on the PR branch keep the existing link; mention
  the new head commit in the reply.
- If the PR tooling is unavailable or the user declines the approval, stop and report the
  exact blocker (branch and commit already pushed) instead of falling back to another tool.