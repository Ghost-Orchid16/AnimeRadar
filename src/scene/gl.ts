/* The few things every WebGL drawing here needs. */

/** An empty picture, smooth when it is drawn larger or smaller than it is. */
export function texture(gl: WebGL2RenderingContext, wrapX: number = gl.CLAMP_TO_EDGE, wrapY: number = gl.CLAMP_TO_EDGE) {
  const t = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, t)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapX)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapY)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  return t
}

/** A shader program that remembers where its uniforms live. */
export class Program {
  private gl: WebGL2RenderingContext
  private program: WebGLProgram
  private places = new Map<string, WebGLUniformLocation | null>()
  private checked = false

  constructor(gl: WebGL2RenderingContext, vert: string, frag: string) {
    this.gl = gl
    this.program = gl.createProgram()
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vert],
      [gl.FRAGMENT_SHADER, frag],
    ] as const) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(this.program, shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(this.program)
  }

  /** Waits until the graphics driver has built it, where a browser can tell, so that nothing else has to. */
  async built() {
    const ext = this.gl.getExtension('KHR_parallel_shader_compile')
    while (ext && !this.gl.getProgramParameter(this.program, ext.COMPLETION_STATUS_KHR) && !this.gl.isContextLost()) {
      await new Promise((r) => setTimeout(r, 40))
    }
    this.check()
  }

  /** Throws if it doesn't work here. */
  check() {
    if (this.checked) return
    this.checked = true
    const { gl, program } = this
    if (gl.getProgramParameter(program, gl.LINK_STATUS)) return
    const logs = gl.getAttachedShaders(program)?.map((s) => gl.getShaderInfoLog(s)).join('\n')
    throw new Error(`Shader: ${gl.getProgramInfoLog(program)}\n${logs}`)
  }

  private at(name: string) {
    if (!this.places.has(name)) this.places.set(name, this.gl.getUniformLocation(this.program, name))
    return this.places.get(name)!
  }

  use() {
    this.gl.useProgram(this.program)
  }

  int(name: string, v: number) {
    this.gl.uniform1i(this.at(name), v)
  }

  set(name: string, ...v: number[]) {
    const { gl } = this
    const at = this.at(name)
    if (v.length === 1) gl.uniform1f(at, v[0])
    else if (v.length === 2) gl.uniform2f(at, v[0], v[1])
    else if (v.length === 3) gl.uniform3f(at, v[0], v[1], v[2])
    else gl.uniform4f(at, v[0], v[1], v[2], v[3])
  }

  floats(name: string, v: number[]) {
    this.gl.uniform1fv(this.at(name), v)
  }

  vec3s(name: string, v: number[]) {
    this.gl.uniform3fv(this.at(name), v)
  }

  vec4s(name: string, v: number[]) {
    this.gl.uniform4fv(this.at(name), v)
  }

  dispose() {
    this.gl.deleteProgram(this.program)
  }
}
