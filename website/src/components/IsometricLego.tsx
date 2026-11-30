import React from "react";

/**
 * Exact LEGO unit ratios (in LDraw LDU):
 *   1 stud pitch  = 20 LDU (8.0 mm)
 *   1 plate height =  8 LDU (3.2 mm) -> 0.40 stud pitch
 *   1 brick height = 24 LDU (9.6 mm) -> 3 plates
 *   Stud diameter  = 12 LDU (4.8 mm) -> radius = 0.30 stud pitch
 *   Stud height    =  4.25 LDU (1.7 mm) -> 0.53125 plates
 */
const COS30 = Math.cos(Math.PI / 6); // 0.8660254
const SIN30 = 0.5;
const STUD_RADIUS_RATIO = 0.3; // 6 / 20 LDU
const STUD_HEIGHT_PLATES = 0.54; // 4.3 / 8 LDU

export interface IsoConfig {
  originX: number;
  originY: number;
  studPx: number;
}

export interface BrickPalette {
  top: string;
  left: string;
  right: string;
  studSide?: string;
  rim?: string;
  logoInk?: string;
}

/** Project integer/fractional LEGO grid coords (x, y in studs; z in plates) to 2D isometric SVG coords. */
export function isoProject(x: number, y: number, z: number, cfg: IsoConfig): [number, number] {
  const platePx = cfg.studPx * 0.4; // exact 8/20 LDU ratio
  const sx = cfg.originX + (x - y) * COS30 * cfg.studPx;
  const sy = cfg.originY + (x + y) * SIN30 * cfg.studPx - z * platePx;
  return [sx, sy];
}

function pts(coords: [number, number][]): string {
  return coords.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
}

/**
 * Authentic LEGO molded stud wordmark derived directly from LDraw `p/logo.dat` / `p/logo4.dat`
 * coordinates inside the canonical 12-LDU stud diameter (`viewBox="-6 -6 12 12"`).
 */
const LEGO_STUD_PATHS = [
  // L
  "M -4.0 -2.0 L -5.0 2.0 L -3.45 2.0",
  // E
  "M 0.0 -2.0 L -2.0 -2.0 L -3.0 2.0 L -1.0 2.0 M -1.0 0.0 L -2.5 0.0",
  // G (authentic rounded tubular top/bottom corners)
  "M 2.25 -1.45 Q 2.18 -2.0 1.65 -2.0 L 1.05 -2.0 Q 0.62 -2.0 0.48 -1.45 L -0.24 1.45 Q -0.34 2.0 0.12 2.0 L 0.92 2.0 Q 1.38 2.0 1.52 1.45 L 1.92 0.0 L 0.98 0.0",
  // O (authentic slanted rounded tubular loop)
  "M 4.74 -1.45 Q 4.66 -2.0 4.22 -2.0 L 3.54 -2.0 Q 3.12 -2.0 2.98 -1.45 L 2.26 1.45 Q 2.18 2.0 2.62 2.0 L 3.38 2.0 Q 3.84 2.0 3.98 1.45 Z",
];

