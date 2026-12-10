# Render a handful of frames from an opened .blend and tile them into one sheet.
# blender -b file.blend -P render_preview.py -- <sheet.png> <frames,comma> [percent] [samples] [cols]
import bpy, sys, os, time, numpy as np

argv = sys.argv[sys.argv.index('--') + 1:]
out = argv[0]
frames = [int(x) for x in argv[1].split(',')]
pct = int(argv[2]) if len(argv) > 2 else 40
samples = int(argv[3]) if len(argv) > 3 else 8
cols = int(argv[4]) if len(argv) > 4 else 3

sc = bpy.context.scene
sc.render.resolution_percentage = pct
try:
    sc.eevee.taa_render_samples = samples
except Exception:
    pass
sc.render.image_settings.file_format = 'PNG'
W = round(sc.render.resolution_x * pct / 100)
H = round(sc.render.resolution_y * pct / 100)
rows = (len(frames) + cols - 1) // cols
sheet = np.zeros((rows * H, cols * W, 4), dtype=np.float32)
sheet[..., 3] = 1
tmp = os.path.join(os.path.dirname(out), '_pv')
os.makedirs(tmp, exist_ok=True)
for i, f in enumerate(frames):
    sc.frame_set(f)
    p = os.path.join(tmp, f'{f:04d}.png')
    sc.render.filepath = p
    t = time.time()
    bpy.ops.render.render(write_still=True)
    print('frame', f, 'took', round(time.time() - t, 2), 's')
    img = bpy.data.images.load(p)
    px = np.array(img.pixels[:], dtype=np.float32).reshape(img.size[1], img.size[0], 4)[:H, :W]
    r, c = divmod(i, cols)
    y0 = (rows - 1 - r) * H
    sheet[y0:y0 + px.shape[0], c * W:c * W + px.shape[1]] = px
    bpy.data.images.remove(img)
o = bpy.data.images.new('sheet', cols * W, rows * H, alpha=True)
o.pixels[:] = sheet.ravel()
o.filepath_raw = out
o.file_format = 'PNG'
o.save()
print('SHEET', out)
