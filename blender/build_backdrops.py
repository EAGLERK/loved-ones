# Renders the still backdrops the interactive screens sit on.
#   table : warm wooden table seen from just off overhead, lamp pool in the middle,
#           fairy lights blurred along the far edge (piping screen)
#   green : deep green cloth with tree lights out of focus all around (unwrap screen)
# blender -b --factory-startup -P build_backdrops.py -- <out_dir> <table|green|newyear> <land|port>
import bpy, math, random, sys, os
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
OUT, WHICH, ORIENT = argv[0], argv[1], argv[2]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
rnd = random.Random(3)


def hexc(h, a=1.0):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return (*[x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c], a)


def node_mat(name):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    return m, m.node_tree, m.node_tree.nodes.get('Principled BSDF')


def emit_mat(name, color, strength):
    m, nt, b = node_mat(name)
    b.inputs['Base Color'].default_value = hexc(color)
    b.inputs['Emission Color'].default_value = hexc(color)
    b.inputs['Emission Strength'].default_value = strength
    return m


def plane(name, size, loc, m, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = (size[0], size[1], 1)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(m)
    return o


def ball(loc, r, m):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=12, ring_count=8)
    o = bpy.context.active_object
    o.data.materials.append(m)
    return o


def wood_surface():
    m, nt, b = node_mat('tabletop')
    N, L = nt.nodes, nt.links
    tc = N.new('ShaderNodeTexCoord')
    mp = N.new('ShaderNodeMapping')
    mp.inputs['Rotation'].default_value = (0, 0, math.radians(90))
    L.new(tc.outputs['Object'], mp.inputs['Vector'])
    br = N.new('ShaderNodeTexBrick')
    br.inputs['Color1'].default_value = hexc('#6a3f22')
    br.inputs['Color2'].default_value = hexc('#5a3319')
    br.inputs['Mortar'].default_value = hexc('#2e180c')
    br.inputs['Scale'].default_value = 1.0
    br.inputs['Mortar Size'].default_value = 0.003
    br.inputs['Brick Width'].default_value = 2.4
    br.inputs['Row Height'].default_value = 0.32
    br.offset = 0.41
    L.new(mp.outputs['Vector'], br.inputs['Vector'])
    wv = N.new('ShaderNodeTexWave')
    wv.inputs['Scale'].default_value = 3.2
    wv.inputs['Distortion'].default_value = 5
    wv.inputs['Detail'].default_value = 8
    wv.inputs['Detail Roughness'].default_value = 0.7
    L.new(mp.outputs['Vector'], wv.inputs['Vector'])
    nz = N.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 60
    nz.inputs['Detail'].default_value = 10
    L.new(mp.outputs['Vector'], nz.inputs['Vector'])
    mx = N.new('ShaderNodeMix')
    mx.data_type = 'RGBA'
    mx.blend_type = 'MULTIPLY'
    mx.inputs['Factor'].default_value = 0.22
    L.new(br.outputs['Color'], mx.inputs[6])
    L.new(wv.outputs['Color'], mx.inputs[7])
    mx2 = N.new('ShaderNodeMix')
    mx2.data_type = 'RGBA'
    mx2.blend_type = 'OVERLAY'
    mx2.inputs['Factor'].default_value = 0.25
    L.new(mx.outputs[2], mx2.inputs[6])
    L.new(nz.outputs['Color'], mx2.inputs[7])
    L.new(mx2.outputs[2], b.inputs['Base Color'])
    rough = N.new('ShaderNodeMapRange')
    rough.inputs['To Min'].default_value = 0.3
    rough.inputs['To Max'].default_value = 0.6
    L.new(nz.outputs['Fac'], rough.inputs['Value'])
    L.new(rough.outputs['Result'], b.inputs['Roughness'])
    bm = N.new('ShaderNodeBump')
    bm.inputs['Strength'].default_value = 0.08
    L.new(br.outputs['Fac'], bm.inputs['Height'])
    L.new(bm.outputs['Normal'], b.inputs['Normal'])
    return m


