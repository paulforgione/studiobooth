import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt = "Studio Booth — Photorealistic renders for BrickLink Studio builds";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

const brandIconBase64 = readFileSync(join(process.cwd(), "public/brand-icon.png")).toString("base64");
const brandIconDataUri = `data:image/png;base64,${brandIconBase64}`;

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px",
          background: "#f6f7f9",
          color: "#111621",
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
          <img
            src={brandIconDataUri}
            alt=""
            width={52}
            height={52}
            style={{ width: "52px", height: "52px" }}
          />
          <span style={{ fontSize: 32, fontWeight: 700, letterSpacing: "-0.02em" }}>
            Studio Booth
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "20px", maxWidth: "960px" }}>
          <div
            style={{
              fontSize: 64,
              fontWeight: 700,
              lineHeight: 1.08,
              letterSpacing: "-0.035em",
            }}
          >
            Your BrickLink Studio builds, photographed like real bricks.
          </div>
          <div style={{ fontSize: 28, color: "#4a5568", lineHeight: 1.4 }}>
            Live lighting, tactile brick realism, and batch renders for macOS, Windows, and Linux.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: 22,
            color: "#6c778c",
          }}
        >
          <span>studiobooth.app</span>
          <span style={{ color: "#1d8ee0", fontWeight: 600 }}>Free &amp; Open Source</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
