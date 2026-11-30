"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { animate, useMotionValue, useMotionValueEvent, useReducedMotion } from "motion/react";
import ReactShaderToy from "@/components/voice/ReactShaderToy";

/**
 * Unicorn Studio GLSL fractal Aura shader ported from Aanya / LiveKit Agents UI
 * and tuned to Aayogya's Royal Blue (#2457A7) + warm cream canvas palette.
 */
const AURA_SHADER_SOURCE = `
const float TAU = 6.283185;

vec2 randFibo(vec2 p) {
  p = fract(p * vec2(443.897, 441.423));
  p += dot(p, p.yx + 19.19);
  return fract((p.xx + p.yx) * p.xy);
}

vec3 Tonemap(vec3 x) {
  x *= 4.0;
  return x / (1.0 + x);
}

float luma(vec3 color) {
  return dot(color, vec3(0.299, 0.587, 0.114));
}

vec3 rgb2hsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  float e = 1.0e-10;
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
}

vec3 hsv2rgb(vec3 c) {
  vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}

float sdCircle(vec2 st, float r) {
  return length(st) - r;
}

float getSdf(vec2 st) {
  return sdCircle(st, uScale);
}

vec2 turb(vec2 pos, float t, float it) {
  mat2 rotation = mat2(0.6, -0.25, 0.25, 0.9);
  mat2 layerRotation = mat2(0.6, -0.8, 0.8, 0.6);

  float frequency = mix(2.0, 15.0, uFrequency);
  float amplitude = uAmplitude;
  float frequencyGrowth = 1.4;
  float animTime = t * 0.1 * uSpeed;

  const int LAYERS = 4;
  for (int i = 0; i < LAYERS; i++) {
    vec2 rotatedPos = pos * rotation;
    vec2 wave = sin(frequency * rotatedPos + float(i) * animTime + it);
    pos += (amplitude / frequency) * rotation[0] * wave;
    rotation *= layerRotation;
    amplitude *= mix(1.0, max(wave.x, wave.y), uVariance);
    frequency *= frequencyGrowth;
  }
  return pos;
}

const float ITERATIONS = 36.0;

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  vec2 uv = fragCoord / iResolution.xy;
  vec3 pp = vec3(0.0);
  vec3 bloom = vec3(0.0);
  float t = iTime * 0.5;
  vec2 pos = uv - 0.5;

  vec2 prevPos = turb(pos, t, 0.0 - 1.0 / ITERATIONS);
  float spacing = mix(1.0, TAU, uSpacing);

  for (float i = 1.0; i < ITERATIONS + 1.0; i++) {
    float iter = i / ITERATIONS;
    vec2 st = turb(pos, t, iter * spacing);
    float d = abs(getSdf(st));
    float pd = distance(st, prevPos);
    prevPos = st;
    float dynamicBlur = exp2(pd * 2.0 * 1.4426950408889634) - 1.0;
    float ds = smoothstep(0.0, uBlur * 0.05 + max(dynamicBlur * uSmoothing, 0.001), d);

    vec3 color = uColor;
    if (uColorShift > 0.01) {
      vec3 hsv = rgb2hsv(color);
      hsv.x = fract(hsv.x + (1.0 - iter) * uColorShift * 0.3);
      color = hsv2rgb(hsv);
    }

    float invd = 1.0 / max(ds + d * 0.001, 0.001);
    pp += (ds - 1.0) * color;
    bloom += clamp(invd, 0.0, 250.0) * color;
  }

  pp *= 1.0 / ITERATIONS;

  vec3 color;
  if (uMode < 0.5) {
    bloom = bloom / (bloom + 2e4);
    color = (-pp + bloom * 3.0 * uBloom) * 1.2;
    color += (randFibo(fragCoord).x - 0.5) / 255.0;
    color = Tonemap(color);
    float alpha = luma(color) * uMix;
    fragColor = vec4(color * uMix, alpha);
  } else {
    color = -pp;
    color += (randFibo(fragCoord).x - 0.5) / 255.0;
    float brightness = length(color);
    vec3 direction = brightness > 0.0 ? color / brightness : color;
    float factor = 2.0;
    float mappedBrightness = (brightness * factor) / (1.0 + brightness * factor);
    color = direction * mappedBrightness;

    float gray = dot(color, vec3(0.2, 0.5, 0.1));
    color = mix(vec3(gray), color, 3.0);
    color = clamp(color, 0.0, 1.0);

    float alpha = mappedBrightness * clamp(uMix, 1.0, 2.0);
    fragColor = vec4(color, alpha);
  }
}`;

