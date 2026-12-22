import { useI18n } from '@droidvisx/chat-ui/i18n';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { SessionReasoningEffort } from '../../../shared/protocol/settings';

export type EffortStep = {
  readonly value: SessionReasoningEffort | null;
  readonly effortKey: SessionReasoningEffort | 'default';
  readonly chipLabel: string;
  readonly ariaLabel: string;
  readonly isDefault?: boolean;
};

type HeatLevel = 0 | 1 | 2 | 3 | 4 | 5;
type RgbTuple = [number, number, number];

const DARK_COLORS: Readonly<Record<HeatLevel, readonly [string, string]>> = {
  0: ['#55555c', '#8a8a92'],
  1: ['#2b6cb0', '#48b8ff'],
  2: ['#2a5fe0', '#5a8cff'],
  3: ['#6d37b5', '#a86af4'],
  4: ['#c8266d', '#f4729b'],
  5: ['#ff6166', '#f5a524'],
};

const LIGHT_COLORS: Readonly<Record<HeatLevel, readonly [string, string]>> = {
  0: ['#b3b5bb', '#7a7d86'],
  1: ['#3b82f6', '#38bdf8'],
  2: ['#2f63f0', '#4f83ff'],
  3: ['#7540bd', '#9b5cf6'],
  4: ['#d42c72', '#ec5b88'],
  5: ['#e5484d', '#e5940c'],
};

const HEAT_BY_EFFORT: Readonly<Record<SessionReasoningEffort | 'default', HeatLevel>> = {
  default: 0,
  off: 0,
  none: 0,
  minimal: 1,
  low: 2,
  medium: 3,
  dynamic: 3,
  high: 4,
  xhigh: 5,
  max: 5,
};

const ARC_PCT_BY_EFFORT: Readonly<Record<SessionReasoningEffort | 'default', number>> = {
  default: 0,
  off: 0,
  none: 0,
  minimal: 17,
  low: 34,
  medium: 52,
  dynamic: 58,
  high: 76,
  xhigh: 92,
  max: 100,
};

const CROWN_PATH =
  'M2.8 7.27C1.4 5.4 2 3 3.3 1.3C4.1 .3 4.4-.9 4.1-2.4C6.2-1.2 7.3.4 7.3 1.8C8.2 1.1 8.8.1 8.9-1C10.8.3 11.7 1.9 11.6 3.2C12.2 2.9 12.7 2.4 13.1 1.8C14.2 3.4 14.3 5.4 13.2 7.27A5.25 5.25 0 0 0 2.8 7.27Z';

const EMBER_PATH =
  'M8 11.2C6.6 11.2 5.9 10.1 6.2 8.9C6.4 9.4 6.8 9.6 7.2 9.6C7 8.3 7.6 7.1 8.9 6.5C8.7 7.7 10.1 8.4 9.9 9.8C9.8 10.6 9 11.2 8 11.2Z';

