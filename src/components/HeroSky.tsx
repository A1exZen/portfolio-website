import { useEffect, useRef, useState } from "react";

// Raw WebGL points: a persistent, seeded set of grains morphs between dust
// and the silhouette of public/logo.png. No images, textures or scene library.
const VERTEX = `
precision highp float;
attribute vec3 aDust;
attribute vec3 aLogo;
attribute vec4 aSeed;
uniform vec2 uSize;
uniform vec2 uPointer;
uniform float uTime;
uniform float uForm;
uniform float uPixel;
uniform float uStill;
uniform float uLogo;
uniform float uHover;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float aspect = uSize.x / uSize.y;
  float mobile = 1.0 - step(768.0, uSize.x);
  float grain = step(aSeed.w, 0.79) * uLogo;
  float t = smoothstep(aSeed.x * 0.35, aSeed.x * 0.35 + 0.65, uForm) * grain;
  vec3 dust = aDust;
  float angle = uTime * 0.025 * uStill;
  dust.xz = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * dust.xz;
  dust.x *= aspect;
  vec3 logo = aLogo * mix(1.0, 0.46, mobile);
  logo.x += mix(aspect * 0.83, 0.0, mobile);
  logo.y += mix(0.13, 0.91, mobile);
  vec3 p = mix(dust, logo, t);
  vec3 flow = sin(p.yzx * 3.2 + aSeed.xyz * 6.28 + uTime * 0.22 * uStill);
  p += flow * (sin(t * 3.14159) * 0.45 + 0.008 * t) * uStill;
  float yaw = uPointer.x * 0.045 * uStill * uHover;
  p.xz = mat2(cos(yaw), -sin(yaw), sin(yaw), cos(yaw)) * p.xz;
  float depth = max(0.9, 4.4 - p.z);
  vec2 screen = p.xy * 2.747 / vec2(aspect, 1.0) / depth;
  vec2 delta = (screen - uPointer) * vec2(aspect, 1.0);
  float distance = length(delta);
  screen += delta / max(0.04, distance) * exp(-distance * distance * 19.0) * 0.065 * uStill * uHover;
  gl_Position = vec4(screen, 0.0, 1.0);
  float blur = abs(p.z) * 0.9;
  gl_PointSize = min(16.0, (mix(0.85, 1.65, aSeed.y * aSeed.y) + blur * 2.8) * uPixel * 4.4 / depth);
  vec3 blue = mix(vec3(0.22, 0.40, 0.85), vec3(0.49, 0.67, 1.0), aSeed.z);
  vColor = mix(mix(vec3(0.32, 0.45, 0.72), vec3(0.80, 0.87, 1.0), aSeed.y), blue, t);
  float twinkle = 0.82 + 0.18 * sin(uTime * (0.4 + aSeed.x) * uStill + aSeed.z * 40.0);
  float quiet = mix(1.0, 0.25, (1.0 - mobile) * (1.0 - smoothstep(-0.75, 0.1, screen.x)));
  vAlpha = mix(0.16 * quiet, 0.53, t) * twinkle / (1.0 + 4.0 * blur * blur);
}`;
const FRAGMENT = `
precision mediump float;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float alpha = (1.0 - smoothstep(0.10, 0.5, d)) * vAlpha;
  gl_FragColor = vec4(vColor * alpha, alpha);
}`;

