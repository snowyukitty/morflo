import type { ImageSettings } from "../types";
import { dogInJumper, goldfish, nightFerry, puddleJump, watermelon } from "./demo-pictures";
import type { OutcomePictures, OutcomeRunner } from "./outcome-preview";

const street = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 1600">
<defs><linearGradient id="s" y2="1" x2="0"><stop stop-color="#33465c"/><stop offset=".6" stop-color="#d98e6c"/><stop offset="1" stop-color="#f1c894"/></linearGradient></defs>
<rect width="900" height="1600" fill="url(#s)"/><path d="M130 720 450 470l320 250v300H130z" fill="#6b6272"/>
<path d="M330 760h240M360 700h180M390 640h120M420 580h60" stroke="#3b3a4c" stroke-width="20"/>
<path d="M0 420l300 190v990H0zM900 380 610 590v1010h290z" fill="#2c2a30"/><path d="M0 700l300 60v60L0 780zM900 680 610 750v60l290-50z" fill="#4c3a35"/>
<path d="M300 1600 420 1010h70l140 590z" fill="#a98873"/>
<g fill="#ffd891"><path d="M60 880h70v250H60zM170 890h60v230h-60zM690 880h60v240h-60zM790 870h70v270h-70z"/></g>
<g fill="#e2694a"><ellipse cx="285" cy="870" rx="26" ry="38"/><ellipse cx="632" cy="860" rx="24" ry="36"/></g>
</svg>`;

const once = (draw: () => string) => {
  let url: string | undefined;
  return () => (url ??= `data:image/svg+xml,${encodeURIComponent(draw().trim())}`);
};

const jumper = once(dogInJumper);
/** What a decoder shows of a file that stops: grey from there on. */
const cutJumper = once(() =>
  dogInJumper().replace(
    /<\/svg>\s*$/u,
    '<path d="M330 372H800V600H0V396H330z" fill="#808080"/></svg>',
  ),
);
const ferry = once(nightFerry);
const melon = once(watermelon);
const alley = once(() => street);
const jump = once(() => puddleJump(0.24));

const scenes: Record<string, () => string> = {
  "summer-poster": once(goldfish),
  "canceled-image": once(goldfish),
  "product-photo": jumper,
  "cut-photo": cutJumper,
  "complete-webp": ferry,
  "waiting-jpg": melon,
  "active-mov": alley,
  "gif-video": jump,
  "portrait-mov": alley,
  "complete-mov": alley,
};

/** What the moment strip shows in the browser demo. */
export const demoStoryboard = [0.05, 0.2, 0.32, 0.5, 0.6, 0.72, 0.9].map((time) =>
  once(() => puddleJump(time)),
);

const batch = [jumper, melon, ferry];

function sceneFor(fileId: string) {
  const [, number] = /^batch-(\d+)$/u.exec(fileId) ?? [];
  return number === undefined ? scenes[fileId] : batch[Number(number) % batch.length];
}

export function demoPicture(fileId: string): string | undefined {
  return sceneFor(fileId)?.();
}

/** Really encode the sample, so its lint is what this browser's encoder did. */
async function encoded(source: string, image: ImageSettings): Promise<OutcomePictures> {
  const plain = { aligned: true, overview: { before: source, after: source } };
  const picture = new Image();
  picture.src = source;
  await picture.decode();
  const scale = 1280 / Math.max(picture.naturalWidth, picture.naturalHeight);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(picture.naturalWidth * scale);
  canvas.height = Math.round(picture.naturalHeight * scale);
  const context = canvas.getContext("2d");
  if (!context) return plain;
  if (image.outputFormat === "jpeg") {
    context.fillStyle = image.background;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  const quality = { smaller: 0.35, balanced: 0.6, best: 0.85 }[image.quality];
  const blob = await new Promise<Blob | null>((done) =>
    canvas.toBlob(
      done,
      image.outputFormat === "ico" ? "image/png" : `image/${image.outputFormat}`,
      image.maxOutputBytes === undefined ? quality : 0.2,
    ),
  );
  if (!blob) return plain;
  const pair = { before: source, after: URL.createObjectURL(blob) };
  return { aligned: true, overview: pair, closeUp: pair };
}

const weight: Record<ImageSettings["outputFormat"], number> = {
  jpeg: 0.19,
  webp: 0.12,
  avif: 0.08,
  png: 1.32,
  ico: 0.02,
};
const effort: Record<ImageSettings["quality"], number> = {
  smaller: 0.62,
  balanced: 1,
  best: 1.9,
};

/** Stands in for the engine in the browser demo. Its sizes are illustrative. */
export function demoRunner(
  files: {
    id: string;
    sizeBytes: number;
    width?: number | undefined;
    height?: number | undefined;
  }[],
): OutcomeRunner {
  return {
    run: async (_requestId, { fileId, settings: { image }, withPictures }) => {
      const file = files.find((candidate) => candidate.id === fileId);
      const width = file?.width ?? 1200;
      const height = file?.height ?? 900;
      const scale =
        image.resizeMode === "contain"
          ? Math.min((image.width ?? width) / width, (image.height ?? height) / height)
          : 1;
      const lossless = image.outputFormat === "png" || image.outputFormat === "ico";
      const size =
        (file?.sizeBytes ?? 1_000_000) *
        weight[image.outputFormat] *
        (lossless ? 1 : effort[image.quality]) *
        scale ** 1.6;
      const source = demoPicture(fileId);
      const pictures =
        withPictures && source
          ? await encoded(source, image).catch(() => ({
              aligned: true,
              overview: { before: source, after: source },
            }))
          : null;
      return {
        sizeBytes: Math.round(Math.min(size, image.maxOutputBytes ?? size)),
        width: Math.round(width * scale),
        height: Math.round(height * scale),
        format: image.outputFormat,
        pictures,
      };
    },
    cancel: () => undefined,
    release: ({ overview }) => URL.revokeObjectURL(overview.after),
  };
}
