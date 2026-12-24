import { useMemo, type CSSProperties } from "react";

const FLAKE_COUNT = 34;
const FLAKE_GLYPHS = ["❄", "❅", "❆"];

/** Deterministic pseudo-random so server and client render identical flakes. */
function seeded(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

type Flake = {
  left: string;
  size: string;
  duration: string;
  delay: string;
  opacity: number;
  drift: string;
  glyph: string;
  depth: number;
};

function makeFlakes(count: number): Flake[] {
  return Array.from({ length: count }, (_, i) => {
    const r1 = seeded(i + 1);
    const r2 = seeded(i + 101);
    const r3 = seeded(i + 211);
    const r4 = seeded(i + 307);
    const depth = seeded(i + 401);
    return {
      left: `${(r1 * 100).toFixed(2)}%`,
      size: `${(8 + r2 * 15).toFixed(1)}px`,
      duration: `${(9 + r3 * 11).toFixed(2)}s`,
      delay: `${(-r4 * 14).toFixed(2)}s`,
      opacity: Number((0.45 + r2 * 0.5).toFixed(2)),
      drift: `${((r3 - 0.5) * 70).toFixed(1)}px`,
      glyph: FLAKE_GLYPHS[Math.floor(r4 * FLAKE_GLYPHS.length) % FLAKE_GLYPHS.length] ?? "❄",
      depth,
    };
  });
}

/** Full-screen falling snow. Rendered once globally, pointer-events disabled. */
export function Snowfall() {
  const flakes = useMemo(() => makeFlakes(FLAKE_COUNT), []);

  return (
    <div className="lc-snow-layer" aria-hidden="true">
      {flakes.map((flake, i) => {
        const style: CSSProperties = {
          left: flake.left,
          fontSize: flake.size,
          animationDuration: flake.duration,
          animationDelay: flake.delay,
          opacity: flake.opacity,
          filter: flake.depth > 0.66 ? "blur(0.5px)" : undefined,
        };
        (style as Record<string, string | number>)["--lc-drift"] = flake.drift;
        return (
          <span key={i} className="lc-snowflake" style={style}>
            {flake.glyph}
          </span>
        );
      })}
    </div>
  );
}

/** A string of twinkling mini Christmas lights. */
export function ChristmasLights({ count = 16, className }: { count?: number; className?: string }) {
  return (
    <div className={className ? `lc-lights ${className}` : "lc-lights"} aria-hidden="true">
      {Array.from({ length: count }).map((_, i) => (
        <span key={i} className={`lc-bulb lc-bulb-${(i % 3) + 1}`} />
      ))}
    </div>
  );
}

/** The seasonal greeting text. */
export function ChristmasGreeting({ className }: { className?: string }) {
  return (
    <span className={className ? `lc-xmas-greeting ${className}` : "lc-xmas-greeting"}>
      Merry Christmas! Keep Love Alive. ❤️🎄
    </span>
  );
}
