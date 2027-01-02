import * as T from 'three';

// Places on him to aim at. Each one is a function that says where the place is in the world right now.
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

export function genSpots(monster) {
  const {rig} = monster,
    top = () => rig.matrices[rig.id.top];
  // On the ball, in his resting pose
  const on =
    (x, y, z = 0.16) =>
    () =>
      V(x, y, z).applyMatrix4(top());
  // Along a bone, `t` from 0 to 1
  const limb =
    (name, t = 0.5) =>
    () =>
      rig.where(name).lerp(rig.where(name, 'to'), t);
  const eyeball = i => () =>
    V(
      ...[
        [0.092, 0.733, 0.285],
        [-0.087, 0.719, 0.288],
      ][i],
    ).applyMatrix4(top());
  // The last piece of that kind that came off
  const loose =
    (kind, node = 1) =>
    () => {
      const p = monster.loose.findLast(l => l.kind === kind && !l.site?.digit);
      return p?.chain ? p.chain.nodes[Math.min(node, p.chain.nodes.length - 1)].p.clone() : (p?.middle.clone() ?? on(0, 0.6)());
    };
  // What the switch of each layer is about: a place, and how big it is in meters
  const about = {
    zones: [on(0.1, 0.56, 0.26), 0.11],
    reaction: [on(-0.19, 0.68, 0.19), 0.11],
    wounds: [on(-0.13, 0.54, 0.24), 0.12],
    depth: [on(0.05, 0.82, 0.16), 0.15],
    cracks: [on(0.1, 0.56, 0.26), 0.11],
    support: [on(0.05, 0.8, 0.18), 0.12],
    split: [limb('rightUpper', 0.62), 0.11],
    ragdoll: [
      () => {
        const id = rig.id.rightFore;
        return rig.bones[id].from
          .clone()
          .applyMatrix4(monster.loose.find(l => l.kind === 'limb' && !l.site.digit)?.chain.matrices[id] ?? rig.matrices[id]);
      },
      0.13,
    ],
    cap: [limb('rightUpper', 0.6), 0.09],
    strands: [limb('leftUpper', 0.55), 0.11],
    splatter: [() => monster.place.clone().addScaledVector(V(Math.sin(monster.heading), 0, Math.cos(monster.heading)), 0.2), 0.22],
    rope: [eyeball(0), 0.11],
    movement: [limb('rightThigh', 0.85), 0.13],
    slicing: [limb('rightUpper', 0.3), 0.11],
  };
  return {on, limb, eyeball, loose, about};
}
