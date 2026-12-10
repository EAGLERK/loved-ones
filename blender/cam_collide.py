# Report frames where the camera sits inside (or within a margin of) a village object's box.
import bpy
from mathutils import Vector
sc = bpy.context.scene
cam = sc.camera
margin = 0.35
boxes = []
for cn in ('Village', 'VillageNear', 'Outskirts'):
    for o in bpy.data.collections[cn].all_objects:
        if o.type != 'MESH' or o.hide_render or o.name.startswith('ground'):
            continue
        cs = [o.matrix_world @ Vector(c) for c in o.bound_box]
        lo = Vector((min(c.x for c in cs), min(c.y for c in cs), min(c.z for c in cs)))
        hi = Vector((max(c.x for c in cs), max(c.y for c in cs), max(c.z for c in cs)))
        if (hi - lo).length > 40:
            continue
        boxes.append((o.name, lo, hi))
hits = []
for f in range(170, sc.frame_end + 1):
    sc.frame_set(f)
    p = cam.matrix_world.translation
    for n, lo, hi in boxes:
        if all(lo[i] - margin <= p[i] <= hi[i] + margin for i in range(3)):
            hits.append((f, n, tuple(round(x, 2) for x in p)))
seen = {}
for f, n, p in hits:
    seen.setdefault(n, []).append(f)
for n, fs in seen.items():
    print('HIT', n, fs[0], '-', fs[-1], len(fs))
