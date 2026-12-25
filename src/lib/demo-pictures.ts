import { random } from "../yard/random";

/*
 * Sample pictures, drawn in code: no photographs and no generated images. The
 * browser demo hangs them on the line, and the empty window shows four of them
 * small, rendered by scripts/render-journey-pictures.mjs.
 */
const INK = "#40100f";

/** A very large dog in a jumper that was the right size this morning. The coat
   and the knitting are fine detail on purpose, and the wall behind is plain:
   compression spends its losses on the first two and leaves the third alone. */
export function dogInJumper(): string {
  const r = random(31),
    pick = (tones: readonly string[]) => tones[Math.floor(r() * tones.length)] ?? INK,
    n1 = (value: number) => value.toFixed(1);
  /** Locks of hair inside an ellipse, combed down and away from its middle. */
  const coat = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    count: number,
    tones: readonly string[],
    len: number,
    wide = 5,
    fan = 0.55,
  ) => {
    let out = "";
    const locks = Array.from({ length: count }, (): [number, number] => {
      const a = r() * 6.283,
        d = Math.sqrt(r());
      return [cx + Math.cos(a) * d * rx, cy + Math.sin(a) * d * ry];
    }).sort((a, b) => a[1] - b[1]);
    locks.forEach(([x, y]) => {
      const lean = ((x - cx) / rx) * fan + (r() - 0.5) * 0.3,
        l = len * (0.7 + r() * 0.7),
        x2 = x + Math.sin(lean) * l,
        y2 = y + Math.cos(lean) * l,
        bend = (r() - 0.5) * l * 0.5;
      out += `<path d="M${n1(x)} ${n1(y)}Q${n1((x + x2) / 2 + bend)} ${n1((y + y2) / 2)} ${n1(x2)} ${n1(y2)}" stroke="${pick(tones)}" stroke-width="${n1(wide * (0.6 + r() * 0.7))}"/>`;
    });
    return `<g fill="none" stroke-linecap="round">${out}</g>`;
  };
  const WHITE = ["#ffffff", "#fff6e8", "#f6e6d6", "#ead7cb", "#fffaf2"],
    SLATE = ["#5d6fa3", "#6f82b8", "#4b5a8c", "#8697c9", "#54659a"];
  /** The knitting, pulled wide: each stitch is a V, and the V has lost its nerve. */
  const knit = (x0: number, x1: number, y0: number, y1: number, curve: number) => {
    let out = "";
    const mid = (x0 + x1) / 2;
    for (let y = y0, row = 0; y < y1; y += 11, row++)
      for (let x = x0; x < x1; x += 15) {
        const tone =
            row % 6 < 3
              ? pick(["#ee3f35", "#e23329", "#f4564a"])
              : pick(["#fff1d8", "#ffe7c2", "#fff8ea"]),
          yy = y + curve * (1 - Math.pow((x - mid) / ((x1 - x0) / 2), 2));
        out += `<path d="M${n1(x)} ${n1(yy)}l7.5 8 7.5-8" stroke="${tone}"/>`;
      }
    return `<g fill="none" stroke-width="5.6" stroke-linecap="round" stroke-linejoin="round">${out}</g>`;
  };
  const rib = (d: string, n: number, tone: string) =>
    `<path d="${d}" fill="none" stroke="${tone}" stroke-width="${n}" stroke-dasharray="7 4.5"/>`;
  const leg = (
    x: number,
    s: number,
  ) => `<path d="M${x - 44} 380Q${x - 52} 480 ${x - 46} 560Q${x} 596 ${x + 46} 560Q${x + 52} 480 ${x + 44} 380z" fill="#f3e2d3"/>
 ${coat(x, 470, 42, 84, 170, WHITE, 34, 5, 0.25 * s)}
 <path d="M${x - 62} 572q-4-38 30-44h64q34 6 30 44-6 20-62 20t-62-20z" fill="#fff6e8"/>${coat(x, 556, 50, 18, 60, WHITE, 18, 5)}
 <path d="M${x - 20} 566v20M${x + 20} 566v20" stroke="#c9a99a" stroke-width="5" stroke-linecap="round"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600"><defs>
 <clipPath id="j"><path d="M262 306q22-32 70-42h136q48 10 70 42 22 40 20 78-158 40-316 0-4-38 20-78z"/></clipPath>
 <clipPath id="sl"><path d="M262 300q-40 24-52 78l90 26 22-90z"/></clipPath><clipPath id="sr"><path d="M538 300q40 24 52 78l-90 26-22-90z"/></clipPath>
 <filter id="r" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".03" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="5"/></filter></defs>
<rect width="800" height="600" fill="#ffc02e"/>
<path d="M0 0h118L-60 508H-90zM196 0h150L168 508H18zM598 0h148L568 508H420z" fill="#ffd566"/>
<rect y="508" width="800" height="92" fill="#e8662c"/><rect y="500" width="800" height="12" fill="#b9431f"/>
<ellipse cx="428" cy="584" rx="300" ry="20" fill="#a83618" opacity=".7"/>
<g filter="url(#r)">
 <path d="M600 556c50 4 92-14 104-62" stroke="#4b5a8c" stroke-width="30" fill="none" stroke-linecap="round"/>${coat(690, 500, 30, 34, 170, SLATE, 34, 6, 1.6)}${coat(650, 540, 40, 14, 90, SLATE, 26, 6, 1)}
 <path d="M400 236c116 0 196 96 214 206 14 74-6 124-34 140H220c-28-16-48-66-34-140 18-110 98-206 214-206z" fill="#54659a"/><path d="M400 300c100 0 160 90 160 180 0 60-20 100-60 102H300c-40-2-60-42-60-102 0-90 60-180 160-180z" fill="#e7d3c6"/>
 ${coat(226, 446, 58, 116, 360, SLATE, 40, 6)}${coat(574, 446, 58, 116, 360, SLATE, 40, 6)}
 ${coat(400, 460, 156, 104, 700, WHITE, 40, 6)}
 ${leg(300, -1)}${leg(500, 1)}
</g>
<g filter="url(#r)">
 <path d="M262 300q-40 24-52 78l90 26 22-90z" fill="#a81f1c"/><g clip-path="url(#sl)"><g transform="rotate(14 260 360)">${knit(190, 340, 296, 460, 0)}</g></g>${rib("M208 380l92 27", 15, "#ee3f35")}
 <path d="M538 300q40 24 52 78l-90 26-22-90z" fill="#a81f1c"/><g clip-path="url(#sr)"><g transform="rotate(-14 540 360)">${knit(460, 612, 296, 460, 0)}</g></g>${rib("M592 380l-92 27", 15, "#ee3f35")}
 <path d="M262 306q22-32 70-42h136q48 10 70 42 22 40 20 78-158 40-316 0-4-38 20-78z" fill="#a81f1c"/>
 <g clip-path="url(#j)">${knit(232, 572, 256, 440, 22)}<path d="M252 300q22 46 8 88M548 300q-22 46-8 88" stroke="#7d1414" stroke-width="12" fill="none" opacity=".35"/></g>
 ${rib("M243 388q157 40 314 0", 18, "#ee3f35")}
 ${coat(400, 420, 140, 8, 90, WHITE, 34, 6)}
</g>
<g filter="url(#r)">
 <path d="M286 92C226 96 196 150 200 226c2 40 26 62 50 54 26-10 40-60 58-120z" fill="#4b5a8c"/>${coat(248, 186, 38, 74, 260, SLATE, 34, 6)}
 <path d="M514 92c60 4 90 58 86 134-2 40-26 62-50 54-26-10-40-60-58-120z" fill="#4b5a8c"/>${coat(552, 186, 38, 74, 260, SLATE, 34, 6)}
 <path d="M400 46c86 0 134 52 138 128 4 78-46 128-138 128s-142-50-138-128C266 98 314 46 400 46z" fill="#54659a"/>
 ${coat(400, 246, 110, 40, 300, WHITE, 30, 6)}
 ${coat(330, 132, 62, 64, 240, SLATE, 34, 6)}${coat(470, 132, 62, 64, 240, SLATE, 34, 6)}
</g>
<g filter="url(#r)">
 ${coat(400, 92, 118, 42, 360, WHITE, 52, 7, 0.9)}
 <circle cx="470" cy="167" r="25" fill="#fffaf0"/><circle cx="463" cy="170" r="17" fill="${INK}"/><circle cx="469" cy="163" r="6" fill="#fff"/>
 ${coat(478, 112, 40, 10, 30, WHITE, 34, 7, 0.5)}
 <path d="M400 184c64 0 92 26 92 56 0 34-40 50-92 50s-92-16-92-50c0-30 28-56 92-56z" fill="#fff6e8"/>${coat(400, 236, 82, 34, 240, WHITE, 24, 5.5, 1)}
 <path d="M384 254q0 44 24 46 24-4 20-48z" fill="#ff7f8e"/><path d="M406 262v24" stroke="#d94a62" stroke-width="4" stroke-linecap="round"/>
 <path d="M400 224v20M400 244q-22 22-46 4M400 244q22 22 46 4" stroke="${INK}" stroke-width="7" fill="none" stroke-linecap="round"/>
 <path d="M362 200q0-22 38-22t38 22q-4 26-38 30-34-4-38-30z" fill="${INK}"/><ellipse cx="388" cy="192" rx="12" ry="5" fill="#a06a68"/>
</g></svg>`;
}

