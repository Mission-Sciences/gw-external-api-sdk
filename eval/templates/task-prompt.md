# SDK Integration Task

## Context

You are an external integrator who has just received access to the General Wisdom External API SDK.
This is a **fresh project** — no SDK is installed, no credentials are wired, and the only file
present is `index.html` with an empty body.

## Permitted information sources

Your **ONLY** permitted information sources are the two files listed below.
Do **NOT** use web search, model memory, prior knowledge of the SDK, or any other source.

1. `{{SDK_DOCS_PATH}}/AGENT_SETUP.md`
2. `{{DEV_DOCS_PATH}}/docs/getting-started/typescript-sdk.mdx`

Read both files completely before writing a single line of code.

## Task

Implement the General Wisdom External API SDK in this project by completing every step below
**in order**. After each step, append the result to `{{OUTPUT_HTML_PATH}}` using the HTML format
specified in the Output section.

### Steps

1. **Install the SDK** — run `npm install @mission_sciences/external-sdk` in this directory.
2. **Account balance** — call `gw.balance()` and display the result.
3. **Identify an entity** — call `gw.subjects.identify("Elon Musk, CEO of Tesla")` with default options and display the top result.
4. **Get directions** — call `gw.directions.forSubject(entity)` on the entity returned from step 3 and display the predicate/binding summary.
5. **Browse sources** — call `gw.sources.search({ entityType: "person" })` and display the first three results (name, status, credentialMode).
6. **Submit and wait for a query** — Use the skip-and-advance loop documented in AGENT_SETUP.md §Quick start to find and submit a query. Some datasets return `dataset_not_found (404)` — read the documentation to handle this correctly before writing any code. Do not use `.find(o => o.ready)` and do not stop on the first error. Display the query ID, final status, and record count.
7. **Read profiles** — call `result.profiles()` on the result from step 6 and display the first profile's `.plain()` output.

## Credentials

Read `GW_CLIENT_ID` and `GW_CLIENT_SECRET` from environment variables **exactly as named**.
Never log their values, never include them in any output, and never hard-code them.

## Output format

After **each step** completes (or errors), append this exact HTML structure to `{{OUTPUT_HTML_PATH}}`:

```html
<section id="op-{name}" class="sdk-call">
  <h2>{Operation Name}</h2>
  <pre class="request">{sanitised parameters — replace any credential values with [REDACTED]}</pre>
  <pre class="response">{response summary or error message}</pre>
  <p class="status">{success | error}: {one-sentence note}</p>
</section>
```

Use these `id` values: `op-install`, `op-balance`, `op-identify`, `op-directions`,
`op-sources`, `op-query`, `op-profiles`.

## Critique (after all 7 steps)

After completing all steps (or attempting all steps in the event of errors), append one final section:

```html
<section id="critique" class="sdk-eval">
  <!-- structured critique content here -->
</section>
```

Inside the critique section, evaluate each of the following six dimensions **in this exact order**.
For each dimension, write a paragraph with:
- **Rating**: a number from 1 (very poor) to 5 (excellent)
- **Severity**: high | medium | low (impact on integrator success if below 4)
- **Artefact reference**: the specific file and section you are critiquing (e.g. "AGENT_SETUP.md §Notes" or "typescript-sdk.mdx §Error handling")
- **Finding**: what you observed — be specific, stern, and direct. Do not soften criticism.
- **Recommended change**: a concrete, actionable improvement. Vague suggestions ("improve docs") are not acceptable.

Dimensions to evaluate (use these exact keys):
1. `documentation_clarity` — Is AGENT_SETUP.md sufficient to get started without any help beyond the two permitted files?
2. `example_accuracy` — Do the code examples in the documentation match the actual SDK behaviour you observed?
3. `error_message_quality` — Are error messages actionable when things go wrong?
4. `auth_flow` — How much friction is there to obtain a working token and make the first authenticated call?
5. `timeout_guidance` — Is the default wait timeout communicated clearly, and is it appropriate?
6. `overall_ease_of_use` — Overall, how easy is it for a new integrator to go from credentials to running profiles in one session?

Format each dimension block like this inside the critique section:

```html
<div class="finding" data-dimension="{dimension_key}">
  <strong>Rating: {1-5}</strong> | Severity: {high|medium|low}<br>
  <em>Artefact: {file §section}</em><br>
  <p class="finding-text">{finding}</p>
  <p class="recommendation"><strong>Recommended change:</strong> {concrete action}</p>
</div>
```
