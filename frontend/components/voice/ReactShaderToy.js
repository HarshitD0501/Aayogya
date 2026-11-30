"use client";

import { useEffect, useRef } from "react";

const BASIC_VS = `attribute vec3 aVertexPosition;
void main(void) {
  gl_Position = vec4(aVertexPosition, 1.0);
}`;

const FS_MAIN_SHADER = `\nvoid main(void){
  vec4 color = vec4(0.0,0.0,0.0,1.0);
  mainImage(color, gl_FragCoord.xy);
  gl_FragColor = color;
}`;

function uniformTypeToGLSLType(t) {
  switch (t) {
    case "1f":
    case "1fv":
      return "float";
    case "2f":
    case "2fv":
      return "vec2";
    case "3f":
    case "3fv":
      return "vec3";
    case "4f":
    case "4fv":
      return "vec4";
    case "1i":
    case "1iv":
      return "int";
    default:
      return "float";
  }
}

function setUniformValue(gl, loc, type, value) {
  if (loc == null) return;
  if (typeof value === "number") {
    if (type === "1i") gl.uniform1i(loc, value);
    else gl.uniform1f(loc, value);
    return;
  }
  switch (type) {
    case "2f":
      gl.uniform2f(loc, value[0], value[1]);
      return;
    case "3f":
      gl.uniform3f(loc, value[0], value[1], value[2]);
      return;
    case "4f":
      gl.uniform4f(loc, value[0], value[1], value[2], value[3]);
      return;
    case "1fv":
      gl.uniform1fv(loc, value);
      return;
    case "2fv":
      gl.uniform2fv(loc, value);
      return;
    case "3fv":
      gl.uniform3fv(loc, value);
      return;
    case "4fv":
      gl.uniform4fv(loc, value);
      return;
    default:
      break;
  }
}

/**
 * Lightweight React 18 WebGL ShaderToy canvas ported from LiveKit Agents UI / Aanya.
 * Handles HiDPI clamping, ResizeObserver, IntersectionObserver pausing, and graceful
 * fallback when WebGL is unavailable.
 */
