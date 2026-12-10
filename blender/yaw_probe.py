import bpy, math
sc = bpy.context.scene
prev = None
out = []
for f in range(170, sc.frame_end + 1):
    sc.frame_set(f)
    m = sc.camera.matrix_world
    fwd = -m.col[2].xyz
    yaw = math.degrees(math.atan2(fwd.y, fwd.x))
    if prev is not None:
        d = (yaw - prev + 180) % 360 - 180
        out.append((f, round(d, 2)))
    prev = yaw
big = sorted(out, key=lambda x: -abs(x[1]))[:12]
print('YAW_TOP', big)
print('YAW_380_420', [d for f, d in out if 380 <= f <= 420])
