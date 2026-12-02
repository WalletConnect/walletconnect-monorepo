/**
 * What an App Signature backend agrees to sign. The SDK hands the backend each outgoing message's
 * plaintext (`requestJson`), and a signature makes wallets show the app's verified domain (and
 * name and badge, once WalletConnect reviewed it) on it. Whoever can get a signature from the
 * backend borrows that identity, so the backend signs what the app meant to do, never whatever its
 * frontend asks.
 */

/** Sign v2 connection messages: the session proposal, and the authenticate request. */
export const SIGN_V2_CONNECT_METHODS = ["wc_sessionPropose", "wc_sessionAuthenticate"] as const;
/** The Sign v3 connection request. Its `cnx` is the request's `bindingPub`. */
export const SIGN_V3_CONNECT_METHOD = "wc_sessionCreate";
/** Session messages an app sends that carry no wallet request: safe to sign. */
export const DEFAULT_SESSION_METHODS = ["wc_sessionPing", "wc_sessionExtend"] as const;

/** What kind of message the backend is asked to sign. */
export type MessageKind =
  /** A connection: `wc_sessionPropose`, `wc_sessionAuthenticate` (Sign v2), `wc_sessionCreate` (v3). */
  | "connect"
  /** `wc_sessionRequest`: a request to the wallet, such as a signature or a transaction. */
  | "request"
  /** Another session message (`wc_sessionPing`, `wc_sessionExtend`, …). */
  | "session"
  /** A JSON-RPC response to the wallet (Sign v3 signs those too). */
  | "response";

/** One message the backend is asked to sign, parsed from the very string `sub` hashes. */
export interface SigningContext<User = unknown> {
  kind: MessageKind;
  /** The JSON-RPC method, e.g. `wc_sessionRequest`. Undefined for a response. */
  method?: string;
  /** The parsed JSON-RPC message. */
  message: Record<string, unknown>;
  /** For `wc_sessionRequest`: the wallet method, e.g. `eth_sendTransaction`. */
  walletMethod?: string;
  /** For `wc_sessionRequest`: the wallet method's params. */
  walletParams?: unknown;
  /** For `wc_sessionRequest`: the CAIP-2 chain, e.g. `eip155:1`. */
  chainId?: string;
  /**
   * Sign v3: the connection, copied into `cnx`: a decimal connectionId, or for `wc_sessionCreate`
   * the request's bindingPub. Undefined on Sign v2.
   */
  cnx?: string;
  /** `v3` when the SDK passed `cnx`, else `v2`. */
  protocol: "v2" | "v3";
  /** The domain being signed for (`iss`). */
  domain: string;
  /** The signed-in user, as the app passed it. Never undefined: unauthenticated calls are refused. */
  user: User;
}

/**
 * Decides one message: `true` signs it; `false` or a string (the reason, sent back to the
 * frontend) refuses it. Anything else refuses too, so a policy that forgets to answer fails closed.
 */
export type Policy<User = unknown> = (
  ctx: SigningContext<User>,
) => boolean | string | undefined | void | Promise<boolean | string | undefined | void>;

/** Decides one wallet method's params: `true` signs, a string or `false` refuses. */
export type MethodRule<User = unknown> =
  | true
  | ((params: unknown, ctx: SigningContext<User>) => boolean | string | undefined | void);

export interface BasicPolicyOptions<User = unknown> {
  /**
   * The wallet methods the app asks for, each `true` or a rule for its params. Any other method is
   * refused. Never list a method the app doesn't send: each one is something an attacker who
   * reaches the backend gets signed with the app's name.
   */
  methods: Record<string, MethodRule<User>>;
  /** CAIP-2 chains requests may target, e.g. `["eip155:1", "eip155:8453"]`. Default: any. */
  chains?: string[];
  /** Sign connection requests. Default `true`. */
  connect?: boolean;
  /** Other session messages to sign. Default {@link DEFAULT_SESSION_METHODS}. */
  sessionMethods?: readonly string[];
  /**
   * Sign the app's JSON-RPC responses (Sign v3 signs every message the app sends, its answers to
   * a wallet's ping, event or update included). Default `true`: a response asks the wallet for
   * nothing.
   */
  responses?: boolean;
}