function randomSeed(seed: number) {
  return () => {
    seed |= 0; seed = seed + 0x6d2b79f5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// Two triangles and a bridge reproduce the original clean lightning silhouette.
const outline = [[0.21, 1.05], [0.33, 1.05], [0.21, 0.23], [0.68, 0.23], [-0.03, -1.05], [-0.15, -1.05], [-0.03, -0.23], [-0.50, -0.23]];
function inside(x: number, y: number) {
  let hit = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [xi, yi] = outline[i], [xj, yj] = outline[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

export default function HeroSky({ logo = true }: { logo?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl", { alpha: true, antialias: false, depth: false, powerPreference: "low-power" });
    if (!gl) return; // The DOM headline and CSS sky remain fully usable.
    canvas.style.cssText = "display:block;width:100%;height:100%";
    el.appendChild(canvas);
    const shaders: WebGLShader[] = [];
    const buffers: WebGLBuffer[] = [];
    const program = gl.createProgram()!;
    const cleanup = () => {
      buffers.forEach(buffer => gl.deleteBuffer(buffer));
      shaders.forEach(shader => gl.deleteShader(shader));
      gl.deleteProgram(program);
      canvas.remove();
    };
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!;
      shaders.push(shader);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) { cleanup(); return; }
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { cleanup(); return; }
    gl.useProgram(program);
    const count = window.innerWidth < 760 ? 70000 : 150000;
    const random = randomSeed(2307);
    // Bounded sampling: build an interior pixel list once, then index it.
    const samples: number[] = [];
    for (let y = -1.05; y <= 1.05; y += 0.008) {
      for (let x = -0.50; x <= 0.68; x += 0.008) {
        if (inside(x, y)) samples.push(x, y);
      }
    }
    const dust = new Float32Array(count * 3);
    const mark = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const angle = random() * Math.PI * 2;
      const radius = Math.pow(random(), 0.58) * 3.3;
      dust.set([Math.cos(angle) * radius, Math.sin(angle) * radius * 0.70, (random() - 0.5) * 4.6], i * 3);
      const index = Math.floor(random() * (samples.length / 2)) * 2;
      mark.set([samples[index] + (random() - 0.5) * 0.008, samples[index + 1], (random() - 0.5) * 0.13], i * 3);
      seeds.set([random(), random(), random(), random()], i * 4);
    }
    for (const [name, data, size] of [["aDust", dust, 3], ["aLogo", mark, 3], ["aSeed", seeds, 4]] as const) {
      const buffer = gl.createBuffer()!;
      buffers.push(buffer);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      const location = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
    }
    const uniform = (name: string) => gl.getUniformLocation(program, name);
    const uHover = uniform("uHover");
    const uSize = uniform("uSize"), uPixel = uniform("uPixel"), uTime = uniform("uTime"), uForm = uniform("uForm"), uPointer = uniform("uPointer"), uStill = uniform("uStill");
    gl.uniform1f(uniform("uLogo"), logo ? 1 : 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.clearColor(0, 0, 0, 0);
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let width = 1, height = 1, frame = 0, visible = true, lost = false;
    let elapsed = 0, last = 0, form = motion.matches ? 1 : 0;
    let drawCount = count, slowFrames = 0;
    let pointerX = 0, pointerY = 0, targetX = 0, targetY = 0, hover = 0, targetHover = 0;
    const render = (now: number) => {
      frame = 0;
      if (lost || !visible || document.hidden) { last = 0; return; }
      const delta = last ? (now - last) / 1000 : 1 / 60;
      last = now;
      elapsed += Math.min(delta, 0.05);
      const scroll = Math.min(1, window.scrollY / (window.innerHeight * 0.65));
      const target = motion.matches ? (scroll < 0.4 ? 1 : 0) : Math.min(1, elapsed / 2.6) * (1 - scroll);
      form = motion.matches ? target : form + (target - form) * (1 - Math.exp(-4.5 * Math.min(delta, 0.05)));
      const ease = 1 - Math.exp(-6 * Math.min(delta, 0.05));
      hover += (targetHover - hover) * ease;
      pointerX += (targetX - pointerX) * ease;
      pointerY += (targetY - pointerY) * ease;
      gl.uniform2f(uSize, width, height);
      gl.uniform1f(uPixel, Math.min(window.devicePixelRatio || 1, 2));
      gl.uniform1f(uTime, motion.matches ? 0 : elapsed);
      gl.uniform1f(uStill, motion.matches ? 0 : 1);
      gl.uniform1f(uForm, form);
      gl.uniform1f(uHover, hover);
      gl.uniform2f(uPointer, pointerX, pointerY);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.POINTS, 0, drawCount);
      if (delta > 0.03) slowFrames++; else slowFrames = 0;
      if (slowFrames >= 24) { drawCount = Math.max(Math.floor(count * 0.4), Math.floor(drawCount * 0.82)); slowFrames = 0; }
      if (!motion.matches) frame = requestAnimationFrame(render);
    };
    const request = () => { if (!frame && !lost && visible && !document.hidden) frame = requestAnimationFrame(render); };
    const resize = () => {
      width = el.clientWidth || 1; height = el.clientHeight || 1;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
      gl.viewport(0, 0, canvas.width, canvas.height);
      request();
    };
    const onPointer = (event: PointerEvent) => {
      if (event.pointerType === "touch" || motion.matches) return;
      targetHover = 1;
      const rect = el.getBoundingClientRect();
      targetX = (event.clientX - rect.left) / width * 2 - 1;
      targetY = 1 - (event.clientY - rect.top) / height * 2;
    };
    const leave = () => { targetHover = 0; targetX = 0; targetY = 0; };
    const visibility = () => { last = 0; request(); };
    const contextLost = (event: Event) => { event.preventDefault(); lost = true; cancelAnimationFrame(frame); frame = 0; };
    const contextRestored = () => { setGeneration(value => value + 1); };
    const resizeObserver = new ResizeObserver(resize);
    const intersection = new IntersectionObserver(entries => {
      visible = entries[0].isIntersecting;
      if (!visible) { cancelAnimationFrame(frame); frame = 0; last = 0; } else request();
    });
    resizeObserver.observe(el); intersection.observe(el);
    window.addEventListener("pointermove", onPointer, { passive: true });
    document.addEventListener("pointerleave", leave);
    window.addEventListener("scroll", request, { passive: true });
    document.addEventListener("visibilitychange", visibility);
    motion.addEventListener("change", visibility);
    canvas.addEventListener("webglcontextlost", contextLost);
    canvas.addEventListener("webglcontextrestored", contextRestored);
    resize();
    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect(); intersection.disconnect();
      window.removeEventListener("pointermove", onPointer);
      document.removeEventListener("pointerleave", leave);
      window.removeEventListener("scroll", request);
      document.removeEventListener("visibilitychange", visibility);
      motion.removeEventListener("change", visibility);
      canvas.removeEventListener("webglcontextlost", contextLost);
      canvas.removeEventListener("webglcontextrestored", contextRestored);
      cleanup();
    };
  }, [logo, generation]);
  return <div ref={host} aria-hidden="true" className="pointer-events-none absolute inset-0" />;
}
