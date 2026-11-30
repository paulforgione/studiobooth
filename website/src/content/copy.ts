import type { DesktopPlatform } from "@/lib/platform";

export interface ContrastItem {
  problem: string;
  headline: string;
  body: string;
}

export interface FeatureChapter {
  id: string;
  headline: string;
  body: string;
  bullets: string[];
  visualKind: "live-stage" | "brick-realism" | "studio-companion" | "batch-export";
}

export interface WorkflowStep {
  step: string;
  title: string;
  body: string;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface PlatformCopy {
  windowTitle: string;
  gpuStatus: string;
  openShortcut: string;
  hardwareNote: string;
  secondaryLabel: string;
}

export const SITE_META = {
  name: "Studio Booth",
  domain: "studiobooth.app",
  url: "https://studiobooth.app",
  title: "Studio Booth — Faster, live GPU rendering for BrickLink Studio MOCs",
  description:
    "Skip BrickLink Studio's blind, slow Eyesight renders. Drop in your .io file, light and frame live on your GPU, and export crisp MOC photography. Free & open source.",
};

export const HERO_COPY = {
  headline: "Stop waiting on BrickLink Studio renders.",
  subhead:
    "Drop in your .io MOC. See lighting and focus live on your GPU. Export crisp tabletop renders in a fraction of the time—without touching Blender.",
  githubCta: "View on GitHub",
  freeNote: "Free & open source · macOS, Windows & Linux",
  iosBanner: "Browsing on iPhone or iPad — showing Studio Booth for Mac.",
  androidPrompt: "Choose your desktop OS:",
  copyLinkLabel: "Copy link for your computer",
  copiedLinkLabel: "Link copied",
};

export const PLATFORM_COPY: Record<DesktopPlatform, PlatformCopy> = {
  mac: {
    windowTitle: "Studio Booth — Blacksmith.io",
    gpuStatus: "Apple Silicon Metal",
    openShortcut: "⌘O",
    hardwareNote: "Native Apple Silicon — renders directly on your Mac GPU.",
    secondaryLabel: "macOS 13+ · Free & open source",
  },
  windows: {
    windowTitle: "Studio Booth — Blacksmith.io",
    gpuStatus: "RTX OptiX Ready",
    openShortcut: "Ctrl+O",
    hardwareNote: "Windows 10 & 11 — uses your NVIDIA, AMD, or Intel GPU.",
    secondaryLabel: "64-bit Windows · Free & open source",
  },
  linux: {
    windowTitle: "Blacksmith.io — Studio Booth",
    gpuStatus: "GPU Accelerated",
    openShortcut: "Ctrl+O",
    hardwareNote: "Native Linux — uses your NVIDIA, AMD, or Intel GPU.",
    secondaryLabel: "AppImage & .deb · Free & open source",
  },
};

export interface BenchmarkEntry {
  label: string;
  timeLabel: string;
  seconds: number;
  highlight?: boolean;
}

export const BENCHMARK_SECTION = {
  eyebrow: "Real-world speed",
  headline: "24× faster on the same MOC.",
  subhead: "Same BrickLink Studio .io file, rendered at 1080p, 256 samples on the same machine.",
  entries: [
    {
      label: "Studio Booth (GPU Cycles)",
      timeLabel: "56 sec",
      seconds: 56,
      highlight: true,
    },
    {
      label: "BrickLink Studio (Eyesight)",
      timeLabel: "23 min",
      seconds: 1380,
      highlight: false,
    },
  ] satisfies BenchmarkEntry[],
};

export const CONTRAST_SECTION = {
  heading: "Built to replace the worst part of BrickLink Studio.",
  lead: "Studio is great for building MOCs. Its renderer is stuck in 2015.",
  items: [
    {
      problem: "Studio Eyesight renders blind",
      headline: "See the real shot before you hit Render.",
      body: "In Studio, you guess your angle, light, and DOF—then wait 20 minutes to find a blown-out highlight or floating brick. Studio Booth updates real GPU lighting and focus live while you frame.",
    },
    {
      problem: "Eyesight crawls on big MOCs",
      headline: "Full GPU speed, zero Blender setup.",
      body: "Studio’s renderer bottlenecks modern GPUs and chokes on large builds. Studio Booth runs Cycles straight on Metal, OptiX, or HIP—without fighting LDraw add-ons, broken scale, or node graphs.",
    },
    {
      problem: "One brick tweak resets everything",
      headline: "Edit in Studio. Reload in one click.",
      body: "Spot a misplaced tile mid-render? Fix it in Studio, hit Save, and Studio Booth flags changes detected—reloading your bricks while keeping your camera, lights, and backdrop locked.",
    },
  ] satisfies ContrastItem[],
};

export const FEATURE_CHAPTERS: FeatureChapter[] = [
  {
    id: "live-stage",
    headline: "Frame, light, and rack focus live.",
    body: "Orbit with the same camera controls as Studio, spin studio lights around your MOC, and click any brick to lock sharp Depth of Field.",
    bullets: [
      "Live GPU preview—no blind test renders",
      "Imports your saved BrickLink Studio camera views",
      "Click-to-focus DOF right on the minifig or detail you want sharp",
    ],
    visualKind: "live-stage",
  },
  {
    id: "brick-realism",
    headline: "Real ABS plastic, trans colors, and luminous parts.",
    body: "Studio Booth nails molded LEGO stud logos, subtle bevel seams, crisp trans/translucent polycarbonate, GITD glow, and optional micro-wear.",
    bullets: [
      "Molded stud logos & beveled brick seams",
      "Accurate Trans, Translucent, Pearl, Chrome, and Glow-in-the-Dark finishes",
      "Subtle per-brick color variation, smudges, and micro-scratches",
    ],
    visualKind: "brick-realism",
  },
  {
    id: "studio-companion",
    headline: "Built to sit right beside BrickLink Studio.",
    body: "Your .io files stay read-only. Move a brick in Studio, save, and reload in Studio Booth without losing your camera or lighting.",
    bullets: [
      "Drop .io, .ldr, or .mpd files directly—no export step",
      "PartDesigner prints, custom decals, and .zip part packs work out of the box",
      "Instant “Changes detected” reload keeps your whole stage intact",
    ],
    visualKind: "studio-companion",
  },
  {
    id: "batch-export",
    headline: "Queue every shot in one go.",
    body: "Stack hero shots, detail macros, and transparent cutouts in the Render Queue, compare looks with an A/B wipe, and export clean layers.",
    bullets: [
      "Batch-queue multiple views and MOCs overnight or while you build",
      "Side-by-side A/B wipe to compare lighting setups",
      "Transparent PNG cutouts with floor shadows for covers & instructions",
    ],
    visualKind: "batch-export",
  },
];

export const WORKFLOW_SECTION = {
  heading: "Three steps. No Blender rabbit hole.",
  steps: [
    {
      step: "1",
      title: "Drop your .io file",
      body: "Drag in any BrickLink Studio model. Decals, custom parts, and saved cameras come straight across.",
    },
    {
      step: "2",
      title: "Light & frame live",
      body: "Pick a studio lighting preset or HDRI, orbit smoothly, and click any brick to focus.",
    },
    {
      step: "3",
      title: "Render—or queue ten",
      body: "Export a 4K hero shot fast, or queue every angle for Rebrickable, Instagram, and instructions.",
    },
  ] satisfies WorkflowStep[],
};

export const DOWNLOAD_SECTION = {
  heading: "Render your next MOC faster.",
  subhead: "Free, open source, and local on your GPU. No accounts or watermarks.",
  otherPlatformsLabel: "All desktop downloads",
};

export const FAQ_SECTION = {
  heading: "Quick answers for builders.",
  items: [
    {
      question: "How is this better than BrickLink Studio’s built-in renderer?",
      answer:
        "Eyesight makes you guess lighting and framing, then wait blind on a slow render. Studio Booth gives you a live GPU preview, click-to-focus DOF, accurate trans/luminous materials, and one-click reload when you tweak bricks in Studio.",
    },
    {
      question: "Do I have to learn or set up Blender?",
      answer:
        "No. Studio Booth uses Blender Cycles silently under the hood (auto-detected or one-click installed) so you get real GPU raytracing with zero 3D software learning curve.",
    },
    {
      question: "Do PartDesigner decals, custom packs, and Studio cameras work?",
      answer:
        "Yes. Printed tiles, custom stickers inside your .io file, saved Studio cameras, and third-party .zip part packs (like Fabuland or Bionicle) load directly.",
    },
    {
      question: "Will it overwrite my BrickLink Studio .io files?",
      answer:
        "Never. Your models stay strictly read-only. Edit and save in Studio anytime, then click Reload in Studio Booth without losing your stage.",
    },
    {
      question: "Is it really free?",
      answer:
        "Yes—100% free and open source under GPLv3. No render credits, no subscriptions, and no watermarks.",
    },
  ] satisfies FaqItem[],
};

export const FOOTER_COPY = {
  tagline: "Fast, live GPU rendering for BrickLink Studio MOCs.",
  disclaimer:
    "Studio Booth is an independent open-source project and is not affiliated with, sponsored by, or endorsed by the LEGO Group or BrickLink.",
};

export const SUPPORT_COPY = {
  kofiUrl: "https://ko-fi.com/pauliwhirl",
  buttonLabel: "Buy me a cider",
  popupBadge: "Download started",
  popupHeading: "Thanks for downloading Studio Booth!",
  popupBody:
    "Studio Booth is 100% free and open source — no accounts, render credits, or watermarks. If it saves you time rendering your MOCs, consider buying me a cider to support development.",
  popupDismiss: "Maybe later",
};
