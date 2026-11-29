export type DesktopPlatform = "mac" | "windows" | "linux";
export type VisitorOs = "mac" | "ios" | "windows" | "linux" | "android" | "unknown";

export interface PlatformResolution {
  visitorOs: VisitorOs;
  defaultDesktop: DesktopPlatform;
  isMobile: boolean;
  showAndroidToggle: boolean;
  source: "query" | "client-hint" | "user-agent" | "fallback";
}

export interface DetectPlatformInput {
  userAgent?: string | null;
  secChUaPlatform?: string | null;
  secChUaMobile?: string | null;
  queryOverride?: string | null;
  isIpadDesktopMode?: boolean;
}

const VALID_QUERY_OS: Record<string, VisitorOs> = {
  mac: "mac",
  macos: "mac",
  osx: "mac",
  ios: "ios",
  iphone: "ios",
  ipad: "ios",
  windows: "windows",
  win: "windows",
  linux: "linux",
  ubuntu: "linux",
  android: "android",
};

export function visitorToResolution(
  visitorOs: VisitorOs,
  source: PlatformResolution["source"]
): PlatformResolution {
  switch (visitorOs) {
    case "mac":
      return {
        visitorOs: "mac",
        defaultDesktop: "mac",
        isMobile: false,
        showAndroidToggle: false,
        source,
      };
    case "ios":
      return {
        visitorOs: "ios",
        defaultDesktop: "mac",
        isMobile: true,
        showAndroidToggle: false,
        source,
      };
    case "windows":
      return {
        visitorOs: "windows",
        defaultDesktop: "windows",
        isMobile: false,
        showAndroidToggle: false,
        source,
      };
    case "linux":
      return {
        visitorOs: "linux",
        defaultDesktop: "linux",
        isMobile: false,
        showAndroidToggle: false,
        source,
      };
    case "android":
      return {
        visitorOs: "android",
        defaultDesktop: "windows",
        isMobile: true,
        showAndroidToggle: true,
        source,
      };
    default:
      return {
        visitorOs: "unknown",
        defaultDesktop: "mac",
        isMobile: false,
        showAndroidToggle: false,
        source,
      };
  }
}

function cleanQuotedHint(value?: string | null): string {
  return (value ?? "").replace(/^["']|["']$/g, "").trim().toLowerCase();
}

export function detectPlatform(input: DetectPlatformInput): PlatformResolution {
  const overrideKey = (input.queryOverride ?? "").trim().toLowerCase();
  if (overrideKey && overrideKey in VALID_QUERY_OS) {
    return visitorToResolution(VALID_QUERY_OS[overrideKey], "query");
  }

  if (input.isIpadDesktopMode) {
    return visitorToResolution("ios", "user-agent");
  }

  // 1. High-accuracy Sec-CH-UA-Platform Client Hint (Chromium browsers)
  const hint = cleanQuotedHint(input.secChUaPlatform);
  if (hint) {
    if (hint === "android") return visitorToResolution("android", "client-hint");
    if (hint === "ios") return visitorToResolution("ios", "client-hint");
    if (hint === "macos") return visitorToResolution("mac", "client-hint");
    if (hint === "windows") return visitorToResolution("windows", "client-hint");
    if (hint === "linux" || hint === "chrome os" || hint === "chromeos") {
      // Double-check UA in case an Android WebView reports Linux in Client Hints
      if (/android/i.test(input.userAgent ?? "")) {
        return visitorToResolution("android", "user-agent");
      }
      return visitorToResolution("linux", "client-hint");
    }
  }

  // 2. Standard User-Agent parsing (order is critical: mobile OS before desktop substrings)
  const ua = input.userAgent ?? "";
  if (ua) {
    if (/android/i.test(ua)) {
      return visitorToResolution("android", "user-agent");
    }
    if (/iphone|ipad|ipod/i.test(ua)) {
      return visitorToResolution("ios", "user-agent");
    }
    if (/windows|win32|win64|wow64/i.test(ua)) {
      return visitorToResolution("windows", "user-agent");
    }
    if (/macintosh|mac os x|darwin/i.test(ua)) {
      return visitorToResolution("mac", "user-agent");
    }
    if (/linux|x11|ubuntu|fedora|debian|arch|cros/i.test(ua)) {
      return visitorToResolution("linux", "user-agent");
    }
  }

  return visitorToResolution("unknown", "fallback");
}

export function platformDisplayName(platform: DesktopPlatform): string {
  switch (platform) {
    case "mac":
      return "macOS";
    case "windows":
      return "Windows";
    case "linux":
      return "Linux";
  }
}

export function visitorDisplayName(os: VisitorOs): string {
  switch (os) {
    case "mac":
      return "macOS";
    case "ios":
      return "iOS";
    case "windows":
      return "Windows";
    case "linux":
      return "Linux";
    case "android":
      return "Android";
    default:
      return "Desktop";
  }
}
