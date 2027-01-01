# Blender: fewer triangles, then a flat layout for the painted sheets.
# blender -b -P unwrap.py -- FOLDER FULL_TRIANGLES PHONE_TRIANGLES
import bpy, bmesh, subprocess, sys, numpy as np
D, full, phone = sys.argv[sys.argv.index('--') + 1:]
P = np.fromfile(D + '/raw-p.bin', 'f4').reshape(-1, 3); I = np.fromfile(D + '/raw-i.bin', 'i4').reshape(-1, 3)
bpy.ops.wm.read_factory_settings(use_empty=True)
def mesh(name, P, I):
    m = bpy.data.meshes.new(name); m.from_pydata(P.tolist(), [], I.tolist()); m.update(); o = bpy.data.objects.new(name, m); bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o; o.select_set(True); return o
def thin(o, goal):
    d = o.modifiers.new('d', 'DECIMATE'); d.ratio = goal / len(o.data.polygons); d.use_collapse_triangulate = True; bpy.ops.object.modifier_apply(modifier='d')
def save(o, name):
    m = o.data; n = len(m.vertices); p = np.empty(n * 3, 'f4'); m.vertices.foreach_get('co', p); p = p.reshape(-1, 3)
    c = np.empty(len(m.loops), 'i4'); m.loops.foreach_get('vertex_index', c); uv = np.empty(len(m.loops) * 2, 'f4'); m.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    key = np.concatenate([c[:, None], np.round(uv * 65535).astype('i4')], 1); u, at, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
    p[u[:, 0]].astype('f4').tofile(f'{D}/{name}-p.bin'); uv[at].astype('f4').tofile(f'{D}/{name}-uv.bin'); back.reshape(-1).astype('i4').tofile(f'{D}/{name}-i.bin'); print(name, n, 'points', len(u), 'corners', len(back) // 3, 'triangles')
o = mesh('him', P, I); thin(o, int(full)); m = o.data
n = len(m.vertices); p = np.empty(n * 3, 'f4'); m.vertices.foreach_get('co', p); p.tofile(D + '/thin-p.bin')
t = np.empty(len(m.loops), 'i4'); m.loops.foreach_get('vertex_index', t); t.tofile(D + '/thin-i.bin'); t = t.reshape(-1, 3)
subprocess.run([D + '/pattern', D + '/thin-p.bin', D + '/thin-i.bin', '0', D + '/label.bin'], check=True); label = np.fromfile(D + '/label.bin', 'i4')
# Tidy the pieces: a triangle takes the label that most of its neighbors have.
e = np.sort(np.stack([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]], 1).reshape(-1, 2), 1); face = np.repeat(np.arange(len(t)), 3); order = np.lexsort((e[:, 1], e[:, 0])); e = e[order]; face = face[order]
same = (e[1:] == e[:-1]).all(1); A = face[:-1][same]; B = face[1:][same]; pairs = np.concatenate([np.stack([A, B], 1), np.stack([B, A], 1)])
for r in range(60):
    votes = np.zeros((len(t), 80), 'i2'); np.add.at(votes, (pairs[:, 0], label[pairs[:, 1]]), 2); votes[np.arange(len(t)), label] += 1; new = votes.argmax(1); done = (new != label).sum(); label = new
    if not done: break
def pieces():
    root = np.arange(len(t))
    for _ in range(4000):
        s = label[A] == label[B]; lo = np.minimum(root[A[s]], root[B[s]]); was = root.copy(); np.minimum.at(root, A[s], lo); np.minimum.at(root, B[s], lo); root = root[root]
        if (root == was).all(): return root
for r in range(12): # give away the crumbs
    root = pieces(); size = np.bincount(root, minlength=len(t))[root]; small = size < 220; c = small[A] & ~small[B]; label[A[c]] = label[B[c]]; c = small[B] & ~small[A]; label[B[c]] = label[A[c]]
print('pieces', len(np.unique(pieces())))
bm = bmesh.new(); bm.from_mesh(m); bm.faces.ensure_lookup_table()
for q in bm.edges: q.seam = bool(len(q.link_faces) != 2 or label[q.link_faces[0].index] != label[q.link_faces[1].index])
bm.to_mesh(m); bm.free(); m.uv_layers.new(name='uv')
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.unwrap(method='ANGLE_BASED', fill_holes=True, margin=.001)
bpy.ops.object.mode_set(mode='OBJECT')
# Every piece gets the same number of texels per meter, except the inside of the mouth, which is colored while drawing.
layer = m.uv_layers.active.data; uv = np.empty(len(t) * 6, 'f4'); layer.foreach_get('uv', uv); uv = uv.reshape(-1, 3, 2); X = p.reshape(-1, 3)[t]
area = np.linalg.norm(np.cross(X[:, 1] - X[:, 0], X[:, 2] - X[:, 0]), axis=1); u, w = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]; flat = np.abs(u[:, 0] * w[:, 1] - u[:, 1] * w[:, 0])
_, corner = np.unique(np.concatenate([t.reshape(-1, 1), np.round(uv.reshape(-1, 2) * 1e5)], 1), axis=0, return_inverse=True); corner = corner.reshape(-1, 3); root = np.arange(len(t)) # triangles that share a corner on the sheet
for _ in range(4000):
    low = np.full(corner.max() + 1, len(t)); np.minimum.at(low, corner.reshape(-1), np.repeat(root, 3)); new = low[corner].min(1); done = (new == root).all(); root = new
    if done: break
real = np.bincount(root, area, len(t)); drawn = np.bincount(root, flat, len(t)); count = np.bincount(root, minlength=len(t))
size = np.sqrt(real / np.maximum(drawn, 1e-12))[root] * np.where((label >= 40) & (label < 60), .35, np.where(label < 6, 1, 1.12)); uv *= size[:, None, None]
crumbs = count[root] < 200; e1 = X[:, 1] - X[:, 0]; l1 = np.linalg.norm(e1, axis=1) + 1e-9; e2 = X[:, 2] - X[:, 0]; x2 = (e2 * e1).sum(1) / l1; y2 = np.sqrt(np.maximum((e2 * e2).sum(1) - x2 * x2, 0)); own = np.zeros_like(uv); own[:, 1, 0] = l1; own[:, 2, 0] = x2; own[:, 2, 1] = y2
own[:, :, 0] += np.arange(len(t))[:, None] * .05; uv[crumbs] = own[crumbs]; print('crumbs', crumbs.sum(), 'triangles, by piece', dict(zip(*[v.tolist() for v in np.unique(label[crumbs], return_counts=True)]))); layer.foreach_set('uv', uv.reshape(-1).astype('f4'))
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(margin=.0012, rotate=True, scale=True, shape_method='CONCAVE')
bpy.ops.object.mode_set(mode='OBJECT')
uv = np.empty(len(o.data.loops) * 2, 'f4'); o.data.uv_layers.active.data.foreach_get('uv', uv); t = uv.reshape(-1, 3, 2); a = np.abs(np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])).sum() / 2; np.savez(D + '/layout.npz', uv=uv.reshape(-1, 3, 2), label=label); print('sheet used', round(float(a), 3), 'range', uv.min(), uv.max())
save(o, 'full'); thin(o, int(phone)); save(o, 'phone')
