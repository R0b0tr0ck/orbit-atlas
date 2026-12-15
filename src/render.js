import {
  angle,
  R,
  B,
  DEG,
  add,
  sub,
  mul,
  norm,
  unit,
  angles,
  cross,
  dot,
  len,
  clamp,
  wrap,
  sunlight,
  intercept,
  footprint,
  record,
  state,
  fixed,
} from './dynamics.js';
const C = window.Cesium,
  $ = (id) => document.getElementById(id);
const color = ['#65e3e6', '#ffbd78', '#bc9bff', '#ff87ad'];
export const classes = ['LEO', 'MEO', 'GEO', 'Other'];
export const palette = color;
const worldShader = `
czm_material czm_getMaterial(czm_materialInput ip){
 czm_material m=czm_getDefaultMaterial(ip);
 vec3 normal=normalize(ip.normalEC);
 vec3 eye=normalize(ip.positionToEyeEC);
 vec3 sun=normalize(czm_viewRotation*sunDir);
 float ns=dot(normal,sun);
 float fade=smoothstep(-.17,.16,ns);
 float edge=1.-clamp(dot(normal,eye),0.,1.);
 // Cesium's EllipsoidGeometry uses atan2(-y,-x). NASA maps center on Greenwich.
 vec2 uv=vec2(fract(ip.st.x+.5),ip.st.y);
 vec3 earth=texture(dayTex,uv).rgb;
 vec3 city=texture(nightTex,uv).rgb;
 vec3 deep=vec3(.021,.059,.128);
 vec3 base=earth*vec3(.83,.97,1.06);
 float water=smoothstep(.015,.19,base.b-base.r);
 base=mix(base,base*vec3(.55,.94,.97)+vec3(.006,.034,.06),water);
 float glint=pow(clamp(dot(reflect(-sun,normal),eye),0.,1.),26.);
 vec3 dark=deep*.61+base*vec3(.12,.16,.23)+city*vec3(1.32,.98,.63);
 vec3 day=base*(.61+.51*sqrt(max(0.,ns)))+water*glint*vec3(.17,.23,.25);
 vec3 rgb=mix(dark,day,fade);
 rgb+=vec3(.018,.082,.16)*(1.-smoothstep(.0,.3,abs(ns)));
 float halo=pow(edge,2.7)*(.32+.68*smoothstep(-.4,.5,ns));
 rgb+=vec3(.13,.4,.77)*halo+vec3(.22,.51,.84)*pow(edge,12.)*.78;
 m.diffuse=rgb;m.alpha=1.;return m;
}`;
const vs = `
in vec3 atPosition;
in vec4 atStyle;
uniform float scaleDots;
out vec4 tint;
void main(){
 if(atStyle.a<=0. || !(length(atPosition)>6200000.)){
  gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;tint=vec4(0.);return;
 }
 gl_Position=czm_viewProjection*vec4(atPosition,1.);
 gl_PointSize=max(2.,atStyle.a*scaleDots);
 tint=vec4(atStyle.rgb,min(1.,atStyle.a*.17));
}`;
const fs = `
in vec4 tint;
void main(){
 float r=length(gl_PointCoord-.5)*2.;
 float core=1.-smoothstep(.23,.58,r);
 float halo=1.-smoothstep(.4,1.,r);
 float a=core*.83+halo*.17;
 if(a<=.015)discard;
 out_FragColor=vec4(tint.rgb+vec3(.14*core),a*tint.a);
}`;
// Dynamic point sprites use two buffers. An orbit update replaces positions only.
class PointCloud {
  constructor(scene, positions, style) {
    const context = scene.context;
    this.scale = 1;
    const attr = (array, index, componentsPerAttribute) => {
      const vertexBuffer = C.Buffer.createVertexBuffer({
        context,
        typedArray: array,
        usage: C.BufferUsage.DYNAMIC_DRAW,
      });
      return {
        vertexBuffer,
        index,
        componentsPerAttribute,
        componentDatatype: C.ComponentDatatype.FLOAT,
      };
    };
    const attrs = [attr(positions, 0, 3), attr(style, 1, 4)];
    this.positions = attrs[0].vertexBuffer;
    this.style = attrs[1].vertexBuffer;
    this.va = new C.VertexArray({ context, attributes: attrs });
    this.shader = C.ShaderProgram.fromCache({
      context,
      vertexShaderSource: vs,
      fragmentShaderSource: fs,
      attributeLocations: { atPosition: 0, atStyle: 1 },
    });
    this.cmd = new C.DrawCommand({
      owner: this,
      vertexArray: this.va,
      shaderProgram: this.shader,
      primitiveType: C.PrimitiveType.POINTS,
      count: positions.length / 3,
      renderState: C.RenderState.fromCache({
        depthTest: { enabled: true },
        depthMask: false,
        blending: C.BlendingState.ALPHA_BLEND,
      }),
      uniformMap: { scaleDots: () => this.scale },
      pass: C.Pass.TRANSLUCENT,
      cull: false,
      boundingVolume: new C.BoundingSphere(C.Cartesian3.ZERO, 800000000),
    });
  }
  update(frame) {
    if (frame.passes.render) frame.commandList.push(this.cmd);
  }
  isDestroyed() {
    return false;
  }
  destroy() {
    this.va.destroy();
    this.shader.destroy();
    C.destroyObject(this);
  }
}
async function texture(url) {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}
export async function createView(positions, sty) {
  const canvas = $('scene'),
    marks = $('marks'),
    ctx = marks.getContext('2d'),
    stars = $('stars'),
    aura = $('aura');
  C.CreditDisplay.cesiumCredit = new C.Credit(
    '<a target="_blank" rel="noopener" href="https://cesium.com/platform/cesiumjs/">CesiumJS</a>',
    true
  );
  const scene = new C.Scene({
    canvas,
    creditContainer: $('credits'),
    contextOptions: { webgl: { alpha: true, antialias: true, preserveDrawingBuffer: true } },
    scene3DOnly: true,
    orderIndependentTranslucency: false,
    msaaSamples: 1,
  });
  scene.backgroundColor = C.Color.TRANSPARENT;
  scene.rethrowRenderErrors = true;
  scene.screenSpaceCameraController.enableInputs = false;
  scene.logarithmicDepthBuffer = false;
  scene.highDynamicRange = false;
  scene.fog.enabled = false;
  scene.postProcessStages.fxaa.enabled = false;
  const [dayTex, nightTex] = await Promise.all([texture(ATLAS.day), texture(ATLAS.night)]);
  const sunDir = new C.Cartesian3(1, 0, 0);
  const material = new C.Material({
    fabric: { type: 'AtlasLighting', uniforms: { dayTex, nightTex, sunDir }, source: worldShader },
    translucent: false,
  });
  const appearance = new C.MaterialAppearance({
    material,
    flat: true,
    closed: true,
    translucent: false,
  });
  const geo = new C.EllipsoidGeometry({
    radii: C.Ellipsoid.WGS84.radii,
    stackPartitions: 192,
    slicePartitions: 384,
    vertexFormat: appearance.vertexFormat,
  });
  scene.primitives.add(
    new C.Primitive({
      geometryInstances: new C.GeometryInstance({ geometry: geo }),
      appearance,
      asynchronous: false,
      compressVertices: false,
      allowPicking: false,
    })
  );
  const dots = scene.primitives.add(new PointCloud(scene, positions, sty));
  const cam = scene.camera;
  let W, H, pixel, F, eye, front, east, up, distance, theta;
  const satColor = '#ffcb79',
    trackColor = '#74fff1';
  function resize() {
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    pixel = canvas.dataset.film ? 1.5 : Math.min(devicePixelRatio || 1, 2, Math.max(1, 2450 / W));
    for (const item of [stars, canvas, marks]) {
      item.width = Math.round(W * pixel);
      item.height = Math.round(H * pixel);
    }
    ctx.setTransform(pixel, 0, 0, pixel, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const sc = stars.getContext('2d');
    sc.setTransform(pixel, 0, 0, pixel, 0, 0);
    let seed = 71;
    const rnd = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < (W * H) / 580; i++) {
      const x = rnd() * W,
        y = rnd() * H,
        mag = rnd() ** 6;
      sc.fillStyle = 'rgba(192,215,255,' + (0.13 + 0.52 * mag) + ')';
      sc.beginPath();
      sc.arc(x, y, 0.22 + 0.65 * mag, 0, 2 * Math.PI);
      sc.fill();
    }
    cam.frustum.aspectRatio = W / H;
    cam.frustum.fov = 2 * Math.atan(Math.max(W, H) / (2 * H * 1.32));
    F = H * 1.32;
    cam.frustum.near = 5000;
    cam.frustum.far = 1.25e9;
  }
  resize();
  function pos(p) {
    const v = sub(p, eye);
    const z = dot(v, front);
    if (z < 5000) return null;
    return [W / 2 + (dot(v, east) * F) / z, H / 2 - (dot(v, up) * F) / z];
  }
  function visible(p) {
    const x = eye[0] / R,
      y = eye[1] / R,
      z = eye[2] / B;
    const dx = p[0] / R - x,
      dy = p[1] / R - y,
      dz = p[2] / B - z;
    const h = -(x * dx + y * dy + z * dz) / (dx * dx + dy * dy + dz * dz);
    return (
      h >= 1 || h <= 0 || (x + h * dx) ** 2 + (y + h * dy) ** 2 + (z + h * dz) ** 2 >= 0.99999999
    );
  }
  function project(p) {
    return visible(p) ? pos(p) : null;
  }
  function line(points, color, width, dash = [], shadow = false) {
    ctx.beginPath();
    let pen = false;
    for (const q of points) {
      if (!q) {
        pen = false;
        continue;
      }
      if (pen) ctx.lineTo(...q);
      else ctx.moveTo(...q);
      pen = true;
    }
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.setLineDash(dash);
    if (shadow) {
      ctx.shadowColor = '#061625';
      ctx.shadowBlur = 3;
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.setLineDash([]);
  }
  function solid(points, fill) {
    if (points.some((p) => !p)) return;
    ctx.fillStyle = fill;
    ctx.beginPath();
    points.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
    ctx.closePath();
    ctx.fill();
  }
  let traj = null;
  function paths(item, ms, settings) {
    if (!settings.orbit && !settings.ground) return;
    const period = 86400000 / item.r[3];
    if (!traj || traj.id !== item.r[0] || Math.abs(traj.ms - ms) > period / 125) {
      traj = { id: item.r[0], ms, space: [], ground: [] };
      const sat = record(item.r);
      for (let i = -160; i <= 160; i++) {
        const t = ms + (period * i) / 320,
          sv = state(sat, t);
        if (!sv) {
          traj.space.push(null);
          traj.ground.push(null);
          continue;
        }
        traj.space.push(sv.position);
        const q = fixed(sv.position, angle(t)),
          surface = C.Ellipsoid.WGS84.scaleToGeodeticSurface(C.Cartesian3.fromArray(q));
        traj.ground.push(surface ? [surface.x, surface.y, surface.z] : null);
      }
    }
    if (settings.ground)
      line(
        traj.ground.map((p) => p && project(p)),
        trackColor,
        1.45,
        [4, 5],
        true
      );
    if (settings.orbit)
      line(
        traj.space.map((q) => q && project(fixed(q, theta))),
        satColor,
        1.8,
        [],
        true
      );
  }
  function cone(p, half) {
    const { edge, clipped } = footprint(p, half),
      points = edge.map(project),
      head = project(p);
    for (let i = 0; i < points.length; i++) {
      const a = points[i],
        b = points[(i + 1) % points.length];
      if (a && b && head) solid([head, a, b], '#52f8e71e');
      if (a && b && i % 24 === 0 && head) line([head, a], '#83fff19a', 1);
    }
    const hit = intercept(p, mul(norm(p), -1)),
      q = hit && project(hit);
    if (q)
      for (let i = 0; i < points.length; i++)
        solid([q, points[i], points[(i + 1) % points.length]], '#56ffe533');
    line([...points, points[0]], '#94fff1', 1.9, [], true);
    const note = clipped ? 'Horizon limit' : 'Footprint';
    // Mean of two perpendicular surface spans on a mean-radius sphere.
    // Boundary rays themselves intersect the WGS84 ellipsoid.
    const span = (i) =>
      Math.acos(clamp(dot(norm(edge[i]), norm(edge[i + edge.length / 2])), -1, 1)) * 6371;
    const width = Math.round((span(0) + span(edge.length / 4)) / 2);
    const label =
      note + ' · ≈ ' + width.toLocaleString('en-US') + ' km across. Illustrative, terrain excluded.';
    if ($('conetext').textContent !== label) $('conetext').textContent = label;
  }
  function marker(point, item, inTour) {
    const q = project(point);
    if (!q) return;
    let [x, y] = q;
    if (x < 0 || y < 0 || x > W || y > H) return;
    ctx.shadowColor = '#ffad36';
    ctx.shadowBlur = 13;
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, 7);
    ctx.fillStyle = '#ffe2a1';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#543510';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 11, 0, 7);
    ctx.strokeStyle = satColor;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    const title = item.r[1].replace(' (ZARYA)', '').slice(0, 23),
      size = inTour ? 14 : 12;
    ctx.font = '650 ' + size + 'px Manrope,sans-serif';
    const width = ctx.measureText(title).width + 22,
      sign = x > W * 0.54 ? -1 : 1,
      dy = y < 125 ? 1 : -1;
    let endX = clamp(x + sign * 44, sign < 0 ? width + 12 : 10, sign < 0 ? W - 10 : W - width - 12),
      endY = y + dy * 34;
    const left = endX + (sign === 1 ? 0 : -width);
    line(
      [
        [x + sign * 8, y + dy * 8],
        [x + sign * 34, endY],
        [endX, endY],
      ],
      satColor,
      1
    );
    ctx.beginPath();
    ctx.roundRect(left, endY - 14, width, 28, 7);
    ctx.fillStyle = '#111b2bf5';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#ffca7899';
    ctx.stroke();
    ctx.fillStyle = '#ffe2a1';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(title, left + 11, endY);
  }
  function draw(ms, settings, item, p) {
    if (canvas.clientWidth !== W || canvas.clientHeight !== H) resize();
    theta = angle(ms);
    const { lon, lat, radius } = settings;
    const earthR = Math.min(H, W) * radius;
    distance = R * Math.hypot(1, F / earthR);
    eye = mul(unit(lon, lat), distance);
    front = mul(norm(eye), -1);
    east = norm(cross(front, [0, 0, 1]));
    up = norm(cross(east, front));
    const tilt = settings.tilt || 0;
    if (tilt) {
      front = add(mul(front, Math.cos(tilt)), mul(up, Math.sin(tilt)));
      up = norm(cross(east, front));
    }
    aura.style.opacity = Math.max(0, 1 - tilt * 20);
    C.Cartesian3.fromArray(eye, 0, cam.position);
    C.Cartesian3.fromArray(front, 0, cam.direction);
    C.Cartesian3.fromArray(up, 0, cam.up);
    C.Cartesian3.fromArray(east, 0, cam.right);
    C.Cartesian3.fromArray(sunlight(ms), 0, material.uniforms.sunDir);
    const w = (earthR - 0.6) * 2;
    aura.style.width = w + 'px';
    aura.style.height = w + 'px';
    aura.style.left = (W - w) / 2 + 'px';
    aura.style.top = (H - w) / 2 + 'px';
    dots.scale = pixel * Math.min(1.45, Math.max(0.65, Math.sqrt(earthR / 290))) * settings.size;
    dots.positions.copyFromArrayView(positions);
    scene.initializeFrame();
    scene.render(C.JulianDate.fromDate(new Date(ms)));
    ctx.clearRect(0, 0, W, H);
    if (item && p) {
      if (settings.cone) cone(p, settings.half);
      paths(item, ms, settings);
      marker(p, item, settings.touring);
    }
  }
  function pick(x, y, threshold = 9) {
    if (!eye) return -1;
    let best = -1,
      d2 = threshold ** 2;
    for (let i = 0, j = 0; i < positions.length; i += 3, j += 4) {
      if (!sty[j + 3] || !Number.isFinite(positions[i])) continue;
      const p = [positions[i], positions[i + 1], positions[i + 2]],
        q = pos(p);
      if (!q) continue;
      let r = (q[0] - x) ** 2 + (q[1] - y) ** 2;
      if (r < d2 && visible(p)) {
        d2 = r;
        best = i / 3;
      }
    }
    return best;
  }
  return { draw, pick, project, style: () => dots.style.copyFromArrayView(sty), scene };
}
