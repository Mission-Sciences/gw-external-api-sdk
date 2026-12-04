# Pact Consumer Contract: gw-external-api-sdk → gw-external-api

**Consumer**: `gw-external-api-sdk`
**Provider**: `gw-external-api`
**Pact spec**: v3
**Output file**: `pact/pacts/gw-external-api-sdk-gw-external-api.json`

---

## Eleven interactions to cover

| # | Method | Path | Interaction description | Provider state | Task |
|---|--------|------|-------------------------|----------------|------|
| 1 | POST | `/v1/token` (or `/v1/account/balance` as auth proof) | Account balance — proves credential exchange | account has a balance | T-04 |
| 2 | GET | `/v1/taxonomy/entity-types` | List entity types | taxonomy is available | T-05 |
| 3 | POST | `/v1/entities/identify` | Identify a person mention | entity registry is available | T-06 (exists) |
| 4 | POST | `/v1/directions` | Get directions for a resolved entity | a resolved person entity exists | T-07 (exists) |
| 5 | GET | `/v1/directions` | List direction templates for entity type | taxonomy is available | T-07 (new) |
| 6 | POST | `/v1/datasets/{id}/queries/estimate` | Estimate query cost | dataset is accessible | T-08 (exists) |
| 7 | POST | `/v1/queries` | Submit a dataset query | account has sufficient balance | T-09 (exists) |
| 8 | GET | `/v1/queries/{id}` | Poll query status (completed) | query is completed | T-09 (exists) |
| 9 | GET | `/v1/queries/{id}/results` | Fetch result records | query is completed with results | T-10 (exists) |
| 10 | GET | `/v1/queries/{id}/profiles` | Fetch profile records | query is completed with profiles | T-10 (new) |
| 11 | GET | `/v1/queries/{id}/files` | Fetch file references | query is completed with files | T-10 (new) |

---

## Interactions 1–11: request/response shapes

### 1. Account balance (auth proof)

```
GET /v1/account/balance
Authorization: Bearer <token>

200 {
  orgId: string,
  available: number,
  reserved: number,
  total: number
}
```

### 2. List entity types (new)

```
GET /v1/taxonomy/entity-types
Authorization: Bearer <token>

200 {
  entityTypes: [
    { type: string, label: string, identifiable: boolean, category: string }
  ]
}
```

### 5. GET /v1/directions (new — entity-type-level directions)

```
GET /v1/directions?entityType=person
Authorization: Bearer <token>

200 {
  directionTemplate: {
    entityType: string,
    entitySubtype: string,
    predicateBindings: [
      { predicate: string, bindings: [...] }
    ]
  }
}
```

### 10. GET /v1/queries/{id}/profiles (new)

```
GET /v1/queries/qry_01JTEST001/profiles
Authorization: Bearer <token>

200 {
  queryId: string,
  profileCount: number,
  profiles: [
    { gwId: string, entityType: string, attributes: {...} }
  ],
  nextCursor?: string
}
```

### 11. GET /v1/queries/{id}/files (new)

```
GET /v1/queries/qry_01JTEST001/files
Authorization: Bearer <token>

200 {
  queryId: string,
  files: [
    { fileId: string, mimeType: string, url: string, expiresAt: string, sizeBytes?: number }
  ]
}
```

---

## Implementation approach

Each Pact interaction is defined in a `tests/pact/*.pact.test.ts` file using `PactV3` from `@pact-foundation/pact`. The `HttpClient._injectToken(token)` helper pre-seeds the token cache so Pact tests do not need to mock OIDC discovery.

```typescript
// Pattern for each test file
import { PactV3, MatchersV3 } from '@pact-foundation/pact';
import { HttpClient } from '../../src/http/client.js';

const { like, string, eachLike } = MatchersV3;

const provider = new PactV3({
  consumer: 'gw-external-api-sdk',
  provider: 'gw-external-api',
  dir: 'pact/pacts',
  logLevel: 'warn',
});

it('interaction description', async () => {
  await provider
    .given('provider state')
    .uponReceiving('interaction description')
    .withRequest({ method: 'GET', path: '/v1/...', headers: { Authorization: like('Bearer token') } })
    .willRespondWith({ status: 200, body: like({...}) })
    .executeTest(async (mockServer) => {
      const client = new HttpClient(mockServer.url, 'cid', 'secret', 0);
      client._injectToken('test-token');
      // call SDK method against mockServer.url, assert result
    });
});
```