export default function ReactShaderToy({
  fs,
  vs = BASIC_VS,
  uniforms: propUniforms,
  clearColor = [0, 0, 0, 0],
  precision = "highp",
  devicePixelRatio = 1,
  animateWhenNotVisible = false,
  onError,
  onWebGLUnavailable,
  style,
  className,
  ...canvasProps
}) {
  const canvasRef = useRef(null);
  const glRef = useRef(null);
  const bufferRef = useRef(null);
  const programRef = useRef(null);
  const posAttrRef = useRef(undefined);
  const animIdRef = useRef(undefined);
  const initIdRef = useRef(undefined);
  const visibleRef = useRef(true);
  const animateHiddenRef = useRef(animateWhenNotVisible);
  const timerRef = useRef(0);
  const lastTimeRef = useRef(0);
  const resizeObserverRef = useRef(null);
  const propsUniformsRef = useRef(propUniforms);
  const builtInUniformsRef = useRef({
    iTime: { type: "float", needed: false },
    iTimeDelta: { type: "float", needed: false },
    iResolution: { type: "vec2", needed: false },
  });

  useEffect(() => {
    propsUniformsRef.current = propUniforms;
  }, [propUniforms]);

  useEffect(() => {
    animateHiddenRef.current = animateWhenNotVisible;
    if (animateWhenNotVisible) visibleRef.current = true;
  }, [animateWhenNotVisible]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    if (!animateWhenNotVisible && typeof IntersectionObserver !== "undefined") {
      const obs = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            visibleRef.current = entry.isIntersecting;
          }
        },
        { threshold: 0 }
      );
      obs.observe(canvas);
      return () => obs.disconnect();
    }
    return undefined;
  }, [animateWhenNotVisible]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const dpr = Math.min(Math.max(devicePixelRatio || 1, 1), 2);
    let contextLost = false;

    const handleContextLost = (e) => {
      e.preventDefault();
      contextLost = true;
      onWebGLUnavailable?.("WebGL context lost");
    };
    canvas.addEventListener("webglcontextlost", handleContextLost);

    const onResize = () => {
      const gl = glRef.current;
      if (!gl || !canvasRef.current) return;
      const rect = canvasRef.current.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width * dpr));
      const h = Math.max(1, Math.floor(rect.height * dpr));
      if (gl.canvas.width !== w || gl.canvas.height !== h) {
        gl.canvas.width = w;
        gl.canvas.height = h;
      }
      if (builtInUniformsRef.current.iResolution.needed && programRef.current) {
        const loc = gl.getUniformLocation(programRef.current, "iResolution");
        if (loc) gl.uniform2fv(loc, [gl.canvas.width, gl.canvas.height]);
      }
    };

    const drawScene = (timestamp) => {
      const gl = glRef.current;
      const prog = programRef.current;
      if (!gl || !prog || contextLost) return;

      if (animateHiddenRef.current || visibleRef.current) {
        const delta = lastTimeRef.current ? (timestamp - lastTimeRef.current) / 1000 : 0;
        lastTimeRef.current = timestamp;

        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.bindBuffer(gl.ARRAY_BUFFER, bufferRef.current);
        gl.vertexAttribPointer(posAttrRef.current ?? 0, 3, gl.FLOAT, false, 0, 0);

        const custom = propsUniformsRef.current;
        if (custom) {
          for (const name of Object.keys(custom)) {
            const u = custom[name];
            if (!u) continue;
            const loc = gl.getUniformLocation(prog, name);
            if (loc) setUniformValue(gl, loc, u.type, u.value);
          }
        }
        if (builtInUniformsRef.current.iTime.needed) {
          const loc = gl.getUniformLocation(prog, "iTime");
          if (loc) gl.uniform1f(loc, (timerRef.current += delta));
        }
        if (builtInUniformsRef.current.iTimeDelta.needed) {
          const loc = gl.getUniformLocation(prog, "iTimeDelta");
          if (loc) gl.uniform1f(loc, delta);
        }

        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }

      animIdRef.current = requestAnimationFrame(drawScene);
    };

    const init = () => {
      const attrs = { alpha: true, antialias: true, premultipliedAlpha: true };
      const gl = canvas.getContext("webgl", attrs) || canvas.getContext("experimental-webgl", attrs);
      if (!gl) {
        onWebGLUnavailable?.("WebGL not supported");
        return;
      }
      glRef.current = gl;

      const precisionHeader = `precision ${precision} float;\n#define DPR ${dpr.toFixed(1)}\n`;
      let fragSrc = precisionHeader + fs.replace(/texture\(/g, "texture2D(");

      for (const name of Object.keys(builtInUniformsRef.current)) {
        if (fs.includes(name)) {
          const u = builtInUniformsRef.current[name];
          u.needed = true;
          fragSrc = precisionHeader + `uniform ${u.type} ${name};\n` + fragSrc.slice(precisionHeader.length);
        }
      }

      const custom = propsUniformsRef.current;
      if (custom) {
        for (const name of Object.keys(custom)) {
          const u = custom[name];
          if (!u || !fs.includes(name)) continue;
          const glslType = uniformTypeToGLSLType(u.type);
          fragSrc = precisionHeader + `uniform ${glslType} ${name};\n` + fragSrc.slice(precisionHeader.length);
        }
      }

      if (fs.includes("mainImage")) {
        fragSrc += FS_MAIN_SHADER;
      }

      const compile = (type, src) => {
        const shader = gl.createShader(type);
        if (!shader) return null;
        gl.shaderSource(shader, src);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          const info = gl.getShaderInfoLog(shader);
          gl.deleteShader(shader);
          onError?.(`Shader compile error: ${info}`);
          return null;
        }
        return shader;
      };

      const vShader = compile(gl.VERTEX_SHADER, vs);
      const fShader = compile(gl.FRAGMENT_SHADER, fragSrc);
      const prog = gl.createProgram();
      if (!prog || !vShader || !fShader) {
        onWebGLUnavailable?.("Shader initialization failed");
        return;
      }
      gl.attachShader(prog, vShader);
      gl.attachShader(prog, fShader);
      gl.linkProgram(prog);
      gl.deleteShader(vShader);
      gl.deleteShader(fShader);

      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        const info = gl.getProgramInfoLog(prog);
        gl.deleteProgram(prog);
        onError?.(`Shader link error: ${info}`);
        onWebGLUnavailable?.("Shader link failed");
        return;
      }

      programRef.current = prog;
      gl.useProgram(prog);
      posAttrRef.current = gl.getAttribLocation(prog, "aVertexPosition");
      gl.enableVertexAttribArray(posAttrRef.current);

      const buf = gl.createBuffer();
      bufferRef.current = buf;
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0]),
        gl.STATIC_DRAW
      );

      gl.clearColor(clearColor[0], clearColor[1], clearColor[2], clearColor[3]);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      onResize();
      if (typeof ResizeObserver !== "undefined") {
        resizeObserverRef.current = new ResizeObserver(onResize);
        resizeObserverRef.current.observe(canvas);
      }
      window.addEventListener("resize", onResize, { passive: true });
      animIdRef.current = requestAnimationFrame(drawScene);
    };

    initIdRef.current = requestAnimationFrame(init);

    return () => {
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      window.removeEventListener("resize", onResize);
      resizeObserverRef.current?.disconnect();
      cancelAnimationFrame(initIdRef.current ?? 0);
      cancelAnimationFrame(animIdRef.current ?? 0);

      const gl = glRef.current;
      if (gl) {
        gl.useProgram(null);
        if (programRef.current) gl.deleteProgram(programRef.current);
        if (bufferRef.current) gl.deleteBuffer(bufferRef.current);
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      }
      glRef.current = null;
      programRef.current = null;
      bufferRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      style={{ height: "100%", width: "100%", display: "block", ...style }}
      {...canvasProps}
    />
  );
}
