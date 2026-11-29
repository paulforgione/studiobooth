"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import {
  detectPlatform,
  visitorToResolution,
  type DesktopPlatform,
  type PlatformResolution,
  type VisitorOs,
} from "@/lib/platform";

interface PlatformContextValue {
  visitorOs: VisitorOs;
  activeDesktop: DesktopPlatform;
  isMobile: boolean;
  showAndroidToggle: boolean;
  setActiveDesktop: (desktop: DesktopPlatform) => void;
  simulateVisitorOs: (os: VisitorOs) => void;
}

const PlatformContext = createContext<PlatformContextValue | null>(null);

interface PlatformProviderProps {
  initialResolution: PlatformResolution;
  children: React.ReactNode;
}

export function PlatformProvider({ initialResolution, children }: PlatformProviderProps) {
  const [resolution, setResolution] = useState<PlatformResolution>(initialResolution);
  const [activeDesktop, setActiveDesktop] = useState<DesktopPlatform>(
    initialResolution.defaultDesktop
  );

  // Client-side refinement for iPadOS desktop-mode Safari or static fallbacks
  useEffect(() => {
    if (initialResolution.source === "query") return;

    const nav = window.navigator as Navigator & {
      userAgentData?: { platform?: string; mobile?: boolean };
    };
    const isIpadDesktopMode =
      nav.platform === "MacIntel" && typeof nav.maxTouchPoints === "number" && nav.maxTouchPoints > 1;

    if (isIpadDesktopMode && resolution.visitorOs !== "ios") {
      const next = visitorToResolution("ios", "user-agent");
      setResolution(next);
      setActiveDesktop(next.defaultDesktop);
      return;
    }

    if (resolution.visitorOs === "unknown") {
      const refined = detectPlatform({
        userAgent: nav.userAgent,
        secChUaPlatform: nav.userAgentData?.platform ?? null,
        isIpadDesktopMode,
      });
      if (refined.visitorOs !== "unknown") {
        setResolution(refined);
        setActiveDesktop(refined.defaultDesktop);
      }
    }
  }, [initialResolution.source, resolution.visitorOs]);

  const simulateVisitorOs = (os: VisitorOs) => {
    const next = visitorToResolution(os, "query");
    setResolution(next);
    setActiveDesktop(next.defaultDesktop);
  };

  const value = useMemo<PlatformContextValue>(
    () => ({
      visitorOs: resolution.visitorOs,
      activeDesktop,
      isMobile: resolution.isMobile,
      showAndroidToggle: resolution.showAndroidToggle,
      setActiveDesktop,
      simulateVisitorOs,
    }),
    [resolution, activeDesktop]
  );

  return <PlatformContext.Provider value={value}>{children}</PlatformContext.Provider>;
}

export function usePlatform(): PlatformContextValue {
  const ctx = useContext(PlatformContext);
  if (!ctx) {
    throw new Error("usePlatform must be used within a PlatformProvider");
  }
  return ctx;
}
