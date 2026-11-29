import type { DesktopPlatform } from "./platform";

export const REPO_OWNER = "paulforgione";
export const REPO_NAME = "studiobooth";
export const GITHUB_REPO_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}`;
export const GITHUB_RELEASES_URL = `${GITHUB_REPO_URL}/releases`;

export interface DownloadOption {
  label: string;
  format: string;
  url: string;
  filename?: string;
}

export interface PlatformDownloadInfo {
  platform: DesktopPlatform;
  osName: string;
  ctaLabel: string;
  requirement: string;
  primary: DownloadOption;
  secondary?: DownloadOption;
}

export interface ReleaseManifest {
  version: string | null;
  releaseUrl: string;
  publishedAt: string | null;
  platforms: Record<DesktopPlatform, PlatformDownloadInfo>;
}

interface GitHubAsset {
  name: string;
  browser_download_url: string;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  html_url?: string;
  published_at?: string;
  assets?: GitHubAsset[];
}

function findAsset(assets: GitHubAsset[], pattern: RegExp): GitHubAsset | undefined {
  return assets.find((asset) => pattern.test(asset.name));
}

export function buildReleaseManifest(release?: GitHubReleaseResponse | null): ReleaseManifest {
  const assets = release?.assets ?? [];
  const releaseUrl = release?.html_url ?? GITHUB_RELEASES_URL;

  const macDmg = findAsset(assets, /\.dmg$/i);
  const winExe = findAsset(assets, /(-setup)?\.exe$/i);
  const winMsi = findAsset(assets, /\.msi$/i);
  const linuxAppImage = findAsset(assets, /\.AppImage$/i);
  const linuxDeb = findAsset(assets, /\.deb$/i);

  return {
    version: release?.tag_name ?? null,
    releaseUrl,
    publishedAt: release?.published_at ?? null,
    platforms: {
      mac: {
        platform: "mac",
        osName: "macOS",
        ctaLabel: "Download for Mac",
        requirement: "macOS 13+ on Apple Silicon",
        primary: {
          label: "Download .dmg",
          format: "Apple Silicon (.dmg)",
          url: macDmg?.browser_download_url ?? releaseUrl,
          filename: macDmg?.name,
        },
      },
      windows: {
        platform: "windows",
        osName: "Windows",
        ctaLabel: "Download for Windows",
        requirement: "Windows 10 or 11 (64-bit)",
        primary: {
          label: "Download Installer (.exe)",
          format: "64-bit Installer (.exe)",
          url: winExe?.browser_download_url ?? winMsi?.browser_download_url ?? releaseUrl,
          filename: winExe?.name ?? winMsi?.name,
        },
        secondary: {
          label: "MSI Package (.msi)",
          format: ".msi",
          url: winMsi?.browser_download_url ?? releaseUrl,
          filename: winMsi?.name,
        },
      },
      linux: {
        platform: "linux",
        osName: "Linux",
        ctaLabel: "Download for Linux",
        requirement: "Ubuntu, Fedora, Arch & most x64 distros",
        primary: {
          label: "Download AppImage",
          format: "Universal (.AppImage)",
          url: linuxAppImage?.browser_download_url ?? linuxDeb?.browser_download_url ?? releaseUrl,
          filename: linuxAppImage?.name ?? linuxDeb?.name,
        },
        secondary: {
          label: "Debian / Ubuntu (.deb)",
          format: ".deb",
          url: linuxDeb?.browser_download_url ?? releaseUrl,
          filename: linuxDeb?.name,
        },
      },
    },
  };
}

export async function getLatestRelease(): Promise<ReleaseManifest> {
  try {
    const res = await fetch(
      `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/latest`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "studiobooth.app",
        },
        next: { revalidate: 900 },
      }
    );

    if (!res.ok) {
      return buildReleaseManifest(null);
    }

    const data = (await res.json()) as GitHubReleaseResponse;
    return buildReleaseManifest(data);
  } catch {
    return buildReleaseManifest(null);
  }
}
