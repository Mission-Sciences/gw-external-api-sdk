# Bug Signal: Profile Normalization — gwId=undefined entityType=unknown

## Slug

`profile-normalization`

## Observed (Integration Test — 2026-12-08, dev, v0.1.4)

```
profile[0] gwId=undefined entityType=unknown keys=error,scrapedAt
```

When `result.profiles()` is consumed after a successful query, the first profile shows:

- `gwId=undefined` — the `gwId` field is not being mapped from the raw record
- `entityType=unknown` — the entity type falls through to the default `'unknown'`
- Visible keys include `error` and `scrapedAt` — suggesting the raw record shape does not match what `recordToProfile()` in `src/modules/queries.ts` expects

## Hypothesis

`recordToProfile()` in `src/modules/queries.ts` reads field names that differ from the actual raw record shape:

```typescript
const gwId = typeof record['gwId'] === 'string' ? record['gwId'] : undefined;
const entityType = typeof record['entityType'] === 'string' ? record['entityType'] : 'unknown';
```

The raw record returned from the dev API may use different field names, for example:

- `gw_id` instead of `gwId`
- `entity_type` instead of `entityType`
- `_gwId` or a nested structure

The presence of `error` and `scrapedAt` as the only visible keys supports this: those are likely the actual top-level keys in the raw record, while the expected mapped keys (`gwId`, `entityType`) are either absent or nested differently.

## Reproduction

1. Configure the SDK against the dev environment with a valid API key.
2. Run a query that returns at least one profile.
3. Iterate `result.profiles()` and log `gwId`, `entityType`, and `Object.keys(profile)` for the first result.
4. Observe `gwId=undefined`, `entityType=unknown`, and keys that do not include `gwId` or `entityType`.

## Affected Code

- `src/modules/queries.ts` — `recordToProfile()` function (field name assumptions)

## Impact

All profile results have unmapped identity fields, making the SDK unusable for any consumer that depends on `gwId` or `entityType`.

## Next Steps

1. Inspect the raw record shape returned from the dev API (log `record` before mapping).
2. Update `recordToProfile()` to match the actual field names or add a normalization layer.
3. Add a unit test with a fixture matching the real raw record shape.