/**
 * A policy from an allowlist: connections, the session messages in `sessionMethods`, responses,
 * and `wc_sessionRequest`s for `methods` only, each through its rule.
 */
export function basicPolicy<User = unknown>(options: BasicPolicyOptions<User>): Policy<User> {
  const {
    methods,
    chains,
    connect = true,
    sessionMethods = DEFAULT_SESSION_METHODS,
    responses = true,
  } = options;
  return (ctx) => {
    switch (ctx.kind) {
      case "connect":
        return connect || "this app doesn't sign connection requests";
      case "response":
        return responses || "this app doesn't sign responses";
      case "session":
        return (
          (ctx.method !== undefined && sessionMethods.includes(ctx.method)) ||
          `this app doesn't send ${ctx.method}`
        );
      case "request": {
        const method = ctx.walletMethod;
        if (!method || !Object.prototype.hasOwnProperty.call(methods, method)) {
          return `${String(method)} isn't one of the methods this app asks for`;
        }
        if (chains && !(ctx.chainId && chains.includes(ctx.chainId))) {
          return `chain ${String(ctx.chainId)} isn't one this app uses`;
        }
        const rule = methods[method];
        return rule === true ? true : rule(ctx.walletParams, ctx);
      }
    }
  };
}

const isAddress = (a: unknown): a is string =>
  typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a);
const lower = (a: string) => a.toLowerCase();

/** ERC-20 `transfer(address,uint256)`. */
export const ERC20_TRANSFER = "0xa9059cbb";
/** ERC-20 `approve(address,uint256)`. */
export const ERC20_APPROVE = "0x095ea7b3";

export interface EvmTransactionRuleOptions {
  /**
   * The app's own contracts: any call to them is signed. Lowercase or checksummed. Keep it to
   * contracts whose every function is safe for any user to be asked to call.
   */
  contracts?: string[];
  /** Addresses that may receive ETH or tokens besides the sender itself (and `contracts`). */
  recipients?: string[];
  /** Most wei a transaction may send. Default: no limit. */
  maxValue?: bigint;
  /**
   * Most tokens an ERC-20 `transfer` or `approve` may move, in base units, by token contract.
   * A token not listed has no limit.
   */
  maxTokenAmount?: Record<string, bigint>;
  /** Allow value to go to the sending account itself. Default `true`. */
  allowSelf?: boolean;
}

/**
 * A rule for `eth_sendTransaction`: calls to the app's `contracts`; ETH, ERC-20 transfers and
 * approvals only to the account itself, the app's contracts or `recipients`, within `maxValue`;
 * nothing else (no contract deployment, no other calldata).
 */
export function evmTransactionRule(options: EvmTransactionRuleOptions = {}): MethodRule {
  const contracts = new Set((options.contracts ?? []).map(lower));
  const recipients = new Set((options.recipients ?? []).map(lower));
  const allowSelf = options.allowSelf ?? true;
  const tokenLimits = new Map(
    Object.entries(options.maxTokenAmount ?? {}).map(([k, v]) => [lower(k), v]),
  );
  const recipientRefusal = (from: string, to: unknown, what: string) => {
    if (!isAddress(to)) return `${what} isn't an address`;
    const t = lower(to);
    if ((allowSelf && t === lower(from)) || contracts.has(t) || recipients.has(t)) return true;
    return `${what} ${to} is neither the account itself nor one of this app's addresses`;
  };
  return (params) => {
    const tx = Array.isArray(params) ? params[0] : undefined;
    if (!tx || typeof tx !== "object") return "eth_sendTransaction without a transaction";
    const { from, to } = tx as { from?: unknown; to?: unknown };
    if (!isAddress(from)) return "the transaction has no from address";
    if (!isAddress(to)) return "the transaction has no to address (contract deployment)";
    const t = tx as { data?: unknown; input?: unknown; value?: unknown };
    const data = typeof t.data === "string" ? t.data : typeof t.input === "string" ? t.input : "0x";
    if (typeof t.data === "string" && typeof t.input === "string" && t.data !== t.input) {
      return "the transaction's data and input differ";
    }
    let value: bigint;
    try {
      value = BigInt((t.value as string | number | undefined) ?? 0);
    } catch {
      return "the transaction's value isn't a number";
    }
    if (value < 0n) return "the transaction's value is negative";
    if (options.maxValue !== undefined && value > options.maxValue) {
      return `the transaction sends ${value} wei, more than ${options.maxValue}`;
    }
    if (contracts.has(lower(to))) return true;
    if (value > 0n) {
      const r = recipientRefusal(from, to, "the ETH recipient");
      if (r !== true) return r;
    }
    const d = lower(data);
    if (d === "0x" || d === "") return true;
    const selector = d.slice(0, 10);
    if ((selector === ERC20_TRANSFER || selector === ERC20_APPROVE) && d.length === 10 + 128) {
      if (!/^0x[0-9a-f]+$/.test(d) || !/^0{24}$/.test(d.slice(10, 34))) {
        return "the token call's address isn't one";
      }
      const r = recipientRefusal(
        from,
        `0x${d.slice(34, 74)}`,
        selector === ERC20_TRANSFER ? "the token recipient" : "the token spender",
      );
      if (r !== true) return r;
      const limit = tokenLimits.get(lower(to));
      const amount = BigInt(`0x${d.slice(74)}`);
      if (limit !== undefined && amount > limit) {
        return `the token call moves ${amount}, more than ${limit}`;
      }
      return true;
    }
    return `the transaction calls ${to} with data this app doesn't send`;
  };
}

