# @walletconnect/app-signature

Sign your app's WalletConnect requests on your backend, so wallets show your verified domain on them. This is Verify v4 App Signatures, and it's experimental: a proof of concept on the dev Relay.

This package is the backend half:

- **A signer** that checks each request before it signs it. It runs your policy, binds the signature to its connection, never signs for another domain, and signs nothing without a signed-in user.
- **Key tools:** generating a key, writing the domain's `/.well-known/did.json` (a did:web DID document), and computing its `_did` DNS TXT record. You can use them as functions or as the `wc-app-signature` CLI.
- **A verifier** that checks a signature the way the Relay does and gives the Relay's reason codes. Use it in tests and when troubleshooting.

It runs on Node 18 or later, with no runtime dependencies: it uses `node:crypto`. Keys can be local or in a KMS, through a callback.

- [What App Signatures are](#what-app-signatures-are)
- [Set up your domain](#set-up-your-domain)
- [Sign on your backend](#sign-on-your-backend)
- [What to sign, and what to refuse](#what-to-sign-and-what-to-refuse)
- [Connect the SDK to your backend](#connect-the-sdk-to-your-backend)
- [Require App Signatures](#require-app-signatures)
- [Rotate a key](#rotate-a-key)
- [Emergencies: a leaked key, a hijacked domain](#emergencies-a-leaked-key-a-hijacked-domain)
- [Troubleshooting](#troubleshooting)
- [API](#api)

## What App Signatures are

Today a wallet learns who an app is from the app's own metadata, which any site can fake. With App Signatures:

1. Your app's frontend asks your backend to sign each outgoing WalletConnect message. The SDK does this through a callback you provide.
2. Your backend checks the message against your policy and signs it with your domain's private key. The result is a short-lived ES384 JWT (ECDSA on P-384 with SHA-384; ES256 is refused):

   | Claim | Value                                                                                                                                                                                          |
   | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | `iss` | Your domain, a bare lowercase hostname such as `app.example.com` (punycode for non-ASCII names)                                                                                                |
   | `sub` | base64url (no padding) SHA-256 of the message's exact plaintext bytes (`requestJson`)                                                                                                          |
   | `exp` | Unix seconds. The helper's default is 2 minutes. The Relay accepts at most 10 minutes ahead, and 60 s after expiry for clock skew                                                              |
   | `cnx` | Sign v3 only: the connection the message is for, so the signature can't be replayed on another connection. A message's decimal `connectionId`, or for the connection request, its `bindingPub` |

3. The Relay checks the JWT against the public keys your domain published, which WalletConnect verified. It then hands the wallet your verified identity, as a statement WalletConnect signed.
4. The wallet checks that `sub` is the hash of the message it decrypted, then shows your domain. If WalletConnect reviewed your app, it also shows your name, icon and "Business verified" badge.

**Your backend is the security boundary.** The Relay and the wallet check only that your key signed the message. Anyone who gets your backend to sign something gets your verified identity on it, such as "Example App ✓ wants you to send all your ETH to 0xEvil". So the backend decides what your app may ask wallets to do. [What to sign](#what-to-sign-and-what-to-refuse) covers how.

## Set up your domain

### 1. Make a key

```bash
npx wc-app-signature keygen --out ./keys
# kid: xEaWvcEI5G1vWtABCVLS6uD4LF7KZS17AKnr4fGixEw
# private key (secret): keys/xEaW….private.jwk.json
# public key: keys/xEaW….public.jwk.json
```

Or in code: `generateAppSignatureKey()`. Put the private JWK in your secret manager and give it only to the signing backend, never to a frontend. Use one key per environment. A key is named by its RFC 7638 thumbprint (`jwkThumbprint(publicJwk)`): it's every App Signature's header `kid`, which the signer sets itself and wallets and the Relay require, and the fragment of the key's verification method in `did.json`.

To keep the key in a KMS instead (AWS KMS `ECC_NIST_P384`, Google Cloud KMS `EC_SIGN_P384_SHA384`, Azure Key Vault `P-384`), create it there and export its public key as a JWK (`publicJwkOf(createPublicKey(pem))`).

### 2. Publish did.json and its TXT record

In the WalletConnect Dashboard, open your project's **Domain verification** page. The domain must already be on the project's domain allowlist. Copy your organisation's verification ID, `wc_domain_verification_organization_…`. Then write the domain's DID document:

```bash
npx wc-app-signature document \
  --domain app.example.com --org wc_domain_verification_organization_0123… \
  --out did.json keys/xEaW….public.jwk.json
# wrote did.json: serve it at https://app.example.com/.well-known/did.json
# _did.app.example.com. TXT "v=did1; did=did:web:app.example.com; h=zQm…"
```

- Serve the file at `https://<domain>/.well-known/did.json` with a `200`. It's the domain's did:web DID document (`did:web:<domain>`):
  - Each public key is a `JsonWebKey` verification method, `did:web:<domain>#<thumbprint>`, listed in `assertionMethod`. Up to 16 public P-384 JWKs (`"kty": "EC"`, `"crv": "P-384"`, `"alg": "ES384"`). P-256 keys are refused. A key with a private member (`d`) makes WalletConnect refuse the whole document. Verification methods that `assertionMethod` doesn't list aren't App Signature keys, so the document can carry other keys too.
  - One `WalletConnectVerify` service, whose `serviceEndpoint` is `{ allowed_organizations, allowed_projects? }`: up to 32 organisations (if another organisation already lists the domain, keep its ID) and, optionally, up to 256 project verification IDs.
- Add the TXT record `_did.<domain>`, with the value `v=did1; did=did:web:<domain>; h=<hash>`. `h` is the multibase (base58btc) sha2-256 multihash of the document's JCS form (RFC 8785), so re-formatting or minifying the file doesn't change it, but any change to its content needs a new `h`. `npx wc-app-signature txt did.json` prints the record again.
- You need both the file and the TXT record, at the first check and at every re-check. Changing what the domain vouches for then takes both your web host and your DNS. While you rotate, you can keep more than one `_did` record: any one that matches is enough.
- **did:webvh (optional).** If the domain also has a did:webvh DID, publish its log at `/.well-known/did.jsonl`, make `did.json` its parallel did:web document (with the did:webvh DID in `alsoKnownAs`), and name the did:webvh DID in the TXT record: `npx wc-app-signature txt did.json --did did:webvh:<SCID>:<domain>`. WalletConnect then also verifies the log and checks that its latest state matches `did.json`.

### 3. Add the domain in the Dashboard, then wait 24 hours

On the **Domain verification** page, click **Refresh** for the domain. WalletConnect reads `did.json` and the TXT record. Your organisation's join and each new key then start a **24-hour hold**:

- During the hold, WalletConnect reads the document again at three random times, one in each 8-hour slice, and once more at the end. Every read must still name your organisation and list the key. If one doesn't, the hold is cancelled and you have to refresh again.
- This stops someone who controls your DNS or hosting for a moment from adding their own key.
- While the hold runs, the domain is **pending**. A signature by a held key is refused with `key_not_yet_valid`, so deploy signing after the hold ends.
- When it ends, the domain is **verified**, and every organisation on the domain is told.

If the Refresh is refused, see [Refresh errors](#refresh-errors-dashboard).

### 4. Deploy the backend, then the frontend

Deploy the signer ([next section](#sign-on-your-backend)), then pass the SDK the callback that calls it ([after that](#connect-the-sdk-to-your-backend)). Check that wallets show your domain, then consider turning on [Require App Signatures](#require-app-signatures).

## Sign on your backend

```ts
import { readFileSync } from "node:fs";
import {
  basicPolicy,
  createAppSigner,
  evmTransactionRule,
  handleSignRequest,
  typedDataRule,
} from "@walletconnect/app-signature";

const signer = createAppSigner<{ userId: string }>({
  domain: "app.example.com",
  key: JSON.parse(process.env.APP_SIGNATURE_PRIVATE_JWK!), // the header kid is its thumbprint
  policy: basicPolicy({
    chains: ["eip155:1", "eip155:8453"],
    methods: {
      personal_sign: true,
      eth_signTypedData_v4: typedDataRule({
        primaryTypes: ["Order"],
        verifyingContracts: [EXCHANGE],
      }),
      eth_sendTransaction: evmTransactionRule({ contracts: [EXCHANGE, VAULT] }),
    },
  }),
});

// Express. In Next.js, Hono and others it's the same three lines.
app.post("/api/wc-app-signature", express.json({ limit: "300kb" }), async (req, res) => {
  const { status, body } = await handleSignRequest(signer, req.body, {
    user: await sessionUser(req), // your own session check; undefined when signed out
    origin: req.get("origin"), // refuses calls from other sites' pages
  });
  res.set("cache-control", "no-store").status(status).json(body);
});
```

`handleSignRequest` reads the `{ requestJson, cnx? }` that the SDK callback below posts. It answers `200 { appSignature }`, or a refusal with a status:

- `401 unauthenticated`
- `400 malformed_request` or `connection_mismatch`
- `413 request_too_large`
- `403 wrong_domain`, `origin_mismatch`, `domain_mismatch` or `policy_refused`

Every refusal comes with a `reason`. If you'd rather not use `handleSignRequest`, call `signer.sign({ requestJson, cnx, user, origin })` directly: it throws `AppSignatureRefusedError` with `code`, `status` and `reason`.

What the signer checks before your policy runs:

| Check                                                                                                | Why                                                                                                                                           |
| ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `user` is set                                                                                        | The signer signs nothing for anonymous callers. A script anywhere could otherwise get your identity on its requests                           |
| The domain is the signer's (`domain`, or one of several) and the `Origin` of the call is that domain | It never signs for a domain the key isn't for, and a page on another site can't use the endpoint                                              |
| `requestJson` is a JSON-RPC message, at most 256 KiB                                                 | The policy sees the very bytes `sub` hashes. Never sign a separately supplied object                                                          |
| `cnx` has the right shape                                                                            | A `connectionId` for messages, and a `bindingPub` for `wc_sessionCreate`, which needs one. Set `requireConnection: true` to sign Sign v3 only |
| `wc_sessionAuthenticate`'s `authPayload.domain` is the signer's domain                               | A sign-in request for another site never carries your name                                                                                    |

Options:

- **`lifetimeSeconds`:** default 120, at most 540.
- **`maxRequestBytes`.**
- **`now`:** for tests.

**KMS.** Pass a callback instead of a key. It gets the JWS signing input and returns the signature, DER or raw `r ‖ s`:

```ts
import { KMSClient, SignCommand } from "@aws-sdk/client-kms";
const kms = new KMSClient({});
const signer = createAppSigner({
  domain: "app.example.com",
  key: {
    sign: async (input) =>
      (
        await kms.send(
          new SignCommand({
            KeyId: KEY_ARN,
            Message: input,
            MessageType: "RAW",
            SigningAlgorithm: "ECDSA_SHA_384",
          }),
        )
      ).Signature!,
    publicJwk: PUBLIC_JWK, // required: the header kid is its thumbprint, and each signature is checked against it
  },
  policy,
});
```

## What to sign, and what to refuse

A signature lends your verified identity to whatever it covers. Sign what your app means to do, not whatever your frontend asks for. A compromised frontend, a malicious browser extension, or a script that calls your endpoint directly can all ask.

**The "signs anything" pitfall.** The tempting backend takes `requestJson`, signs it and returns the JWT. With that backend, anyone who can reach the endpoint gets "Example App ✓" on a request of their choosing: sending a user's ETH to themselves, an unlimited token approval, a `setApprovalForAll`, or a permit to their own address. Verify v4 can't stop that, because the Relay and the wallet see a valid signature. The Nimbus example app (web-examples `v3/dapp`) has such a backend, `wc-attestation-insecure.ts`, kept only to demo the exploit. Don't copy it.

**Do:**

- **Require your own signed-in session.** Use an HttpOnly, `SameSite=Strict` cookie or a bearer token checked on the server. Pass the user to `user`. Then a script with no session gets nothing signed.
- **Check `Origin`.** Pass it as `origin`, and don't enable CORS on the endpoint.
- **Allowlist methods.** Use `basicPolicy({ methods })` with the methods your app actually sends. Leave out `eth_sign`, raw `eth_signTransaction`, and anything you don't use.
- **Constrain value and recipients.**
  - **`evmTransactionRule`** signs calls to your own contracts, and ETH or ERC-20 transfers and approvals only to the account itself, your contracts, or `recipients`. It takes optional `maxValue` and `maxTokenAmount` limits, and refuses contract deployment and unknown calldata.
  - **`typedDataRule`** limits `primaryType`s and `verifyingContract`s, and checks recipient-like fields (`spender`, `to`, `operator`…).
  - **`personalSignRule`** limits the messages.
  - **Your own rules** do the rest: any function `(params, ctx) => true | "reason"`.
- **Allowlist chains** with `chains`.
- **Write policies that fail closed.** A policy signs only when it returns `true`. Returning `undefined`, a string, or throwing refuses.
- **Rate-limit per user**, and log refusals. A burst of refusals is often an attack, or a frontend bug.
- **Bind connections to users**, if you track them. `ctx.cnx` is the Sign v3 `connectionId`, so you can refuse a message on a connection the user didn't create.

**Connections and signed-out users.** The SDK can't send one message unsigned and sign the next. If the callback throws, the call fails, and nothing goes out unsigned. So signed-out pages should start the SDK without `appSignature`: their requests then go out unsigned and wallets show them as unverified, which is fine until you [require signatures](#require-app-signatures). Sign in first, then start the client with the callback. Nimbus does this.

Signing connection requests for anyone is possible with your own policy (`(ctx) => ctx.kind === "connect" || …`), but it lets anyone put your identity on a connection request.

**What the SDK asks you to sign:**

| Protocol | Messages                                                                                                                                                                                                        |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign v3  | **Every** message the app sends: `wc_sessionCreate` (the connection request), `wc_sessionRequest`, `wc_sessionPing`, `wc_sessionExtend`, and JSON-RPC responses (no `method`), e.g. to a wallet's ping or event |
| Sign v2  | `wc_sessionPropose` (including the fallback offer next to a v3 request), `wc_sessionRequest` and `wc_sessionAuthenticate`, with no `cnx`                                                                        |

`basicPolicy` signs connections, `wc_sessionPing`, `wc_sessionExtend` and responses by default (`connect`, `sessionMethods`, `responses`), and `wc_sessionRequest` only for `methods`.

## Connect the SDK to your backend

`@walletconnect/sign-client` with Verify v4 calls the `appSignature` callback before each message it signs:

```ts
import { SignClient } from "@walletconnect/sign-client";

const client = await SignClient.init({
  projectId,
  metadata,
  // Only once the user is signed in to your app: see above.
  ...(signedIn && {
    appSignature: {
      // `request` is the parsed message: don't send it. Your backend hashes `requestJson`, exactly
      // as given, and copies `cnx` (Sign v3) into the JWT.
      callback: async ({ requestJson, cnx }) => {
        const res = await fetch("/api/wc-app-signature", {
          method: "POST",
          credentials: "same-origin",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ requestJson, ...(cnx && { cnx }) }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.reason ?? body.error ?? `HTTP ${res.status}`);
        return { appSignature: body.appSignature };
      },
    },
  }),
});
```

- **When the callback throws**, the call (`connect()`, `request()`…) fails with `app_signature_failed: <your message>`. Show the reason. Nothing is sent unsigned.
- **Retries.** A send retried after its JWT's `exp` (less 10 s) calls the callback again for the same message. A lifetime of a minute or two is plenty.
- **When the Relay refuses the signature**, `connect()` rejects with `AppSignatureRefusedError` (`code`, `reason`, `status` 403) and doesn't retry. See [Troubleshooting](#troubleshooting).
- **AppKit, `UniversalProvider`, `EthereumProvider`.** Each takes the same `appSignature` option and passes it to the `SignClient` it creates:

  ```ts
  createAppKit({ projectId, networks, metadata, appSignature: { callback } }); // AppKit
  await UniversalProvider.init({ projectId, metadata, appSignature: { callback } });
  await EthereumProvider.init({
    projectId,
    optionalChains,
    showQrModal,
    appSignature: { callback },
  });
  ```

  `callback` is the one above. The option is ignored when you pass your own `client` (or AppKit's `universalProvider`): set it on that client instead. Needs a release with the option ([WalletConnect/walletconnect-monorepo#7399](https://github.com/WalletConnect/walletconnect-monorepo/pull/7399), [reown-com/appkit#5855](https://github.com/reown-com/appkit/pull/5855)).

  **Older versions without the option:** start a `SignClient` with `appSignature` as above and pass it as `UniversalProvider.init({ client })` or `EthereumProvider.init({ client })`. With AppKit, pass that provider as AppKit's `universalProvider` option, in AppKit versions that accept one. This path is untested in the proof of concept.

- **Native apps** (Swift, Kotlin, React Native) send no `Origin`, which the Relay allows. Their callback calls the same backend, with the user's app session as the credential.

## Require App Signatures

On the Dashboard's **Domain verification** page, once the domain is verified:

- **Require App Signatures.** The Relay refuses an unsigned message from a page on your domain (`Origin`) with `403 app_signature_required`. A wallet can then trust that anything carrying your domain came through your backend.
  - Turning it on applies at once.
  - Turning it off takes **24 hours**: it stays on until then. That way neither a hijacked Dashboard account nor a hosting compromise can switch it off quickly.
  - If any organisation on the domain requires signatures, the domain requires them.
- **Connection requests must be signed too.** Off (the default): an unsigned connection request still goes through, without app identity, and the session's later requests must be signed. On: unsigned connection requests are refused. This also takes 24 hours to switch off.

**Sessions stay signed, whatever the switches.** The first accepted signature on a connection pins it to its domain. That's the connection request's signature, or the first signed message's. After that, each of the app's messages needs a signature by that domain, or it's refused:

- **Relay:** `403 app_signature_pinned`.
- **Wallet SDK:** the request is dropped. The app gets `app_signature_required` or `app_signature_domain_changed`.

So once your app signs, keep signing for the life of the session: don't switch the callback off mid-session.

Turn the requirement on once every frontend that talks to WalletConnect from your domain signs: web, staging on the same domain, embedded widgets.

## Rotate a key

Rotate without downtime by overlapping the keys:

1. **Add** the new key next to the old one: `wc-app-signature document … old.public.jwk.json new.public.jwk.json --out did.json`. Publish the file and its new TXT record, then click **Refresh**. The new key starts its 24-hour hold, and the old one keeps working.
2. **Wait** for the hold to end. The Dashboard shows the key as active. Keep both the file and the TXT record in place the whole time: a read that doesn't list the new key cancels its hold.
3. **Switch** the backend to the new private key (its signatures carry its own thumbprint as `kid`).
4. **Remove** the old key: publish the document without it, publish the new TXT value, and click **Refresh** right away. Your own refresh drops the key at once.
   - Don't leave this to the scheduled re-check. A re-check that finds an active key missing assumes a hijack and **blocks the domain** (reason `doubt`) instead of dropping the key.
5. Delete the old private key.

## Emergencies: a leaked key, a hijacked domain

- **A leaked private key.** Do step 4 of the rotation now: publish a document without the key, publish the new TXT value, and click **Refresh**. The key stops working at once, give or take the Relay's few seconds of caching.
  - Until a new key passes its 24-hour hold, your app sends unsigned. Wallets show it as unverified.
  - If signatures are required, unsigned messages are refused. Keep a second, unused key in the document ahead of time so you can switch to it with no hold.
- **Block all traffic.** Do this if you suspect a domain or DNS hijack, or don't know what was compromised. On the Domain verification page, **Block all traffic** (type the domain to confirm) blocks the domain at once.
  - The Relay refuses everything that claims it with `domain_blocked`: requests signed for it, and requests from its `Origin`, signed or not.
  - Every held key and join is cancelled, and every organisation on the domain is told.
  - WalletConnect also blocks a domain by itself when a re-check finds a document that drops an active key or an allowed organisation, doesn't parse, or doesn't match its TXT record.
- **Resume.** First serve a document, with its TXT record, that lists every allowed organisation and every active key again. Then click **Resume**. WalletConnect re-reads the domain and starts a 1-hour countdown, which any allowed organisation can cancel. The domain unblocks at the end. A refresh while blocked is refused (`409`).

## Troubleshooting

### The Relay refused the request

You get these on `POST /v3/...` as `403 { "error": …, "reason"? }`, on Sign v2 publishes as the same codes, and in the SDK as `AppSignatureRefusedError` (`code`, `reason`):

| `error`                  | Meaning                                                                                                                                           | Fix                                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `invalid_app_signature`  | The signature was present, but didn't check out. `reason` says why: see below                                                                     |                                                                                              |
| `app_signature_required` | Unsigned, from a page on a domain that requires signatures. A connection request is refused only with "Connection requests must be signed too" on | Pass `appSignature` to the SDK. The user may be signed out, so the client started without it |
| `app_signature_pinned`   | The session was signed before, and this message isn't, or is signed by another domain                                                             | Keep the callback on for the session's whole life. Sign every frontend on the same domain    |
| `domain_blocked`         | The domain is blocked: an emergency block, or WalletConnect's doubt block after a re-check                                                        | See [Resume](#emergencies-a-leaked-key-a-hijacked-domain)                                    |

`invalid_app_signature` reasons. Run `npx wc-app-signature verify <jwt> --domain <d> --keys did.json [--request-json f] [--cnx c] [--origin o]`, or call `verifyAppSignature()`, to reproduce one locally:

| `reason`                     | Cause                                                                                                                                                                                                                                          |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `malformed`                  | Not a compact JWS, missing or mistyped `iss`, `sub` or `exp`, or longer than 4 KiB                                                                                                                                                             |
| `unsupported_alg`            | `alg` isn't `ES384` (ES256 included)                                                                                                                                                                                                           |
| `invalid_iss`                | `iss` isn't a bare lowercase hostname: no scheme, port, path, uppercase or Unicode                                                                                                                                                             |
| `expired`                    | `exp` passed more than 60 s ago. Check the backend's clock                                                                                                                                                                                     |
| `exp_too_far`                | `exp` is more than 10 minutes ahead. Use a shorter lifetime, or fix the clock                                                                                                                                                                  |
| `origin_mismatch`            | The page's `Origin` host isn't `iss`. For example, a page on `www.example.com` signs as `example.com`: sign for the host the page runs on                                                                                                      |
| `sub_mismatch`               | `sub` isn't the hash of the message. Hash `requestJson` exactly as received, never a re-serialised object                                                                                                                                      |
| `connection_mismatch`        | `cnx` is missing, or names another connection. Copy the SDK's `cnx` verbatim                                                                                                                                                                   |
| `domain_not_in_organization` | `iss` isn't a verified domain of the project's organisation. Is the domain verified, and is the project in that organisation?                                                                                                                  |
| `missing_kid`                | The header has no `kid`. It must be the signing key's RFC 7638 thumbprint                                                                                                                                                                      |
| `unknown_key`                | The header's `kid` isn't the RFC 7638 thumbprint of a published key (the verification method's fragment doesn't count, if it isn't the thumbprint), or the domain has no key. Sign with the helper, or set `kid` to `jwkThumbprint(publicJwk)` |
| `key_not_yet_valid`          | The key is still in its 24-hour hold                                                                                                                                                                                                           |
| `bad_signature`              | No matching key verifies it: the wrong private key, or a KMS returning the wrong format                                                                                                                                                        |

### The wallet dropped the request

A wallet SDK answers the app with JSON-RPC error `-32600` in these cases:

- **`app_signature_mismatch`:** the signature is for another message. `sub` doesn't match the bytes the wallet decrypted.
- **`app_signature_required`:** the session is pinned to a domain, and the request is unsigned.
- **`app_signature_domain_changed`:** the request is signed by a domain other than the session's.

### The wallet shows the app as unverified

The wallet SDK may report why: it logs a warning and emits `app_statement_invalid` with a `reason`:

- **No signature was sent.** The client started without `appSignature`.
- **The Relay couldn't reach WalletConnect's organization service.** The signature is then neither accepted nor refused.
- **`statement_missing` or `statement_unknown_key`.** The wallet SDK doesn't trust the statement key yet. Until WalletConnect's production key ships, it trusts none by default.
- **`statement_app_key_mismatch`.** WalletConnect's statement doesn't list the key that signed.

### Refresh errors (Dashboard)

| Code                       | Fix                                                                                                                                                                                                                                           |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `document_not_found`       | `https://<domain>/.well-known/did.json` must answer `200`                                                                                                                                                                                     |
| `txt_missing`              | Add the TXT record at `_did.<domain>` (`v=did1; did=…; h=…`), and wait for DNS to propagate                                                                                                                                                   |
| `txt_mismatch`             | No `_did` record's `h` is the hash of the document served, or it has no `h`, or its DID isn't the domain's. Hash what your host serves: `curl -s https://<domain>/.well-known/did.json > served.json && npx wc-app-signature txt served.json` |
| `invalid_document`         | Something other than the keys is malformed: the `id` isn't `did:web:<domain>`, there isn't exactly one `WalletConnectVerify` service, an `assertionMethod` reference names nothing, an organisation ID's form, or the limits                  |
| `invalid_keys`             | A key isn't a P-384 public JWK, has a private member, or a fragment names two keys                                                                                                                                                            |
| `organization_not_allowed` | Your organisation's verification ID isn't in `allowed_organizations`                                                                                                                                                                          |
| `domain_flagged`           | WalletConnect flags the domain as a scam or look-alike. Its first verification waits for review                                                                                                                                               |

### The signer refused (your backend)

These are `AppSignatureRefusedError` codes:

- **`unauthenticated` (401):** no session.
- **`malformed_request` (400).**
- **`request_too_large` (413).**
- **`wrong_domain` (403).**
- **`origin_mismatch` (403):** a call from another site.
- **`connection_mismatch` (400):** a bad or missing `cnx`.
- **`domain_mismatch` (403):** an authenticate request for another domain.
- **`policy_refused` (403):** `reason` is the policy's.

## API

| Export                                                                                                 |                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createAppSigner(options)`                                                                             | The signer: `sign(input)`, `check(input)`, `domains`, `kid`. See [Sign on your backend](#sign-on-your-backend)                                                                                                               |
| `handleSignRequest(signer, body, { user, origin?, domain? })`                                          | `{ status, body }` for an HTTP endpoint                                                                                                                                                                                      |
| `AppSignatureRefusedError`                                                                             | `code`, `reason`, `status`                                                                                                                                                                                                   |
| `basicPolicy({ methods, chains?, connect?, sessionMethods?, responses? })`                             | An allowlist policy                                                                                                                                                                                                          |
| `evmTransactionRule(opts)`, `typedDataRule(opts)`, `personalSignRule(fn)`                              | Rules for `methods`                                                                                                                                                                                                          |
| `Policy`, `SigningContext`                                                                             | Write your own: `(ctx) => true \| string \| false`. `ctx` has `kind` (`connect`, `request`, `session` or `response`), `method`, `message`, `walletMethod`, `walletParams`, `chainId`, `cnx`, `protocol`, `domain` and `user` |
| `generateAppSignatureKey()`                                                                            | `{ kid, privateJwk, publicJwk }`, `kid` its thumbprint                                                                                                                                                                       |
| `publicJwkOf(key, kid?)`, `toPrivateKey(key)`, `jwkThumbprint(jwk)`, `isP384PublicJwk(jwk)`            | Key helpers                                                                                                                                                                                                                  |
| `didDocument({ domain, allowedOrganizations, allowedProjects?, keys })`                                | The text of `did.json`                                                                                                                                                                                                       |
| `txtRecordValue(document, { did? })`, `txtRecordName(domain)`, `didJsonUrl(domain)`                    | Where to publish what                                                                                                                                                                                                        |
| `didDocumentKeys(document)`, `didDocumentHash(document)`, `canonicalJson(value)`                       | A `did.json`'s App Signature keys, its `h`, and JCS                                                                                                                                                                          |
| `verifyAppSignature(jwt, { domains, requestJson?, cnx?, origin?, nowS? })`                             | The Relay's checks: `{ valid: true, claims, kid }` or `{ valid: false, reason }`                                                                                                                                             |
| `signJwt(claims, signer, kid)` (`kid`: the key's thumbprint), `keySigner(keyObject)`, `derToJose(der)` | Lower level                                                                                                                                                                                                                  |
| `hashPlaintext(text)`                                                                                  | `sub`                                                                                                                                                                                                                        |

CLI: `wc-app-signature keygen | document | txt | verify`. Run `wc-app-signature help` for the details.