/** Won at a summer festival. The water is half transparent. */
export function goldfish(): string {
  const bubbles = (
    [
      [250, 300, 9],
      [262, 268, 6],
      [246, 236, 5],
      [430, 470, 8],
      [446, 440, 5],
      [180, 520, 6],
    ] as [number, number, number][]
  )
    .map(
      ([x, y, r]) =>
        `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" fill-opacity=".7" stroke="#fff" stroke-width="2"/>`,
    )
    .join("");
  const scales: string[] = [];
  for (let y = 0; y < 5; y++)
    for (let x = 0; x < 8; x++)
      scales.push(`<path d="M${262 + x * 20 + (y % 2) * 10} ${372 + y * 19}q10 14 20 0" />`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 800">
<defs><filter id="r"><feTurbulence type="fractalNoise" baseFrequency=".03" numOctaves="2" seed="8"/><feDisplacementMap in="SourceGraphic" scale="5"/></filter>
<clipPath id="f"><path d="M222 408c20-54 92-74 154-54 40 14 62 40 74 58-20 34-60 62-116 60-56 0-96-26-112-64z"/></clipPath></defs>
<g filter="url(#r)">
 <path d="M282 170C190 226 86 320 78 500c-6 150 90 244 222 244s228-94 222-244C514 320 410 226 318 170z" fill="#d6f3f7" fill-opacity=".42"/>
 <path d="M94 420q52-26 104 0t104 0 104 0 100 0c10 28 16 54 16 80 6 150-90 244-222 244S72 650 78 500c0-28 6-54 16-80z" fill="#35b8d6" fill-opacity=".62"/>
 <path d="M94 420q52-26 104 0t104 0 104 0 100 0" fill="none" stroke="#fff" stroke-width="7" stroke-opacity=".9"/>
 <path d="M112 560c10 90 80 150 160 158" fill="none" stroke="#fff" stroke-width="16" stroke-linecap="round" stroke-opacity=".75"/>
 <path d="M282 170C190 226 86 320 78 500c-6 150 90 244 222 244s228-94 222-244C514 320 410 226 318 170" fill="none" stroke="#fff" stroke-width="9" stroke-opacity=".95"/>
 <path d="M250 200q-30 80-70 130M350 200q30 80 70 130M300 196v90" stroke="#fff" stroke-width="5" stroke-opacity=".6" fill="none"/>
</g>
<g transform="translate(36 158) scale(.82)" filter="url(#r)">
 <path d="M436 412c40-60 96-86 132-70-8 26-24 44-40 58 24 14 40 40 40 70-50 14-104-12-132-58z" fill="#ff8d5c"/>
 <path d="M452 410q56-20 96-52M452 414q56 20 100 44" stroke="#e23b2e" stroke-width="6" fill="none"/>
 <path d="M306 352c10-44 52-64 96-52-8 26-20 44-30 60z" fill="#ff8d5c"/>
 <path d="M222 408c20-54 92-74 154-54 40 14 62 40 74 58-20 34-60 62-116 60-56 0-96-26-112-64z" fill="#ee3f2f"/>
 <g clip-path="url(#f)"><path d="M300 350c30 20 34 60 10 90 40 30 100 10 130-26l-50-70z" fill="#fff4e4"/><g fill="none" stroke="#ff9a7a" stroke-width="4">${scales.join("")}</g></g>
 <path d="M316 462c-6 30 6 50 36 56 6-22 6-40-4-58z" fill="#ff8d5c"/>
 <circle cx="262" cy="394" r="16" fill="#fff"/><circle cx="259" cy="395" r="9" fill="${INK}"/>
 <path d="M226 418q12 8 22 2" stroke="${INK}" stroke-width="5" fill="none" stroke-linecap="round"/>
</g>
<g transform="translate(-40 110)">${bubbles}</g>
<g filter="url(#r)">
 <path d="M264 128c10-20 62-20 72 0l-12 44h-48z" fill="#d6f3f7" fill-opacity=".8" stroke="#fff" stroke-width="6"/>
 <path d="M262 170q38 14 76 0M262 184q38 14 76 0" stroke="#f0418a" stroke-width="13" fill="none" stroke-linecap="round"/>
 <path d="M280 176C230 120 226 40 300 34s70 86 20 142" fill="none" stroke="#f0418a" stroke-width="11" stroke-linecap="round"/>
</g></svg>`;
}

/** Something enormous, something human, something tiny. */
export function nightFerry(): string {
  let win = "",
    ref = "",
    lights = "",
    stars = "";
  const rnd = random(12);
  for (let d = 0; d < 4; d++)
    for (let i = 0; i < 26 - d * 4; i++) {
      const x = 214 + d * 26 + i * 17.6,
        y = 318 - d * 34;
      win += `<rect x="${x}" y="${y}" width="10" height="15" rx="2" fill="${rnd() < 0.78 ? (rnd() < 0.5 ? "#ffd977" : "#ffb648") : "#8a4d8f"}"/>`;
    }
  for (let i = 0; i < 260; i++) {
    const x = 170 + rnd() * 540,
      y = 412 + rnd() * rnd() * 180,
      w = 8 + rnd() * 34;
    ref += `<rect x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="${w.toFixed(0)}" height="${(2 + rnd() * 4).toFixed(1)}" rx="2" fill="${["#ffd977", "#ff9a5c", "#ff6f91", "#ffd977"][Math.floor(rnd() * 4)] ?? "#ffd977"}" opacity="${(0.35 + rnd() * 0.6).toFixed(2)}"/>`;
  }
  for (let i = 0; i < 90; i++)
    lights += `<circle cx="${(rnd() * 800).toFixed(0)}" cy="${(286 - rnd() * 46).toFixed(0)}" r="${(1.2 + rnd() * 2).toFixed(1)}" fill="${rnd() < 0.7 ? "#ffd977" : "#ff8fb0"}"/>`;
  for (let i = 0; i < 80; i++)
    stars += `<circle cx="${(rnd() * 800).toFixed(0)}" cy="${(rnd() * 170).toFixed(0)}" r="${(0.8 + rnd() * 1.8).toFixed(1)}" fill="#ffeede"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600"><defs>
<linearGradient id="s" x2="0" y2="1"><stop stop-color="#2a1a66"/><stop offset=".62" stop-color="#8e3a92"/><stop offset="1" stop-color="#ff7f79"/></linearGradient>
<linearGradient id="w" x2="0" y2="1"><stop stop-color="#7c3a95"/><stop offset=".3" stop-color="#3a2a86"/><stop offset="1" stop-color="#1a1650"/></linearGradient>
<filter id="r"><feTurbulence type="fractalNoise" baseFrequency=".03" numOctaves="2" seed="3"/><feDisplacementMap in="SourceGraphic" scale="4"/></filter></defs>
<rect width="800" height="310" fill="url(#s)"/>${stars}
<g filter="url(#r)"><path d="M0 306V250l70-30 60 26 90-50 80 44 110-64 90 58 90-34 110 46 100-22v82z" fill="#4c2378"/></g>${lights}
<rect y="300" width="800" height="300" fill="url(#w)"/>
<g stroke="#a65fb8" stroke-width="3" opacity=".5" fill="none"><path d="M0 330h90M640 346h160M20 470h120M620 520h150M60 556h180M480 574h130"/></g>${ref}
<g filter="url(#r)"><path d="M296 190h330l22 36H280z" fill="#fff4e4"/><path d="M262 226h404l22 36H242z" fill="#ffe3d4"/><path d="M228 260h464l20 36H210z" fill="#fff4e4"/><path d="M196 294h536l18 42H176z" fill="#ffe3d4"/>
<path d="M120 336h656c-8 40-30 64-52 78H196c-36-14-64-42-76-78z" fill="#e8402f"/><path d="M150 380h596q-10 20-24 34H196q-28-12-46-34z" fill="#8d1f45"/>
<path d="M470 118h70l12 74h-92z" fill="#e8402f"/><path d="M464 136h80l3 18h-86z" fill="#fff4e4"/><path d="M380 190v-70M380 128l-60 64M380 128l70 64" stroke="#fff4e4" stroke-width="4"/></g>
${win}
<g filter="url(#r)" fill="#d8b9e8" opacity=".55"><path d="M500 112c-6-30 24-34 16-60 24 8 26 34 60 26-10 20-50 30-60 34z"/></g>
<g><circle cx="150" cy="306" r="8" fill="#ffd2b0"/><path d="M140 338q2-24 10-24t12 24z" fill="#ffc93f"/><path d="M158 318l16-16" stroke="#ffc93f" stroke-width="6" stroke-linecap="round"/><path d="M174 302l12-10" stroke="#ffd2b0" stroke-width="5" stroke-linecap="round"/></g>
<g filter="url(#r)"><path d="M40 516h86q-10 26-28 26H64q-18 0-24-26z" fill="#160f3e"/><path d="M80 516v-60" stroke="#160f3e" stroke-width="5"/><circle cx="82" cy="454" r="9" fill="#ffd977"/><circle cx="82" cy="454" r="24" fill="#ffd977" opacity=".25"/><circle cx="102" cy="500" r="8" fill="#ffd2b0"/><path d="M92 518q2-14 10-14t12 14z" fill="#3fc1a4"/></g>
</svg>`;
}

