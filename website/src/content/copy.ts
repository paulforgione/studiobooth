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
  title: "Studio Booth — Photorealistic renders for BrickLink Studio builds",
  description:
    "Drop in a BrickLink Studio .io file, frame and light it live, and export photorealistic brick photography on Mac, Windows, and Linux. Free and open source.",
};

export const HERO_COPY = {
  headline: "Your BrickLink Studio builds, photographed like real bricks.",
  subhead:
    "Drop in an .io file, frame and light it live, and export tabletop-grade renders—without waiting blind or learning 3D software.",
  githubCta: "View on GitHub",
  freeNote: "Free & open source · macOS, Windows, and Linux",
  iosBanner: "Browsing on iPhone or iPad — showing Studio Booth for Mac.",
  androidPrompt: "Choose the computer you build on:",
  copyLinkLabel: "Copy link for your computer",
  copiedLinkLabel: "Link copied",
};

export const PLATFORM_COPY: Record<DesktopPlatform, PlatformCopy> = {
  mac: {
    windowTitle: "Studio Booth — Galactic_Explorer.io",
    gpuStatus: "Apple Silicon GPU",
    openShortcut: "⌘O",
    hardwareNote: "Built for Apple Silicon Macs — uses your Mac’s GPU automatically.",
    secondaryLabel: "macOS 13+ · Free & open source",
  },
  windows: {
    windowTitle: "Studio Booth — Galactic_Explorer.io",
    gpuStatus: "RTX Graphics Ready",
    openShortcut: "Ctrl+O",
    hardwareNote: "Built for Windows 10 & 11 — uses your NVIDIA, AMD, or Intel GPU automatically.",
    secondaryLabel: "64-bit Windows · Free & open source",
  },
  linux: {
    windowTitle: "Galactic_Explorer.io — Studio Booth",
    gpuStatus: "GPU Accelerated",
    openShortcut: "Ctrl+O",
    hardwareNote: "Native Linux desktop app — uses your NVIDIA, AMD, or Intel GPU automatically.",
    secondaryLabel: "AppImage & .deb · Free & open source",
  },
};

export const CONTRAST_SECTION = {
  heading: "Built for the parts of rendering that waste your evening.",
  lead: "You already did the hard work designing the build. Taking great photos of it shouldn’t be the bottleneck.",
  items: [
    {
      problem: "Rendering blind",
      headline: "Stop waiting 20 minutes to spot a bad shadow.",
      body: "Traditional renders force you to guess your camera angle and lighting, hit go, and hope. Studio Booth updates real light, reflections, and focus live while you stage—so you know the shot works before you export.",
    },
    {
      problem: "The 3D software detour",
      headline: "Studio photography without the Blender rabbit hole.",
      body: "You shouldn’t have to wrestle with import add-ons, shader graphs, or broken scale settings just to show off a MOC. Open your model, pick a lighting setup, adjust a few tactile sliders, and render.",
    },
    {
      problem: "Broken custom builds",
      headline: "Keep your decals, cameras, and rare parts intact.",
      body: "Printed tiles, custom stickers, saved BrickLink Studio camera angles, and third-party part packs come straight across. Spend your time framing the build—not hunting for missing pieces.",
    },
  ] satisfies ContrastItem[],
};

