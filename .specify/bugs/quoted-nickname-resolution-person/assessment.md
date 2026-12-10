# Assessment: Quoted nicknames in subject descriptions cause missed person resolution

## Signal
`.specify/bugs/quoted-nickname-resolution-person/signal.md`

## Current code path

`SubjectsModuleImpl.identify()` in `src/modules/subjects.ts` (lines 64–90) passes the
caller-supplied `text` parameter **verbatim** to `POST /v1/entities/identify`:

```typescript
const resp = await this.http.request<IdentifyResponse>('POST', '/v1/entities/identify', {
  body: {
    text,            // ← no normalization before this point
    createMissing: options?.createEntities === true,
  },
});
```

No normalization layer exists anywhere in the SDK today. The API receives the raw string
including any double-quoted inline tokens.

## Root cause

The GW entity resolution pipeline tokenises the input text into name parts. A description
of the form `Firstname "Nickname" Lastname, Role` contains a double-quoted token between
the first and last name parts. The quotes are not part of the canonical name and confuse
the NER tokeniser, causing it to miss the person or return empty entities.

The signal notes a prior fix may have handled a related quoting pattern (single quotes or
parenthetical nicknames). This case is distinct: double-quoted mid-string tokens, e.g.:

```
John "Bubba" Smith, CEO          → should be normalised to → John Smith, CEO
```

## Hypotheses

**H1 (confirmed from signal reproduction):** The API tokeniser does not strip
double-quoted inline nicknames. The SDK must normalise the input before sending.

**H2 (not applicable):** A prior normalization layer was removed or regressed. Inspection
of the code confirms no such layer ever existed for double-quoted nicknames. This is a
net-new gap.

## Reproduction test

The following assertion captures the regression — it should fail before the fix and pass
after:

```typescript
// In subjects.identify test suite:
it('strips a quoted nickname before sending to the API', async () => {
  let capturedText: string | undefined;
  vi.stubGlobal('fetch', vi.fn().mockImplementation((url: string, init?: { body?: string }) => {
    if (url.includes('/v1/entities/identify')) {
      capturedText = JSON.parse(init?.body ?? '{}').text;
      return Promise.resolve(ok({ entities: [], meta: {} }));
    }
    // ... auth mocks ...
  }));
  const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
  await gw.subjects.identify('John "Bubba" Smith, CEO');
  expect(capturedText).toBe('John Smith, CEO');
});
```

## Fix approach

Add `normalizeSubjectDescription(input: string): string` in a new file
`src/lib/normalize.ts`. Apply it to `text` inside `identify()` before the API call.

### Normalization rule

Strip a double-quoted single-word token that is **flanked** by name words on both sides:

- **Left flank**: a word character (`\w`) must immediately precede the space before the
  opening quote — ensures the token is not at the start of the string.
- **Right flank**: whitespace must immediately follow the closing quote — ensures there is
  a word after the token (it is genuinely mid-name, not a trailing label).
- **Single word only**: the content between quotes must be `\w+` (no spaces inside).

Regex: `/(?<=\w)\s+"(?:\w+)"(?=\s)/g`

After stripping all matching tokens, collapse any resulting double spaces and trim.

### Implementation sketch

```typescript
// src/lib/normalize.ts
export function normalizeSubjectDescription(input: string): string {
  if (!input) return input;
  const stripped = input.replace(/(?<=\w)\s+"(?:\w+)"(?=\s)/g, '');
  return stripped.replace(/\s{2,}/g, ' ').trim();
}
```

```typescript
// src/modules/subjects.ts — inside identify()
import { normalizeSubjectDescription } from '../lib/normalize.js';
// ...
const resp = await this.http.request<IdentifyResponse>('POST', '/v1/entities/identify', {
  body: {
    text: normalizeSubjectDescription(text),
    createMissing: options?.createEntities === true,
  },
});
```

## Edge cases

| Input | Expected output | Reasoning |
|-------|----------------|-----------|
| `'John "Bubba" Smith, CEO'` | `'John Smith, CEO'` | Standard nickname — stripped |
| `'John Smith, CEO'` | `'John Smith, CEO'` | No quotes — unchanged |
| `'"Acme" Corp'` | `'"Acme" Corp'` | Quote at start of string — no left-flank word, NOT stripped |
| `'John "Bubba" "Billy" Smith'` | `'John Smith'` | Multiple nicknames — both stripped |
| `''` | `''` | Empty — unchanged |
| `'John "Big Man" Smith'` | `'John "Big Man" Smith'` | Multi-word inside quotes — `\w+` doesn't match space, NOT stripped |
| `'John "Bubba", CEO'` | `'John "Bubba", CEO'` | No word after nickname (comma follows) — right-flank `(?=\s)` fails, NOT stripped; conservative |

## Decision

Fix belongs in the SDK. The API's NER tokeniser receives the text as-is; we cannot change
the API. The SDK is the correct normalization layer for this client-side hygiene step.
Callers should not need to pre-process their own inputs.

## Files affected

- `src/lib/normalize.ts` — new file (pure function, no dependencies)
- `src/modules/subjects.ts` — import `normalizeSubjectDescription`, apply in `identify()`
- `tests/modules.test.ts` — add unit tests for `normalizeSubjectDescription` and an
  integration test capturing the normalized body in `subjects.identify`
