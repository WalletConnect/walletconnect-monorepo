import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { verifyAppSignature } from "./jwt.js";
import {
  generateAppSignatureKey,
  txtRecordName,
  txtRecordValue,
  wellKnownDocument,
  wellKnownUrl,
} from "./keys.js";

const USAGE = `wc-app-signature: keys and domain set-up for Verify v4 App Signatures

  wc-app-signature keygen [--kid <kid>] [--out <dir>]
      A new P-384 key (ES384). With --out, writes <dir>/<kid>.private.jwk.json (mode 600) and
      <dir>/<kid>.public.jwk.json; without, prints both. Keep the private one secret.

  wc-app-signature document --org <verification id> [--org …] [--project <id> …]
                            [--out <file>] [--domain <domain>] <public JWK file>…
      The /.well-known/wc-domain-verify.json document for the keys (each file a public JWK,
      or a document whose keys to keep). With --out, writes it and prints its TXT record.

  wc-app-signature txt <document file> [--domain <domain>]
      The TXT record value for the document exactly as it will be served.

  wc-app-signature verify <jwt> --domain <domain> --keys <document or JWK file>
                          [--request-json <file>] [--cnx <cnx>] [--origin <origin>]
      Checks a JWT the way the Relay does, and prints why it would refuse it.
`;

interface Args {
  positional: string[];
  flags: Record<string, string[]>;
}

function parse(argv: string[]): Args {
  const out: Args = { positional: [], flags: {} };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const name = a.slice(2);
      const value = argv[++i];
      if (value === undefined) throw new Error(`--${name} needs a value`);
      (out.flags[name] ??= []).push(value);
    } else {
      out.positional.push(a);
    }
  }
  return out;
}

const one = (args: Args, name: string) => {
  const values = args.flags[name];
  return values ? values[values.length - 1] : undefined;
};
const print = (s: string) => process.stdout.write(s.endsWith("\n") ? s : `${s}\n`);

function readJson(file: string): any {
  return JSON.parse(readFileSync(file, "utf8"));
}

/** The public keys in a file: a JWK, or a document's `keys`. */
function keysIn(file: string): any[] {
  const json = readJson(file);
  if (Array.isArray(json?.keys)) return json.keys;
  if (json && typeof json === "object" && "d" in json) {
    throw new Error(`${file} holds a private key: pass its public JWK`);
  }
  return [json];
}

export function run(argv: string[]): number {
  const [command, ...rest] = argv;
  if (!command || command === "help" || command === "--help" || command === "-h") {
    print(USAGE);
    return command ? 0 : 1;
  }
  const args = parse(rest);
  switch (command) {
    case "keygen": {
      const key = generateAppSignatureKey({ kid: one(args, "kid") });
      const dir = one(args, "out");
      if (dir) {
        const priv = join(dir, `${key.kid}.private.jwk.json`);
        const pub = join(dir, `${key.kid}.public.jwk.json`);
        writeFileSync(priv, `${JSON.stringify(key.privateJwk, null, 2)}\n`, { mode: 0o600 });
        writeFileSync(pub, `${JSON.stringify(key.publicJwk, null, 2)}\n`);
        print(`kid: ${key.kid}\nprivate key (secret): ${priv}\npublic key: ${pub}`);
      } else {
        print(
          `# kid\n${key.kid}\n\n# Private JWK: for the signing backend only (a secret manager)\n` +
            `${JSON.stringify(key.privateJwk)}\n\n# Public JWK: for wc-domain-verify.json\n` +
            `${JSON.stringify(key.publicJwk, null, 2)}`,
        );
      }
      return 0;
    }
    case "document": {
      const doc = wellKnownDocument({
        allowedOrganizations: args.flags.org ?? [],
        ...(args.flags.project && { allowedProjects: args.flags.project }),
        keys: args.positional.flatMap(keysIn),
      });
      const file = one(args, "out");
      const domain = one(args, "domain");
      if (!file) {
        process.stdout.write(doc);
        return 0;
      }
      writeFileSync(file, doc);
      print(
        `wrote ${file}${domain ? `: serve it at ${wellKnownUrl(domain)}` : ""}, byte for byte\n` +
          `TXT ${domain ? txtRecordName(domain) : "_wc_domain_verify.<domain>"}: ${txtRecordValue(doc)}`,
      );
      return 0;
    }
    case "txt": {
      const [file] = args.positional;
      if (!file) throw new Error("txt <document file>");
      const value = txtRecordValue(readFileSync(file));
      const domain = one(args, "domain");
      print(domain ? `${txtRecordName(domain)}. TXT "${value}"` : value);
      return 0;
    }
    case "verify": {
      const [jwt] = args.positional;
      const domain = one(args, "domain");
      const keysFile = one(args, "keys");
      if (!jwt || !domain || !keysFile) throw new Error("verify <jwt> --domain <d> --keys <file>");
      const requestJsonFile = one(args, "request-json");
      const cnx = one(args, "cnx");
      const origin = one(args, "origin");
      const result = verifyAppSignature(jwt, {
        domains: { [domain]: keysIn(keysFile) },
        ...(requestJsonFile && { requestJson: readFileSync(requestJsonFile, "utf8") }),
        ...(cnx !== undefined && { cnx }),
        ...(origin !== undefined && { origin }),
      });
      print(
        result.valid
          ? `valid: ${JSON.stringify(result.claims)}${result.kid ? ` (kid ${result.kid})` : ""}`
          : `invalid_app_signature: ${result.reason}`,
      );
      return result.valid ? 0 : 2;
    }
    default:
      process.stderr.write(USAGE);
      return 1;
  }
}
