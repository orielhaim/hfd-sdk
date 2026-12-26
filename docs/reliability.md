# Transport and recovery

## Client settings

| Option             | Default                 | Meaning                                                                                       |
| ------------------ | ----------------------- | --------------------------------------------------------------------------------------------- |
| `token`            | Required                | HFD bearer token for this environment, without an authorization scheme                        |
| `clientNumber`     | Required                | Positive integer up to eight digits                                                           |
| `environment`      | `"sandbox"`             | Choose `"production"` explicitly for the live service                                         |
| `timeoutMs`        | 15000                   | Deadline per attempt, including body reads                                                    |
| `readRetries`      | 2                       | Additional attempts for safe reads, from 0 to 5                                               |
| `maxResponseBytes` | 33554432                | Maximum response size in bytes before Base64 decoding                                         |
| `fetch`            | Runtime Fetch           | A function accepting a Request and optional RequestInit and returning a Promise of a Response |
| `baseUrl`          | Environment origin      | Explicit trusted HTTPS origin or HTTP loopback for tests                                      |
| `statusCatalog`    | Built-in static catalog | Optional private labels for this client                                                       |

A custom origin receives the same requests and credentials as the configured HFD service. Only set it to a trusted server you control. Paths, user information, query strings, fragments and the opposite environment's HFD origin are rejected. A supplied Fetch implementation must honor the request, initialization options, redirect policy and abort signal.

```ts
import { createHfdClient } from "hfd-sdk";

const hfd = createHfdClient({
  token,
  clientNumber,
  readRetries: 1,
  timeoutMs: 8000,
  fetch: (request, init) => fetch(request, init),
});

const shipment = await hfd.tracking.get("123456", {
  signal: AbortSignal.timeout(12000),
  timeoutMs: 4000,
});
```

Use a signal for an overall deadline covering retries and waits. An externally aborted signal, including `AbortSignal.timeout`, is reported as `aborted`. The SDK's own deadline is `timeout`. A custom Fetch that ignores cancellation can keep doing work even after the caller has received an error.

The SDK uses Ky with automatic retry and redirect following disabled. Only GET reads, status search and point search by address can be replayed. Network failures, timeouts, HTTP 408, 429, 500, 502, 503 and 504 qualify. Retries use exponential backoff with jitter. A valid `Retry-After` in seconds or HTTP date takes precedence. A requested wait over 30 seconds returns control immediately with `retryAfterMs` so a job queue can schedule it. Never treat a timeout or abort as proof that the server stopped processing.

## Inspect an error

All request and response validation failures, network errors and provider failures use `HfdError`. Use `kind`, `operation`, `httpStatus`, `field`, `retryable`, `retryAfterMs` and `outcome` to decide what to do. `retryable` describes the safety of another read and may be true after the SDK has used its configured allowance.

| Kind                                       | Examples                                                                                      |
| ------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `validation`                               | Invalid local field, HTTP 400 or 422, validation detail                                       |
| `authentication`, `authorization`          | HTTP 401 or 403                                                                               |
| `not-found`, `conflict`                    | HTTP 404 or 409, duplicate creation response                                                  |
| `business`                                 | Rejected operation in the body, including an HTTP 200 reply                                   |
| `rate-limit`                               | HTTP 429                                                                                      |
| `network`, `timeout`, `aborted`            | Transport interruption, per-attempt deadline or external cancellation                         |
| `malformed-response`, `response-too-large` | Invalid JSON, wrong file signature, mismatched identity, oversized response or invalid schema |
| `provider`                                 | Other HTTP errors, unexpected creation codes or contradictory results                         |

The default message omits URLs, request bodies, credentials, raw provider messages and account identifiers. The SDK does not log. `providerCode`, `providerMessage` and `existingShipmentNumber` are explicit, non-enumerable getters. A message may contain personal information. Only expose them to authorized operators. Keep tokens, random codes, proof, input objects and `raw` out of logs and error monitoring. Redact path segments and query strings at any proxy as well.

| Outcome    | Interpretation                                   |
| ---------- | ------------------------------------------------ |
| `not-sent` | Local validation or cancellation before dispatch |
| `read`     | A read failed without submitting a mutation      |
| `rejected` | HFD supplied rejection evidence                  |
| `unknown`  | A write may have taken effect. Reconcile first   |

No write is retried automatically. This includes create, update, DELETE, uploads, status reporting and partner operations. A malformed success, a lost connection, an in-flight cancellation, a server error or a conflicting acknowledgment can leave the outcome unknown.

## Creation recovery

HFD's reviewed contracts provide no idempotency header. Keep a stable `reference2`, enforce local uniqueness for your own intent, and record the attempt date in the provider's calendar before dispatch. Do not reuse a reference for unrelated parcels.

```ts
import { HfdError, type CreateShipment, type HfdClient } from "hfd-sdk";

async function submit(
  hfd: HfdClient,
  request: CreateShipment & { reference2: string },
  attemptedOn: string,
) {
  try {
    return {
      kind: "created" as const,
      result: await hfd.shipments.create(request),
    };
  } catch (error) {
    if (!(error instanceof HfdError) || error.outcome !== "unknown")
      throw error;

    const reference2 = request.reference2;
    return hfd.shipments.reconcileCreation(
      error.existingShipmentNumber
        ? { reference2, shipmentNumber: error.existingShipmentNumber }
        : { reference2, createdOn: attemptedOn },
    );
  }
}
```

The helper performs reads only. Give it the second reference plus one of three selectors.

- `shipmentNumber` reads a known candidate, such as the one returned with a duplicate error.
- `prefixedReference` uses the exact account-enabled identifier. Confirm its construction with HFD.
- `createdOn` searches that date for online registration code 5 by default. Set `statusCode` if your account uses a different creation event. Distinct candidate numbers are counted after exact reference matching. Repeated events for the same shipment count once.

A single candidate still needs authenticated detail matching the configured customer number, second reference and the requested number or echoed prefixed reference. `kind: "matched"` identifies a shipment. Check the returned direction, service, cancellation flags and other relevant facts before completing your workflow. A match can be a shipment that was later cancelled. `kind: "unresolved"` gives `not-found`, `ambiguous` or `identity-mismatch`. An empty search may mean that the event is not indexed yet. Escalate or recheck later. The SDK never creates a replacement to test the outcome.

Create codes 500, 600 and 1000 can indicate an earlier or concurrent request. They produce `conflict` with `outcome: "unknown"`. Code 0 also appears in the provider's error table. The SDK requires a positive shipment number and checks for contradictory errors before accepting a creation result. Use `creationErrors` to display an SDK explanation of a known code.

After an uncertain cancellation, fetch the original shipment by its shipment number, check the account and random code, and inspect `cancelled`. A stale or incomplete record is not permission to repeat the deletion. Other writes need the applicable account-specific verification.
