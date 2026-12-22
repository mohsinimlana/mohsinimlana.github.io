/**
 * Zero-dependency WebGL 3D CAD Viewer for .GLB (glTF 2.0 binary) and .STL (binary & ASCII).
 * Features:
 *   - Studio 3-point + hemisphere metallic shading
 *   - Solid / Wireframe / X-Ray inspection modes
 *   - Orbit / Pan / Zoom with damping + ISO / Front / Top / Side view presets
 *   - Automatic bounding-box centering & framing for any CAD unit scale (mm or m)
 *   - Live triangle count & bounding dimension telemetry
 */

/* ---------------- Minimal 4x4 Matrix Math (Column-Major) ---------------- */
function mat4Identity() {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

function mat4Multiply(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] =
        a[0 * 4 + r] * b[c * 4 + 0] +
        a[1 * 4 + r] * b[c * 4 + 1] +
        a[2 * 4 + r] * b[c * 4 + 2] +
        a[3 * 4 + r] * b[c * 4 + 3];
    }
  }
  return o;
}

function mat4FromTRS(t, q, s) {
  const [x, y, z, w] = q || [0, 0, 0, 1];
  const [sx, sy, sz] = s || [1, 1, 1];
  const [tx, ty, tz] = t || [0, 0, 0];
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  return new Float32Array([
    (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
    (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
    (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
    tx, ty, tz, 1,
  ]);
}

function mat4Perspective(fovyRad, aspect, near, far) {
  const f = 1.0 / Math.tan(fovyRad / 2);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, (2 * far * near) * nf, 0,
  ]);
}

function mat4LookAt(eye, target, up) {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let zl = Math.hypot(zx, zy, zz) || 1;
  zx /= zl; zy /= zl; zz /= zl;

  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  let xl = Math.hypot(xx, xy, xz);
  if (xl < 1e-6) {
    xx = 1; xy = 0; xz = 0;
  } else {
    xx /= xl; xy /= xl; xz /= xl;
  }

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  return new Float32Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
    -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
    -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
    1,
  ]);
}

function transformPoint(m, x, y, z) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

function transformNormal(m, x, y, z) {
  const nx = m[0] * x + m[4] * y + m[8] * z;
  const ny = m[1] * x + m[5] * y + m[9] * z;
  const nz = m[2] * x + m[6] * y + m[10] * z;
  const l = Math.hypot(nx, ny, nz) || 1;
  return [nx / l, ny / l, nz / l];
}

function computeFlatNormals(pos) {
  const nrm = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 9) {
    const ax = pos[i], ay = pos[i + 1], az = pos[i + 2];
    const bx = pos[i + 3] - ax, by = pos[i + 4] - ay, bz = pos[i + 5] - az;
    const cx = pos[i + 6] - ax, cy = pos[i + 7] - ay, cz = pos[i + 8] - az;
    let nx = by * cz - bz * cy;
    let ny = bz * cx - bx * cz;
    let nz = bx * cy - by * cx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    nrm[i] = nrm[i + 3] = nrm[i + 6] = nx;
    nrm[i + 1] = nrm[i + 4] = nrm[i + 7] = ny;
    nrm[i + 2] = nrm[i + 5] = nrm[i + 8] = nz;
  }
  return nrm;
}

