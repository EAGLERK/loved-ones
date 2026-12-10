import bpy
sc = bpy.context.scene
cam = sc.camera
for f in range(146, 172):
    sc.frame_set(f)
    d = cam.data.dof
    print('CAM', f, tuple(round(x, 4) for x in cam.matrix_world.translation), 'fs', round(d.aperture_fstop, 2), 'fd', round(d.focus_distance, 4), 'lens', round(cam.data.lens, 2), 'clip', cam.data.clip_start, 'exp', round(sc.view_settings.exposure, 3))
print('PS', [(o.name, len(o.particle_systems)) for o in bpy.data.objects if o.particle_systems and 'globe' in (o.users_collection[0].name.lower() if o.users_collection else '')])
