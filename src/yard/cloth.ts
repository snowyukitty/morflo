/* eslint-disable @typescript-eslint/no-non-null-assertion --
   Every index below is computed inside the grid of points. */
import VERTEX from "./cloth.vert?raw";
import FRAGMENT from "./cloth.frag?raw";

const UNIFORMS = ["size", "off", "a", "shadow", "sc", "night"] as const;

type Uniform = (typeof UNIFORMS)[number];

const COLUMNS = 30;
const ROWS = 18;
const WIDE = COLUMNS + 1;
const POINTS = WIDE * (ROWS + 1);
const PINS = [0.03, 0.5, 0.97].map((share) => Math.round(share * COLUMNS));

/** A sheet of points joined by threads, held where the pegs are. */
export class Cloth {
  private readonly now = new Float32Array(POINTS * 3);
  private readonly was = new Float32Array(POINTS * 3);
  private readonly normals = new Float32Array(POINTS * 3);
  private readonly uniforms: Record<Uniform, WebGLUniformLocation | null>;
  private readonly pointBuffer: WebGLBuffer;
  private readonly normalBuffer: WebGLBuffer;
  private readonly threads: number;
  private seconds = 0;
  private view = { width: 0, height: 0 };
  private box = { x: 0, y: 0, width: 0, height: 0 };

