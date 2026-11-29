import { describe, expect, it } from "vitest";
import { detectPlatform } from "./platform";

describe("detectPlatform", () => {
  it("maps macOS visitors to Mac UI", () => {
    const res = detectPlatform({
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Safari/537.36",
    });
    expect(res.visitorOs).toBe("mac");
    expect(res.defaultDesktop).toBe("mac");
    expect(res.showAndroidToggle).toBe(false);
  });

  it("maps iPhone and iPad visitors to Mac UI", () => {
    const iphone = detectPlatform({
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148",
    });
    expect(iphone.visitorOs).toBe("ios");
    expect(iphone.defaultDesktop).toBe("mac");
    expect(iphone.isMobile).toBe(true);
    expect(iphone.showAndroidToggle).toBe(false);

    const ipadDesktop = detectPlatform({
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
      isIpadDesktopMode: true,
    });
    expect(ipadDesktop.visitorOs).toBe("ios");
    expect(ipadDesktop.defaultDesktop).toBe("mac");
    expect(ipadDesktop.isMobile).toBe(true);
  });

  it("maps Windows visitors to Windows UI", () => {
    const res = detectPlatform({
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0",
    });
    expect(res.visitorOs).toBe("windows");
    expect(res.defaultDesktop).toBe("windows");
    expect(res.showAndroidToggle).toBe(false);
  });

  it("maps Linux visitors to Linux UI", () => {
    const res = detectPlatform({
      userAgent: "Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0",
    });
    expect(res.visitorOs).toBe("linux");
    expect(res.defaultDesktop).toBe("linux");
    expect(res.showAndroidToggle).toBe(false);
  });

  it("maps Android visitors to the Windows / Linux toggle (even when UA includes Linux)", () => {
    const res = detectPlatform({
      userAgent:
        "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36",
    });
    expect(res.visitorOs).toBe("android");
    expect(res.defaultDesktop).toBe("windows");
    expect(res.isMobile).toBe(true);
    expect(res.showAndroidToggle).toBe(true);
  });

  it("prioritizes Sec-CH-UA-Platform Client Hints cleanly", () => {
    const res = detectPlatform({
      secChUaPlatform: '"Windows"',
      userAgent: "CustomAgent/1.0",
    });
    expect(res.visitorOs).toBe("windows");
    expect(res.source).toBe("client-hint");
  });

  it("supports explicit query overrides for previewing any OS", () => {
    const androidOverride = detectPlatform({
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
      queryOverride: "android",
    });
    expect(androidOverride.visitorOs).toBe("android");
    expect(androidOverride.showAndroidToggle).toBe(true);
    expect(androidOverride.source).toBe("query");

    const linuxOverride = detectPlatform({
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
      queryOverride: "linux",
    });
    expect(linuxOverride.visitorOs).toBe("linux");
    expect(linuxOverride.defaultDesktop).toBe("linux");
  });
});
