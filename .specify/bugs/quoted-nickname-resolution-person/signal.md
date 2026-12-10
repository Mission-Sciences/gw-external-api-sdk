# Bug signal: Quoted nicknames in subject descriptions cause missed person resolution

## Signal source
- Kind: text
- Reference: feedback/12262026-1.md item #3
- Environment: development (GW dev environment, external SDK integration)
- Release: v0.1.8
- Frequency: Reproduced in live integration runs; examples include quoted nickname inputs
- Captured: 2026-12-10 by speckit.gw.bug-intake (PII redacted at capture)

## Symptom

**Observed:** Passing a subject description with a quoted nickname (e.g., `[REDACTED:name] "[REDACTED:nickname]" [REDACTED:name]`) to `gw.subjects.identify()` causes missed person resolution or an identify error. The API fails to strip or normalize the quoted portion before resolving.

**Expected:** Quoted nicknames should be stripped or normalized during resolution so the entity is correctly identified from the canonical name alone.

**User note:** A similar quoting issue was fixed previously but has either regressed or this is a related but distinct case involving a different quoting pattern. It needs to be fixed.

## Evidence

**Input pattern observed (redacted):**
```
[REDACTED:name] "[REDACTED:nickname]" [REDACTED:name], [REDACTED:role]
```

**Result:** `identify()` returns empty entities or throws an error rather than returning the person.

**Comparison to known pattern:** A prior fix addressed a similar quoting/normalization issue. The current regression either: (a) reintroduced the same code path, or (b) is a related but separate variant affecting a different tokenization step (the previous fix may have handled single quotes or parenthetical nicknames, while this case uses double-quoted nicknames inline).

## Reproduction hints

1. Call `gw.subjects.identify('[REDACTED:firstname] "[REDACTED:nickname]" [REDACTED:lastname], [REDACTED:role]')` — well-known public figure with a widely used quoted nickname.
2. Observe: `entities` is empty or the call throws.
3. Call `gw.subjects.identify('[REDACTED:firstname] [REDACTED:lastname], [REDACTED:role]')` without the nickname — observe correct entity returned.
4. Confirm the diff is the quoted nickname.

## Related
- feedback/12262026-1.md item #3
- Prior fix: directions-operationid-fallback bug (may share normalization code path — verify)
- `.specify/bugs/directions-operationid-fallback/` — check if identify normalization was touched there
