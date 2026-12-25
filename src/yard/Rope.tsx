import {
  useEffect,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";

import { scene } from "./scene";

export interface RopePoint {
  x: number;
  y: number;
  /** The spring that pulls this point down. */
  weight?: string | undefined;
  /** The spring that moves this point sideways. */
  sway?: string | undefined;
}

export function ropePath(points: readonly (readonly [number, number])[]): string {
  let path = "";
  points.forEach(([x, y], index) => {
    const before = points[index - 1];
    if (!before) {
      path = `M${x.toFixed(1)} ${y.toFixed(1)}`;
      return;
    }
    // Between two pegs a rope is never quite straight.
    const slack = Math.min(7, Math.abs(x - before[0]) * 0.022);
    const middle = `${((before[0] + x) / 2).toFixed(1)} ${((before[1] + y) / 2 + slack).toFixed(1)}`;
    path += `Q${middle} ${x.toFixed(1)} ${y.toFixed(1)}`;
  });
  return path;
}

export function Rope({
  points,
  hooks = [],
  indoor = false,
}: {
  points: RopePoint[];
  hooks?: (readonly [number, number])[];
  /** The rope across the linen band, instead of the one across the yard. */
  indoor?: boolean;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const latest = useRef(points);
  const drawn = useRef("");
  const draw = useRef(() => {
    const path = ropePath(
      latest.current.map(({ x, y, weight, sway }) => [
        x + (sway === undefined ? 0 : scene.at(sway)),
        y + (weight === undefined ? 0 : scene.at(weight)),
      ]),
    );
    if (path === drawn.current) return;
    drawn.current = path;
    ref.current?.querySelectorAll("path[data-rope]").forEach((node) => {
      node.setAttribute("d", path);
    });
  });
  useLayoutEffect(() => {
    latest.current = points;
    draw.current();
  });
  useEffect(
    () =>
      scene.paint(() => {
        draw.current();
        return false;
      }),
    [],
  );
  return (
    <svg ref={ref} className={`rope-line${indoor ? " is-indoor" : ""}`} aria-hidden="true">
      <path
        data-rope=""
        className="rope-shadow"
        transform={indoor ? "translate(10 8)" : "translate(26 20)"}
      />
      <path data-rope="" className="rope" />
      <path data-rope="" className="rope-twist" />
      {hooks.map(([x, y]) => (
        <path
          key={`${x}-${y}`}
          className="hook"
          transform={`translate(${x} ${y})`}
          d="M-3.5-13h7v10a6 6 0 1 1-7 0z"
        />
      ))}
    </svg>
  );
}

/** Hangs something from the rope, as far down as its measured weight pulls it. */
export function Hanging({
  weight,
  dip,
  from,
  className,
  style,
  children,
}: {
  weight: string;
  dip: number;
  from?: number;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    scene.aim(weight, dip, from);
  }, [weight, dip, from]);
  useHanging(ref, weight);
  return (
    <span ref={ref} className={`hang${className ? ` ${className}` : ""}`} style={style}>
      {children}
    </span>
  );
}

function useHanging(ref: RefObject<HTMLElement | null>, weight: string) {
  useLayoutEffect(() => {
    let last = Number.NaN;
    const draw = () => {
      const at = scene.at(weight);
      if (at !== last && ref.current) {
        ref.current.style.transform = `translateY(${at.toFixed(2)}px)`;
        last = at;
      }
      return false;
    };
    draw();
    return scene.paint(draw);
  }, [ref, weight]);
}
