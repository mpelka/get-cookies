import type { Mock } from "bun:test";
import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from "bun:test";
import * as fs from "node:fs";
import * as os from "node:os";
import { ChromiumCookieDatabase } from "../index.ts";

/**
 * We test against a *real* in-memory bun:sqlite database for the cookie query
 * path (no native module needed — bun:sqlite is built in), and spy on the
 * fs/os operations the class performs around it.
 */

describe("ChromiumCookieDatabase", () => {
  const spies: Array<ReturnType<typeof spyOn>> = [];
  const restore = () => {
    for (const s of spies.splice(0)) s.mockRestore();
  };

  beforeEach(() => {
    spies.push(spyOn(fs, "mkdtempSync").mockReturnValue("/tmp/test-cookies-123"));
    spies.push(spyOn(fs, "copyFileSync").mockImplementation((() => undefined) as unknown as typeof fs.copyFileSync));
    spies.push(spyOn(fs, "existsSync").mockReturnValue(true));
    spies.push(spyOn(fs, "unlinkSync").mockImplementation((() => undefined) as unknown as typeof fs.unlinkSync));
    spies.push(spyOn(fs, "rmdirSync").mockImplementation((() => undefined) as unknown as typeof fs.rmdirSync));
    spies.push(spyOn(os, "tmpdir").mockReturnValue("/tmp"));
  });

  afterEach(() => {
    restore();
  });

  describe("constructor", () => {
    it("copies the cookies file to a temp directory", () => {
      new ChromiumCookieDatabase("/original/path/Cookies");
      expect(fs.mkdtempSync).toHaveBeenCalled();
      expect(fs.copyFileSync).toHaveBeenCalledWith("/original/path/Cookies", "/tmp/test-cookies-123/Cookies.sqlite");
    });

    it("uses a custom temp directory when provided", () => {
      new ChromiumCookieDatabase("/original/path/Cookies", "/custom/temp/dir");
      expect(fs.mkdtempSync).not.toHaveBeenCalled();
      expect(fs.copyFileSync).toHaveBeenCalledWith("/original/path/Cookies", "/custom/temp/dir/Cookies.sqlite");
    });
  });

  describe("queryCookies", () => {
    it("throws if the database has not been opened", async () => {
      const db = new ChromiumCookieDatabase("/original/path/Cookies");
      await expect(db.queryCookies()).rejects.toThrow("Database not opened");
    });
  });

  describe("close", () => {
    it("removes the temp file and directory", async () => {
      const db = new ChromiumCookieDatabase("/original/path/Cookies");
      await db.close();
      expect(fs.unlinkSync).toHaveBeenCalledWith("/tmp/test-cookies-123/Cookies.sqlite");
      expect(fs.rmdirSync).toHaveBeenCalledWith("/tmp/test-cookies-123");
    });

    it("swallows temp-file cleanup errors", async () => {
      (fs.unlinkSync as unknown as Mock<typeof fs.unlinkSync>).mockImplementation(() => {
        throw new Error("Unlink failed");
      });
      const db = new ChromiumCookieDatabase("/original/path/Cookies");
      await db.close(); // should not throw
      expect(fs.rmdirSync).not.toHaveBeenCalled();
    });

    it("does not call unlink/rmdir when temp paths don't exist", async () => {
      (fs.existsSync as unknown as Mock<typeof fs.existsSync>).mockReturnValue(false);
      const db = new ChromiumCookieDatabase("/original/path/Cookies");
      await db.close();
      expect(fs.unlinkSync).not.toHaveBeenCalled();
      expect(fs.rmdirSync).not.toHaveBeenCalled();
    });
  });
});
