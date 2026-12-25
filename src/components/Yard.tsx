import { House, Town } from "../yard/drawings";
import type { Yard as YardSize } from "../yard/layout";

/** The place where the washing hangs: a street by day, and lit windows by night. */
export function Yard({
  yard,
  night,
  gap,
}: {
  yard: YardSize;
  night: boolean;
  gap?: readonly [number, number] | undefined;
}) {
  const houses = Math.min(150, yard.bandTop - 300);
  return (
    <div className="yard" aria-hidden="true">
      {night ? (
        <>
          <i className="beam is-left" />
          <i className="beam is-right" />
        </>
      ) : null}
      {yard.tight ? null : (
        <>
          <div className="town-place" style={{ top: yard.bandTop - 208 }}>
            <Town width={yard.width} night={night} gap={gap} />
          </div>
          <div className="house-place is-left" style={{ top: houses }}>
            <House side="left" night={night} />
          </div>
          <div className="house-place is-right" style={{ top: houses }}>
            <House side="right" night={night} />
          </div>
        </>
      )}
      <div className="band" style={{ top: yard.bandTop, height: yard.bandHeight }} />
    </div>
  );
}