/* ---------------- STL Parser (Binary & ASCII) ---------------- */
function parseSTL(buffer) {
  const view = new DataView(buffer);
  const isBinary = buffer.byteLength >= 84 && (84 + view.getUint32(80, true) * 50 === buffer.byteLength);

  if (isBinary) {
    const triCount = view.getUint32(80, true);
    const positions = new Float32Array(triCount * 9);
    const normals = new Float32Array(triCount * 9);
    let off = 84;
    for (let i = 0; i < triCount; i++) {
      let nx = view.getFloat32(off, true);
      let ny = view.getFloat32(off + 4, true);
      let nz = view.getFloat32(off + 8, true);
      const base = i * 9;
      for (let v = 0; v < 3; v++) {
        const vo = off + 12 + v * 12;
        positions[base + v * 3] = view.getFloat32(vo, true);
        positions[base + v * 3 + 1] = view.getFloat32(vo + 4, true);
        positions[base + v * 3 + 2] = view.getFloat32(vo + 8, true);
      }
      if (Math.hypot(nx, ny, nz) < 1e-5) {
        const ax = positions[base], ay = positions[base + 1], az = positions[base + 2];
        const bx = positions[base + 3] - ax, by = positions[base + 4] - ay, bz = positions[base + 5] - az;
        const cx = positions[base + 6] - ax, cy = positions[base + 7] - ay, cz = positions[base + 8] - az;
        nx = by * cz - bz * cy;
        ny = bz * cx - bx * cz;
        nz = bx * cy - by * cx;
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l; ny /= l; nz /= l;
      }
      for (let v = 0; v < 3; v++) {
        normals[base + v * 3] = nx;
        normals[base + v * 3 + 1] = ny;
        normals[base + v * 3 + 2] = nz;
      }
      off += 50;
    }
    return {
      format: "STL",
      parts: [{ positions, normals, color: [0.77, 0.80, 0.84], metallic: 0.58, roughness: 0.34 }],
    };
  }

  // ASCII STL fallback
  const text = new TextDecoder().decode(buffer);
  const posList = [];
  const vRe = /vertex\s+([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)\s+([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)\s+([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)/g;
  let m;
  while ((m = vRe.exec(text)) !== null) {
    posList.push(parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]));
  }
  const positions = new Float32Array(posList);
  const normals = computeFlatNormals(positions);
  return {
    format: "STL",
    parts: [{ positions, normals, color: [0.77, 0.80, 0.84], metallic: 0.58, roughness: 0.34 }],
  };
}

/* ---------------- glTF 2.0 Binary (.GLB) Parser ---------------- */
function readAccessor(gltf, binBuffer, accessorIdx) {
  const acc = gltf.accessors[accessorIdx];
  const bv = gltf.bufferViews[acc.bufferView];
  const numComp = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type] || 1;
  const compSizes = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
  const compSize = compSizes[acc.componentType] || 4;
  const byteOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const stride = bv.byteStride || numComp * compSize;
  const view = new DataView(binBuffer, byteOffset);

  const out = acc.componentType === 5126
    ? new Float32Array(acc.count * numComp)
    : new Uint32Array(acc.count * numComp);

  for (let i = 0; i < acc.count; i++) {
    const base = i * stride;
    for (let c = 0; c < numComp; c++) {
      const o = base + c * compSize;
      let val = 0;
      switch (acc.componentType) {
        case 5126: val = view.getFloat32(o, true); break;
        case 5125: val = view.getUint32(o, true); break;
        case 5123: val = view.getUint16(o, true); break;
        case 5122: val = view.getInt16(o, true); break;
        case 5121: val = view.getUint8(o); break;
        case 5120: val = view.getInt8(o); break;
      }
      out[i * numComp + c] = val;
    }
  }
  return out;
}

