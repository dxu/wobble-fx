import * as T from 'three';

// The part players feel but never see: simple shapes around each body part, each with
// health of its own. This draws them, and the plain health bar they replace.
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z),
  up = V(0, 1, 0);

export class Zones {
  constructor(orange) {
    const {rig} = orange,
      bone = name => rig.bones[rig.id[name]];
    this.orange = orange;
    this.group = new T.Group();
    this.show = this.bar = 0; // how visible the shapes and the bar are, 0 to 1
    const capsule = (name, r, limb, along, more = 0) => {
      const {from, to, i} = bone(name),
        way = to.clone().sub(from).normalize();
      return {name, bone: i, from, to: to.clone().addScaledVector(way, more), r, limb, along};
    };
    this.all = [
      {name: 'ball', bone: rig.id.top, from: V(0, 0.6, 0), to: V(0, 0.6, 0), r: 0.312, limb: 0, along: 0},
      ...['left', 'right'].flatMap((side, k) => [
        capsule(side + 'Upper', 0.066, k + 1, 0),
        capsule(side + 'Fore', 0.066, k + 1, 1),
        capsule(side + 'Hand', 0.072, k + 1, 2, 0.05),
        capsule(side + 'Thigh', 0.078, k + 3, 0),
        capsule(side + 'Shin', 0.072, k + 3, 1),
        capsule(side + 'Foot', 0.07, k + 3, 2, 0.02),
      ]),
    ];
    for (const zone of this.all) {
      const long = zone.from.distanceTo(zone.to),
        geometry = long ? new T.CapsuleGeometry(zone.r, long, 16, 40, 1) : new T.SphereGeometry(zone.r, 64, 40);
      zone.mesh = new T.Mesh(
        geometry,
        new T.ShaderMaterial({
          uniforms: {health: {value: 1}, flash: {value: 0}, show: {value: 0}, pulse: orange.shared.pulse},
          transparent: true,
          depthWrite: false,
          depthTest: false,
          vertexShader,
          fragmentShader,
          toneMapped: false,
        }),
      );
      zone.stand = new T.Matrix4().compose(
        zone.from.clone().lerp(zone.to, 0.5),
        new T.Quaternion().setFromUnitVectors(up, long ? zone.to.clone().sub(zone.from).normalize() : up),
        V(1, 1, 1),
      );
      Object.assign(zone.mesh, {matrixAutoUpdate: false, frustumCulled: false});
      this.group.add(zone.mesh);
    }
    this.meter = genMeter();
    this.group.add(this.meter);
    this.heal();
  }
  heal() {
    for (const zone of this.all) Object.assign(zone, {health: 1, flash: 0});
    this.total = this.trail = 1;
  }

  // What `strike` found was hit
  hit(h, power = 1) {
    this.total = Math.max(0, this.total - (h.limb ? 0.01 : 0.018) * power);
    const i = h.limb ? Math.min(2, Math.floor(h.along ?? 0)) : 0,
      zone = this.all.find(z => z.limb === (h.limb ?? 0) && z.along === i);
    if (zone) Object.assign(zone, {health: Math.max(0, zone.health - (h.limb ? 0.34 : 0.1) * power), flash: 1});
  }
  step(dt) {
    this.trail += (this.total - this.trail) * (1 - Math.exp(-dt * 5));
    for (const zone of this.all) zone.flash *= Math.exp(-dt * 9);
  }
  draw() {
    const {orange, show} = this,
      {rig, cuts, belt} = orange;
    this.group.visible = show > 0.01 || this.bar > 0.01;
    for (const {mesh, bone, stand, limb, along, health, flash} of this.all) {
      mesh.visible = show > 0.01 && !(cuts[limb]?.along < along + 0.5) && !(belt && limb > 2);
      if (!mesh.visible) continue;
      mesh.matrix.multiplyMatrices(rig.matrices[bone], stand);
      mesh.matrixWorldNeedsUpdate = true;
      Object.assign(mesh.material.uniforms.health, {value: health});
      mesh.material.uniforms.flash.value = flash;
      mesh.material.uniforms.show.value = show;
    }
    const {uniforms} = this.meter.material;
    this.meter.visible = this.bar > 0.01;
    this.meter.position.copy(orange.center).add(V(0, 0.46, 0));
    uniforms.show.value = this.bar;
    uniforms.total.value = this.total;
    uniforms.trail.value = this.trail;
  }
}

const vertexShader = `
varying vec3 vN, vV, vP;
void main() {
  vP = (modelMatrix * vec4(position, 1.)).xyz;
  vec4 view = viewMatrix * vec4(vP, 1.);
  vN = mat3(viewMatrix * modelMatrix) * normal;
  vV = -view.xyz;
  gl_Position = projectionMatrix * view;
}`;
// Green when fresh, red when nearly gone, white the moment it is hit.
const fragmentShader = `
varying vec3 vN, vV, vP;
uniform float health, flash, show;
uniform vec4 pulse;
void main() {
  if (distance(vP, pulse.xyz) > pulse.w) discard; // a wave of light uncovers them
  float edge = 1. - abs(dot(normalize(vN), normalize(vV)));
  vec3 color = mix(mix(vec3(1., .16, .12), vec3(1., .82, .20), smoothstep(.0, .55, health)), vec3(.38, 1., .72), smoothstep(.5, 1., health));
  color = mix(color, vec3(1.), flash * .8);
  gl_FragColor = vec4(color, show * (.04 + .22 * (1. - health) + .40 * flash + .9 * smoothstep(.50, .90, edge)));
}`;

// The bar always faces the camera.
function genMeter() {
  const meter = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.ShaderMaterial({
      uniforms: {show: {value: 1}, total: {value: 1}, trail: {value: 1}},
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      vertexShader: `
      varying vec2 vAt;
      void main() {
        vAt = position.xy;
        vec4 view = viewMatrix * vec4(modelMatrix[3].xyz, 1.);
        view.xy += position.xy * vec2(.62, .085);
        gl_Position = projectionMatrix * view;
      }`,
      fragmentShader: `
      varying vec2 vAt;
      uniform float show, total, trail;
      float box(vec2 p, vec2 size, float r) { p = abs(p) - size + r; return length(max(p, 0.)) + min(max(p.x, p.y), 0.) - r; }
      void main() {
        vec2 p = vAt * vec2(.62, .085);
        float soft = fwidth(p.x), outer = box(p, vec2(.300, .0330), .0330), inner = box(p, vec2(.289, .0220), .0220);
        float at = (p.x + .289) / .578, edge = soft / .578;
        vec3 color = vec3(.02, .09, .085);
        float inside = 1. - smoothstep(-soft, soft, inner);
        color = mix(color, vec3(1., .93, .80), inside * (1. - smoothstep(trail - edge, trail + edge, at)));
        color = mix(color, mix(vec3(.96, .20, .12), vec3(1., .33, .12), at), inside * (1. - smoothstep(total - edge, total + edge, at)));
        gl_FragColor = vec4(color, show * .96 * (1. - smoothstep(-soft, soft, outer)));
      }`,
    }),
  );
  Object.assign(meter, {renderOrder: 2, frustumCulled: false});
  return meter;
}
