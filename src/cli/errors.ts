import {
  AuthenticationError,
  NotFoundError,
  RateLimitError,
  SentiSenseError,
} from "../errors.js";
import { INVALID_ARGUMENT } from "../pathSegment.js";

/**
 * Exit codes.
 *
 * The point of having six instead of one is that a script can branch without parsing prose:
 * 3 means fix your key, 5 means back off and retry, 4 means the symbol is wrong.
 */
export const EXIT = {
  OK: 0,
  ERROR: 1,
  USAGE: 2,
  AUTH: 3,
  NOT_FOUND: 4,
  RATE_LIMIT: 5,
  NETWORK: 6,
} as const;

export const EXIT_TABLE: Array<[number, string]> = [
  [EXIT.OK, "success"],
  [EXIT.ERROR, "API error, including a request the API rejected as invalid"],
  [EXIT.USAGE, "bad usage, caught before any request was sent"],
  [EXIT.AUTH, "missing or rejected API key"],
  [EXIT.NOT_FOUND, "no data for that symbol or identifier"],
  [EXIT.RATE_LIMIT, "rate limited, or the monthly request allowance is used up"],
  [EXIT.NETWORK, "network failure or timeout"],
];

export const KEY_URL = "https://app.sentisense.ai/get-api-key";
export const PRICING_URL = "https://app.sentisense.ai/pricing";

/** Error code of the monthly-allowance 429. It carries no Retry-After: waiting a minute cannot clear it. */
export const QUOTA_EXCEEDED = "quota_exceeded";

/**
 * The account's plan does not carry market prices through the API. The key is fine: a new one gets the
 * same answer.
 */
export const MARKET_PRICES_NOT_INCLUDED = "market_price_data_app_only";

/**
 * Codes a temporary key from `sentisense init` can get back. The way past each one is keeping the
 * key (the link init printed with it) or running `init --new`, never waiting a minute.
 */
export const KEY_LIMIT_REACHED = "key_limit_reached";
export const KEY_EXPIRED = "key_expired";
export const KEY_NOT_KEPT = "key_not_kept";

const KEEP_HINT =
  "keep the key with the keep link (in the message above, or the one sentisense init printed with the key), then run it again.";

/** A mistake in how the command was invoked. Never reaches the network. */
export class CliUsageError extends Error {
  hint?: string;

  constructor(message: string, hint?: string) {
    super(message);
    this.name = "CliUsageError";
    this.hint = hint;
  }
}

/**
 * A symbol the API does not know.
 *
 * Distinct from {@link NotFoundError} because it is something the CLI concluded rather than
 * something the server said: most endpoints answer an unknown symbol with an empty `200`, so
 * this is raised after a verification lookup on an empty result.
 */
export class UnknownTickerError extends Error {
  ticker: string;

  constructor(ticker: string) {
    super(`unknown ticker "${ticker}".`);
    this.name = "UnknownTickerError";
    this.ticker = ticker;
  }
}

/**
 * A search that ran and matched nothing.
 *
 * Same exit code as an unknown ticker, because to a script both mean "the thing you named
 * is not here". Separate from {@link UnknownTickerError} only so the advice can talk about
 * spellings rather than about canonical symbols.
 */
export class NoMatchError extends Error {
  query: string;
  hint: string;

  constructor(query: string, hint: string) {
    super(`nothing matches "${query}".`);
    this.name = "NoMatchError";
    this.query = query;
    this.hint = hint;
  }
}

/**
 * A command-level failure that already knows its exit code and its next step. Used where the
 * generic classification below would give the wrong advice.
 */
export class CliCommandError extends Error {
  exitCode: number;
  hint: string;

  constructor(message: string, hint: string, exitCode: number = EXIT.ERROR) {
    super(message);
    this.name = "CliCommandError";
    this.hint = hint;
    this.exitCode = exitCode;
  }
}

/** No key was resolved from a flag, the environment, or the config file. */
export class MissingKeyError extends Error {
  constructor() {
    super("no API key configured.");
    this.name = "MissingKeyError";
  }
}

export interface ErrorReport {
  exitCode: number;
  lines: string[];
}

/**
 * One line saying what went wrong, one saying what to do about it.
 *
 * Both go to stderr, so a caller piping stdout still gets clean output or clean JSON.
 */
export function describeError(
  error: unknown,
  debug: boolean,
  command?: string,
): ErrorReport {
  const report = classify(error, command);
  if (debug && error instanceof Error && error.stack) {
    report.lines.push(error.stack);
  }
  return report;
}

