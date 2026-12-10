import bpy
from mathutils import Vector
sc = bpy.context.scene
for n in ('roof.002', 'roof.003', 'body.002'):
    o = bpy.data.objects[n]
    cs = [o.matrix_world @ Vector(c) for c in o.bound_box]
    print('BOX', n, [round(min(c[i] for c in cs), 2) for i in range(3)], [round(max(c[i] for c in cs), 2) for i in range(3)])
hi = 0
for o in bpy.data.collections['Village'].all_objects:
    if o.type == 'MESH' and (o.name.startswith('roof') or o.name.startswith('body') or 'tower' in o.name or 'chim' in o.name):
        cs = [o.matrix_world @ Vector(c) for c in o.bound_box]
        hi = max(hi, max(c.z for c in cs))
print('MAXZ', round(hi, 2))
for f in range(300, 380, 6):
    sc.frame_set(f)
    print('CAM', f, tuple(round(x, 2) for x in sc.camera.matrix_world.translation))
