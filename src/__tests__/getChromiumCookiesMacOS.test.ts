import { afterEach, beforeEach, describe, expect, it, type mock, spyOn } from "bun:test";
import * as child_process from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
/**
 * Integration-ish test: we stub fs / os / child_process / the cookie-database
 * read path, but exercise the full domain-matching and transformation logic in
 * `getChromiumCookiesMacOS`. The actual SQLite query is intercepted by spying
 * on ChromiumCookieDatabase's prototype, because mocking the built-in
 * `bun:sqlite` module from a test is more fragile than just intercepting at
 * the higher layer.
 */
import * as Index from "../index.ts";
import { getChromiumCookiesMacOS } from "../index.ts";

type CookieRow = {
  host_key: string;
  name: string;
  value: string | null;
  encrypted_value: Buffer | null;
  path: string;
  expires_utc: number;
  is_secure: number;
  is_httponly: number;
};

describe("getChromiumCookiesMacOS", () => {
  const spies: Array<ReturnType<typeof spyOn>> = [];
  let rows: CookieRow[] = [];

  beforeEach(() => {
    rows = [];

    spies.push(spyOn(os, "platform").mockReturnValue("darwin"));
    spies.push(spyOn(os, "homedir").mockReturnValue("/Users/testuser"));
    spies.push(spyOn(os, "tmpdir").mockReturnValue("/tmp"));

    spies.push(spyOn(fs, "existsSync").mockReturnValue(true));
    spies.push(spyOn(fs, "mkdtempSync").mockReturnValue("/tmp/test-cookies-123"));
    spies.push(spyOn(fs, "copyFileSync").mockImplementation((() => undefined) as unknown as typeof fs.copyFileSync));
    spies.push(spyOn(fs, "unlinkSync").mockImplementation((() => undefined) as unknown as typeof fs.unlinkSync));
    spies.push(spyOn(fs, "rmdirSync").mockImplementation((() => undefined) as unknown as typeof fs.rmdirSync));

    spies.push(
      spyOn(child_process, "execFile").mockImplementation(((
        _cmd: string,
        _args: string[],
        callback: (err: Error | null, stdout: string, stderr: string) => void,
      ) => {
        callback(null, "test_password\n", "");
        return null;
      }) as unknown as typeof child_process.execFile),
    );

    spies.push(spyOn(Index.ChromiumCookieDatabase.prototype, "open").mockResolvedValue(undefined as unknown as void));
    spies.push(spyOn(Index.ChromiumCookieDatabase.prototype, "queryCookies").mockImplementation(async () => rows));
    spies.push(spyOn(Index.ChromiumCookieDatabase.prototype, "close").mockResolvedValue(undefined as unknown as void));
  });

  afterEach(() => {
    for (const s of spies.splice(0)) s.mockRestore();
  });

  it("retrieves cookies from Chrome on macOS", async () => {
    rows = [
      {
        host_key: ".example.com",
        name: "test_cookie",
        value: "test_value",
        encrypted_value: null,
        path: "/",
        expires_utc: 13350475200000000,
        is_secure: 1,
        is_httponly: 0,
      },
    ];

    const result = await getChromiumCookiesMacOS("chrome");

    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      name: "test_cookie",
      value: "test_value",
      domain: ".example.com",
      path: "/",
      expires: 1706001600,
      secure: true,
      httpOnly: false,
    });
    expect(fs.copyFileSync).toHaveBeenCalled();
    expect(child_process.execFile).toHaveBeenCalledWith(
      "security",
      ["find-generic-password", "-w", "-a", "Chrome", "-s", "Chrome Safe Storage"],
      expect.any(Function),
    );
  });

  it("throws when neither profile nor root path exists", async () => {
    (fs.existsSync as unknown as ReturnType<typeof mock>).mockReturnValue(false);
    await expect(getChromiumCookiesMacOS("chrome", "Profile 1")).rejects.toThrow(
      "Cookies database not found for Google Chrome (Profile: Profile 1)",
    );
  });

  it("throws when path doesn't exist for non-profile browser", async () => {
    (fs.existsSync as unknown as ReturnType<typeof mock>).mockReturnValue(false);
    await expect(getChromiumCookiesMacOS("chrome", "")).rejects.toThrow(
      "Cookies database not found at /Users/testuser/Library/Application Support/Google/Chrome/Cookies",
    );
  });

  it("filters cookies by domain using smart domain matching", async () => {
    rows = [
      mkRow(".github.com", "github_main"),
      mkRow("github.com", "github_exact"),
      mkRow(".api.github.com", "github_api"),
      mkRow(".example.com", "example_cookie"),
    ];

    const result = await getChromiumCookiesMacOS("chrome", "Default", "github.com");

    expect(result).toHaveLength(2);
    expect(result.map((c) => c.name).sort()).toEqual(["github_exact", "github_main"]);
    expect(result.find((c) => c.name === "github_api")).toBeUndefined();
    expect(result.find((c) => c.name === "example_cookie")).toBeUndefined();
  });

  it("matches subdomain cookies AND parent domain when filtering by subdomain", async () => {
    rows = [
      mkRow(".api.github.com", "api_exact_with_dot"),
      mkRow("api.github.com", "api_exact"),
      mkRow(".github.com", "github_parent"),
      mkRow(".other.com", "other_cookie"),
    ];

    const result = await getChromiumCookiesMacOS("chrome", "Default", "api.github.com");
    expect(result).toHaveLength(3);
    expect(result.map((c) => c.name).sort()).toEqual(["api_exact", "api_exact_with_dot", "github_parent"]);
  });

  it("returns all cookies when domain filter is invalid (no dots)", async () => {
    rows = [mkRow(".example.com", "test_cookie")];
    const result = await getChromiumCookiesMacOS("chrome", "Default", "localhost");
    expect(result).toHaveLength(1);
  });

  it("returns empty array when no cookies match domain filter", async () => {
    rows = [mkRow(".example.com", "example_cookie")];
    const result = await getChromiumCookiesMacOS("chrome", "Default", "github.com");
    expect(result).toHaveLength(0);
  });
});

function mkRow(host_key: string, name: string): CookieRow {
  return {
    host_key,
    name,
    value: `value-${name}`,
    encrypted_value: null,
    path: "/",
    expires_utc: 0,
    is_secure: 1,
    is_httponly: 0,
  };
}
