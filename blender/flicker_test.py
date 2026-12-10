# Render a short run of frames with a settings variant and report temporal flicker.
# blender -b globe.blend -P flicker_test.py -- <variant> <f0> <f1> [pct]
import bpy, sys, os, numpy as np
argv = sys.argv[sys.argv.index('--') + 1:]
variant, f0, f1 = argv[0], int(argv[1]), int(argv[2])
pct = int(argv[3]) if len(argv) > 3 else 40
sc = bpy.context.scene
ee = sc.eevee
sc.render.resolution_percentage = pct
ee.taa_render_samples = 16
for v in variant.split('+'):
    if v == 's64': ee.taa_render_samples = 64
    if v == 'nogi': ee.use_fast_gi = False
    if v == 'nort': ee.use_raytracing = False
    if v == 'noinner':
        o = bpy.data.objects.get('globe_inner')
        if o: o.hide_render = True
    if v == 'noshadowjit':
        for l in bpy.data.lights:
            for a in ('use_shadow_jitter',):
                if hasattr(l, a): setattr(l, a, False)
    if v == 'novol':
        for o in bpy.data.objects:
            if 'snow' in o.name.lower() and o.name.lower().startswith('globe'):
                o.hide_render = True
    if v in ('glassfix', 'noglass'):
        for m in bpy.data.materials:
            method = getattr(m, 'surface_render_method', '') or getattr(m, 'blend_method', '')
            if method in ('BLENDED', 'BLEND'):
                print('BLENDED_MAT', m.name, [o.name for o in bpy.data.objects if o.type == 'MESH' and m.name in [s.material.name for s in o.material_slots if s.material]])
                if v == 'glassfix':
                    m.use_backface_culling = True
                    if hasattr(m, 'use_transparency_overlap'): m.use_transparency_overlap = False
                    if hasattr(m, 'show_transparent_back'): m.show_transparent_back = False
                else:
                    for o in bpy.data.objects:
                        if o.type == 'MESH' and any(s.material == m for s in o.material_slots): o.hide_render = True
    if v == 'nofx':
        for o in bpy.data.collections['VillageFX'].objects:
            if o.type == 'LIGHT': o.hide_render = True
    if v == 'nomoon':
        bpy.data.objects['moon'].hide_render = True
    if v == 'cut':
        for o in bpy.data.collections['VillageFX'].objects:
            if o.type == 'LIGHT' and o.data.type != 'SUN':
                o.data.use_custom_distance = True
                o.data.cutoff_distance = {'tree_glow': 22}.get(o.name, 16)
    if v == 'ringdown':
        bpy.data.objects['globe_ring'].location.z -= 0.002
    if v == 'clamp':
        try:
            ee.clamp_surface_indirect = 2.0
        except Exception: pass
tmp = bpy.path.abspath('//_ft.png')
L = []
for f in range(f0, f1 + 1):
    sc.frame_set(f)
    sc.render.filepath = tmp
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(tmp)
    w, h = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
    bpy.data.images.remove(img)
    L.append(px[..., :3] @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32))
L = np.stack(L)
d2 = np.abs(L[1:-1] - 0.5 * (L[:-2] + L[2:])).mean(axis=(1, 2))
print('RESULT', variant, 'flicker', round(float(d2.mean()), 4), 'max', round(float(d2.max()), 4), 'means', [round(float(m), 3) for m in L.mean(axis=(1, 2))])
