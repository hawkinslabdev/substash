import {
  GraphQLClient,
  type RequestDocument,
  type Variables,
} from "graphql-request";
import { STASH_URL, STASH_API_KEY, STASH_TIMEOUT_MS } from "astro:env/server";

// Configurable: dev-server warmup and busy Stash instances (scans) need more
// headroom than a fast LAN round-trip suggests.
const TIMEOUT_MS = STASH_TIMEOUT_MS;

const headers: Record<string, string> = STASH_API_KEY
  ? { ApiKey: STASH_API_KEY }
  : {};

const client = new GraphQLClient(`${STASH_URL}/graphql`, {
  headers,
  // Timeout signal stays live through the body read too: Stash can stall
  // after sending headers, and clearing the timer on headers hung us for
  // undici's 300 s body timeout.
  fetch: (url: RequestInfo | URL, options: RequestInit = {}) =>
    fetch(url instanceof URL ? url.toString() : url, {
      ...options,
      signal: options.signal ?? AbortSignal.timeout(TIMEOUT_MS),
    }),
});

// Circuit breaker: when Stash is busy (scanning/generating) every request
// hangs for the full timeout and SSR pages block on it, freezing navigation
// (issue #5). After a couple of consecutive connection failures we fail fast
// instead, and only let a single probe request through per cooldown window.
const BREAKER_THRESHOLD = 2;
const BREAKER_COOLDOWN_MS = 15_000;
let consecutiveFailures = 0;
let lastFailureAt = 0;
let probeInFlight = false;

function breakerIsOpen(): boolean {
  return consecutiveFailures >= BREAKER_THRESHOLD;
}

function recordSuccess() {
  consecutiveFailures = 0;
  probeInFlight = false;
}

function recordConnectionFailure() {
  consecutiveFailures += 1;
  lastFailureAt = Date.now();
  probeInFlight = false;
}

export async function stashRequest<T>(
  query: RequestDocument,
  variables?: Variables,
  // Background jobs (search sync) pass false: their timeouts must not make
  // user page loads fail fast
  { breaker = true }: { breaker?: boolean } = {},
): Promise<T> {
  if (breaker && breakerIsOpen()) {
    const cooledDown = Date.now() - lastFailureAt >= BREAKER_COOLDOWN_MS;
    if (!cooledDown || probeInFlight) {
      throw new StashConnectionError(
        "Stash is busy or unreachable — failing fast until it recovers",
      );
    }
    // One probe request per cooldown window checks whether Stash recovered
    probeInFlight = true;
  }

  try {
    const result = await client.request<T>(query, variables);
    if (breaker) recordSuccess();
    return result;
  } catch (err: unknown) {
    if (
      err instanceof DOMException &&
      (err.name === "AbortError" || err.name === "TimeoutError")
    ) {
      if (breaker) recordConnectionFailure();
      throw new StashConnectionError(
        `Stash request timed out after ${TIMEOUT_MS}ms`,
      );
    }
    // Surface the full error so it is visible in the server terminal
    if (err && typeof err === "object" && "response" in err) {
      // Stash answered (GraphQL-level error) — the connection itself is fine
      if (breaker) recordSuccess();
      const gqlErr = err as {
        response?: { errors?: unknown; status?: number };
      };
      console.error(
        "[stashRequest] GraphQL error: status:",
        gqlErr.response?.status,
        "errors:",
        JSON.stringify(gqlErr.response?.errors, null, 2),
        "variables:",
        JSON.stringify(variables, null, 2),
      );
    } else {
      if (breaker) recordConnectionFailure();
      console.error("[stashRequest] Network/unknown error:", err);
    }
    const cause = err instanceof Error ? err.message : String(err);
    throw new StashConnectionError(
      `Could not reach Stash at ${STASH_URL}: ${cause}`,
    );
  }
}

export class StashConnectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StashConnectionError";
  }
}
