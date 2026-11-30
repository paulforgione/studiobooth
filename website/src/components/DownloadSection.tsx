"use client";

import React from "react";
import { Download, ExternalLink, Laptop, Monitor, Terminal } from "lucide-react";
import { usePlatform } from "./PlatformProvider";
import { AndroidWindowsLinuxToggle, CopyDesktopLinkButton } from "./PlatformToggle";
import { DOWNLOAD_SECTION, PLATFORM_COPY } from "@/content/copy";
import { GITHUB_RELEASES_URL, GITHUB_REPO_URL, type ReleaseManifest } from "@/lib/releases";
import type { DesktopPlatform } from "@/lib/platform";
import type { DownloadedBuildInfo } from "./SupportPopup";

interface DownloadSectionProps {
  release: ReleaseManifest;
  onDownloadBuild?: (info: DownloadedBuildInfo) => void;
}

const PLATFORM_ICON: Record<DesktopPlatform, React.ReactNode> = {
  mac: <Laptop size={16} aria-hidden="true" />,
  windows: <Monitor size={16} aria-hidden="true" />,
  linux: <Terminal size={16} aria-hidden="true" />,
};

export function HeroDownloadActions({ release, onDownloadBuild }: DownloadSectionProps) {
  const { activeDesktop, visitorOs, isMobile } = usePlatform();
  const info = release.platforms[activeDesktop];
  const copy = PLATFORM_COPY[activeDesktop];

  const desktopLabel =
    activeDesktop === "mac" ? "Mac" : activeDesktop === "windows" ? "Windows PC" : "Linux PC";
  const primaryIsFile = Boolean(info.primary.filename);
  const secondaryIsFile = Boolean(info.secondary?.filename);

  return (
    <div className="hero-actions-wrap">
      <div className="hero-cta-row">
        <a
          href={info.primary.url}
          download={info.primary.filename}
          className="btn btn-primary btn-lg"
          target={!primaryIsFile && info.primary.url.startsWith("http") ? "_blank" : undefined}
          rel={!primaryIsFile && info.primary.url.startsWith("http") ? "noopener noreferrer" : undefined}
          onClick={() =>
            onDownloadBuild?.({
              osName: info.osName,
              label: info.primary.label,
              filename: info.primary.filename,
              version: release.version,
            })
          }
        >
          <Download size={16} aria-hidden="true" />
          <span>{info.ctaLabel}</span>
          {release.version && <span className="btn-version">{release.version}</span>}
        </a>

        {isMobile ? (
          <CopyDesktopLinkButton targetLabel={desktopLabel} />
        ) : (
          <a
            href={GITHUB_REPO_URL}
            className="btn btn-secondary btn-lg"
            target="_blank"
            rel="noopener noreferrer"
          >
            <span>View on GitHub</span>
            <ExternalLink size={14} aria-hidden="true" />
          </a>
        )}
      </div>

      <div className="hero-meta-row">
        <span>{copy.hardwareNote}</span>
        {info.secondary && (
          <>
            <span className="meta-sep" aria-hidden="true">
              /
            </span>
            <a
              href={info.secondary.url}
              download={info.secondary.filename}
              className="inline-link"
              target={!secondaryIsFile ? "_blank" : undefined}
              rel={!secondaryIsFile ? "noopener noreferrer" : undefined}
              onClick={() =>
                onDownloadBuild?.({
                  osName: info.osName,
                  label: info.secondary!.label,
                  filename: info.secondary!.filename,
                  version: release.version,
                })
              }
            >
              Also as {info.secondary.label}
            </a>
          </>
        )}
        {visitorOs === "ios" && (
          <>
            <span className="meta-sep" aria-hidden="true">
              /
            </span>
            <a href="#download" className="inline-link">
              Windows &amp; Linux installers below
            </a>
          </>
        )}
      </div>
    </div>
  );
}

