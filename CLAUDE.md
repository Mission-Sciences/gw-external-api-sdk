# gw-external-api-sdk - Claude Code

<!-- speckit:begin -->
<!-- Rendered by gw-agents scripts/speckit-sync.sh from templates/repo/CLAUDE.md.tpl. Edit the template, not this block; text outside the block belongs to this repository. -->
## Spec Kit in gw-external-api-sdk

The agent guidance for this repository (workflows, extensions, hooks, validation gate, push gates, cross-repo rules, Jira) is in AGENTS.md, imported here:

@AGENTS.md

Claude Code specifics:

- Spec Kit commands are skills named with hyphens: `/speckit-specify`, `/speckit-bug-assess`, `/speckit-gw-bug-intake`. AGENTS.md uses the dotted opencode form (`speckit.bug.assess`).
- Task commands are skills of the same name: `/worktree`, `/local-gate`, `/jira`, `/gw-test-data`.
- `specify workflow run` uses the repository's initialized integration; add `-i integration=claude` to run it in Claude Code.
- The Atlassian and Sentry MCP servers are OAuth remote servers in `${PROJECT_ROOT}/.mcp.json`; authenticate each once with `/mcp`.
- User-level Claude Code hooks (installed by gw-agents `update.sh`) guard Bash calls:

| Event | Matcher | Purpose |
|-------|---------|---------|
| `PreToolUse` | `Bash` | pre-command guard (includes the fly CLI guard) |
| `PreToolUse` | `Bash` | REST skills must run from PROJECT_ROOT |
| `PreToolUse` | `Bash` | blocks out-of-band multi-repo create_issue.ts calls |
<!-- speckit:end -->