def cloth(color_a, color_b):
    m, nt, b = node_mat('cloth')
    N, L = nt.nodes, nt.links
    nz = N.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 3
    nz.inputs['Detail'].default_value = 6
    cr = N.new('ShaderNodeValToRGB')
    cr.color_ramp.elements[0].color = hexc(color_a)
    cr.color_ramp.elements[1].color = hexc(color_b)
    L.new(nz.outputs['Fac'], cr.inputs['Fac'])
    L.new(cr.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.95
    for key in ('Sheen Weight',):
        if key in b.inputs:
            b.inputs[key].default_value = 0.6
    fine = N.new('ShaderNodeTexNoise')
    fine.inputs['Scale'].default_value = 400
    bm = N.new('ShaderNodeBump')
    bm.inputs['Strength'].default_value = 0.15
    L.new(fine.outputs['Fac'], bm.inputs['Height'])
    L.new(bm.outputs['Normal'], b.inputs['Normal'])
    return m


def world(color, strength):
    w = bpy.data.worlds.new('w')
    sc.world = w
    try:
        w.use_nodes = True
    except Exception:
        pass
    bg = w.node_tree.nodes.get('Background')
    bg.inputs['Color'].default_value = hexc(color)
    bg.inputs['Strength'].default_value = strength


def camera(loc, look, lens, focus, fstop):
    cd = bpy.data.cameras.new('cam')
    cam = bpy.data.objects.new('cam', cd)
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.location = loc
    cam.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    cd.lens = lens
    cd.sensor_fit = 'HORIZONTAL' if ORIENT == 'land' else 'VERTICAL'
    cd.dof.use_dof = True
    cd.dof.focus_distance = focus
    cd.dof.aperture_fstop = fstop
    cd.dof.aperture_blades = 0
    return cam


def lamp(kind, power, color, loc, size=0.3, look=None, spot=None):
    ld = bpy.data.lights.new('l', kind)
    ld.energy = power
    ld.color = hexc(color)[:3]
    if kind == 'AREA':
        ld.size = size
    else:
        ld.shadow_soft_size = size
    if spot:
        ld.spot_size, ld.spot_blend = spot
    o = bpy.data.objects.new('l', ld)
    o.location = loc
    sc.collection.objects.link(o)
    if look:
        o.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o


def screen_point(cam, u, v, depth):
    """World point that lands at (u, v) on screen (-1..1 each way) at a distance along the view."""
    bpy.context.view_layer.update()
    cd = cam.data
    W, H = (1920, 1080) if ORIENT == 'land' else (1080, 1920)
    if cd.sensor_fit == 'VERTICAL':
        tv = 18 / cd.lens
        th = tv * W / H
    else:
        th = 18 / cd.lens
        tv = th * H / W
    return cam.matrix_world @ Vector((u * th * depth, v * tv * depth, -depth))


def edge_uv():
    """Random screen spot, pushed toward the frame edges."""
    while True:
        u, v = rnd.uniform(-1.05, 1.05), rnd.uniform(-1.05, 1.05)
        if max(abs(u), abs(v)) > 0.62:
            return u, v


warm = emit_mat('fairy', '#ffd9a0', 40)
colours = [emit_mat('f_warm', '#ffcf86', 40), emit_mat('f_red', '#ff5a4a', 28), emit_mat('f_green', '#7fe0a0', 22), emit_mat('f_gold', '#ffc35c', 34)]

if WHICH == 'top':
    # straight-down texture of the same table, evenly lit, for the 3D tabletop on the cake screen
    world('#ffffff', 0.0)
    plane('table', (6, 6), (0, 0, 0), wood_surface())
    sun = bpy.data.lights.new('sun', 'SUN')
    sun.energy = 3.2
    sun.color = hexc('#ffe2c0')[:3]
    so = bpy.data.objects.new('sun', sun)
    sc.collection.objects.link(so)
    so.rotation_euler = (math.radians(8), 0, 0)
    cd = bpy.data.cameras.new('cam')
    cam = bpy.data.objects.new('cam', cd)
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.location = (0, 0, 3)
    cd.type = 'ORTHO'
    cd.ortho_scale = 3.2
    sc.view_settings.exposure = -1.6
elif WHICH == 'table':
    world('#120a06', 0.3)
    plane('table', (6, 6), (0, 0, 0), wood_surface())
    # the lamp pool over the middle of the table
    lamp('SPOT', 300, '#ffcf96', (-0.4, 0.25, 2.3), size=0.6, look=(0, 0.1, 0), spot=(math.radians(62), 1.0))
    lamp('AREA', 25, '#ffd9b0', (0, -1.5, 2.5), size=3, look=(0, 0, 0))
    if ORIENT == 'land':
        cam = camera((0, -1.05, 1.8), (0, 0.05, 0), 30, 2.1, 1.4)
    else:
        cam = camera((0, -0.85, 1.95), (0, 0.1, 0), 30, 2.15, 1.4)
    # fairy lights strung across the top of the frame, well behind the focus so they blur
    for k in range(26):
        u = -1.05 + k * 2.1 / 25 + rnd.uniform(-0.03, 0.03)
        v = 0.9 + math.sin(k * 0.9) * 0.05
        ball(screen_point(cam, u, v, rnd.uniform(2.45, 2.6)), 0.012, emit_mat('fairy_soft', '#ffcf86', 14))
    sc.view_settings.exposure = 0.0
else:
    ny = WHICH == 'newyear'
    world('#04100a' if not ny else '#05081a', 0.08)
    plane('cloth', (8, 8), (0, 0, 0), cloth('#165030', '#0b2d1a') if not ny else cloth('#10173a', '#070c22'))
    lamp('AREA', 120, '#fff0dc', (0.2, -0.3, 2.4), size=1.4, look=(0, 0, 0))
    lamp('AREA', 8, '#cfe8d8' if not ny else '#c8d4ff', (0, 0, 3), size=5)
    pal = [emit_mat('g_warm', '#ffb85c', 3.2), emit_mat('g_warm2', '#ffcf86', 2.6), emit_mat('g_red', '#ff4a3a', 3), emit_mat('g_gold', '#e8a840', 3.2)] if not ny else [emit_mat('n_gold', '#ffc35c', 7), emit_mat('n_white', '#ffe6c0', 5), emit_mat('n_blue', '#7aa8ff', 6)]
    # tree lights all around the frame, far out of focus
    cam = camera((0, -0.35, 2.6), (0, 0.05, 0), 28 if ORIENT == 'land' else 26, 2.6, 1.6)
    for k in range(46):
        u, v = edge_uv()
        ball(screen_point(cam, u, v, rnd.uniform(0.45, 1.1)), rnd.uniform(0.005, 0.01), rnd.choice(pal))

r = sc.render
r.engine = 'BLENDER_EEVEE'
r.resolution_x, r.resolution_y = (1920, 1080) if ORIENT == 'land' else (1080, 1920)
if WHICH == 'top':
    r.resolution_x = r.resolution_y = 2048
r.resolution_percentage = 100
try:
    sc.eevee.taa_render_samples = 64
    sc.eevee.use_raytracing = True
except Exception:
    pass
sc.view_settings.view_transform = 'AgX'
try:
    sc.view_settings.look = 'AgX - Medium High Contrast'
except Exception:
    pass
r.image_settings.file_format = 'JPEG'
r.image_settings.quality = 80
r.filepath = os.path.join(OUT, 'tabletop.jpg' if WHICH == 'top' else f'{WHICH}-{"16x9" if ORIENT == "land" else "9x16"}.jpg')
bpy.ops.render.render(write_still=True)
print('STILL', r.filepath)