const DEFAULT_COLOR = "#2457A7";
const DEFAULT_TRANSITION = { duration: 0.5, ease: "easeOut" };
const DEFAULT_PULSE_TRANSITION = {
  duration: 0.35,
  ease: "easeOut",
  repeat: Infinity,
  repeatType: "mirror",
};

function hexToRgb(hexColor) {
  const match = /^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/.exec(hexColor || "");
  if (match) {
    return [parseInt(match[1], 16) / 255, parseInt(match[2], 16) / 255, parseInt(match[3], 16) / 255];
  }
  return [36 / 255, 87 / 255, 167 / 255];
}

function useAnimatedValue(initialValue) {
  const [value, setValue] = useState(initialValue);
  const motionValue = useMotionValue(initialValue);
  const controlsRef = useRef(null);

  useMotionValueEvent(motionValue, "change", (v) => setValue(v));

  const animateFn = useCallback(
    (targetValue, transition) => {
      controlsRef.current?.stop?.();
      controlsRef.current = animate(motionValue, targetValue, transition);
    },
    [motionValue]
  );

  useEffect(() => () => controlsRef.current?.stop?.(), []);

  return { value, motionValue, animate: animateFn };
}

function useAnalyserVolume(analyserRef, active, reducedMotion) {
  const [volume, setVolume] = useState(0);
  const bufRef = useRef(null);

  useEffect(() => {
    if (!active || reducedMotion) {
      setVolume(0);
      return undefined;
    }

    let rafId = null;
    let lastSample = 0;

    const tick = (now) => {
      rafId = requestAnimationFrame(tick);
      if (now - lastSample < 32) return;
      lastSample = now;

      const analyser = analyserRef?.current;
      if (!analyser) {
        setVolume((prev) => (prev === 0 ? 0 : 0));
        return;
      }
      const len = analyser.frequencyBinCount;
      if (!bufRef.current || bufRef.current.length !== len) {
        bufRef.current = new Uint8Array(len);
      }
      analyser.getByteFrequencyData(bufRef.current);
      let sum = 0;
      const sampleCount = Math.min(len, 48);
      for (let i = 0; i < sampleCount; i += 1) {
        sum += bufRef.current[i];
      }
      const normalized = Math.min(1, sum / (sampleCount * 170));
      setVolume(normalized);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId ?? 0);
  }, [analyserRef, active, reducedMotion]);

  return volume;
}

