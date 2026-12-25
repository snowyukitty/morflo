import { useEffect, useState } from "react";

import type { MediaFile } from "../types";
import { hasDesktopRuntime } from "./backend";
import { demoPicture } from "./demo-outcomes";
import { viewSourcePicture } from "./source-pictures";

/** A picture that is ready to be drawn. An older one is never returned. */
export function useDecoded(url: string | undefined): HTMLImageElement | undefined {
  const [decoded, setDecoded] = useState<{ url: string; image: HTMLImageElement }>();
  useEffect(() => {
    if (url === undefined) return;
    let wanted = true;
    const image = new Image();
    image.onload = () => {
      if (wanted && image.naturalWidth > 0) setDecoded({ url, image });
    };
    image.src = url;
    return () => {
      wanted = false;
    };
  }, [url]);
  return decoded?.url === url ? decoded?.image : undefined;
}

/** A small picture of the untouched source, while `visible`. */
export function useSourcePicture(file: MediaFile, visible = true): string | undefined {
  const [picture, setPicture] = useState<{ id: string; url: string }>();
  const usable = visible && file.kind !== "unsupported";
  useEffect(() => {
    if (!usable || !hasDesktopRuntime()) return;
    return viewSourcePicture(file, (url) => setPicture({ id: file.id, url }));
    // The picture belongs to the source, which does not change with progress.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.id, usable]);
  if (!visible) return undefined;
  return (picture?.id === file.id ? picture.url : undefined) ?? demoPicture(file.id);
}
