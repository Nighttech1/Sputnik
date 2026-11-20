import { useEffect, useRef } from 'react'
import './InteractiveNeuralVortex.css'

/**
 * Interactive Neural Vortex Background — 21st.dev style WebGL neuro swirl.
 * @see https://21st.dev/@minhxthanh/components/interactive-neural-vortex-background
 */
export function InteractiveNeuralVortex() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const gl = canvas.getContext('webgl', { alpha: false, antialias: true })
    if (!gl) return

    const vs = `
      attribute vec2 a_pos;
      void main(){ gl_Position = vec4(a_pos, 0.0, 1.0); }
    `
    const fs = `
      precision highp float;
      uniform vec2 u_res;
      uniform float u_time;
      uniform vec2 u_mouse;

      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }

      void main(){
        vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / min(u_res.x, u_res.y);
        vec2 m = (u_mouse - 0.5 * u_res) / min(u_res.x, u_res.y);
        float t = u_time * 0.15;

        float ang = atan(uv.y, uv.x);
        float rad = length(uv);
        float swirl = ang + t * 1.4 + rad * 3.2 + sin(rad * 8.0 - t * 2.0) * 0.35;
        vec2 flow = vec2(cos(swirl), sin(swirl)) * rad;

        float dMouse = length(uv - m * 0.55);
        float attract = exp(-dMouse * 3.5) * 0.45;
        flow += normalize(m - uv + 0.0001) * attract;

        float n = 0.0;
        for (int i = 0; i < 5; i++) {
          float fi = float(i);
          vec2 p = flow * (2.0 + fi * 0.55) + vec2(t * (0.2 + fi * 0.05), -t * 0.15);
          n += abs(sin(p.x * 6.0 + cos(p.y * 5.0 + t))) * (0.35 / (fi + 1.0));
        }

        float veins = smoothstep(0.55, 0.15, abs(sin(swirl * 3.0 + rad * 10.0 - t * 3.0)));
        float core = exp(-rad * rad * 2.8);
        vec3 col = vec3(0.01, 0.04, 0.08);
        col += vec3(0.0, 0.55, 0.75) * n * 0.55;
        col += vec3(0.0, 0.9, 0.55) * veins * 0.35 * (1.0 - rad);
        col += vec3(0.2, 0.95, 1.0) * core * 0.4;
        col += vec3(0.0, 0.7, 0.9) * attract * 0.5;
        col *= 0.85 + 0.15 * hash(gl_FragCoord.xy * 0.5 + t);

        gl_FragColor = vec4(col, 1.0);
      }
    `

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      return s
    }
    const prog = gl.createProgram()!
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, vs))
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fs))
    gl.linkProgram(prog)
    gl.useProgram(prog)

    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(prog, 'a_pos')
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)

    const uRes = gl.getUniformLocation(prog, 'u_res')
    const uTime = gl.getUniformLocation(prog, 'u_time')
    const uMouse = gl.getUniformLocation(prog, 'u_mouse')

    let mouse = { x: 0, y: 0 }
    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect()
      mouse = { x: e.clientX - r.left, y: r.height - (e.clientY - r.top) }
    }
    canvas.addEventListener('pointermove', onMove)

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      canvas.width = Math.max(1, Math.floor(w * dpr))
      canvas.height = Math.max(1, Math.floor(h * dpr))
      gl.viewport(0, 0, canvas.width, canvas.height)
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)

    let raf = 0
    const t0 = performance.now()
    const frame = (now: number) => {
      gl.uniform2f(uRes, canvas.width, canvas.height)
      gl.uniform1f(uTime, (now - t0) / 1000)
      const dpr = canvas.width / Math.max(1, canvas.clientWidth)
      gl.uniform2f(uMouse, mouse.x * dpr, mouse.y * dpr)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      canvas.removeEventListener('pointermove', onMove)
      gl.deleteProgram(prog)
    }
  }, [])

  return <canvas ref={canvasRef} className="neural-vortex" aria-hidden />
}

export default InteractiveNeuralVortex
