import * as T from 'three';

// Shooting and cutting him, from wherever the camera is.
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

export function genWeapons({monster, balls, knife, camera}) {
  const caster = new T.Raycaster();
  // What a ray meets first, whoever it belongs to
  function strike(from, way) {
    return monster.crowd.map(one => one.strike(from, way)).reduce((a, b) => (!a || (b && b.t < a.t) ? b : a), null);
  }
  // A ball at a point on the screen, from -1 to 1. Says what it is going to hit.
  function shoot(x, y) {
    caster.setFromCamera(new T.Vector2(x, y), camera);
    const {origin, direction} = caster.ray,
      hit = strike(origin, direction);
    if (hit) fly(hit, direction, x);
    return hit?.name ?? null;
  }
  // A ball at a point in the world, from the camera's side. `side` and `down` say where the barrel is, seen from the camera.
  // `how` says what it breaks off, see Shatter.hit. `then` runs when it lands, and with `dud` nothing else does.
  function fire(point, {side = 0.22, down = 0.2, pace = 26, gap = 2.6, power = 1, arrive = 0, then = null, how = null, dud = false, lead} = {}) {
    const origin = camera.position
        .clone()
        .addScaledVector(V(1, 0, 0).applyQuaternion(camera.quaternion), side)
        .add(V(0, -down, 0)),
      direction = point.clone().sub(origin).normalize(),
      hit = strike(origin, direction);
    if (hit) fly(Object.assign(hit, {power, how}), direction, 0, {pace, gap, arrive, then, dud, lead});
    return hit?.name ?? null;
  }
  // It starts `gap` meters before the target, but not before `lead` meters in front of the camera.
  function fly(hit, way, x, {pace = 30, gap = 2.0, arrive = 0, then = null, dud = false, lead = 0.25} = {}) {
    const goal = () => (hit.bone < 0 ? (hit.piece?.middle?.clone() ?? hit.p) : hit.x.clone().applyMatrix4(hit.who.rig.matrices[hit.bone])),
      side = V(1, 0, 0).applyQuaternion(camera.quaternion);
    const far = Math.min(gap, Math.max(0.3, hit.t - lead)),
      from = hit.p
        .clone()
        .addScaledVector(way, -far)
        .addScaledVector(side, x > 0 ? 0.1 : x < 0 ? -0.1 : 0)
        .add(V(0, x ? -0.04 : 0, 0));
    balls.fire(from, goal, arrive ? far / arrive : pace, way => {
      hit.p = goal();
      if (hit.who.home) return; // his pieces are flying back into place
      if (!dud) hit.who.hit(hit, way);
      then?.(way, hit.p);
    });
  }
  // The knife follows a swipe across the screen. It cuts when its edge gets there.
  function slice(x0, y0, x1, y1) {
    if (knife.busy) return;
    const toward = (x, y) => V(x, y, 0.5).unproject(camera).sub(camera.position).normalize(),
      from = toward(x0, y0),
      to = toward(x1, y1),
      eyes = camera.position.clone(),
      normal = from.clone().cross(to).normalize(),
      middle = from.clone().add(to).normalize();
    if (normal.y < 0) normal.negate();
    const far = monster.center.distanceTo(eyes),
      at = eyes.clone().addScaledVector(middle, far);
    // Seen exactly from the side, a blade is only a line. So it leans toward you a little.
    const swing = {
      at,
      normal: normal.addScaledVector(middle, -0.3),
      way: to.clone().sub(from),
      hand: eyes,
      on: () => {
        if (!monster.home) monster.slice(eyes, from, to);
      },
    };
    knife.swing(swing);
    monster.marks.slice(swing);
  }

  // ---- Swings with a target of their own ---- Each gives a function that says where the knife goes, right before it does.
  // `way`: where the blade is going, in the world.
  const swingAt = {
    // Takes off limb `k`, that far `along` it
    limb: (k, along, way) => () => {
      const site = monster.site({limb: k, along}),
        M = monster.rig.matrices[site.bone],
        at = site.o.clone().applyMatrix4(M),
        axis = site.a.clone().transformDirection(M),
        toward = camera.position.clone().sub(at).normalize();
      if (axis.dot(toward) < 0) axis.negate();
      // For an arm the hand is on the outside, so the blade stays clear of his face.
      const hand = k < 3 ? at.clone().sub(monster.center).setY(0).multiplyScalar(5).add(at) : camera.position;
      return {
        at,
        normal: axis.addScaledVector(toward, 0.25),
        way,
        hand,
        on: () => monster.sever(k, {limb: k, along}, way.clone().multiplyScalar(0.9), 0),
      };
    },
    // One of the cuts that go right through him, see slices.mjs. `way` is a function here.
    cut: (name, way) => () => ({...monster.slices.place(name), way: way(), hand: camera.position, on: () => monster.slices.cut(name, way())}),
  };
  return {shoot, fire, slice, swingAt};
}
