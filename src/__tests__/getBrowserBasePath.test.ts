import { afterEach, describe, expect, it, spyOn } from "bun:test";
import * as os from "node:os";
import { getBrowserBasePath } from "../index.ts";

describe("getBrowserBasePath", () => {
  let homedirSpy: ReturnType<typeof spyOn>;

  afterEach(() => {
    homedirSpy?.mockRestore();
  });

  it("should construct correct path for Chrome config", () => {
    homedirSpy = spyOn(os, "homedir").mockReturnValue("/Users/testuser");
    const chromeConfig = {
      id: "chrome",
      name: "Google Chrome",
      macOsBaseDir: "Google/Chrome",
      keyringAccount: "Chrome",
      keyringService: "Chrome Safe Storage",
      supportsProfiles: true,
    };

    const result = getBrowserBasePath(chromeConfig);
    expect(result).toBe("/Users/testuser/Library/Application Support/Google/Chrome");
  });

  it("should construct correct path for Chromium config", () => {
    homedirSpy = spyOn(os, "homedir").mockReturnValue("/Users/testuser");
    const chromiumConfig = {
      id: "chromium",
      name: "Chromium",
      macOsBaseDir: "Chromium",
      keyringAccount: "Chromium",
      keyringService: "Chromium Safe Storage",
      supportsProfiles: true,
    };

    const result = getBrowserBasePath(chromiumConfig);
    expect(result).toBe("/Users/testuser/Library/Application Support/Chromium");
  });

  it("should handle different home directories", () => {
    homedirSpy = spyOn(os, "homedir").mockReturnValue("/home/linux-user");
    const config = {
      id: "test",
      name: "Test Browser",
      macOsBaseDir: "Test/Browser",
      keyringAccount: "Test",
      keyringService: "Test Safe Storage",
      supportsProfiles: true,
    };

    const result = getBrowserBasePath(config);
    expect(result).toBe("/home/linux-user/Library/Application Support/Test/Browser");
  });

  it("should handle home directory with spaces", () => {
    homedirSpy = spyOn(os, "homedir").mockReturnValue("/Users/test user");
    const config = {
      id: "test",
      name: "Test Browser",
      macOsBaseDir: "Test Browser",
      keyringAccount: "Test",
      keyringService: "Test Safe Storage",
      supportsProfiles: false,
    };

    const result = getBrowserBasePath(config);
    expect(result).toBe("/Users/test user/Library/Application Support/Test Browser");
  });
});