function parseGLB(buffer) {
  const view = new DataView(buffer);
  const magic = view.getUint32(0, true);
  if (magic !== 0x46546c67) throw new Error("Invalid GLB file header");
  const version = view.getUint32(4, true);
  if (version !== 2) throw new Error("Unsupported glTF version: " + version);

  let offset = 12;
  let gltf = null;
  let binBuffer = null;
  while (offset + 8 <= buffer.byteLength) {
    const chunkLen = view.getUint32(offset, true);
    const chunkType = view.getUint32(offset + 4, true);
    offset += 8;
    if (chunkType === 0x4e4f534a) {
      const jsonStr = new TextDecoder().decode(new Uint8Array(buffer, offset, chunkLen));
      gltf = JSON.parse(jsonStr);
    } else if (chunkType === 0x004e4942) {
      binBuffer = buffer.slice(offset, offset + chunkLen);
    }
    offset += chunkLen;
  }
  if (!gltf || !binBuffer) throw new Error("Incomplete GLB chunks");

  const parts = [];
  const visitNode = (nodeIdx, parentMat) => {
    const node = gltf.nodes[nodeIdx];
    let localMat = mat4Identity();
    if (node.matrix) {
      localMat = new Float32Array(node.matrix);
    } else if (node.translation || node.rotation || node.scale) {
      localMat = mat4FromTRS(node.translation, node.rotation, node.scale);
    }
    const worldMat = mat4Multiply(parentMat, localMat);

    if (node.mesh !== undefined) {
      const mesh = gltf.meshes[node.mesh];
      for (const prim of mesh.primitives) {
        if (prim.mode !== undefined && prim.mode !== 4) continue;
        const rawPos = readAccessor(gltf, binBuffer, prim.attributes.POSITION);
        const rawNrm = prim.attributes.NORMAL !== undefined
          ? readAccessor(gltf, binBuffer, prim.attributes.NORMAL)
          : null;

        let positions, normals;
        if (prim.indices !== undefined) {
          const indices = readAccessor(gltf, binBuffer, prim.indices);
          positions = new Float32Array(indices.length * 3);
          normals = rawNrm ? new Float32Array(indices.length * 3) : null;
          for (let i = 0; i < indices.length; i++) {
            const vi = indices[i] * 3;
            const p = transformPoint(worldMat, rawPos[vi], rawPos[vi + 1], rawPos[vi + 2]);
            positions[i * 3] = p[0]; positions[i * 3 + 1] = p[1]; positions[i * 3 + 2] = p[2];
            if (normals) {
              const n = transformNormal(worldMat, rawNrm[vi], rawNrm[vi + 1], rawNrm[vi + 2]);
              normals[i * 3] = n[0]; normals[i * 3 + 1] = n[1]; normals[i * 3 + 2] = n[2];
            }
          }
        } else {
          const vcount = rawPos.length / 3;
          positions = new Float32Array(rawPos.length);
          normals = rawNrm ? new Float32Array(rawNrm.length) : null;
          for (let i = 0; i < vcount; i++) {
            const vi = i * 3;
            const p = transformPoint(worldMat, rawPos[vi], rawPos[vi + 1], rawPos[vi + 2]);
            positions[vi] = p[0]; positions[vi + 1] = p[1]; positions[vi + 2] = p[2];
            if (normals) {
              const n = transformNormal(worldMat, rawNrm[vi], rawNrm[vi + 1], rawNrm[vi + 2]);
              normals[vi] = n[0]; normals[vi + 1] = n[1]; normals[vi + 2] = n[2];
            }
          }
        }

        if (!normals) normals = computeFlatNormals(positions);

        let color = [0.78, 0.80, 0.84];
        let metallic = 0.5;
        let roughness = 0.4;
        if (prim.material !== undefined && gltf.materials && gltf.materials[prim.material]) {
          const pbr = gltf.materials[prim.material].pbrMetallicRoughness || {};
          if (pbr.baseColorFactor) color = pbr.baseColorFactor.slice(0, 3);
          if (pbr.metallicFactor !== undefined) metallic = pbr.metallicFactor;
          if (pbr.roughnessFactor !== undefined) roughness = pbr.roughnessFactor;
        }
        parts.push({ positions, normals, color, metallic, roughness });
      }
    }

    if (node.children) {
      for (const childIdx of node.children) visitNode(childIdx, worldMat);
    }
  };

  const sceneIdx = gltf.scene || 0;
  const scene = gltf.scenes && gltf.scenes[sceneIdx];
  if (scene && scene.nodes) {
    for (const rootIdx of scene.nodes) visitNode(rootIdx, mat4Identity());
  } else if (gltf.nodes && gltf.nodes.length) {
    visitNode(0, mat4Identity());
  }

  return { format: "GLB", parts };
}

/* ---------------- WebGL Shaders ---------------- */
const VS_SOLID = `
  attribute vec3 aPos;
  attribute vec3 aNorm;
  uniform mat4 uProj;
  uniform mat4 uView;
  varying vec3 vNorm;
  varying vec3 vWorldPos;
  void main() {
    vNorm = normalize(aNorm);
    vWorldPos = aPos;
    gl_Position = uProj * uView * vec4(aPos, 1.0);
  }
`;