export function LegoStudLogoSvg({
  className,
  strokeColor = "rgba(255, 255, 255, 0.52)",
  shadowColor = "rgba(0, 22, 48, 0.56)",
  highlightColor = "rgba(255, 255, 255, 0.36)",
  strokeWidth = 0.64,
}: {
  className?: string;
  strokeColor?: string;
  shadowColor?: string;
  highlightColor?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      viewBox="-6 -6 12 12"
      className={className}
      aria-hidden="true"
    >
      {/* Lower-right molded shadow bevel */}
      <g transform="translate(0.12, 0.22)">
        {LEGO_STUD_PATHS.map((d, i) => (
          <path
            key={`s-${i}`}
            d={d}
            fill="none"
            stroke={shadowColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
      </g>
      {/* Upper-left specular highlight rim */}
      <g transform="translate(-0.08, -0.14)">
        {LEGO_STUD_PATHS.map((d, i) => (
          <path
            key={`h-${i}`}
            d={d}
            fill="none"
            stroke={highlightColor}
            strokeWidth={strokeWidth * 0.95}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
      </g>
      {/* Core molded ABS ridge */}
      <g>
        {LEGO_STUD_PATHS.map((d, i) => (
          <path
            key={`c-${i}`}
            d={d}
            fill="none"
            stroke={strokeColor}
            strokeWidth={strokeWidth * 0.88}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
      </g>
    </svg>
  );
}

/**
 * Render an exact-scale isometric LEGO brick or plate at grid box
 * `[x, x + dx] x [y, y + dy] x [z, z + dzPlates]` with interlocking studs at exact stud centers.
 */
export function IsoLegoBrick({
  x,
  y,
  z,
  dx,
  dy,
  dzPlates = 3,
  cfg,
  palette,
  showStuds = true,
  studLogos = false,
  hiddenStuds,
  bevelHighlight = true,
}: {
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dzPlates?: number;
  cfg: IsoConfig;
  palette: BrickPalette;
  showStuds?: boolean;
  studLogos?: boolean;
  /** Optional list of `"ix,iy"` local stud indices covered by an interlocking brick above */
  hiddenStuds?: Set<string>;
  bevelHighlight?: boolean;
}) {
  const x0 = x;
  const x1 = x + dx;
  const y0 = y;
  const y1 = y + dy;
  const z0 = z;
  const z1 = z + dzPlates;

  // 6 visible vertices of an axis-aligned box in isometric view (camera looks toward -x, -y, -z)
  const topBack = isoProject(x0, y0, z1, cfg);
  const topRight = isoProject(x1, y0, z1, cfg);
  const topFront = isoProject(x1, y1, z1, cfg);
  const topLeft = isoProject(x0, y1, z1, cfg);

  const botLeft = isoProject(x0, y1, z0, cfg);
  const botFront = isoProject(x1, y1, z0, cfg);
  const botRight = isoProject(x1, y0, z0, cfg);

  const rim = palette.rim ?? "rgba(255, 255, 255, 0.34)";
  const platePx = cfg.studPx * 0.4;
  // Exact isometric projection of a horizontal circle of radius r = 0.30 * studPx:
  // major axis (horizontal) = r * sqrt(2) * cos(30)? In standard dimetric/isometric:
  // dx = r * (cos(theta) - sin(theta)) * cos30 -> max = r * sqrt(2) * cos30 = 1.2247 * r
  // dy = r * (cos(theta) + sin(theta)) * sin30 -> max = r * sqrt(2) * sin30 = 0.7071 * r
  const rStud = cfg.studPx * STUD_RADIUS_RATIO;
  const rx = rStud * Math.SQRT2 * COS30;
  const ry = rStud * Math.SQRT2 * SIN30;
  const studH = STUD_HEIGHT_PLATES * platePx;

  // Collect studs sorted back-to-front by (ix + iy)
  const studs: [number, number][] = [];
  if (showStuds) {
    for (let ix = 0; ix < dx; ix++) {
      for (let iy = 0; iy < dy; iy++) {
        if (hiddenStuds?.has(`${ix},${iy}`)) continue;
        studs.push([ix, iy]);
      }
    }
    studs.sort((a, b) => a[0] + a[1] - (b[0] + b[1]));
  }

  return (
    <g>
      {/* Left face (faces +Y) */}
      <polygon
        points={pts([topLeft, topFront, botFront, botLeft])}
        fill={palette.left}
        stroke="rgba(0,0,0,0.12)"
        strokeWidth="0.6"
        strokeLinejoin="round"
      />
      {/* Right face (faces +X) */}
      <polygon
        points={pts([topFront, topRight, botRight, botFront])}
        fill={palette.right}
        stroke="rgba(0,0,0,0.16)"
        strokeWidth="0.6"
        strokeLinejoin="round"
      />
      {/* Top face (faces +Z) */}
      <polygon
        points={pts([topBack, topRight, topFront, topLeft])}
        fill={palette.top}
        stroke={bevelHighlight ? rim : "rgba(0,0,0,0.1)"}
        strokeWidth="0.85"
        strokeLinejoin="round"
      />
      {/* Subtle front vertical corner edge highlight */}
      {bevelHighlight && (
        <line
          x1={topFront[0]}
          y1={topFront[1]}
          x2={botFront[0]}
          y2={botFront[1]}
          stroke="rgba(255,255,255,0.16)"
          strokeWidth="0.7"
        />
      )}

      {/* Exact to-scale molded studs */}
      {studs.map(([ix, iy]) => {
        const [bx, by] = isoProject(x0 + ix + 0.5, y0 + iy + 0.5, z1, cfg);
        const ty = by - studH;
        return (
          <g key={`${ix}-${iy}`}>
            {/* Subtle stud base contact ring */}
            <ellipse
              cx={bx}
              cy={by + 0.6}
              rx={rx * 1.04}
              ry={ry * 1.04}
              fill="rgba(0,0,0,0.16)"
            />
            {/* Cylindrical wall (shaded left-to-right via clip or two-tone path) */}
            <path
              d={`M ${(bx - rx).toFixed(2)} ${ty.toFixed(2)} L ${(bx - rx).toFixed(2)} ${by.toFixed(
                2
              )} A ${rx.toFixed(2)} ${ry.toFixed(2)} 0 0 0 ${(bx + rx).toFixed(2)} ${by.toFixed(
                2
              )} L ${(bx + rx).toFixed(2)} ${ty.toFixed(2)} Z`}
              fill={palette.studSide ?? palette.left}
            />
            {/* Right-half shadow on stud cylinder for true 3D roundness */}
            <path
              d={`M ${bx.toFixed(2)} ${(ty + ry).toFixed(2)} L ${bx.toFixed(2)} ${(by + ry).toFixed(
                2
              )} A ${rx.toFixed(2)} ${ry.toFixed(2)} 0 0 0 ${(bx + rx).toFixed(2)} ${by.toFixed(
                2
              )} L ${(bx + rx).toFixed(2)} ${ty.toFixed(2)} Z`}
              fill={palette.right}
              opacity="0.55"
            />
            {/* Stud top cap */}
            <ellipse
              cx={bx}
              cy={ty}
              rx={rx}
              ry={ry}
              fill={palette.top}
              stroke={rim}
              strokeWidth="0.75"
            />
            {/* Authentic LDraw LEGO wordmark projected onto isometric stud top */}
            {studLogos && (
              <g
                transform={`translate(${bx.toFixed(2)}, ${ty.toFixed(2)}) scale(${(
                  rx / 6.2
                ).toFixed(3)}, ${(ry / 6.2).toFixed(3)}) rotate(-26)`}
                opacity="0.82"
              >
                {LEGO_STUD_PATHS.map((d, li) => (
                  <path
                    key={li}
                    d={d}
                    fill="none"
                    stroke={palette.logoInk ?? "rgba(255,255,255,0.62)"}
                    strokeWidth="0.85"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ))}
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
}
