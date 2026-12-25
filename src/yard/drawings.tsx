import { memo, type ReactNode } from "react";

import { random } from "./random";

export function Peg({ tone = "plain" }: { tone?: "plain" | "alt" | "hot" }) {
  return (
    <svg viewBox="0 0 20 54" aria-hidden="true" className={`peg is-${tone}`}>
      <path className="peg-dark" d="M11 2c5-1 7 1 6 6l-3 17 2 24c0 4-6 4-6 0V6z" />
      <path className="peg-light" d="M9 2C4 1 2 3 3 8l3 17-2 24c0 4 6 4 6 0V6z" />
      <path className="peg-wire" d="M2 20h16M2 24.5h16" />
    </svg>
  );
}

export function Bird() {
  return (
    <svg viewBox="0 0 64 52" aria-hidden="true" className="bird-drawing">
      <path className="bird-tail" d="M44 30l20 10-5 6-20-8z" />
      <path
        className="bird-body"
        d="M8 22C8 10 18 4 27 7c14 4 24 16 22 28-3 9-22 10-31 4C11 34 8 29 8 22z"
      />
      <path className="bird-belly" d="M11 27c4 9 16 15 27 13-8 5-19 3-24-3-3-3-3-6-3-10z" />
      <path className="bird-tail" d="M24 22c10-3 22 5 26 15-10 2-24-1-26-15z" />
      <path className="bird-beak" d="M9 19L0 22l9 4z" />
      <circle cx="17" cy="17" r="2.6" className="bird-eye" />
      <path className="bird-leg" d="M25 41v9M32 41v9" />
    </svg>
  );
}

/** The l in the name is a peg seen from the side, so it still reads as an l. */
export function Wordmark({ name }: { name: string }) {
  return (
    <span className="wordmark" role="img" aria-label={name}>
      <span aria-hidden="true">{name.slice(0, 4).toLowerCase()}</span>
      <svg viewBox="0 0 13 32" aria-hidden="true">
        <path className="name-dark" d="M6.5 1h3Q12 1 12 4v23q0 4-3 4H6.5z" />
        <path className="name-light" d="M6.5 1h-3Q1 1 1 4v23q0 4 3 4h2.5z" />
      </svg>
      <span aria-hidden="true">{name.slice(5)}</span>
    </span>
  );
}

/** A washing basket. What is folded into it is passed in. */
export function Basket({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 260 130" width="100%" className="basket">
      <defs>
        <clipPath id="basket-shape">
          <path d="M14 56h232l-14 90H28z" />
        </clipPath>
      </defs>
      {children}
      <path d="M14 56h232l-14 90H28z" fill="#9c5316" />
      <g clipPath="url(#basket-shape)">
        {Array.from({ length: 55 }, (_, index) => {
          const row = Math.floor(index / 11);
          const column = index % 11;
          return (
            <rect
              key={index}
              x={18 + column * 20 + (row % 2) * 10}
              y={62 + row * 13}
              width="17"
              height="9"
              rx="4.5"
              fill={(column + row) % 2 ? "#f0ab45" : "#d9822b"}
            />
          );
        })}
      </g>
      <rect x="6" y="46" width="248" height="16" rx="8" fill="#f0ab45" />
      <path d="M14 54h232" stroke="#b8651d" strokeWidth="3" strokeDasharray="9 7" />
    </svg>
  );
}

/**
 * The two houses the rope is tied to. By day the shutters are closed against
 * the sun. By night they stand open and somebody is in.
 */