const VERTEX_SHADER_SOURCE = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// 1:1 WebGL GLSL port of Tern lib/effects/src/gpu/flux.wgsl with dynamic uFillWidth
const FRAGMENT_SHADER_SOURCE = `
precision mediump float;
const float FLUX_LOOP = 60.0;
const float FLUX_CELLS = 16.0;
const float FLUX_TAU = 6.2831853;

uniform vec2 uSize;
uniform float uFillWidth;
uniform float uHeat;
uniform float uTime;
uniform vec3 uStart;
uniform vec3 uEnd;
varying vec2 vUv;

float flux_wrap_x(float x) {
  return x - FLUX_CELLS * floor(x / FLUX_CELLS);
}

float flux_hash(vec2 c) {
  return fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453);
}

float flux_noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float x0 = flux_wrap_x(i.x);
  float x1 = flux_wrap_x(i.x + 1.0);
  float y1 = i.y + 1.0;
  float a = flux_hash(vec2(x0, i.y));
  float b = flux_hash(vec2(x1, i.y));
  float c = flux_hash(vec2(x0, y1));
  float d = flux_hash(vec2(x1, y1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float flux_pulse(float t, float cycles) {
  return 0.5 + 0.5 * sin(t * FLUX_TAU * cycles / FLUX_LOOP);
}

void main() {
  vec2 size = max(uSize, vec2(1.0));
  vec2 local = vec2(vUv.x * size.x, (1.0 - vUv.y) * size.y);
  float tip = max(min(28.0, size.x), uFillWidth);
  vec2 uv = clamp(local / vec2(tip, size.y), vec2(0.0), vec2(1.0));
  float heat = clamp(uHeat, 0.0, 1.0);
  vec3 rgb = mix(uStart, uEnd, smoothstep(0.0, 1.0, uv.x));
  if (heat > 0.0) {
    float wraps = 1.0 + floor(heat * heat * 14.0);
    float drift = wraps * FLUX_CELLS / FLUX_LOOP * uTime;
    vec2 q = vec2(local.x / 38.0 - drift, local.y / 9.0);
    float n1 = flux_noise(q);
    float n2 = flux_noise(vec2(2.0 * q.x - drift, 2.0 * q.y + 3.1));
    float n = n1 * 0.65 + n2 * 0.35;
    float amp = 0.05 + 0.2 * heat;
    rgb *= (1.0 + amp * (n - 0.5) * 2.0);
    if (heat > 0.25) {
      float ridge = 1.0 - abs(n * 2.0 - 1.0);
      float wisp = pow(ridge, mix(30.0, 10.0, heat)) * smoothstep(0.25, 0.7, heat);
      rgb = mix(rgb, vec3(1.0), wisp * 0.4);
    }
    float fire = smoothstep(0.82, 1.0, heat);
    if (fire > 0.0) {
      vec3 flame = mix(uStart, uEnd, smoothstep(0.2, 0.9, n + (1.0 - uv.y) * 0.35));
      rgb = mix(rgb, flame, fire * 0.75);
      vec2 s = vec2(local.x / 7.0 - 6.0 * drift, local.y / 7.0);
      vec2 center = fract(s) - 0.5;
      if (dot(center, center) < 0.068) {
        vec2 id = floor(s) + vec2(41.0, 17.0);
        float h = flux_hash(vec2(flux_wrap_x(id.x), id.y));
        if (h >= 0.85) {
          float twinkle = 0.5 + 0.5 * sin(uTime * FLUX_TAU * 150.0 / FLUX_LOOP + h * FLUX_TAU);
          float spark = smoothstep(0.26, 0.0, length(center)) * twinkle;
          rgb += vec3(1.0, 0.86, 0.6) * spark * fire;
        }
      }
    }
    float front = smoothstep(tip - 22.0, tip, local.x) * step(local.x, tip + 2.0);
    if (front > 0.0) {
      float pulse = 0.7 + 0.3 * flux_pulse(uTime, 30.0 + 60.0 * floor(heat * 3.0));
      rgb = mix(rgb, vec3(1.0), front * (0.12 + 0.3 * heat) * pulse);
    }
  }
  float dither = (flux_hash(gl_FragCoord.xy + fract(uTime)) - 0.5) / 255.0;
  gl_FragColor = vec4(clamp(rgb + dither, 0.0, 1.0), 1.0);
}
`;

