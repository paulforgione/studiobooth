"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Apple, Check, Download, ExternalLink } from "lucide-react";
import { usePlatform } from "./PlatformProvider";
import {
  AndroidWindowsLinuxToggle,
  DesktopPlatformTabs,
  VisitorPreviewSwitcher,
} from "./PlatformToggle";
import { AppShowcase } from "./AppShowcase";
import { FeatureVisual } from "./FeatureVisuals";
import { DownloadSection, HeroDownloadActions } from "./DownloadSection";
import { SupportPopup, type DownloadedBuildInfo } from "./SupportPopup";
import { ThemeToggle } from "./ThemeToggle";
import {
  BENCHMARK_SECTION,
  CONTRAST_SECTION,
  FAQ_SECTION,
  FEATURE_CHAPTERS,
  FOOTER_COPY,
  HERO_COPY,
  SITE_META,
  SUPPORT_COPY,
  WORKFLOW_SECTION,
} from "@/content/copy";
import { GITHUB_RELEASES_URL, GITHUB_REPO_URL, type ReleaseManifest } from "@/lib/releases";
import type { PlatformScreenshotMap } from "@/lib/screenshots";

interface LandingPageProps {
  release: ReleaseManifest;
  screenshots: PlatformScreenshotMap;
}

export function LandingPage({ release, screenshots }: LandingPageProps) {
  const { activeDesktop, visitorOs, showAndroidToggle } = usePlatform();
  const activeRelease = release.platforms[activeDesktop];
  const [downloadedBuild, setDownloadedBuild] = useState<DownloadedBuildInfo | null>(null);
  const popupTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (popupTimerRef.current !== null) {
        window.clearTimeout(popupTimerRef.current);
      }
    };
  }, []);

  const handleDownloadBuild = useCallback((info: DownloadedBuildInfo) => {
    if (popupTimerRef.current !== null) {
      window.clearTimeout(popupTimerRef.current);
    }
    popupTimerRef.current = window.setTimeout(() => {
      setDownloadedBuild(info);
      popupTimerRef.current = null;
    }, 250);
  }, []);

  const handleClosePopup = useCallback(() => {
    setDownloadedBuild(null);
  }, []);

  return (
    <div className="site-shell">
      {/* Top Navigation */}
      <header className="site-header">
        <div className="container header-inner">
          <a href="#" className="site-brand" aria-label={SITE_META.name}>
            <img
              className="site-brand-icon"
              src="/brand-icon.png"
              alt=""
              width={30}
              height={30}
              aria-hidden="true"
            />
            <span className="site-brand-name">{SITE_META.name}</span>
          </a>

          <nav className="site-nav" aria-label="Primary">
            <a href="#features">Features</a>
            <a href="#workflow">How it works</a>
            <a href="#faq">FAQ</a>
            <a href={GITHUB_REPO_URL} target="_blank" rel="noopener noreferrer">
              GitHub
            </a>
          </nav>

          <div className="header-actions">
            <ThemeToggle />
            <a
              href={activeRelease.primary.filename ? activeRelease.primary.url : "#download"}
              download={activeRelease.primary.filename}
              className="btn btn-primary btn-sm header-download-btn"
              onClick={() => {
                if (activeRelease.primary.filename) {
                  handleDownloadBuild({
                    osName: activeRelease.osName,
                    label: activeRelease.primary.label,
                    filename: activeRelease.primary.filename,
                    version: release.version,
                  });
                }
              }}
            >
              <Download size={14} aria-hidden="true" />
              <span>{activeRelease.ctaLabel}</span>
            </a>
          </div>
        </div>
      </header>

      <main>
        {/* Hero Section */}
        <section className="hero-section">
          <div className="container">
            <div className="hero-copy">
              {visitorOs === "ios" && (
                <p className="context-note" role="status">
                  {HERO_COPY.iosBanner}
                </p>
              )}

              <h1 className="hero-headline">{HERO_COPY.headline}</h1>
              <p className="hero-subhead">{HERO_COPY.subhead}</p>

              {showAndroidToggle && <AndroidWindowsLinuxToggle className="hero-android-toggle" />}

              <HeroDownloadActions release={release} onDownloadBuild={handleDownloadBuild} />
            </div>

            <div className="hero-showcase-block">
              <div className="showcase-toolbar">
                <DesktopPlatformTabs />
              </div>
              <AppShowcase screenshots={screenshots} />
            </div>
          </div>
        </section>

        {/* Problem -> Payoff Contrast Section */}
        <section className="section contrast-section">
          <div className="container">
            <div className="section-intro">
              <h2>{CONTRAST_SECTION.heading}</h2>
              <p>{CONTRAST_SECTION.lead}</p>
            </div>

            <div className="contrast-grid">
              {CONTRAST_SECTION.items.map((item) => (
                <article key={item.problem} className="contrast-item">
                  <p className="contrast-problem">{item.problem}</p>
                  <h3>{item.headline}</h3>
                  <p className="contrast-body">{item.body}</p>
                </article>
              ))}
            </div>

            {/* Real-World Speed Benchmark (Same MOC, 1080p, 256 samples) */}
            <div className="benchmark-card" aria-label="Render speed comparison">
              <div className="benchmark-copy">
                <span className="benchmark-eyebrow">{BENCHMARK_SECTION.eyebrow}</span>
                <h3>{BENCHMARK_SECTION.headline}</h3>
                <p>{BENCHMARK_SECTION.subhead}</p>
              </div>
              <div className="benchmark-bars">
                {BENCHMARK_SECTION.entries.map((entry) => {
                  const maxSec = Math.max(...BENCHMARK_SECTION.entries.map((e) => e.seconds));
                  const pct = Math.max(4.5, Math.round((entry.seconds / maxSec) * 100));
                  return (
                    <div
                      key={entry.label}
                      className={`benchmark-row ${entry.highlight ? "is-booth" : ""}`}
                    >
                      <div className="benchmark-row-head">
                        <span>{entry.label}</span>
                        <strong className="tabular">{entry.timeLabel}</strong>
                      </div>
                      <div className="benchmark-track">
                        <div className="benchmark-fill" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Benefit-First Feature Chapters */}
        <section id="features" className="section features-section">
          <div className="container">
            <div className="chapters-stack">
              {FEATURE_CHAPTERS.map((chapter, index) => (
                <article
                  key={chapter.id}
                  className={`feature-chapter ${index % 2 === 1 ? "is-reversed" : ""}`}
                >
                  <div className="feature-copy">
                    <h2>{chapter.headline}</h2>
                    <p className="feature-lead">{chapter.body}</p>
                    <ul className="feature-list">
                      {chapter.bullets.map((bullet) => (
                        <li key={bullet}>
                          <Check size={15} className="feature-check" aria-hidden="true" />
                          <span>{bullet}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="feature-media">
                    <FeatureVisual kind={chapter.visualKind} />
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 3-Step Workflow (Actual Sequence) */}
        <section id="workflow" className="section workflow-section">
          <div className="container">
            <div className="section-intro">
              <h2>{WORKFLOW_SECTION.heading}</h2>
            </div>

            <ol className="workflow-grid">
              {WORKFLOW_SECTION.steps.map((step) => (
                <li key={step.step} className="workflow-step">
                  <span className="workflow-number">{step.step}</span>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* OS-Adaptive Download Section */}
        <DownloadSection release={release} onDownloadBuild={handleDownloadBuild} />

        {/* Ruthless FAQ */}
        <section id="faq" className="section faq-section">
          <div className="container">
            <div className="faq-layout">
              <div className="faq-heading">
                <h2>{FAQ_SECTION.heading}</h2>
                <p>
                  Still curious? Read the source code or open a discussion on{" "}
                  <a
                    href={GITHUB_REPO_URL}
                    className="inline-link"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    GitHub
                  </a>
                  .
                </p>
              </div>

              <div className="faq-list">
                {FAQ_SECTION.items.map((item) => (
                  <details key={item.question} className="faq-item">
                    <summary>{item.question}</summary>
                    <p>{item.answer}</p>
                  </details>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="site-footer">
        <div className="container footer-inner">
          <div className="footer-top">
            <div className="footer-brand-col">
              <div className="site-brand">
                <img
                  className="site-brand-icon"
                  src="/brand-icon.png"
                  alt=""
                  width={30}
                  height={30}
                  aria-hidden="true"
                />
                <span className="site-brand-name">{SITE_META.name}</span>
              </div>
              <p className="footer-tagline">{FOOTER_COPY.tagline}</p>
              <p className="footer-credit">
                Another{" "}
                <a href="https://forgi.one" target="_blank" rel="noopener noreferrer">
                  forgi.one
                </a>{" "}
                project.
              </p>
            </div>

            <div className="footer-links">
              <a href="#download">Download</a>
              <a href={GITHUB_REPO_URL} target="_blank" rel="noopener noreferrer">
                GitHub <ExternalLink size={12} aria-hidden="true" />
              </a>
              <a href={GITHUB_RELEASES_URL} target="_blank" rel="noopener noreferrer">
                Releases
              </a>
              <a
                href={`${GITHUB_REPO_URL}/blob/main/LICENSE`}
                target="_blank"
                rel="noopener noreferrer"
              >
                GPLv3 License
              </a>
              <a
                href={SUPPORT_COPY.kofiUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="footer-cider-btn"
              >
                <Apple size={14} className="cider-apple-icon" aria-hidden="true" />
                <span>{SUPPORT_COPY.buttonLabel}</span>
                <ExternalLink size={12} aria-hidden="true" />
              </a>
            </div>
          </div>

          <div className="footer-bottom">
            <p className="footer-disclaimer">{FOOTER_COPY.disclaimer}</p>
            <VisitorPreviewSwitcher />
          </div>
        </div>
      </footer>

      <SupportPopup build={downloadedBuild} onClose={handleClosePopup} />
    </div>
  );
}