/** One slice has already been tested. */
export function watermelon(): string {
  let out = "";
  const cells: [number, number, number, number][] = [
    [150, 170, 12, 1],
    [400, 130, -30, 1],
    [650, 190, 40, 1],
    [110, 420, -50, 1],
    [380, 400, 8, 1.55],
    [672, 450, -20, 1],
    [180, 660, 30, 1],
    [430, 690, -12, 1],
    [670, 690, 70, 1],
  ];
  cells.forEach(([x, y, a, s], n) => {
    let seeds = "";
    (
      [
        [-34, -34],
        [0, -44],
        [34, -34],
        [-18, -8],
        [18, -8],
        [0, 20],
      ] as [number, number][]
    ).forEach(([sx, sy]) => {
      seeds += `<path d="M${sx} ${sy - 8}q8 8 0 16q-8-8 0-16z" fill="${INK}"/>`;
    });
    const bite =
      n === 4
        ? `<g fill="#9fdcf0"><circle cx="-14" cy="64" r="20"/><circle cx="12" cy="66" r="20"/><circle cx="0" cy="48" r="16"/></g>`
        : "";
    out += `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})"><path d="M-92-58Q0-118 92-58L10 74q-10 12-20 0z" transform="translate(12 14)" fill="#2f86b5" opacity=".5"/><path d="M-92-58Q0-118 92-58L10 74q-10 12-20 0z" fill="#1c8a5a"/><path d="M-82-52Q0-104 82-52L9 72q-9 10-18 0z" fill="#d9f2c2"/><path d="M-73-47Q0-92 73-47L8 68q-8 9-16 0z" fill="#fa4f5a"/>${seeds}${bite}</g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800"><defs>
<pattern id="g" width="80" height="80" patternUnits="userSpaceOnUse"><rect width="80" height="80" fill="#c9eef7"/><path d="M0 0h40v80H0z" fill="#79c9e6" opacity=".6"/><path d="M0 0h80v40H0z" fill="#79c9e6" opacity=".6"/></pattern>
<pattern id="wv" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 0h3v3H0zM3 3h3v3H3z" fill="#fff" opacity=".28"/></pattern>
<filter id="r"><feTurbulence type="fractalNoise" baseFrequency=".03" numOctaves="2" seed="6"/><feDisplacementMap in="SourceGraphic" scale="6"/></filter></defs>
<rect width="800" height="800" fill="url(#g)"/><rect width="800" height="800" fill="url(#wv)"/><g filter="url(#r)">${out}</g>
<g fill="${INK}" stroke="${INK}" stroke-width="3"><g transform="translate(548 560) rotate(-20)"><ellipse rx="11" ry="8"/><circle cx="14" r="6"/><circle cx="-16" r="9"/><path d="M-6 6l-6 12M2 7v13M8 5l8 11M-6-6l-6-12M2-7v-13M8-5l8-11" fill="none"/></g><path d="M578 530q8 8 0 16q-8-8 0-16z"/></g></svg>`;
}

/** A small person who has been waiting for rain all week. `time` runs 0 to 1. */
export function puddleJump(time: number): string {
  const up = Math.max(0, Math.sin(Math.min(1, time / 0.55) * Math.PI));
  const land = time > 0.55 ? (time - 0.55) / 0.45 : 0;
  const squash = land > 0 ? 1 - 0.22 * Math.exp(-land * 6) * Math.cos(land * 18) : 1;
  const rain = Array.from({ length: 46 }, (_, index) => {
    const y = ((index * 89 + time * 1240) % 620) - 40;
    return `M${(index * 137) % 830} ${y.toFixed(0)}l-7 26`;
  }).join("");
  const rings = [0, 1, 2]
    .map((ring) => Math.min(280, land * 300 - ring * 60))
    .filter((radius) => radius > 20)
    .map(
      (radius) =>
        `<ellipse cx="400" cy="520" rx="${radius.toFixed(0)}" ry="${(radius * 0.13).toFixed(0)}" opacity="${(1 - land).toFixed(2)}"/>`,
    )
    .join("");
  const legs = [-1, 1]
    .map(
      (side) =>
        `<g transform="translate(${side * (30 + up * 26)} ${6 - up * 16}) rotate(${-side * up * 29})"><rect x="-17" y="-62" width="34" height="62" rx="8"/><rect x="${side > 0 ? -17 : -31}" y="-22" width="48" height="24" rx="11"/></g>`,
    )
    .join("");
  const arms = [-1, 1]
    .map(
      (side) =>
        `<g transform="translate(${side * 52} -186) rotate(${side * (-29 - up * 86)})"><rect x="-17" width="34" height="92" rx="16" fill="#ffcf3d"/><circle cy="96" r="14" fill="#ffd9b8"/></g>`,
    )
    .join("");
  const drops =
    land > 0 && land < 0.8
      ? Array.from({ length: 18 }, (_, index) => {
          const angle = Math.PI * (0.08 + (0.84 * index) / 17);
          const speed = 300 + ((index * 71) % 150);
          const after = land * 1.25;
          const x = 400 + Math.cos(angle) * speed * after * 1.2;
          const y = 512 - Math.sin(angle) * speed * after * 1.5 + 620 * after * after;
          return y < 530
            ? `<ellipse cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" rx="10" ry="12"/>`
            : "";
        }).join("")
      : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600"><rect width="800" height="600" fill="#3fb3b0"/>
<path d="M0 0h230v420H0zM600 60h200v360H600z" fill="#2f9a9c"/><path d="M40 80h52v74H40zM130 80h52v74h-52zM40 200h52v74H40zM650 130h52v74h-52zM650 260h52v74h-52z" fill="#ffd36b"/>
<rect y="418" width="800" height="182" fill="#23628a"/><ellipse cx="400" cy="520" rx="330" ry="52" fill="#2f7da8"/><ellipse cx="400" cy="520" rx="290" ry="40" fill="#79d0e0"/>
<path d="${rain}" stroke="#fff" stroke-opacity=".75" stroke-width="4" stroke-linecap="round"/><g fill="none" stroke="#fff" stroke-width="5">${rings}</g>
<g transform="translate(400 ${(520 - up * 112).toFixed(1)}) scale(${(1 + (1 - squash) * 0.7).toFixed(3)} ${squash.toFixed(3)})"><g fill="#e8402f">${legs}</g>${arms}
<path d="M-54-200Q0-222 54-200L88-44Q0-20-88-44z" fill="#ffcf3d"/><path d="M0-196V-40" stroke="#e0a31d" stroke-width="6"/><circle cy="-262" r="74" fill="#ffcf3d"/><path d="M-20-330L0-362l24 32" fill="#ffcf3d"/>
<ellipse cy="-256" rx="52" ry="50" fill="#ffd9b8"/><path d="M-50-268Q-44-306 0-306T50-268Q2-284-50-268z" fill="${INK}"/>
<circle cx="-20" cy="-256" r="6" fill="${INK}"/><circle cx="20" cy="-256" r="6" fill="${INK}"/><circle cx="-34" cy="-240" r="9" fill="#ff9d8f"/><circle cx="34" cy="-240" r="9" fill="#ff9d8f"/>
<ellipse cy="-234" rx="${(11 + up * 5).toFixed(1)}" ry="${(5 + up * 12).toFixed(1)}" fill="#c2263a"/></g><g fill="#d8f6fa">${drops}</g></svg>`;
}
