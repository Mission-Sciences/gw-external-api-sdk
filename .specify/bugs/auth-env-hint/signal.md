# Bug signal: auth-env-hint

**Source:** Eval harness run against v0.1.3, 2026-12-08
**Slug:** auth-env-hint

## Observed behaviour

When an integrator uses dev credentials against the prod endpoint (or vice
versa), the SDK throws:

```
Token exchange failed (400): invalid_client
```

The error contains no actionable information — it does not name the environment
that was attempted, does not explain that credentials are environment-scoped,
and does not suggest how to fix the problem.

## Reproduction

Eval agent reported: "Following the setup default [prod] produced
TOKEN_EXCHANGE_FAILED with invalid_client; changing only the environment to dev
made the same credentials work."

## Impact

An integrator following the default Quick Start (which omits `environment:`)
will silently hit prod. If their credentials were issued for dev, they receive a
cryptic `invalid_client` with no path forward.

## Root cause (hypothesis)

`HttpClient.exchangeToken()` constructs its `AuthError` message from the HTTP
status and response body alone. The environment label is resolved in
`GeneralWisdom` (via `BASE_URLS`) but is never passed down to `HttpClient`, so
it cannot be surfaced in the error.

## Fix plan

1. Pass the resolved environment label (or the custom `address:` value) into
   `HttpClient` as a constructor parameter.
2. Include the label and a credential-scoping hint in `AuthError` thrown from
   `exchangeToken()`.
3. Add an environment-scoping warning to `AGENT_SETUP.md` configuration
   reference.
4. Add a matching comment to the README Quick Start constructor example.