export function DownloadSection({ release, onDownloadBuild }: DownloadSectionProps) {
  const { activeDesktop, showAndroidToggle, isMobile, setActiveDesktop } = usePlatform();
  const activeInfo = release.platforms[activeDesktop];
  const activeCopy = PLATFORM_COPY[activeDesktop];

  const desktopLabel =
    activeDesktop === "mac" ? "Mac" : activeDesktop === "windows" ? "Windows PC" : "Linux PC";

  const allOrder: DesktopPlatform[] = ["mac", "windows", "linux"];

  return (
    <section id="download" className="section download-section">
      <div className="container">
        <div className="download-panel">
          <div className="download-panel-header">
            <h2>{DOWNLOAD_SECTION.heading}</h2>
            <p>{DOWNLOAD_SECTION.subhead}</p>
          </div>

          {showAndroidToggle && <AndroidWindowsLinuxToggle className="download-android-toggle" />}

          <div className="download-primary-card">
            <div className="download-primary-info">
              <div className="download-os-heading">
                {PLATFORM_ICON[activeDesktop]}
                <h3>Studio Booth for {activeInfo.osName}</h3>
                {release.version && <span className="version-pill">{release.version}</span>}
              </div>
              <p className="download-req">{activeInfo.requirement}</p>
              <p className="download-hw">{activeCopy.hardwareNote}</p>
            </div>

            <div className="download-primary-actions">
              <a
                href={activeInfo.primary.url}
                download={activeInfo.primary.filename}
                className="btn btn-primary btn-lg"
                target={!activeInfo.primary.filename ? "_blank" : undefined}
                rel={!activeInfo.primary.filename ? "noopener noreferrer" : undefined}
                onClick={() =>
                  onDownloadBuild?.({
                    osName: activeInfo.osName,
                    label: activeInfo.primary.label,
                    filename: activeInfo.primary.filename,
                    version: release.version,
                  })
                }
              >
                <Download size={16} aria-hidden="true" />
                <span>{activeInfo.primary.label}</span>
              </a>

              {activeInfo.secondary && (
                <a
                  href={activeInfo.secondary.url}
                  download={activeInfo.secondary.filename}
                  className="btn btn-secondary"
                  target={!activeInfo.secondary.filename ? "_blank" : undefined}
                  rel={!activeInfo.secondary.filename ? "noopener noreferrer" : undefined}
                  onClick={() =>
                    onDownloadBuild?.({
                      osName: activeInfo.osName,
                      label: activeInfo.secondary!.label,
                      filename: activeInfo.secondary!.filename,
                      version: release.version,
                    })
                  }
                >
                  <span>{activeInfo.secondary.label}</span>
                </a>
              )}

              {isMobile && <CopyDesktopLinkButton targetLabel={desktopLabel} />}
            </div>
          </div>

          <div className="download-all-grid" aria-label={DOWNLOAD_SECTION.otherPlatformsLabel}>
            {allOrder.map((os) => {
              const p = release.platforms[os];
              const isCurrent = os === activeDesktop;
              return (
                <div
                  key={os}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isCurrent}
                  className={`download-mini-card ${isCurrent ? "is-current" : ""}`}
                  onClick={() => setActiveDesktop(os)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setActiveDesktop(os);
                    }
                  }}
                >
                  <div className="download-mini-top">
                    <span className="download-mini-os">
                      {PLATFORM_ICON[os]}
                      <strong>{p.osName}</strong>
                    </span>
                    <span className="mini-preview-btn">
                      {isCurrent ? "Selected" : "Show UI"}
                    </span>
                  </div>
                  <p className="download-mini-req">{p.requirement}</p>
                  <div className="download-mini-links">
                    <a
                      href={p.primary.url}
                      download={p.primary.filename}
                      target={!p.primary.filename ? "_blank" : undefined}
                      rel={!p.primary.filename ? "noopener noreferrer" : undefined}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDownloadBuild?.({
                          osName: p.osName,
                          label: p.primary.label,
                          filename: p.primary.filename,
                          version: release.version,
                        });
                      }}
                    >
                      {p.primary.format}
                    </a>
                    {p.secondary && (
                      <a
                        href={p.secondary.url}
                        download={p.secondary.filename}
                        target={!p.secondary.filename ? "_blank" : undefined}
                        rel={!p.secondary.filename ? "noopener noreferrer" : undefined}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDownloadBuild?.({
                            osName: p.osName,
                            label: p.secondary!.label,
                            filename: p.secondary!.filename,
                            version: release.version,
                          });
                        }}
                      >
                        {p.secondary.format}
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="download-footnote">
            <span>Open source under GPLv3.</span>
            <a href={GITHUB_RELEASES_URL} target="_blank" rel="noopener noreferrer">
              Browse all releases &amp; checksums on GitHub
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
