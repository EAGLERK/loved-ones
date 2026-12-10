# Render two frames with a variant applied and save them plus their difference side by side.
import bpy, sys, numpy as np
argv = sys.argv[sys.argv.index('--') + 1:]
variant, fa, fb, out = argv[0], int(argv[1]), int(argv[2]), argv[3]
sc = bpy.context.scene
sc.render.resolution_percentage = 50
sc.eevee.taa_render_samples = 16
if variant == 'noglass':
    bpy.data.objects['globe_glass'].hide_render = True
tmp = bpy.path.abspath('//_dp.png')
ims = []
for f in (fa, fb):
    sc.frame_set(f); sc.render.filepath = tmp
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(tmp); w, h = img.size
    ims.append(np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)); bpy.data.images.remove(img)
d = np.abs(ims[0] - ims[1]); d[..., :3] = np.clip(d[..., :3] * 4, 0, 1); d[..., 3] = 1
sheet = np.concatenate([ims[0], ims[1], d], axis=1)
o = bpy.data.images.new('s', sheet.shape[1], sheet.shape[0], alpha=True)
o.pixels[:] = sheet.ravel(); o.filepath_raw = out; o.file_format = 'PNG'; o.save()
print('SAVED', out)