function hexToRgb(hex: string): RgbTuple {
  const clean = hex.replace('#', '');
  const num = Number.parseInt(clean, 16);
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

function rgbCss(rgb: readonly [number, number, number]): string {
  return `rgb(${Math.round(rgb[0] * 255)} ${Math.round(rgb[1] * 255)} ${Math.round(rgb[2] * 255)})`;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(out: RgbTuple, a: readonly [number, number, number], b: readonly [number, number, number], t: number): RgbTuple {
  out[0] = lerp(a[0], b[0], t);
  out[1] = lerp(a[1], b[1], t);
  out[2] = lerp(a[2], b[2], t);
  return out;
}

function detectDarkMode(): boolean {
  if (typeof document === 'undefined') return true;
  const root = document.documentElement;
  if (root.dataset.theme === 'dark' || root.dataset.dvxTheme === 'dark') return true;
  if (root.dataset.theme === 'light' || root.dataset.dvxTheme === 'light') return false;
  if (root.classList.contains('dark') || root.classList.contains('vscode-dark')) return true;
  if (typeof getComputedStyle === 'function') {
    const scheme = getComputedStyle(root).colorScheme;
    if (scheme) return scheme.includes('dark');
  }
  return false;
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

export function FluxEffortSlider({
  steps,
  value,
  detailLabel,
  disabled,
  onSelect,
}: {
  readonly steps: readonly EffortStep[];
  readonly value: SessionReasoningEffort | null | undefined;
  readonly detailLabel?: string;
  readonly disabled: boolean;
  readonly onSelect: (value: SessionReasoningEffort | null) => void;
}): React.JSX.Element | null {
  const { t } = useI18n();
  const trackRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dark, setDark] = useState(detectDarkMode);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const sync = () => setDark(detectDarkMode());
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-dvx-theme', 'data-theme-preference', 'class', 'style'],
    });
    return () => observer.disconnect();
  }, []);

  const targetValue = value ?? null;
  const foundIndex = steps.findIndex((step) => step.value === targetValue);
  const activeIndex = foundIndex >= 0 ? foundIndex : 0;
  const last = Math.max(0, steps.length - 1);
  const shownIndex = dragIndex !== null ? Math.min(dragIndex, last) : activeIndex;
  const shownStep = steps[shownIndex];

  const firstZero = steps[0]?.effortKey === 'off' || steps[0]?.effortKey === 'none' || steps[0]?.effortKey === 'default';
  const minPct = last === 0 ? 100 : firstZero ? 0 : 18;
  const stepPct = (index: number): number => (last === 0 ? 100 : minPct + (index / last) * (100 - minPct));

  const stepVisual = (index: number) => {
    const step = steps[Math.max(0, Math.min(last, index))];
    const heatLevel: HeatLevel = step ? HEAT_BY_EFFORT[step.effortKey] : 0;
    const pair = dark ? DARK_COLORS[heatLevel] : LIGHT_COLORS[heatLevel];
    return { heat: heatLevel / 5, start: hexToRgb(pair[0]), end: hexToRgb(pair[1]) };
  };

  const initialVisual = stepVisual(activeIndex);
  const animRef = useRef({
    curPct: stepPct(activeIndex),
    curHeat: initialVisual.heat,
    curStart: [...initialVisual.start] as RgbTuple,
    curEnd: [...initialVisual.end] as RgbTuple,
    targetPct: stepPct(activeIndex),
    targetHeat: initialVisual.heat,
    targetStart: [...initialVisual.start] as RgbTuple,
    targetEnd: [...initialVisual.end] as RgbTuple,
    dragRatio: null as number | null,
    trackWidth: 0,
    trackHeight: 0,
    lastTs: 0,
  });

  const engineRef = useRef<{
    draw: (timeSec: number) => void;
    ensureRunning: () => void;
    syncCanvasSize: () => void;
  } | null>(null);

  const syncTargetsFromIndex = (index: number) => {
    const vis = stepVisual(index);
    const anim = animRef.current;
    anim.targetPct = stepPct(index);
    anim.targetHeat = vis.heat;
    anim.targetStart = vis.start;
    anim.targetEnd = vis.end;
  };

  const syncTargetsFromRatio = (ratio: number) => {
    const clamped = Math.max(0, Math.min(1, ratio));
    const f = clamped * last;
    const lo = Math.floor(f);
    const hi = Math.min(last, lo + 1);
    const blend = f - lo;
    const a = stepVisual(lo);
    const b = stepVisual(hi);
    const anim = animRef.current;
    anim.targetPct = minPct + clamped * (100 - minPct);
    anim.targetHeat = lerp(a.heat, b.heat, blend);
    lerpRgb(anim.targetStart, a.start, b.start, blend);
    lerpRgb(anim.targetEnd, a.end, b.end, blend);
  };

  const applyDomVisuals = (timeSec: number) => {
    const anim = animRef.current;
    const fillEl = fillRef.current;
    const glowEl = glowRef.current;
    if (fillEl) {
      fillEl.style.width = `${anim.curPct.toFixed(3)}%`;
      fillEl.style.backgroundImage = `linear-gradient(90deg, ${rgbCss(anim.curStart)}, ${rgbCss(anim.curEnd)})`;
    }
    if (glowEl) {
      glowEl.style.width = `${anim.curPct.toFixed(3)}%`;
      const glowStrength = Math.max(0, Math.min(1, (anim.curHeat - 0.42) / 0.58));
      if (glowStrength <= 0.005) {
        glowEl.style.opacity = '0';
        glowEl.style.boxShadow = 'none';
      } else {
        const pulse = prefersReducedMotion()
          ? 1
          : 0.78 + 0.22 * Math.sin(timeSec * (2.6 + glowStrength * 6.5));
        glowEl.style.opacity = (glowStrength * pulse).toFixed(3);
        const t1 = Math.min(1, glowStrength * 2);
        const t2 = Math.max(0, glowStrength * 2 - 1);
        const r = Math.round(146 * (1 - t1) + 232 * (t1 - t2) + 255 * t2);
        const g = Math.round(104 * (1 - t1) + 65 * (t1 - t2) + 150 * t2);
        const b = Math.round(247 * (1 - t1) + 143 * (t1 - t2) + 50 * t2);
        const spread = glowStrength > 0.75 ? '1.5px' : '0px';
        const blur = (10 + glowStrength * 8).toFixed(1);
        const alpha = (0.45 + glowStrength * 0.25).toFixed(2);
        glowEl.style.boxShadow = `0 0 ${blur}px ${spread} rgb(${r} ${g} ${b} / ${alpha})`;
      }
    }
  };

  useLayoutEffect(() => {
    if (animRef.current.dragRatio === null) {
      syncTargetsFromIndex(activeIndex);
      if (prefersReducedMotion()) {
        const anim = animRef.current;
        anim.curPct = anim.targetPct;
        anim.curHeat = anim.targetHeat;
        anim.curStart = [...anim.targetStart];
        anim.curEnd = [...anim.targetEnd];
      }
      applyDomVisuals((performance.now() / 1000) % 60);
      engineRef.current?.ensureRunning();
    }
  });

  useEffect(() => {
    const track = trackRef.current;
    const canvas = canvasRef.current;
    if (!track || !canvas) return;

    let gl: WebGLRenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
    } catch {
      gl = null;
    }

    let ctx2d: CanvasRenderingContext2D | null = null;
    if (!gl) {
      try {
        ctx2d = canvas.getContext('2d');
      } catch {
        ctx2d = null;
      }
    }

    const syncCanvasSize = () => {
      const rect = track.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = Math.max(1, rect.width);
      const cssH = Math.max(1, rect.height);
      const pxW = Math.max(1, Math.round(cssW * dpr));
      const pxH = Math.max(1, Math.round(cssH * dpr));
      animRef.current.trackWidth = cssW;
      animRef.current.trackHeight = cssH;
      canvas.style.width = `${cssW}px`;
      if (canvas.width !== pxW || canvas.height !== pxH) {
        canvas.width = pxW;
        canvas.height = pxH;
      }
    };

    let program: WebGLProgram | null = null;
    let vs: WebGLShader | null = null;
    let fs: WebGLShader | null = null;
    let buffer: WebGLBuffer | null = null;
    let aPos = -1;
    let uSize: WebGLUniformLocation | null = null;
    let uFillWidth: WebGLUniformLocation | null = null;
    let uHeat: WebGLUniformLocation | null = null;
    let uTime: WebGLUniformLocation | null = null;
    let uStart: WebGLUniformLocation | null = null;
    let uEnd: WebGLUniformLocation | null = null;

    if (gl) {
      const compile = (type: number, source: string): WebGLShader | null => {
        const shader = gl.createShader(type);
        if (!shader) return null;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          gl.deleteShader(shader);
          return null;
        }
        return shader;
      };
      vs = compile(gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
      fs = compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE);
      if (vs && fs) {
        const prog = gl.createProgram();
        if (prog) {
          gl.attachShader(prog, vs);
          gl.attachShader(prog, fs);
          gl.linkProgram(prog);
          if (gl.getProgramParameter(prog, gl.LINK_STATUS)) {
            program = prog;
            buffer = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
            aPos = gl.getAttribLocation(prog, 'aPos');
            uSize = gl.getUniformLocation(prog, 'uSize');
            uFillWidth = gl.getUniformLocation(prog, 'uFillWidth');
            uHeat = gl.getUniformLocation(prog, 'uHeat');
            uTime = gl.getUniformLocation(prog, 'uTime');
            uStart = gl.getUniformLocation(prog, 'uStart');
            uEnd = gl.getUniformLocation(prog, 'uEnd');
          } else {
            gl.deleteProgram(prog);
          }
        }
      }
    }

    const draw = (timeSec: number) => {
      const anim = animRef.current;
      applyDomVisuals(timeSec);
      const fillWidthCss = Math.max(1, (anim.curPct / 100) * anim.trackWidth);
      if (gl && program && buffer) {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.useProgram(program);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
        gl.uniform2f(uSize, anim.trackWidth, anim.trackHeight);
        gl.uniform1f(uFillWidth, fillWidthCss);
        gl.uniform1f(uHeat, anim.curHeat);
        gl.uniform1f(uTime, timeSec);
        gl.uniform3f(uStart, anim.curStart[0], anim.curStart[1], anim.curStart[2]);
        gl.uniform3f(uEnd, anim.curEnd[0], anim.curEnd[1], anim.curEnd[2]);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else if (ctx2d) {
        const grad = ctx2d.createLinearGradient(0, 0, canvas.width, 0);
        grad.addColorStop(0, rgbCss(anim.curStart));
        grad.addColorStop(1, rgbCss(anim.curEnd));
        ctx2d.fillStyle = grad;
        ctx2d.fillRect(0, 0, canvas.width, canvas.height);
      }
    };

    syncCanvasSize();
    const origin = performance.now();
    animRef.current.lastTs = origin;
    let rafId = 0;

    const frame = (now: number) => {
      rafId = 0;
      const anim = animRef.current;
      const dt = Math.min(0.05, Math.max(0.001, (now - anim.lastTs) / 1000));
      anim.lastTs = now;
      if (prefersReducedMotion()) {
        anim.curPct = anim.targetPct;
        anim.curHeat = anim.targetHeat;
        anim.curStart = [...anim.targetStart];
        anim.curEnd = [...anim.targetEnd];
      } else {
        const kPos = 1 - Math.exp(-(anim.dragRatio !== null ? 28 : 15) * dt);
        const kCol = 1 - Math.exp(-(anim.dragRatio !== null ? 22 : 12) * dt);
        anim.curPct = lerp(anim.curPct, anim.targetPct, kPos);
        anim.curHeat = lerp(anim.curHeat, anim.targetHeat, kCol);
        lerpRgb(anim.curStart, anim.curStart, anim.targetStart, kCol);
        lerpRgb(anim.curEnd, anim.curEnd, anim.targetEnd, kCol);
      }

      const timeSec = ((now - origin) / 1000) % 60;
      draw(timeSec);

      const posDiff = Math.abs(anim.targetPct - anim.curPct);
      const heatDiff = Math.abs(anim.targetHeat - anim.curHeat);
      const colDiff = Math.max(
        Math.abs(anim.targetStart[0] - anim.curStart[0]),
        Math.abs(anim.targetStart[1] - anim.curStart[1]),
        Math.abs(anim.targetStart[2] - anim.curStart[2]),
        Math.abs(anim.targetEnd[0] - anim.curEnd[0]),
        Math.abs(anim.targetEnd[1] - anim.curEnd[1]),
        Math.abs(anim.targetEnd[2] - anim.curEnd[2]),
      );
      if (!prefersReducedMotion() && (posDiff > 0.04 || heatDiff > 0.002 || colDiff > 0.003 || anim.dragRatio !== null || anim.curHeat > 0.001)) {
        rafId = window.requestAnimationFrame(frame);
      }
    };

    const ensureRunning = () => {
      if (rafId !== 0 || typeof window === 'undefined') return;
      animRef.current.lastTs = performance.now();
      if (prefersReducedMotion()) {
        draw(((animRef.current.lastTs - origin) / 1000) % 60);
      } else {
        rafId = window.requestAnimationFrame(frame);
      }
    };

    engineRef.current = { draw, ensureRunning, syncCanvasSize };
    draw(0);
    ensureRunning();

    const observer = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => {
        syncCanvasSize();
        draw(((performance.now() - origin) / 1000) % 60);
      })
      : null;
    observer?.observe(track);

    return () => {
      engineRef.current = null;
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      if (gl) {
        if (buffer) gl.deleteBuffer(buffer);
        if (program) gl.deleteProgram(program);
        if (vs) gl.deleteShader(vs);
        if (fs) gl.deleteShader(fs);
      }
    };
  }, []);

  const tooltip = useMemo(() => {
    if (!shownStep) return t('Reasoning');
    const summary = steps.map((step) => step.ariaLabel).join(' · ');
    return `${t('Reasoning')}: ${shownStep.ariaLabel} (${summary})`;
  }, [shownStep, steps, t]);

  if (!shownStep) return null;

  const ratioFromClientX = (clientX: number): number => {
    const el = trackRef.current;
    if (!el || last === 0) return 0;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 ? Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) : 0;
  };

  const commitIndex = (nextIndex: number) => {
    const clamped = Math.max(0, Math.min(last, nextIndex));
    const nextStep = steps[clamped];
    if (nextStep && clamped !== activeIndex) {
      onSelect(nextStep.value);
    }
  };

  return (
    <div
      className="dvx-level-row"
      data-dragging={dragIndex !== null || undefined}
      data-disabled={disabled || undefined}
    >
      <div
        ref={trackRef}
        className="dvx-lv-track"
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-orientation="horizontal"
        aria-label={t('Reasoning')}
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={shownIndex}
        aria-valuetext={shownStep.ariaLabel}
        aria-disabled={disabled}
        title={tooltip}
        onPointerDown={(event) => {
          if (disabled || event.button !== 0 || steps.length === 0) return;
          event.preventDefault();
          event.currentTarget.focus({ preventScroll: true });
          event.currentTarget.setPointerCapture?.(event.pointerId);
          const ratio = ratioFromClientX(event.clientX);
          animRef.current.dragRatio = ratio;
          syncTargetsFromRatio(ratio);
          engineRef.current?.ensureRunning();
          setDragIndex(Math.round(ratio * last));
        }}
        onPointerMove={(event) => {
          if (animRef.current.dragRatio === null || disabled) return;
          const ratio = ratioFromClientX(event.clientX);
          animRef.current.dragRatio = ratio;
          syncTargetsFromRatio(ratio);
          engineRef.current?.ensureRunning();
          const snapped = Math.round(ratio * last);
          if (snapped !== dragIndex) setDragIndex(snapped);
        }}
        onPointerUp={(event) => {
          if (animRef.current.dragRatio === null) return;
          const finalIndex = Math.round(ratioFromClientX(event.clientX) * last);
          animRef.current.dragRatio = null;
          setDragIndex(null);
          if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
          if (!disabled) {
            syncTargetsFromIndex(finalIndex);
            engineRef.current?.ensureRunning();
            commitIndex(finalIndex);
          }
        }}
        onPointerCancel={() => {
          animRef.current.dragRatio = null;
          setDragIndex(null);
          syncTargetsFromIndex(activeIndex);
          engineRef.current?.ensureRunning();
        }}
        onKeyDown={(event) => {
          if (disabled) return;
          let next: number | null = null;
          if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = Math.min(last, activeIndex + 1);
          else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next = Math.max(0, activeIndex - 1);
          else if (event.key === 'Home') next = 0;
          else if (event.key === 'End') next = last;
          if (next !== null) {
            event.preventDefault();
            commitIndex(next);
          }
        }}
      >
        <i ref={glowRef} className="dvx-lv-glow" aria-hidden="true" />
        <div ref={fillRef} className="dvx-lv-fill" aria-hidden="true">
          <canvas ref={canvasRef} className="dvx-lv-canvas" aria-hidden="true" />
        </div>
        <div className="dvx-lv-ticks" aria-hidden="true">
          {steps.map((step, stepIdx) => {
            if (stepIdx === 0 && firstZero) return null;
            if (last === 0) return null;
            const pos = stepPct(stepIdx);
            return (
              <i
                key={step.effortKey}
                className="dvx-lv-tick"
                data-lit={stepIdx <= shownIndex || undefined}
                data-mid={Math.abs(pos - 50) < 12 || undefined}
                style={{ left: `calc(${pos}% - 10px)` }}
              />
            );
          })}
        </div>
        <span className="dvx-lv-chip" aria-hidden="true">
          <EffortRingGlyph effort={shownStep.effortKey} />
          <span key={shownStep.effortKey} className="dvx-lv-name">{shownStep.chipLabel}</span>
          {detailLabel ? <span className="dvx-lv-note">· {detailLabel}</span> : null}
        </span>
      </div>
    </div>
  );
}