const FS_SOLID = `
  precision mediump float;
  varying vec3 vNorm;
  varying vec3 vWorldPos;
  uniform vec3 uColor;
  uniform float uMetallic;
  uniform float uRoughness;
  uniform vec3 uCamPos;
  uniform int uMode; // 0 = solid, 1 = xray, 2 = dark fill for wire

  void main() {
    vec3 N = normalize(vNorm);
    if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(uCamPos - vWorldPos);

    if (uMode == 2) {
      gl_FragColor = vec4(0.08, 0.10, 0.13, 1.0);
      return;
    }

    if (uMode == 1) {
      float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.1);
      vec3 base = mix(vec3(0.16, 0.36, 0.52), vec3(0.89, 0.45, 0.28), fresnel);
      gl_FragColor = vec4(base, 0.22 + fresnel * 0.62);
      return;
    }

    // 3-point CAD studio lighting
    vec3 L1 = normalize(vec3(2.4, 3.8, 2.8));   // Warm key
    vec3 L2 = normalize(vec3(-2.6, 1.6, 1.8));  // Cool fill
    vec3 L3 = normalize(vec3(0.2, 2.2, -3.2));  // Crisp rim

    float diff1 = max(dot(N, L1), 0.0);
    float diff2 = max(dot(N, L2), 0.0);
    float diff3 = max(dot(N, L3), 0.0);

    // Hemisphere ambient (sky studio softbox + subtle warm floor bounce)
    float hemi = 0.5 + 0.5 * N.y;
    vec3 amb = mix(vec3(0.14, 0.15, 0.18), vec3(0.36, 0.38, 0.42), hemi);

    // Specular highlights (Blinn-Phong scaled by roughness & metallic)
    float shininess = mix(110.0, 12.0, clamp(uRoughness, 0.06, 0.95));
    vec3 H1 = normalize(L1 + V);
    vec3 H2 = normalize(L2 + V);
    vec3 H3 = normalize(L3 + V);
    float spec1 = pow(max(dot(N, H1), 0.0), shininess);
    float spec2 = pow(max(dot(N, H2), 0.0), shininess * 0.7);
    float spec3 = pow(max(dot(N, H3), 0.0), shininess * 0.8);

    vec3 specTint = mix(vec3(1.0), uColor, uMetallic * 0.72);
    float specAmt = mix(0.28, 0.92, uMetallic) * (1.0 - uRoughness * 0.58);

    vec3 diffuse = uColor * (amb + diff1 * vec3(0.86, 0.84, 0.81) + diff2 * vec3(0.32, 0.39, 0.48) + diff3 * vec3(0.22, 0.24, 0.28));
    vec3 specular = specTint * specAmt * (spec1 * 0.85 + spec2 * 0.30 + spec3 * 0.45);

    // Subtle elevation AO near ground plane y=0
    float ao = smoothstep(-0.08, 0.22, vWorldPos.y) * 0.18 + 0.82;
    vec3 col = (diffuse + specular) * ao;

    // Gentle Reinhard tone-mapping
    col = col / (col + vec3(0.32));
    col = pow(col, vec3(0.96));
    gl_FragColor = vec4(col, 1.0);
  }
`;

const VS_LINE = `
  attribute vec3 aPos;
  uniform mat4 uProj;
  uniform mat4 uView;
  void main() {
    gl_Position = uProj * uView * vec4(aPos, 1.0);
  }
`;

const FS_LINE = `
  precision mediump float;
  uniform vec4 uLineColor;
  void main() {
    gl_FragColor = uLineColor;
  }
`;

function compileProgram(gl, vsSrc, fsSrc) {
  const compile = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(sh));
    }
    return sh;
  };
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(p));
  }
  return p;
}