export default function VoiceAuraShader({
  state = "idle",
  color = DEFAULT_COLOR,
  colorShift = 0.38,
  themeMode = "light",
  analyserRef,
  className = "",
}) {
  const shouldReduceMotion = useReducedMotion();
  const [webglFailed, setWebglFailed] = useState(false);
  const [speed, setSpeed] = useState(10);

  const {
    value: scale,
    animate: animateScale,
    motionValue: scaleMotionValue,
  } = useAnimatedValue(0.2);
  const { value: amplitude, animate: animateAmplitude } = useAnimatedValue(1.2);
  const { value: frequency, animate: animateFrequency } = useAnimatedValue(0.45);
  const { value: brightness, animate: animateBrightness } = useAnimatedValue(1.3);

  const volume = useAnalyserVolume(
    analyserRef,
    state === "speaking" || state === "listening",
    Boolean(shouldReduceMotion)
  );

  useEffect(() => {
    if (shouldReduceMotion) {
      setSpeed(0);
      animateScale(0.25, { duration: 0 });
      animateAmplitude(0.8, { duration: 0 });
      animateFrequency(0.5, { duration: 0 });
      animateBrightness(1.25, { duration: 0 });
      return;
    }

    switch (state) {
      case "idle":
      case "failed":
      case "disconnected":
        setSpeed(10);
        animateScale(0.2, DEFAULT_TRANSITION);
        animateAmplitude(1.2, DEFAULT_TRANSITION);
        animateFrequency(0.4, DEFAULT_TRANSITION);
        animateBrightness(1.05, DEFAULT_TRANSITION);
        break;
      case "listening":
        setSpeed(20);
        animateScale(0.28, { type: "spring", duration: 1.0, bounce: 0.35 });
        animateAmplitude(1.0, DEFAULT_TRANSITION);
        animateFrequency(0.7, DEFAULT_TRANSITION);
        animateBrightness([1.35, 1.85], DEFAULT_PULSE_TRANSITION);
        break;
      case "thinking":
      case "connecting":
      case "initializing":
        setSpeed(30);
        animateScale(0.28, DEFAULT_TRANSITION);
        animateAmplitude(0.55, DEFAULT_TRANSITION);
        animateFrequency(1.0, DEFAULT_TRANSITION);
        animateBrightness([0.65, 2.2], DEFAULT_PULSE_TRANSITION);
        break;
      case "speaking":
        setSpeed(70);
        animateScale(0.3, DEFAULT_TRANSITION);
        animateAmplitude(0.75, DEFAULT_TRANSITION);
        animateFrequency(1.25, DEFAULT_TRANSITION);
        animateBrightness(1.55, DEFAULT_TRANSITION);
        break;
      default:
        break;
    }
  }, [
    state,
    shouldReduceMotion,
    animateScale,
    animateAmplitude,
    animateFrequency,
    animateBrightness,
  ]);

  useEffect(() => {
    if (!shouldReduceMotion && state === "speaking" && volume > 0 && !scaleMotionValue.isAnimating()) {
      animateScale(0.2 + 0.22 * volume, { duration: 0 });
    }
  }, [state, volume, shouldReduceMotion, scaleMotionValue, animateScale]);

  const rgbColor = useMemo(() => hexToRgb(color), [color]);

  const uniforms = useMemo(
    () => ({
      uSpeed: { type: "1f", value: speed },
      uBlur: { type: "1f", value: 0.2 },
      uScale: { type: "1f", value: scale },
      uShape: { type: "1f", value: 1.0 },
      uFrequency: { type: "1f", value: frequency },
      uAmplitude: { type: "1f", value: amplitude },
      uBloom: { type: "1f", value: 0.0 },
      uMix: { type: "1f", value: brightness },
      uSpacing: { type: "1f", value: 0.5 },
      uColorShift: { type: "1f", value: colorShift },
      uVariance: { type: "1f", value: 0.1 },
      uSmoothing: { type: "1f", value: 1.0 },
      uMode: { type: "1f", value: themeMode === "light" ? 1.0 : 0.0 },
      uColor: { type: "3fv", value: rgbColor },
    }),
    [speed, scale, frequency, amplitude, brightness, colorShift, themeMode, rgbColor]
  );

  if (webglFailed) {
    return (
      <div
        data-lk-state={state}
        aria-hidden="true"
        className={`sahayak-aura-fallback is-${state} ${className}`.trim()}
      >
        <span className="sahayak-aura-fallback-core" />
      </div>
    );
  }

  return (
    <div
      data-lk-state={state}
      aria-hidden="true"
      className={`sahayak-aura-wrap ${className}`.trim()}
    >
      <ReactShaderToy
        fs={AURA_SHADER_SOURCE}
        uniforms={uniforms}
        devicePixelRatio={typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1}
        onWebGLUnavailable={() => setWebglFailed(true)}
        onError={() => setWebglFailed(true)}
      />
    </div>
  );
}