export const House = memo(function House({
  side,
  night,
}: {
  side: "left" | "right";
  night: boolean;
}) {
  const left = side === "left";
  const slats = (y: number, count: number) =>
    Array.from({ length: count }, (_, index) => `M100 ${y + index * 13}h46`).join("");
  return (
    <svg className={`house is-${side}`} viewBox="0 0 170 320" aria-hidden="true">
      <g transform={left ? undefined : "translate(170 0) scale(-1 1)"}>
        {night ? (
          <>
            <rect className="frame" x="62" y="-4" width="98" height="272" rx="3" />
            <rect className="glow" x="70" y="4" width="82" height="262" />
            {left ? (
              <>
                <path className="lamp" d="M134 4v26" />
                <path className="lamp-shade" d="M116 58q0-30 18-30t18 30z" />
                <circle className="lamp-bulb" cx="134" cy="60" r="6" />
                <g className="someone">
                  <path d="M96 118q0-24 23-24t23 26q-2 24-23 24t-23-26z" />
                  <circle cx="119" cy="88" r="11" />
                  <path d="M66 268q0-116 53-116t53 116z" />
                </g>
              </>
            ) : (
              <g className="someone">
                <path d="M84 38h74v4H84z" />
                <path d="M92 40h50l10 26-13 6v52H98V72l-13-6z" />
                <path d="M96 268v-64q0-10 10-10h18q10 0 10 10v64z" opacity=".55" />
                <circle cx="115" cy="176" r="15" opacity=".55" />
              </g>
            )}
            <path className="curtain" d="M70 4h26q2 120-26 190z" />
          </>
        ) : (
          <>
            <rect className="shutter" x="88" y="0" width="70" height="268" rx="4" />
            <path className="slats" d={slats(20, 9) + slats(154, 8)} />
            <rect className="latch" x="97" y="136" width="52" height="7" />
          </>
        )}
        <rect className="sill" x="-10" y="266" width="176" height="15" rx="3" />
        {left ? (
          <g transform="translate(6 -40)">
            <path className="pot" d="M96 262h52l-7 44h-38zM92 256h60v13H92z" />
            <path
              className="leaf"
              d="M120 258c-34-6-44-34-40-58 24 4 40 26 40 58zM124 258c-4-36 8-62 30-72 10 28 0 58-30 72zM122 258c-12-22-10-50 0-70 12 20 12 50 0 70z"
            />
            <g className="flower">
              <circle cx="82" cy="198" r="9" />
              <circle cx="122" cy="184" r="9" />
              <circle cx="154" cy="190" r="9" />
            </g>
          </g>
        ) : (
          <g transform="translate(88 -40)">
            <path className="pot" d="M10 268h58l-5 38H15z" />
            <path
              className="leaf"
              d="M20 268c-14-20-14-54-6-76 16 18 20 50 14 76zM38 268c-8-34-4-70 6-92 14 26 12 64 2 92zM54 268c0-26 10-48 24-60 6 24-4 48-16 60z"
            />
          </g>
        )}
      </g>
    </svg>
  );
});

/** Somebody at a window. Some of what hangs behind the glass is laundry. */
const inside = [
  "M4 25q0-12 5-12t5 12zM5.6 10.5a2.9 2.9 0 1 0 5.8 0 2.9 2.9 0 1 0-5.8 0z",
  "M8 0h1v6H8zM4 11.5q0-6 4.5-6t4.5 6z",
  "M0 4.5h17v1H0zM4 5h9l1.7 5-2.4 1.2v7.5H4.7v-7.5L2.3 10z",
  "M5 25v-5h7v5zM8.5 20Q2.4 17.5 3.4 10q4.4 1.5 5.1 10 .3-9 5.1-10.5.7 8.5-5.1 10.5z",
  "",
] as const;

/**
 * The rest of the street, seen across the yard. Sleepy by day; at night its
 * windows light the scene. Windows behind the picture are left out.
 */
export const Town = memo(function Town({
  width,
  night,
  gap,
}: {
  width: number;
  night: boolean;
  gap?: readonly [number, number] | undefined;
}) {
  const height = 168;
  const next = random(14);
  const walls: { path: string; dark: boolean }[] = [];
  const windows: { x: number; y: number; lit: boolean; who: string }[] = [];
  for (let x = 58, house = 0; x < width - 58; house += 1) {
    const wide = 74 + next() * 46;
    const far = Math.abs(x + wide / 2 - width / 2) / (width / 2);
    const tall = height * (0.5 + 0.34 * far + next() * 0.22);
    const top = height - tall;
    const pointed = next() < 0.5;
    const rise = 16 + next() * 12;
    const roof = pointed ? `l${wide / 2}-${rise} ${wide / 2} ${rise}` : `h${wide}`;
    const chimney = pointed ? "" : `M${x + wide * 0.62} ${top}v-15h13v15z`;
    walls.push({
      path: `M${x} ${height}V${top}${roof}V${height}z${chimney}`,
      dark: house % 2 === 1,
    });
    const columns = wide > 96 ? 3 : 2;
    for (let y = top + 14; y + 25 < height - 50; y += 40)
      for (let column = 1; column <= columns; column += 1) {
        const at = x + (wide / (columns + 1)) * column - 8.5;
        const lit = next() < 0.72;
        const who = inside[Math.floor(next() * inside.length)] ?? "";
        if (gap && at > gap[0] && at < gap[1]) continue;
        windows.push({ x: at, y, lit, who });
      }
    x += wide - 1;
  }
  return (
    <svg
      className="town"
      width={width}
      height={height + 40}
      viewBox={`0 -40 ${width} ${height + 40}`}
      aria-hidden="true"
    >
      {walls.map(({ path, dark }) => (
        <path key={path} className={dark ? "wall is-dark" : "wall"} d={path} />
      ))}
      {windows.map(({ x, y, lit, who }, index) => (
        <g key={index} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
          <rect
            width="17"
            height="25"
            className={night && lit ? `glow${index % 3 === 0 ? " is-warm" : ""}` : "pane"}
          />
          {night && lit && who ? <path className="someone" d={who} /> : null}
        </g>
      ))}
    </svg>
  );
});
