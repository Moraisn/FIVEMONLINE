export const STUDIO_BLUR = { radius: 8, resolutionScale: 0.5, maxFps: 30 };

const vertexSource = `
attribute vec2 a_position;
varying vec2 v_uv;
void main() {
    v_uv = a_position * 0.5 + 0.5;
    gl_Position = vec4(a_position, 0.0, 1.0);
}`;

const fragmentSource = `
precision mediump float;
varying vec2 v_uv;
uniform sampler2D u_game;
uniform vec4 u_screenRect;
uniform vec2 u_sampleStep;
void main() {
    // Sample the menu's actual screen coordinates, not a compressed full frame.
    vec2 uv = u_screenRect.xy + v_uv * u_screenRect.zw;
    vec4 color = vec4(0.0);
    float total = 0.0;
    // Same eight-pixel footprint and Gaussian sigma, sampled on a 5x5 grid.
    // Fixed weights avoid 81 exponentials and reduce texture fetches to 25.
    for (int x = -2; x <= 2; x++) {
        float wx = x == 0 ? 1.0 : (x == -1 || x == 1 ? 0.60653066 : 0.13533528);
        for (int y = -2; y <= 2; y++) {
            float wy = y == 0 ? 1.0 : (y == -1 || y == 1 ? 0.60653066 : 0.13533528);
            vec2 tap = vec2(float(x), float(y));
            float weight = wx * wy;
            color += texture2D(u_game, clamp(uv + tap * u_sampleStep, 0.0, 1.0)) * weight;
            total += weight;
        }
    }
    color /= total;
    gl_FragColor = vec4(color.rgb * color.a, color.a);
}`;

/** FiveM only. The caller owns context-loss recovery and the CSS gradient mask. */
export function createStudioGameBlur(canvas: HTMLCanvasElement): () => void {
    const gl = canvas.getContext('webgl', {
        alpha: true, premultipliedAlpha: true, antialias: false,
        depth: false, stencil: false, preserveDrawingBuffer: false,
    });
    if (!gl) return () => {};

    const shaders: WebGLShader[] = [];
    let program: WebGLProgram | null = null;
    let texture: WebGLTexture | null = null;
    let buffer: WebGLBuffer | null = null;
    let observer: ResizeObserver | undefined;
    let animation = 0;
    let stopped = false;
    let dirtySize = true;
    let lastFrame = -Infinity;
    let onVisibility = () => {};
    const onResize = () => { dirtySize = true; };
    const dispose = () => {
        if (stopped) return;
        stopped = true;
        cancelAnimationFrame(animation);
        observer?.disconnect();
        window.removeEventListener('resize', onResize);
        document.removeEventListener('visibilitychange', onVisibility);
        if (!gl.isContextLost()) {
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.deleteBuffer(buffer);
            gl.deleteTexture(texture);
            gl.deleteProgram(program);
            shaders.forEach(shader => gl.deleteShader(shader));
        }
    };

    try {
        const compile = (kind: number, source: string) => {
            const shader = gl.createShader(kind);
            if (!shader) throw new Error('Shader allocation failed');
            shaders.push(shader);
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
                throw new Error(gl.getShaderInfoLog(shader) || 'Shader compilation failed');
            }
            return shader;
        };
        program = gl.createProgram();
        if (!program) throw new Error('Program allocation failed');
        gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSource));
        gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource));
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            throw new Error(gl.getProgramInfoLog(program) || 'Shader linking failed');
        }
        gl.useProgram(program);

        texture = gl.createTexture();
        buffer = gl.createBuffer();
        if (!texture || !buffer) throw new Error('Blur buffer allocation failed');
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        // Transparent if the external game texture cannot be supplied by FiveM.
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        // Cfx game-view bridge: this ordered sequence binds the live game texture.
        // FXDK / GTASnail: https://github.com/gtasnail/fivem-glsl (see license file).
        [gl.CLAMP_TO_EDGE, gl.MIRRORED_REPEAT, gl.REPEAT, gl.CLAMP_TO_EDGE].forEach(mode => {
            gl.texParameterf(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, mode);
        });
        gl.uniform1i(gl.getUniformLocation(program, 'u_game'), 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const position = gl.getAttribLocation(program, 'a_position');
        gl.enableVertexAttribArray(position);
        gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
        const screenRect = gl.getUniformLocation(program, 'u_screenRect');
        const sampleStep = gl.getUniformLocation(program, 'u_sampleStep');

        const resize = () => {
            const rect = canvas.getBoundingClientRect();
            const width = Math.max(1, window.innerWidth);
            const height = Math.max(1, window.innerHeight);
            const scale = Math.min(STUDIO_BLUR.resolutionScale, 720 / Math.max(1, rect.height));
            canvas.width = Math.max(1, Math.ceil(rect.width * scale));
            canvas.height = Math.max(1, Math.ceil(rect.height * scale));
            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.uniform4f(screenRect, rect.left / width, 1 - rect.bottom / height, rect.width / width, rect.height / height);
            gl.uniform2f(sampleStep, STUDIO_BLUR.radius / 2 / width, STUDIO_BLUR.radius / 2 / height);
            dirtySize = false;
        };
        const render = (time: number) => {
            if (stopped || document.hidden || gl.isContextLost()) return;
            animation = requestAnimationFrame(render);
            if (time - lastFrame < 1000 / STUDIO_BLUR.maxFps) return;
            lastFrame = time;
            if (dirtySize) resize();
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        };
        onVisibility = () => {
            cancelAnimationFrame(animation);
            if (!document.hidden && !stopped) {
                dirtySize = true;
                lastFrame = -Infinity;
                animation = requestAnimationFrame(render);
            }
        };
        observer = new ResizeObserver(onResize);
        observer.observe(canvas);
        window.addEventListener('resize', onResize);
        document.addEventListener('visibilitychange', onVisibility);
        onVisibility();
        return dispose;
    } catch (error) {
        dispose();
        throw error;
    }
}