export const FEATURE_CHAPTERS: FeatureChapter[] = [
  {
    id: "live-stage",
    headline: "Frame it, light it, see it—before you commit.",
    body: "Orbit your model smoothly, rotate studio softboxes or natural daylight around every slope, and watch shadows settle live in the viewport. When you want crisp macro focus, click the exact brick you want sharp and let the rest softly fall away.",
    bullets: [
      "Rotate lighting and dial exposure with live visual feedback",
      "Jump straight to camera angles you already saved in BrickLink Studio",
      "Click any brick to lock sharp Depth of Field right where eyes should land",
    ],
    visualKind: "live-stage",
  },
  {
    id: "brick-realism",
    headline: "Plastic that looks built, not simulated.",
    body: "CGI brick renders give themselves away when every piece looks impossibly smooth and identical. Studio Booth restores the subtle cues of real tabletop photography—molded stud logos, crisp seams, faint piece-to-piece color variation, and optional light wear.",
    bullets: [
      "Molded stud logos and beveled brick seams that catch studio highlights",
      "Subtle piece-to-piece color variation like real injection-molded plastic",
      "Dial in micro-scratches and faint smudges for unmistakable close-up realism",
    ],
    visualKind: "brick-realism",
  },
  {
    id: "studio-companion",
    headline: "Spot a stray brick? Fix it without starting over.",
    body: "Studio Booth sits cleanly beside BrickLink Studio and never touches your source files. Catch a misplaced plate mid-shoot, fix it in Studio, hit Save, and reload in one click—your camera, lights, and backdrop stay locked right where you left them.",
    bullets: [
      "Drag and drop .io, .ldr, or .mpd files directly—no manual export step",
      "Import .zip custom part packs or link local folders for community libraries",
      "One-click reload keeps your entire Stage intact after edits in Studio",
    ],
    visualKind: "studio-companion",
  },
  {
    id: "batch-export",
    headline: "Shoot an entire listing in one sitting.",
    body: "Stack up your hero angle, rear view, close-up detail, and transparent cutout in the Render Queue, then walk away. Compare renders side by side with a split-screen wipe, save your signature lighting as a Stage Preset, and export clean layers for covers and instructions.",
    bullets: [
      "Queue multiple angles and models so you never babysit renders one by one",
      "Compare lighting or finish tweaks with an instant A/B split-screen wipe",
      "Export transparent backgrounds with natural floor shadows or Photoshop-ready layers",
    ],
    visualKind: "batch-export",
  },
];

export const WORKFLOW_SECTION = {
  heading: "From .io file to finished photo in three steps.",
  steps: [
    {
      step: "1",
      title: "Drop your build in",
      body: "Drag any BrickLink Studio .io, .ldr, or .mpd file into Studio Booth. Your parts, decals, and saved cameras appear ready to shoot.",
    },
    {
      step: "2",
      title: "Light and frame live",
      body: "Pick a built-in studio setup or your own HDRI, orbit to the best angle, click a brick to focus, and choose a backdrop or transparent floor.",
    },
    {
      step: "3",
      title: "Export one shot—or ten",
      body: "Render a crisp 4K hero image right now, or queue every angle for Rebrickable, instructions, and social posts and come back to finished files.",
    },
  ] satisfies WorkflowStep[],
};

export const DOWNLOAD_SECTION = {
  heading: "Ready for your next build.",
  subhead:
    "Download Studio Booth free for your desktop. No accounts, no subscriptions, and no watermarks.",
  otherPlatformsLabel: "All desktop downloads",
};

export const FAQ_SECTION = {
  heading: "Questions builders ask first.",
  items: [
    {
      question: "Is Studio Booth really free?",
      answer:
        "Yes. Studio Booth is free and open source under the GPLv3 license. There are no paid tiers, no render credits, and no watermarks on your images.",
    },
    {
      question: "Do I need to install or know Blender?",
      answer:
        "No. If Blender is already on your computer, Studio Booth detects and uses it automatically behind the scenes. If not, Studio Booth offers a one-click download the first time you open it—and you never have to learn Blender’s interface.",
    },
    {
      question: "Will it edit or overwrite my BrickLink Studio files?",
      answer:
        "Never. Your .io, .ldr, and .mpd files stay strictly read-only. Edit your model in BrickLink Studio whenever you like, save, and click Reload in Studio Booth without losing your camera or lighting.",
    },
    {
      question: "Do custom part packs, stickers, and printed tiles work?",
      answer:
        "Yes. Printed parts and decals stored inside your .io model come through automatically. For third-party libraries like Fabuland or Bionicle, drop in a .zip pack or link a folder once in Settings.",
    },
    {
      question: "Will it actually use my graphics card?",
      answer:
        "Yes. Studio Booth automatically picks the fastest graphics acceleration available on your Mac, Windows PC, or Linux machine—giving you smooth previews while framing and full-speed final renders.",
    },
  ] satisfies FaqItem[],
};

export const FOOTER_COPY = {
  tagline: "Photorealistic tabletop rendering for BrickLink Studio builders.",
  disclaimer:
    "Studio Booth is an independent open-source project and is not affiliated with, sponsored by, or endorsed by the LEGO Group or BrickLink.",
};
