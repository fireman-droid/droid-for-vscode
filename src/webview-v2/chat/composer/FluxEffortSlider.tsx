import { useI18n } from '@droidvisx/chat-ui/i18n';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { SessionReasoningEffort } from '../../../shared/protocol/settings';

export type EffortStep = {
  readonly value: SessionReasoningEffort | null;
  readonly effortKey: SessionReasoningEffort | 'default';
  readonly chipLabel: string;
  readonly ariaLabel: string;
  readonly isDefault?: boolean;
};

type HeatLevel = 0 | 1 | 2 | 3 | 4 | 5;
type RgbTuple = readonly [number, number, number];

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

// 1:1 WebGL GLSL port of Tern lib/effects/src/gpu/flux.wgsl
const FRAGMENT_SHADER_SOURCE = `
precision mediump float;
const float FLUX_LOOP = 60.0;
const float FLUX_CELLS = 16.0;
const float FLUX_TAU = 6.2831853;

uniform vec2 uSize;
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
  vec2 uv = clamp(local / size, vec2(0.0), vec2(1.0));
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
    float front = smoothstep(size.x - 22.0, size.x, local.x);
    if (front > 0.0) {
      float pulse = 0.7 + 0.3 * flux_pulse(uTime, 30.0 + 60.0 * floor(heat * 3.0));
      rgb = mix(rgb, vec3(1.0), front * (0.12 + 0.3 * heat) * pulse);
    }
  }
  float dither = (flux_hash(gl_FragCoord.xy + fract(uTime)) - 0.5) / 255.0;
  gl_FragColor = vec4(clamp(rgb + dither, 0.0, 1.0), 1.0);
}
`;

function hexToRgbTuple(hex: string): RgbTuple {
  const clean = hex.replace('#', '');
  const num = Number.parseInt(clean, 16);
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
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
  const shownIndex = dragIndex !== null ? Math.min(dragIndex, Math.max(0, steps.length - 1)) : activeIndex;
  const shownStep = steps[shownIndex];
  const last = Math.max(0, steps.length - 1);

  const tooltip = useMemo(() => {
    if (!shownStep) return t('Reasoning');
    const summary = steps.map((step) => step.ariaLabel).join(' · ');
    return `${t('Reasoning')}: ${shownStep.ariaLabel} (${summary})`;
  }, [shownStep, steps, t]);

  if (!shownStep) return null;

  const fraction = last === 0 ? 1 : shownIndex / last;
  const pct = fraction * 100;
  const heat: HeatLevel = HEAT_BY_EFFORT[shownStep.effortKey];
  const palette = dark ? DARK_COLORS[heat] : LIGHT_COLORS[heat];

  const stepAtClientX = (clientX: number): number => {
    const el = trackRef.current;
    if (!el || last === 0) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = rect.width > 0 ? Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) : 0;
    return Math.round(ratio * last);
  };

  const commitIndex = (nextIndex: number) => {
    const nextStep = steps[Math.max(0, Math.min(last, nextIndex))];
    if (nextStep && nextIndex !== activeIndex) {
      onSelect(nextStep.value);
    }
  };

  return (
    <div
      className="dvx-level-row"
      data-heat={heat}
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
          setDragIndex(stepAtClientX(event.clientX));
        }}
        onPointerMove={(event) => {
          if (dragIndex === null || disabled) return;
          setDragIndex(stepAtClientX(event.clientX));
        }}
        onPointerUp={(event) => {
          if (dragIndex === null) return;
          const finalIndex = stepAtClientX(event.clientX);
          setDragIndex(null);
          if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
          if (!disabled) commitIndex(finalIndex);
        }}
        onPointerCancel={() => setDragIndex(null)}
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
        <i className="dvx-lv-glow" aria-hidden="true" style={{ width: `${pct}%` }} />
        <div
          className="dvx-lv-fill"
          aria-hidden="true"
          style={{
            width: `${pct}%`,
            backgroundImage: `linear-gradient(90deg, ${palette[0]}, ${palette[1]})`,
          }}
        >
          <FluxCanvas heat={heat / 5} startHex={palette[0]} endHex={palette[1]} />
        </div>
        <div className="dvx-lv-ticks" aria-hidden="true">
          {steps.slice(1).map((step, idx) => {
            const stepIdx = idx + 1;
            const stepPct = last === 0 ? 100 : (stepIdx / last) * 100;
            return (
              <i
                key={step.effortKey}
                className="dvx-lv-tick"
                data-lit={stepIdx <= shownIndex || undefined}
                data-mid={Math.abs(stepPct - 50) < 12 || undefined}
                style={{ left: `calc(${stepPct}% - 13px)` }}
              />
            );
          })}
        </div>
        <span className="dvx-lv-chip" aria-hidden="true">
          <EffortRingGlyph effort={shownStep.effortKey} />
          <span className="dvx-lv-name">{shownStep.chipLabel}</span>
          {detailLabel ? <span className="dvx-lv-note">· {detailLabel}</span> : null}
        </span>
      </div>
    </div>
  );
}