function EffortRingGlyph({ effort }: { readonly effort: SessionReasoningEffort | 'default' }): React.JSX.Element {
  const gradId = useId();
  const fill = ARC_PCT_BY_EFFORT[effort];
  const flaring = effort === 'xhigh' || effort === 'max';
  const isDefault = effort === 'default';
  return (
    <svg className="dvx-lv-ring" viewBox="0 0 16 16" fill="none" overflow="visible" aria-hidden="true">
      {flaring ? (
        <>
          <defs>
            <linearGradient id={gradId} gradientUnits="userSpaceOnUse" x1="0" y1="14" x2="0" y2="-3">
              <stop offset="0" stopColor="#ff6166" />
              <stop offset="1" stopColor="#fde047" />
            </linearGradient>
          </defs>
          <path d={CROWN_PATH} fill={`url(#${gradId})`} />
        </>
      ) : null}
      <circle
        cx="8"
        cy="8"
        r="5.25"
        stroke="rgb(255 255 255 / 28%)"
        strokeWidth="1.65"
        strokeDasharray={isDefault ? '2.2 2.2' : undefined}
      />
      {fill > 0 ? (
        <circle
          className="dvx-lv-arc"
          cx="8"
          cy="8"
          r="5.25"
          stroke={flaring ? `url(#${gradId})` : '#ffffff'}
          strokeWidth="1.65"
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray={`${fill} 100`}
          transform="rotate(-90 8 8)"
        />
      ) : null}
      {flaring ? <path d={EMBER_PATH} fill={`url(#${gradId})`} /> : null}
    </svg>
  );
}
