# Measure frame-to-frame flicker in a rendered loop.
# blender -b --factory-startup -P flicker_scan.py -- <video> <heatmap.png>
# Prints mean brightness per second and the frames whose pixels jump back and forth the most
# (second difference in time, which is small for smooth camera motion and large for flicker).
import bpy, sys, os, numpy as np

argv = sys.argv[sys.argv.index('--') + 1:]
src, out = argv[0], argv[1]
clip = bpy.data.movieclips.load(src)
W, H = clip.size
dur = clip.frame_duration
sc = bpy.context.scene
sc.sequence_editor_create()
seqs = sc.sequence_editor.strips if hasattr(sc.sequence_editor, 'strips') else sc.sequence_editor.sequences
seqs.new_movie('v', src, 1, 1)
sc.render.resolution_x, sc.render.resolution_y = W, H
sc.render.resolution_percentage = 25
sc.frame_start, sc.frame_end = 1, dur
sc.render.image_settings.file_format = 'PNG'
sc.render.use_sequencer = True
sc.render.use_compositing = False
tmp = os.path.join(os.path.dirname(out), '_scan.png')
lum = []
for f in range(1, dur + 1):
    sc.frame_set(f)
    sc.render.filepath = tmp
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(tmp)
    w, h = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
    bpy.data.images.remove(img)
    lum.append(px[..., :3] @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32))
L = np.stack(lum)
d2 = np.abs(L[1:-1] - 0.5 * (L[:-2] + L[2:]))
energy = d2.mean(axis=(1, 2))
heat = d2.mean(axis=0)
heat = heat / max(heat.max(), 1e-6)
o = bpy.data.images.new('heat', heat.shape[1], heat.shape[0], alpha=True)
rgba = np.dstack([heat, heat * 0.4, heat * 0.1, np.ones_like(heat)])
o.pixels[:] = rgba.ravel()
o.filepath_raw = out
o.file_format = 'PNG'
o.save()
fps = 24
means = L.mean(axis=(1, 2))
print('MEAN_PER_SEC', [round(float(means[i:i + fps].mean()), 3) for i in range(0, len(means), fps)])
print('MEAN_JUMPS', [(i + 1, round(float(means[i + 1] - means[i]), 3)) for i in range(len(means) - 1) if abs(means[i + 1] - means[i]) > 0.02])
top = np.argsort(energy)[::-1][:15]
print('FLICKER_TOP', [(int(i) + 2, round(float(energy[i]), 4)) for i in top])
print('FLICKER_PER_SEC', [round(float(energy[i:i + fps].mean()), 4) for i in range(0, len(energy), fps)])
