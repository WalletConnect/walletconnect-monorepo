import { setupURLPolyfill } from "react-native-url-polyfill";

/**
 * Returns true when the global URL and URLSearchParams behave like the WHATWG URL Standard
 * for the cases the SDK relies on (origin checks, pairing URI query parsing).
 * Expo installs a full implementation; older React Native ships a partial one.
 */
export function hasSpecCompliantURL(): boolean {
  try {
    if (typeof globalThis.URL !== "function" || typeof globalThis.URLSearchParams !== "function") {
      return false;
    }

    const url = new globalThis.URL("https://ExAmple.com:443/Path?a=1&b=x%20y#hash");
    if (
      url.protocol !== "https:" ||
      url.hostname !== "example.com" ||
      url.host !== "example.com" ||
      url.port !== "" ||
      url.origin !== "https://example.com" ||
      url.pathname !== "/Path" ||
      url.search !== "?a=1&b=x%20y" ||
      url.hash !== "#hash" ||
      url.href !== "https://example.com/Path?a=1&b=x%20y#hash" ||
      url.searchParams.get("b") !== "x y"
    ) {
      return false;
    }

    if (new globalThis.URL("https://good.com@evil.com/").hostname !== "evil.com") return false;
    if (new globalThis.URL("/x", "https://a.com/b/c").href !== "https://a.com/x") return false;

    let parsedInvalid: URL | undefined;
    try {
      parsedInvalid = new globalThis.URL("not a url");
    } catch {
      parsedInvalid = undefined;
    }
    if (parsedInvalid) return false;

    const params = new globalThis.URLSearchParams("?a=1&a=2&b=x%20y");
    if (
      params.getAll("a").join(",") !== "1,2" ||
      params.get("b") !== "x y" ||
      params.toString() !== "a=1&a=2&b=x+y"
    ) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

/**
 * Installs react-native-url-polyfill only when the runtime's URL is missing or incomplete,
 * so a spec-compliant implementation (Expo, or a future native Hermes URL) is left in place.
 * Returns true when the polyfill was installed.
 */
export function installURLPolyfillIfNeeded(): boolean {
  if (hasSpecCompliantURL()) return false;
  setupURLPolyfill();
  return true;
}