function buildWireframeVertices(pos) {
  const triCount = pos.length / 9;
  const out = new Float32Array(triCount * 18);
  for (let i = 0; i < triCount; i++) {
    const s = i * 9;
    const d = i * 18;
    // Edge AB
    out[d] = pos[s]; out[d + 1] = pos[s + 1]; out[d + 2] = pos[s + 2];
    out[d + 3] = pos[s + 3]; out[d + 4] = pos[s + 4]; out[d + 5] = pos[s + 5];
    // Edge BC
    out[d + 6] = pos[s + 3]; out[d + 7] = pos[s + 4]; out[d + 8] = pos[s + 5];
    out[d + 9] = pos[s + 6]; out[d + 10] = pos[s + 7]; out[d + 11] = pos[s + 8];
    // Edge CA
    out[d + 12] = pos[s + 6]; out[d + 13] = pos[s + 7]; out[d + 14] = pos[s + 8];
    out[d + 15] = pos[s]; out[d + 16] = pos[s + 1]; out[d + 17] = pos[s + 2];
  }
  return out;
}

function buildDatumGeometry() {
  const pts = [];
  // Two clean concentric turntable calibration rings on y=0
  for (const r of [0.85, 1.35]) {
    const segs = 64;
    for (let i = 0; i < segs; i++) {
      const a0 = (2 * Math.PI * i) / segs;
      const a1 = (2 * Math.PI * (i + 1)) / segs;
      pts.push(r * Math.cos(a0), 0, r * Math.sin(a0), r * Math.cos(a1), 0, r * Math.sin(a1));
    }
  }
  // Cardinal datum ticks
  for (let k = 0; k < 4; k++) {
    const a = (Math.PI * k) / 2;
    pts.push(0.85 * Math.cos(a), 0, 0.85 * Math.sin(a), 1.48 * Math.cos(a), 0, 1.48 * Math.sin(a));
  }
  return new Float32Array(pts);
}

/* ---------------- CADViewer Class ---------------- */
export class CADViewer {
  constructor(container) {
    this.el = container;
    this.modelUrl = container.dataset.modelUrl;
    this.autoRotate = container.dataset.autoRotate !== "false";
    this.mode = "solid"; // solid | wire | xray

    this.canvas = container.querySelector(".cad-canvas");
    this.statusEl = container.querySelector(".cad-status-overlay");
    this.statsEl = container.querySelector(".cad-stats");

    // Spherical camera state (current + target for smooth damping)
    this.cam = { yaw: 0.68, pitch: 0.42, dist: 2.6, tx: 0, ty: 0.38, tz: 0 };
    this.camGoal = { ...this.cam };
    this.initialCam = { ...this.cam };

    this.dragging = false;
    this.panning = false;
    this.lastX = 0;
    this.lastY = 0;
    this.glParts = [];
    this.destroyed = false;

    this._initGL();
    this._bindControls();
    this._loadModel();
  }

  _initGL() {
    const gl = this.canvas.getContext("webgl", { antialias: true, alpha: true, preserveDrawingBuffer: false });
    if (!gl) {
      if (this.statusEl) this.statusEl.textContent = "WebGL unavailable in this browser";
      return;
    }
    this.gl = gl;
    this.progSolid = compileProgram(gl, VS_SOLID, FS_SOLID);
    this.progLine = compileProgram(gl, VS_LINE, FS_LINE);

    // Datum turntable ring buffer
    const datumVerts = buildDatumGeometry();
    this.datumBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.datumBuf);
    gl.bufferData(gl.ARRAY_BUFFER, datumVerts, gl.STATIC_DRAW);
    this.datumCount = datumVerts.length / 3;

