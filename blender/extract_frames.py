# Pull evenly spaced frames from a reference video and tile them into one contact sheet.
# blender -b -P extract_frames.py -- <video> <out.png> <count> [thumb_width]
import bpy, sys, os, numpy as np

argv = sys.argv[sys.argv.index('--') + 1:]
src, out, count = argv[0], argv[1], int(argv[2])
tw = int(argv[3]) if len(argv) > 3 else 320
# optional crop band as fractions of height measured from the top, and time range in seconds
cy0 = float(argv[4]) if len(argv) > 4 else 0.0
cy1 = float(argv[5]) if len(argv) > 5 else 1.0
t0 = float(argv[6]) if len(argv) > 6 else None
t1 = float(argv[7]) if len(argv) > 7 else None
cols_arg = int(argv[8]) if len(argv) > 8 else 0

clip = bpy.data.movieclips.load(src)
W, H = clip.size
dur = clip.frame_duration
fps = clip.fps or 30
ch = round(H * (cy1 - cy0))
th = round(tw * ch / W)

sc = bpy.context.scene
sc.sequence_editor_create()
seqs = sc.sequence_editor.strips if hasattr(sc.sequence_editor, 'strips') else sc.sequence_editor.sequences
strip = seqs.new_movie('v', src, 1, 1)
sc.render.resolution_x, sc.render.resolution_y = W, H
sc.render.resolution_percentage = 100
sc.frame_start, sc.frame_end = 1, dur
sc.render.image_settings.file_format = 'PNG'
sc.render.use_sequencer = True
sc.render.use_compositing = False

tmp = os.path.join(os.path.dirname(out), '_f')
os.makedirs(tmp, exist_ok=True)
cols = cols_arg or (4 if count > 6 else count)
rows = (count + cols - 1) // cols
sheet = np.zeros((rows * th, cols * tw, 4), dtype=np.float32)
sheet[..., 3] = 1
fa = 1 if t0 is None else max(1, round(t0 * fps))
fb = dur - 1 if t1 is None else min(dur - 1, round(t1 * fps))
frames = [fa + round(i * (fb - fa) / max(1, count - 1)) for i in range(count)]
for i, f in enumerate(frames):
    sc.frame_set(f)
    p = os.path.join(tmp, f'{i:02d}.png')
    sc.render.filepath = p
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(p)
    full = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4)
    # rows are stored bottom-up, so the band from the top is flipped
    band = full[H - round(H * cy1):H - round(H * cy0)]
    bpy.data.images.remove(img)
    img = bpy.data.images.new('band', W, band.shape[0], alpha=True)
    img.pixels[:] = band.ravel()
    img.scale(tw, th)
    px = np.array(img.pixels[:], dtype=np.float32).reshape(th, tw, 4)
    r, c = divmod(i, cols)
    # image pixels run bottom-up; sheet rows are filled top-down
    y0 = (rows - 1 - r) * th
    sheet[y0:y0 + th, c * tw:(c + 1) * tw] = px
    bpy.data.images.remove(img)

o = bpy.data.images.new('sheet', cols * tw, rows * th, alpha=True)
o.pixels[:] = sheet.ravel()
o.filepath_raw = out
o.file_format = 'PNG'
o.save()
print('SHEET', out, 'size', W, H, 'frames', dur, 'fps', fps, 'at', [round(f / fps, 2) for f in frames])
