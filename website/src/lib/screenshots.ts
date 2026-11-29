import fs from "node:fs";
import path from "node:path";
import type { DesktopPlatform } from "./platform";

export type PlatformScreenshotMap = Record<DesktopPlatform, string | null>;

const EXTENSIONS = ["png", "webp", "jpg"];

/**
 * Checks public/screenshots/{mac,windows,linux}.{png,webp,jpg} on the server.
 * When real captures are added, the showcase swaps them in with zero code changes.
 */
export function resolvePlatformScreenshots(): PlatformScreenshotMap {
  const dir = path.join(process.cwd(), "public", "screenshots");

  const findFor = (os: DesktopPlatform): string | null => {
    for (const ext of EXTENSIONS) {
      const candidate = path.join(dir, `${os}.${ext}`);
      if (fs.existsSync(candidate)) {
        return `/screenshots/${os}.${ext}`;
      }
    }
    return null;
  };

  return {
    mac: findFor("mac"),
    windows: findFor("windows"),
    linux: findFor("linux"),
  };
}
