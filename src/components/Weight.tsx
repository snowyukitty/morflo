import { formatBytes } from "../lib/format";
import { nippedShape, tornShape } from "../yard/torn";

/** A size large enough to read across a yard, with its unit kept small. */
export function Weight({ bytes }: { bytes: number }) {
  const [number, unit] = formatBytes(bytes).split(" ");
  return (
    <p className="weight">
      {number} <small>{unit}</small>
    </p>
  );
}

/** A small picture with a linen edge. */
export function Thumb({
  url,
  ratio,
  width,
  height,
  alpha = false,
  behind,
  torn = false,
  nipped = false,
}: {
  url: string | undefined;
  ratio: number | undefined;
  width: number;
  height: number;
  alpha?: boolean | undefined;
  /** The colour a result really has where the original was see-through. */
  behind?: string | undefined;
  torn?: boolean;
  nipped?: boolean;
}) {
  const shape = ratio && Number.isFinite(ratio) ? ratio : 4 / 3;
  const across = Math.max(14, Math.min(width, height * shape));
  const down = Math.max(10, Math.min(height, width / shape));
  const size = { width: Math.round(across) + 8, height: Math.round(down) + 8 };
  if (torn)
    return (
      <span className="thumb-torn" style={size}>
        <span style={{ clipPath: tornShape }} />
      </span>
    );
  const picture = url ? (
    <img
      className={`thumb${behind ? " is-filled" : alpha ? " has-alpha" : ""}`}
      src={url}
      alt=""
      {...size}
      style={behind ? { backgroundColor: behind } : undefined}
    />
  ) : (
    <span className="thumb is-blank" style={size} />
  );
  return nipped ? (
    <span className="thumb-nipped">
      <span style={{ clipPath: nippedShape }}>{picture}</span>
    </span>
  ) : (
    picture
  );
}