  private constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly gl: WebGLRenderingContext,
  ) {
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error("No shader");
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("No program");
    gl.useProgram(program);
    this.uniforms = Object.fromEntries(
      UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)]),
    ) as Record<Uniform, WebGLUniformLocation | null>;

    const places: number[] = [];
    const corners: number[] = [];
    for (let row = 0; row <= ROWS; row += 1)
      for (let column = 0; column <= COLUMNS; column += 1) {
        places.push(column / COLUMNS, row / ROWS);
        if (row === ROWS || column === COLUMNS) continue;
        const at = row * WIDE + column;
        corners.push(at, at + 1, at + WIDE, at + 1, at + WIDE + 1, at + WIDE);
      }
    this.threads = corners.length;
    const buffer = (name: string, data: Float32Array<ArrayBuffer>, size: number) => {
      const created = gl.createBuffer();
      const location = gl.getAttribLocation(program, name);
      gl.bindBuffer(gl.ARRAY_BUFFER, created);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
      return created;
    };
    buffer("uv", new Float32Array(places), 2);
    this.pointBuffer = buffer("p", this.now, 3);
    this.normalBuffer = buffer("n", this.normals, 3);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(corners), gl.STATIC_DRAW);
    gl.uniform1i(this.uniforms.a, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  }

  /** `undefined` where the computer cannot draw it; the page works without. */
  static on(canvas: HTMLCanvasElement): Cloth | undefined {
    const gl = canvas.getContext("webgl", {
      antialias: true,
      alpha: true,
      premultipliedAlpha: true,
    });
    if (!gl) return undefined;
    try {
      return new Cloth(canvas, gl);
    } catch {
      return undefined;
    }
  }

  print(picture: HTMLCanvasElement): void {
    const { gl } = this;
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }

  place(
    view: { width: number; height: number },
    box: { x: number; y: number; width: number; height: number },
  ): void {
    this.view = view;
    this.box = box;
    const scale = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(view.width * scale);
    this.canvas.height = Math.round(view.height * scale);
    for (let row = 0, at = 0; row <= ROWS; row += 1)
      for (let column = 0; column <= COLUMNS; column += 1, at += 3) {
        this.now[at] = this.was[at] = box.x + (column * box.width) / COLUMNS;
        this.now[at + 1] = this.was[at + 1] = box.y + (row * box.height) / ROWS;
        this.now[at + 2] = this.was[at + 2] = Math.sin(column * 0.4) * (row / ROWS) * 6;
      }
  }

  step(wind: number): void {
    const { now, was, box } = this;
    const across = box.width / COLUMNS;
    const down = box.height / ROWS;
    const scale = Math.min(1, box.width / 600);
    const pull = 0.253 * scale * scale;
    const blow = wind * 0.434 * scale;
    this.seconds += 1 / 60;
    const t = this.seconds;
    const gust = 0.55 + 0.45 * Math.sin(t * 0.7) + 0.3 * Math.sin(t * 1.9 + 1);
    for (let row = 0, at = 0; row <= ROWS; row += 1)
      for (let column = 0; column <= COLUMNS; column += 1, at += 3) {
        const wave =
          Math.sin(column * 0.3 - t * 3.1 + row * 0.12) +
          0.5 * Math.sin(column * 0.13 + row * 0.3 - t * 2.1);
        const depth = row / ROWS;
        const force = [blow * 0.16 * gust * depth, pull, blow * wave * gust * (0.25 + depth)];
        for (let axis = 0; axis < 3; axis += 1) {
          const speed = (now[at + axis]! - was[at + axis]!) * 0.985;
          was[at + axis] = now[at + axis]!;
          now[at + axis]! += speed + force[axis]!;
        }
        now[at + 2]! *= 0.992;
      }
    const hold = () => {
      for (const pin of PINS)
        for (let side = -1; side <= 1; side += 1) {
          const column = pin + side;
          if (column < 0 || column > COLUMNS) continue;
          now[column * 3] = box.x + column * across;
          now[column * 3 + 1] = box.y;
          now[column * 3 + 2] = 0;
        }
      // The hem along the rope is sewn double and hardly sags.
      for (let column = 0; column <= COLUMNS; column += 1) {
        const most = box.y + box.width * 0.035 * Math.sin((Math.PI * column) / COLUMNS);
        if (now[column * 3 + 1]! > most) now[column * 3 + 1] = most;
      }
    };
    const join = (from: number, to: number, rest: number, stiff: number) => {
      const x = now[to]! - now[from]!;
      const y = now[to + 1]! - now[from + 1]!;
      const z = now[to + 2]! - now[from + 2]!;
      const length = Math.sqrt(x * x + y * y + z * z) || 1;
      const share = ((length - rest) / length) * 0.5 * stiff;
      now[from]! += x * share;
      now[from + 1]! += y * share;
      now[from + 2]! += z * share;
      now[to]! -= x * share;
      now[to + 1]! -= y * share;
      now[to + 2]! -= z * share;
    };
    const diagonal = Math.hypot(across, down);
    for (let round = 0; round < 9; round += 1) {
      for (let row = 0; row <= ROWS; row += 1)
        for (let column = 0; column <= COLUMNS; column += 1) {
          const at = (row * WIDE + column) * 3;
          if (column < COLUMNS) join(at, at + 3, across, 1);
          if (row < ROWS) join(at, at + WIDE * 3, down, 1);
          if (column < COLUMNS && row < ROWS && (column + row) % 2 === 0) {
            join(at, at + (WIDE + 1) * 3, diagonal, 0.35);
            join(at + 3, at + WIDE * 3, diagonal, 0.35);
          }
        }
      hold();
    }
  }

  /** Brush past it. */
  touch(x: number, y: number, speedX: number, speedY: number): void {
    for (let at = 0; at < this.now.length; at += 3) {
      const away = Math.hypot(this.now[at]! - x, this.now[at + 1]! - y);
      if (away >= 90) continue;
      const share = (1 - away / 90) * 0.1;
      this.was[at]! -= speedX * share;
      this.was[at + 1]! -= speedY * share * 0.4;
      this.was[at + 2]! += Math.min(30, Math.hypot(speedX, speedY)) * share * 0.9;
    }
  }

  draw(night: boolean): void {
    const { gl, now, normals, uniforms, view } = this;
    for (let row = 0; row <= ROWS; row += 1)
      for (let column = 0; column <= COLUMNS; column += 1) {
        const left = (row * WIDE + Math.max(0, column - 2)) * 3;
        const right = (row * WIDE + Math.min(COLUMNS, column + 2)) * 3;
        const above = (Math.max(0, row - 2) * WIDE + column) * 3;
        const below = (Math.min(ROWS, row + 2) * WIDE + column) * 3;
        const at = (row * WIDE + column) * 3;
        const ax = now[right]! - now[left]!;
        const ay = now[right + 1]! - now[left + 1]!;
        const az = now[right + 2]! - now[left + 2]!;
        const bx = now[below]! - now[above]!;
        const by = now[below + 1]! - now[above + 1]!;
        const bz = now[below + 2]! - now[above + 2]!;
        normals[at] = ay * bz - az * by;
        normals[at + 1] = az * bx - ax * bz;
        normals[at + 2] = ax * by - ay * bx;
      }
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pointBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, now);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.normalBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, normals);
    gl.uniform2f(uniforms.size, view.width, view.height);
    gl.uniform1f(uniforms.night, night ? 1 : 0);
    gl.disable(gl.DEPTH_TEST);
    gl.uniform1f(uniforms.shadow, 1);
    gl.uniform3f(uniforms.off, 40, 30, 1);
    gl.uniform4fv(uniforms.sc, night ? [0.38, 0.1, 0.08, 1] : [0.22, 0.57, 0.8, 1]);
    gl.drawElements(gl.TRIANGLES, this.threads, gl.UNSIGNED_SHORT, 0);
    gl.enable(gl.DEPTH_TEST);
    gl.uniform1f(uniforms.shadow, 0);
    gl.uniform3f(uniforms.off, 0, 0, 0);
    gl.drawElements(gl.TRIANGLES, this.threads, gl.UNSIGNED_SHORT, 0);
  }

  /** Give the memory back at once instead of whenever it is collected. */
  leave(): void {
    // The canvas keeps its context, so a sheet can be hung on it again.
    const { gl } = this;
    const program = gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram | null;
    gl.useProgram(null);
    gl.deleteProgram(program);
  }
}