/** Typed-data fields that name who gets value or control, such as an EIP-2612 permit's spender. */
export const TYPED_DATA_RECIPIENT_FIELDS = [
  "to",
  "recipient",
  "spender",
  "receiver",
  "operator",
  "delegatee",
];

export interface TypedDataRuleOptions {
  /** `primaryType`s the app asks to sign. Default: any. */
  primaryTypes?: string[];
  /** EIP-712 `domain.verifyingContract`s allowed. Default: any. */
  verifyingContracts?: string[];
  /** Addresses `TYPED_DATA_RECIPIENT_FIELDS` may name besides the account itself. */
  recipients?: string[];
}

/**
 * A rule for `eth_signTypedData_v4`: only the listed `primaryTypes` and `verifyingContracts`, and
 * the message's recipient-like fields (top level) only the signing account or `recipients`.
 */
export function typedDataRule(options: TypedDataRuleOptions = {}): MethodRule {
  const recipients = new Set((options.recipients ?? []).map(lower));
  const contracts = options.verifyingContracts && new Set(options.verifyingContracts.map(lower));
  return (params) => {
    if (!Array.isArray(params)) return "eth_signTypedData_v4 without params";
    const [account, raw] = params;
    if (!isAddress(account)) return "eth_signTypedData_v4 without an account";
    let typed: any;
    try {
      typed = typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch {
      return "the typed data isn't JSON";
    }
    if (!typed || typeof typed !== "object") return "the typed data isn't an object";
    if (options.primaryTypes && !options.primaryTypes.includes(typed.primaryType)) {
      return `this app doesn't ask to sign ${String(typed.primaryType)}`;
    }
    if (contracts) {
      const vc = typed.domain?.verifyingContract;
      if (!isAddress(vc) || !contracts.has(lower(vc))) {
        return `the typed data is for contract ${String(vc)}, not one of this app's`;
      }
    }
    const message = typed.message;
    if (!message || typeof message !== "object") return "the typed data has no message";
    for (const field of TYPED_DATA_RECIPIENT_FIELDS) {
      if (!(field in message)) continue;
      const v = message[field];
      if (!isAddress(v)) return `the typed data's ${field} isn't an address`;
      if (lower(v) !== lower(account) && !recipients.has(lower(v))) {
        return `the typed data's ${field} ${v} is neither the account nor one of this app's addresses`;
      }
    }
    return true;
  };
}

/** A rule for `personal_sign` that signs only messages `allow` accepts (decoded from hex). */
export function personalSignRule(allow: (message: string) => boolean | string): MethodRule {
  return (params) => {
    if (!Array.isArray(params) || typeof params[0] !== "string") {
      return "personal_sign without a message";
    }
    const raw = params[0];
    const text = /^0x([0-9a-fA-F]{2})*$/.test(raw)
      ? Buffer.from(raw.slice(2), "hex").toString("utf8")
      : raw;
    return allow(text);
  };
}