function classify(error: unknown, command?: string): ErrorReport {
  if (error instanceof MissingKeyError) {
    return {
      exitCode: EXIT.AUTH,
      lines: [
        "error: no API key configured.",
        `next: run "sentisense auth <key>", or set SENTISENSE_API_KEY. Get a key at ${KEY_URL}`,
      ],
    };
  }

  if (error instanceof UnknownTickerError) {
    return {
      exitCode: EXIT.NOT_FOUND,
      lines: [
        `error: ${error.message}`,
        "next: check the symbol. Use canonical tickers, for example GOOGL rather than GOOG and BRK.B rather than BRK-B.",
      ],
    };
  }

  if (error instanceof NoMatchError) {
    return {
      exitCode: EXIT.NOT_FOUND,
      lines: [`error: ${error.message}`, `next: ${error.hint}`],
    };
  }

  if (error instanceof CliCommandError) {
    return {
      exitCode: error.exitCode,
      lines: [`error: ${error.message}`, `next: ${error.hint}`],
    };
  }

  if (error instanceof CliUsageError) {
    return {
      exitCode: EXIT.USAGE,
      lines: [
        `error: ${error.message}`,
        `next: ${error.hint ?? 'run "sentisense --help" for the command list.'}`,
      ],
    };
  }

  if (error instanceof AuthenticationError && error.code === KEY_EXPIRED) {
    // While the key can still be kept, the server names the link: keeping brings the same key back.
    const keepable = /\/keep-key\b/.test(error.message);
    return {
      exitCode: EXIT.AUTH,
      lines: [
        `error: ${error.message}`,
        keepable
          ? "next: open the keep link above and sign in; the same key works again with nothing in the project to change."
          : `next: run "sentisense init --new" for a new key, or get one at ${KEY_URL}`,
      ],
    };
  }

  if (error instanceof AuthenticationError && error.code === KEY_NOT_KEPT) {
    return { exitCode: EXIT.AUTH, lines: [`error: ${error.message}`, `next: ${KEEP_HINT}`] };
  }

  if (error instanceof AuthenticationError && error.code === MARKET_PRICES_NOT_INCLUDED) {
    return {
      exitCode: EXIT.ERROR,
      lines: [
        `error: ${error.message}`,
        "next: the API key works; commands that do not need a price, such as sentiment, run as usual.",
      ],
    };
  }

  if (error instanceof AuthenticationError) {
    return {
      exitCode: EXIT.AUTH,
      lines: [
        `error: the API key was rejected (${error.status ?? 401}): ${error.message}`,
        `next: check the stored key with "sentisense auth", or get a new one at ${KEY_URL}`,
      ],
    };
  }

  if (error instanceof NotFoundError) {
    return {
      exitCode: EXIT.NOT_FOUND,
      lines: [
        `error: not found: ${error.message}`,
        'next: check the symbol. Use canonical tickers, for example GOOGL rather than GOOG.',
      ],
    };
  }

  if (error instanceof RateLimitError && error.code === KEY_LIMIT_REACHED) {
    return { exitCode: EXIT.RATE_LIMIT, lines: [`error: ${error.message}`, `next: ${KEEP_HINT}`] };
  }

  if (error instanceof RateLimitError) {
    // Two different 429s share this class. The per-minute limit clears after Retry-After;
    // the monthly allowance does not clear until the month turns, so telling the caller to
    // wait a minute would send a script into a retry loop that cannot succeed.
    if (error.code === QUOTA_EXCEEDED) {
      return {
        exitCode: EXIT.RATE_LIMIT,
        lines: [
          `error: monthly request allowance used up: ${error.message}`,
          `next: the free monthly allowance resets at the start of next month, so running it again before then will not help. PRO has no monthly cap: ${PRICING_URL}`,
        ],
      };
    }
    const wait = error.retryAfter ? Math.ceil(error.retryAfter) : 60;
    return {
      exitCode: EXIT.RATE_LIMIT,
      lines: [
        `error: rate limited: ${error.message}`,
        `next: wait ${wait} seconds and run it again. The CLI does not retry for you.`,
      ],
    };
  }

  if (error instanceof SentiSenseError && error.code === INVALID_ARGUMENT && error.status === undefined) {
    // A path argument the SDK refused before sending anything ("", ".", ".."): a usage error,
    // never a network one, so a script that retries network failures does not retry a typo.
    return {
      exitCode: EXIT.USAGE,
      lines: [`error: ${error.message}`, "next: check the value you passed; it cannot be empty, \".\" or \"..\"."],
    };
  }

  if (error instanceof SentiSenseError) {
    // The client wraps a failed fetch and an aborted request in a bare error with no status,
    // which is the only reliable way to tell "never got a response" from "got a bad one".
    if (error.status === undefined) {
      return {
        exitCode: EXIT.NETWORK,
        lines: [
          `error: could not reach the API: ${error.message}`,
          'next: check the network and the base URL, then run "sentisense health".',
        ],
      };
    }
    // A 4xx that got this far is the request itself being wrong: an unknown field, a value
    // out of range, a malformed date. Sending the caller to check the service wastes their
    // time on the one class of failure that retrying cannot fix. The server's own message is
    // usually specific, so the hint's job is only to say where to look next.
    //
    // The exit code stays 1 rather than 2 on purpose: 2 means the CLI rejected the input
    // before spending anything, and that distinction is worth keeping.
    if (error.status !== undefined && error.status >= 400 && error.status < 500) {
      const help = command ? `sentisense help ${command}` : "sentisense --help";
      return {
        exitCode: EXIT.ERROR,
        lines: [
          `error: the API rejected the request (${error.status}): ${error.message}`,
          `next: check the flags and values you passed. Run "${help}" for the accepted fields and examples.`,
        ],
      };
    }

    return {
      exitCode: EXIT.ERROR,
      lines: [
        `error: request failed (${error.status}): ${error.message}`,
        'next: run "sentisense health" to check the service, then try again.',
      ],
    };
  }

  const message = error instanceof Error ? error.message : String(error);
  return {
    exitCode: EXIT.ERROR,
    lines: [
      `error: ${message}`,
      "next: run the same command with --debug for the stack trace.",
    ],
  };
}