function FluxCanvas({
  heat,
  startHex,
  endHex,
}: {
  readonly heat: number;
  readonly startHex: string;
  readonly endHex: string;
}): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef({ heat, start: hexToRgbTuple(startHex), end: hexToRgbTuple(endHex) });
  stateRef.current = { heat, start: hexToRgbTuple(startHex), end: hexToRgbTuple(endHex) };

  const glStateRef = useRef<{ renderFrame: (time: number) => void } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let gl: WebGLRenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
    } catch {
      gl = null;
    }

    const syncSize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const nextW = Math.max(1, Math.round(rect.width * dpr));
      const nextH = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW;
        canvas.height = nextH;
      }
      return { width: Math.max(1, rect.width), height: Math.max(1, rect.height), pixelW: nextW, pixelH: nextH };
    };

    if (!gl) {
      let ctx2d: CanvasRenderingContext2D | null = null;
      try {
        ctx2d = canvas.getContext('2d');
      } catch {
        ctx2d = null;
      }
      if (!ctx2d) return;
      const draw2d = () => {
        const { pixelW, pixelH } = syncSize();
        const grad = ctx2d.createLinearGradient(0, 0, pixelW, 0);
        grad.addColorStop(0, startHex);
        grad.addColorStop(1, endHex);
        ctx2d.fillStyle = grad;
        ctx2d.fillRect(0, 0, pixelW, pixelH);
      };
      draw2d();
      const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(draw2d) : null;
      observer?.observe(canvas);
      return () => observer?.disconnect();
    }

    const compileShader = (type: number, source: string): WebGLShader | null => {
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

    const vs = compileShader(gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
    const fs = compileShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE);
    if (!vs || !fs) return;
    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return;
    }

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(program, 'aPos');
    const uSize = gl.getUniformLocation(program, 'uSize');
    const uHeat = gl.getUniformLocation(program, 'uHeat');
    const uTime = gl.getUniformLocation(program, 'uTime');
    const uStart = gl.getUniformLocation(program, 'uStart');
    const uEnd = gl.getUniformLocation(program, 'uEnd');

    const renderFrame = (timeSec: number) => {
      const { width, height, pixelW, pixelH } = syncSize();
      const current = stateRef.current;
      gl.viewport(0, 0, pixelW, pixelH);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(uSize, width, height);
      gl.uniform1f(uHeat, current.heat);
      gl.uniform1f(uTime, timeSec);
      gl.uniform3f(uStart, current.start[0], current.start[1], current.start[2]);
      gl.uniform3f(uEnd, current.end[0], current.end[1], current.end[2]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    glStateRef.current = { renderFrame };
    let rafId = 0;
    const origin = performance.now();
    const tick = (now: number) => {
      const t = ((now - origin) / 1000) % 60;
      renderFrame(t);
      if (stateRef.current.heat > 0 && !prefersReducedMotion()) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = 0;
      }
    };
    tick(origin);

    const observer = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => {
        if (rafId === 0) renderFrame(((performance.now() - origin) / 1000) % 60);
      })
      : null;
    observer?.observe(canvas);

    return () => {
      glStateRef.current = null;
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, []);

  useEffect(() => {
    glStateRef.current?.renderFrame((performance.now() / 1000) % 60);
  }, [heat, startHex, endHex]);

  return <canvas ref={canvasRef} className="dvx-lv-canvas" aria-hidden="true" />;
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
