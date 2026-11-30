import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt = "Studio Booth";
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
          alignItems: "center",
          justifyContent: "center",
          background:
            "radial-gradient(circle at 50% 44%, #1e2d45 0%, #111826 52%, #0a0e16 100%)",
          position: "relative",
        }}
      >
        <div
          style={{
            position: "absolute",
            width: "520px",
            height: "520px",
            borderRadius: "9999px",
            background:
              "radial-gradient(circle, rgba(35, 160, 255, 0.24) 0%, rgba(35, 160, 255, 0) 70%)",
          }}
        />
        <img
          src={brandIconDataUri}
          alt="Studio Booth"
          width={460}
          height={460}
          style={{
            width: "460px",
            height: "460px",
          }}
        />
      </div>
    ),
    { ...size }
  );
}
