import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  URL as PolyfillURL,
  URLSearchParams as PolyfillURLSearchParams,
} from "react-native-url-polyfill";
import { hasSpecCompliantURL, installURLPolyfillIfNeeded } from "../module/url.ts";

vi.mock("react-native", () => ({
  NativeModules: {},
  Platform: { OS: "ios", Version: "17" },
}));

// setupURLPolyfill() loads its classes with require(), which Metro resolves but Node can't
// for this ESM package. Same behavior here, using the classes the package exports.
vi.mock("react-native-url-polyfill", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-native-url-polyfill")>();
  return {
    ...actual,
    setupURLPolyfill: () => {
      (globalThis as any).REACT_NATIVE_URL_POLYFILL = "react-native-url-polyfill@4.0.0";
      (globalThis as any).URL = actual.URL;
      (globalThis as any).URLSearchParams = actual.URLSearchParams;
    },
  };
});

const NativeURL = globalThis.URL;
const NativeURLSearchParams = globalThis.URLSearchParams;

// Shaped like the partial URL older React Native ships: it keeps the string, the getters throw.
class PartialURL {
  _url: string;
  constructor(url: string) {
    this._url = url;
  }

  get href() {
    return this._url;
  }

  get hostname(): string {
    throw new Error("URL.hostname is not implemented");
  }
}

class PartialURLSearchParams {
  get(): string {
    throw new Error("URLSearchParams.get is not implemented");
  }
}

// Spec-like, except it keeps the host's case, the 2.0.0 polyfill behavior from #7388.
class CaseKeepingURL extends NativeURL {
  get hostname() {
    return "ExAmple.com";
  }
}

function setGlobals(url: unknown, searchParams: unknown) {
  (globalThis as any).URL = url;
  (globalThis as any).URLSearchParams = searchParams;
}

describe("URL polyfill check", () => {
  beforeEach(() => {
    delete (globalThis as any).REACT_NATIVE_URL_POLYFILL;
  });

  afterEach(() => {
    setGlobals(NativeURL, NativeURLSearchParams);
    delete (globalThis as any).REACT_NATIVE_URL_POLYFILL;
  });

  it("accepts a spec-compliant URL and leaves it in place", () => {
    expect(hasSpecCompliantURL()).toBe(true);
    expect(installURLPolyfillIfNeeded()).toBe(false);
    expect(globalThis.URL).toBe(NativeURL);
    expect(globalThis.URLSearchParams).toBe(NativeURLSearchParams);
    expect((globalThis as any).REACT_NATIVE_URL_POLYFILL).toBeUndefined();
  });

  it("accepts react-native-url-polyfill 4.0.0 itself", () => {
    setGlobals(PolyfillURL, PolyfillURLSearchParams);
    expect(hasSpecCompliantURL()).toBe(true);
  });

  it("installs the polyfill when URL is missing", () => {
    setGlobals(undefined, undefined);
    expect(hasSpecCompliantURL()).toBe(false);
    expect(installURLPolyfillIfNeeded()).toBe(true);
    expect(globalThis.URL).toBe(PolyfillURL);
    expect(globalThis.URLSearchParams).toBe(PolyfillURLSearchParams);
    expect((globalThis as any).REACT_NATIVE_URL_POLYFILL).toBe("react-native-url-polyfill@4.0.0");
    expect(hasSpecCompliantURL()).toBe(true);
  });

  it("installs the polyfill when URL is partial", () => {
    setGlobals(PartialURL, PartialURLSearchParams);
    expect(installURLPolyfillIfNeeded()).toBe(true);
    expect(globalThis.URL).toBe(PolyfillURL);
    expect(new URL("https://ExAmple.com/Path").hostname).toBe("example.com");
  });

  it("installs the polyfill when only URLSearchParams is partial", () => {
    setGlobals(NativeURL, PartialURLSearchParams);
    expect(installURLPolyfillIfNeeded()).toBe(true);
    expect(globalThis.URLSearchParams).toBe(PolyfillURLSearchParams);
  });

  it("installs the polyfill when the host keeps its case", () => {
    setGlobals(CaseKeepingURL, NativeURLSearchParams);
    expect(hasSpecCompliantURL()).toBe(false);
  });
});
