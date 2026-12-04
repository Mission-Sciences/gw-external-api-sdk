
## GW rules for this assessment

These rules extend the steps above and win where they are stricter.

### Same signal again

- Before choosing a slug, run `.specify/extensions/gw/scripts/bash/bug-slug.sh "<signal>"`. When it prints `"existing": true`, the signal was assessed before: use that slug, do not create a `-2` directory, and leave `assessment.md` and the reproduction untouched unless the user supplied new evidence. Report the existing assessment and write nothing, so the publish step finds nothing to commit.

### Signal source

- When `.specify/bugs/<slug>/signal.md` exists (written by `speckit.gw.bug-intake`), use that slug and treat `signal.md` as the bug report. Do not refetch the source; it was redacted at capture.
- Add a `## Signal source` section to `assessment.md` right after the summary: the source kind (`sentry`, `jira`, `feedback`, `recording` or `text`), its identifier or link, the environment (`local`, `development` or `production`), the release, and the event count or report date when known.
- Never copy personal data (names, emails, phone numbers, street addresses, tokens, session ids) from the source into the assessment. Refer to people by role, for example "the reporting user".

### Reproduction first

- Before any root-cause work, build a **red-capable reproduction command**: one deterministic, agent-runnable command (preferably a failing test in the repo's own runner) that exits non-zero because of this bug. Write it in a `## Reproduction` section with the environment, inputs, and observed versus expected result.
- Run it and record that you **observed it red**. A reproduction that was never run, or that passes, does not count.
- If no red-capable reproduction can be built, record what was tried, set the verdict to `needs-info`, and stop before remediation. Never present an unreproduced root cause as confirmed.
- When the code is hard to reproduce or instrument (no seam for a test, hidden global state), report that as a finding in its own `### Seam quality` subsection.

### Ranked hypotheses

- Write a `## Hypotheses` section with 3 to 5 falsifiable hypotheses, ranked most likely first. Each one names the code location (file and symbol), a **prediction** (what you will observe if it is true), and a **kill experiment** (the cheapest check that would rule it out).
- Run the kill experiments in rank order and record each result. The remediation addresses only the hypothesis that survived, and the reproduction command must turn green after the fix.
- Temporary debug logging is tagged `[DEBUG-<slug>]` so it can be found with one search, and all of it is removed before the fix is committed.