    // Axis triad buffers (+X terracotta, +Y teal, +Z slate)
    const mkAxis = (x, y, z) => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0.002, 0, x, y + 0.002, z]), gl.STATIC_DRAW);
      return b;
    };
    this.axes = [
      { buf: mkAxis(0.35, 0, 0), col: [0.85, 0.37, 0.20, 0.85] },
      { buf: mkAxis(0, 0.35, 0), col: [0.24, 0.72, 0.61, 0.85] },
      { buf: mkAxis(0, 0, 0.35), col: [0.29, 0.60, 0.81, 0.85] },
    ];

    this.resize();
    if (typeof ResizeObserver !== "undefined") {
      this._ro = new ResizeObserver(() => this.resize());
      this._ro.observe(this.el);
    }
    window.addEventListener("resize", () => this.resize());
    this._startLoop();
  }

  resize() {
    if (!this.gl || !this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(rect.width * dpr);
    const h = Math.round(rect.height * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  async _loadModel() {
    if (!this.gl || !this.modelUrl) return;
    try {
      const res = await fetch(this.modelUrl);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = await res.arrayBuffer();
      const lower = this.modelUrl.toLowerCase();
      const parsed = lower.endsWith(".stl") ? parseSTL(buf) : parseGLB(buf);
      this._uploadParts(parsed);
      if (this.statusEl) this.statusEl.classList.add("is-hidden");
    } catch (err) {
      if (this.statusEl) this.statusEl.textContent = `CAD load error: ${err.message}`;
    }
  }

  _uploadParts(parsed) {
    const gl = this.gl;
    // Compute raw bounds
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    let totalTris = 0;

    for (const p of parsed.parts) {
      totalTris += p.positions.length / 9;
      for (let i = 0; i < p.positions.length; i += 3) {
        const x = p.positions[i], y = p.positions[i + 1], z = p.positions[i + 2];
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      }
    }

    const rawW = maxX - minX;
    const rawH = maxY - minY;
    const rawD = maxZ - minZ;
    const maxDim = Math.max(rawW, rawH, rawD, 1e-4);
    const scale = 1.65 / maxDim;
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;

    // Normalize geometry: center X/Z at 0, place bottom on y=0, scale to ~1.65 studio units
    this.glParts = parsed.parts.map((p) => {
      const normPos = new Float32Array(p.positions.length);
      for (let i = 0; i < p.positions.length; i += 3) {
        normPos[i] = (p.positions[i] - cx) * scale;
        normPos[i + 1] = (p.positions[i + 1] - minY) * scale;
        normPos[i + 2] = (p.positions[i + 2] - cz) * scale;
      }

      const posBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, normPos, gl.STATIC_DRAW);

      const nrmBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, nrmBuf);
      gl.bufferData(gl.ARRAY_BUFFER, p.normals, gl.STATIC_DRAW);

      const wireVerts = buildWireframeVertices(normPos);
      const wireBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, wireBuf);
      gl.bufferData(gl.ARRAY_BUFFER, wireVerts, gl.STATIC_DRAW);

      return {
        posBuf,
        nrmBuf,
        wireBuf,
        vertCount: normPos.length / 3,
        wireCount: wireVerts.length / 3,
        color: p.color,
        metallic: p.metallic,
        roughness: p.roughness,
      };
    });

    const normW = rawW * scale;
    const normH = rawH * scale;
    const normD = rawD * scale;
    const radius = 0.5 * Math.hypot(normW, normH, normD);
    const fovRad = (38 * Math.PI) / 180;
    const fitDist = (radius / Math.sin(fovRad * 0.5)) * 1.38;
    const dist = Math.max(2.9, Math.min(4.6, fitDist));
    this.initialCam = { yaw: 0.72, pitch: 0.36, dist, tx: 0, ty: normH * 0.46, tz: 0 };
    this.cam = { ...this.initialCam };
    this.camGoal = { ...this.initialCam };

    if (this.statsEl) {
      // Display physical dims cleanly in mm if < 10 units (meters) else native mm
      const unitScale = maxDim < 10 ? 1000 : 1;
      const fmt = (v) => Math.round(v * unitScale);
      this.statsEl.textContent = `${totalTris.toLocaleString()} tris · ${fmt(rawW)}×${fmt(rawH)}×${fmt(rawD)} mm`;
    }
  }

  _bindControls() {
    const cv = this.canvas;
    if (!cv) return;

    cv.addEventListener("contextmenu", (e) => e.preventDefault());

    cv.addEventListener("pointerdown", (e) => {
      cv.setPointerCapture(e.pointerId);
      this.dragging = true;
      this.panning = e.button === 2 || e.shiftKey;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.setAutoRotate(false);
    });

    cv.addEventListener("pointermove", (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;

      if (this.panning) {
        const panScale = this.camGoal.dist * 0.0018;
        const cosY = Math.cos(this.camGoal.yaw);
        const sinY = Math.sin(this.camGoal.yaw);
        this.camGoal.tx -= dx * cosY * panScale;
        this.camGoal.tz += dx * sinY * panScale;
        this.camGoal.ty += dy * panScale;
      } else {
        this.camGoal.yaw -= dx * 0.008;
        this.camGoal.pitch = Math.max(-1.35, Math.min(1.48, this.camGoal.pitch + dy * 0.008));
      }
    });

    const endDrag = () => { this.dragging = false; this.panning = false; };
    cv.addEventListener("pointerup", endDrag);
    cv.addEventListener("pointercancel", endDrag);

    cv.addEventListener("wheel", (e) => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.09 : 0.91;
      this.camGoal.dist = Math.max(0.95, Math.min(6.5, this.camGoal.dist * factor));
    }, { passive: false });

    // Toolbar buttons
    this.el.querySelectorAll("[data-cad-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.mode = btn.dataset.cadMode;
        this.el.querySelectorAll("[data-cad-mode]").forEach((b) => b.classList.toggle("is-active", b === btn));
      });
    });

    this.el.querySelectorAll("[data-cad-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const v = btn.dataset.cadView;
        this.setAutoRotate(false);
        this.camGoal.tx = this.initialCam.tx;
        this.camGoal.ty = this.initialCam.ty;
        this.camGoal.tz = this.initialCam.tz;
        this.camGoal.dist = this.initialCam.dist;
        if (v === "iso") { this.camGoal.yaw = 0.72; this.camGoal.pitch = 0.38; }
        else if (v === "front") { this.camGoal.yaw = 0.0; this.camGoal.pitch = 0.06; }
        else if (v === "side") { this.camGoal.yaw = Math.PI * 0.5; this.camGoal.pitch = 0.06; }
        else if (v === "top") { this.camGoal.yaw = 0.0; this.camGoal.pitch = 1.46; }
      });
    });

    const spinBtn = this.el.querySelector("[data-cad-spin]");
    if (spinBtn) {
      spinBtn.classList.toggle("is-active", this.autoRotate);
      spinBtn.addEventListener("click", () => this.setAutoRotate(!this.autoRotate));
    }

    const resetBtn = this.el.querySelector("[data-cad-reset]");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        this.camGoal = { ...this.initialCam };
        this.setAutoRotate(true);
      });
    }
  }

  setAutoRotate(enabled) {
    this.autoRotate = enabled;
    const spinBtn = this.el.querySelector("[data-cad-spin]");
    if (spinBtn) spinBtn.classList.toggle("is-active", enabled);
  }

  _startLoop() {
    let prev = performance.now();
    const tick = (now) => {
      if (this.destroyed) return;
      const dt = Math.min((now - prev) / 1000, 0.05);
      prev = now;

      if (this.autoRotate && !this.dragging) {
        this.camGoal.yaw += dt * 0.36;
      }

      // Smooth exponential camera damping
      const alpha = 1 - Math.exp(-dt * 11);
      for (const k of ["yaw", "pitch", "dist", "tx", "ty", "tz"]) {
        this.cam[k] += (this.camGoal[k] - this.cam[k]) * alpha;
      }

      this._render();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  _render() {
    const gl = this.gl;
    if (!gl || this.canvas.width === 0 || this.canvas.height === 0) return;

    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);

    const aspect = this.canvas.width / this.canvas.height;
    const proj = mat4Perspective((38 * Math.PI) / 180, aspect, 0.05, 50.0);

    const cp = Math.cos(this.cam.pitch);
    const eye = [
      this.cam.tx + this.cam.dist * cp * Math.sin(this.cam.yaw),
      this.cam.ty + this.cam.dist * Math.sin(this.cam.pitch),
      this.cam.tz + this.cam.dist * cp * Math.cos(this.cam.yaw),
    ];
    const view = mat4LookAt(eye, [this.cam.tx, this.cam.ty, this.cam.tz], [0, 1, 0]);

    // 1. Draw Datum Turntable Rings & Origin Triad
    gl.useProgram(this.progLine);
    const uLineProj = gl.getUniformLocation(this.progLine, "uProj");
    const uLineView = gl.getUniformLocation(this.progLine, "uView");
    const uLineCol = gl.getUniformLocation(this.progLine, "uLineColor");
    const aLinePos = gl.getAttribLocation(this.progLine, "aPos");
    gl.uniformMatrix4fv(uLineProj, false, proj);
    gl.uniformMatrix4fv(uLineView, false, view);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    gl.enableVertexAttribArray(aLinePos);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.datumBuf);
    gl.vertexAttribPointer(aLinePos, 3, gl.FLOAT, false, 0, 0);
    gl.uniform4f(uLineCol, 0.56, 0.62, 0.70, 0.24);
    gl.drawArrays(gl.LINES, 0, this.datumCount);

    for (const ax of this.axes) {
      gl.bindBuffer(gl.ARRAY_BUFFER, ax.buf);
      gl.vertexAttribPointer(aLinePos, 3, gl.FLOAT, false, 0, 0);
      gl.uniform4f(uLineCol, ax.col[0], ax.col[1], ax.col[2], ax.col[3]);
      gl.drawArrays(gl.LINES, 0, 2);
    }

    if (!this.glParts.length) return;

    // 2. Draw CAD Mesh Parts
    const solidProg = this.progSolid;
    gl.useProgram(solidProg);
    const aPos = gl.getAttribLocation(solidProg, "aPos");
    const aNorm = gl.getAttribLocation(solidProg, "aNorm");
    gl.uniformMatrix4fv(gl.getUniformLocation(solidProg, "uProj"), false, proj);
    gl.uniformMatrix4fv(gl.getUniformLocation(solidProg, "uView"), false, view);
    gl.uniform3f(gl.getUniformLocation(solidProg, "uCamPos"), eye[0], eye[1], eye[2]);
    const uColor = gl.getUniformLocation(solidProg, "uColor");
    const uMetal = gl.getUniformLocation(solidProg, "uMetallic");
    const uRough = gl.getUniformLocation(solidProg, "uRoughness");
    const uMode = gl.getUniformLocation(solidProg, "uMode");

    gl.enableVertexAttribArray(aPos);
    gl.enableVertexAttribArray(aNorm);

    if (this.mode === "solid") {
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      gl.uniform1i(uMode, 0);
      for (const part of this.glParts) {
        gl.uniform3f(uColor, part.color[0], part.color[1], part.color[2]);
        gl.uniform1f(uMetal, part.metallic);
        gl.uniform1f(uRough, part.roughness);
        gl.bindBuffer(gl.ARRAY_BUFFER, part.posBuf);
        gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, part.nrmBuf);
        gl.vertexAttribPointer(aNorm, 3, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.TRIANGLES, 0, part.vertCount);
      }
    } else if (this.mode === "xray") {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.uniform1i(uMode, 1);
      for (const part of this.glParts) {
        gl.bindBuffer(gl.ARRAY_BUFFER, part.posBuf);
        gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, part.nrmBuf);
        gl.vertexAttribPointer(aNorm, 3, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.TRIANGLES, 0, part.vertCount);
      }
      gl.depthMask(true);
    } else if (this.mode === "wire") {
      // Occlusion pass with polygon offset so wireframe reads like clean CAD hidden-line removal
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.0, 1.0);
      gl.uniform1i(uMode, 2);
      for (const part of this.glParts) {
        gl.bindBuffer(gl.ARRAY_BUFFER, part.posBuf);
        gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, part.nrmBuf);
        gl.vertexAttribPointer(aNorm, 3, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.TRIANGLES, 0, part.vertCount);
      }
      gl.disable(gl.POLYGON_OFFSET_FILL);

      // Edge line pass
      gl.useProgram(this.progLine);
      gl.uniformMatrix4fv(uLineProj, false, proj);
      gl.uniformMatrix4fv(uLineView, false, view);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.enableVertexAttribArray(aLinePos);
      gl.uniform4f(uLineCol, 0.86, 0.44, 0.27, 0.72);
      for (const part of this.glParts) {
        gl.bindBuffer(gl.ARRAY_BUFFER, part.wireBuf);
        gl.vertexAttribPointer(aLinePos, 3, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.LINES, 0, part.wireCount);
      }
    }
  }
}
