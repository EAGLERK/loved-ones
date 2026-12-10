# Builds the endless snow-globe loop:
# workshop -> push into the globe on the desk -> fly over the village inside ->
# through the window of the shop on the square -> back into the same workshop.
# The workshop really sits inside that shop, so the last frame meets the first.
#
#   blender -b --factory-startup -P build_globe.py -- <out.blend> [portrait]
import bpy, bmesh, math, random, sys
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else '//globe.blend'
PORTRAIT = len(argv) > 1 and argv[1] == 'portrait'

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
rnd = random.Random(7)

FPS = 24
R = 24.0            # radius of the square; house fronts sit on this circle
SW, SD = 11.0, 8.0  # shop width and depth (the workshop is inside it)
ROOM_H = 4.0
DESK_Y = -29.6
DESK_TOP = 0.80
GLOBE_XY = (-0.12, DESK_Y + 0.12)
BASE_H = 0.075
DISC_Z = DESK_TOP + BASE_H            # snow disc of the mini village
SPHERE_R = 0.115
SPHERE_C = Vector((GLOBE_XY[0], GLOBE_XY[1], DISC_Z + 0.048))
VILLAGE_EXTENT = 33.0
MINI_S = 0.094 / VILLAGE_EXTENT        # mini village scale inside the globe
MINI_O = Vector((GLOBE_XY[0], GLOBE_XY[1], DISC_Z))


# ------------------------------------------------------------------ helpers
def hexc(h, a=1.0):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    c = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return (*c, a)


def coll(name, parent=None):
    c = bpy.data.collections.new(name)
    (parent or scene.collection).children.link(c)
    return c


ROOM = coll('Room')
VILLAGE = coll('Village')
# houses on the globe-camera side: in the full village, but left out of the mini copy so the square stays in view
VILLAGE_N = coll('VillageNear')
VFX = coll('VillageFX')
OUTSKIRTS = coll('Outskirts')
GLOBE = coll('Globe')
PROTO = coll('Proto')


def put(o, c):
    for u in list(o.users_collection):
        u.objects.unlink(o)
    c.objects.link(o)
    return o


def principled(m):
    try:
        m.use_nodes = True
    except Exception:
        pass
    return m.node_tree.nodes.get('Principled BSDF')


def setin(node, names, val):
    for n in names if isinstance(names, (list, tuple)) else [names]:
        if n in node.inputs:
            node.inputs[n].default_value = val
            return


_mats = {}


def mat(name, color='#ffffff', rough=0.6, metal=0.0, emit=None, estr=0.0, transm=0.0, coat=0.0, ior=1.45):
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    b = principled(m)
    setin(b, 'Base Color', hexc(color))
    setin(b, 'Roughness', rough)
    setin(b, 'Metallic', metal)
    setin(b, 'IOR', ior)
    if emit:
        setin(b, ['Emission Color', 'Emission'], hexc(emit))
        setin(b, 'Emission Strength', estr)
    if transm:
        setin(b, ['Transmission Weight', 'Transmission'], transm)
        for attr, v in (('use_raytrace_refraction', True), ('thickness_mode', 'SLAB'), ('surface_render_method', 'DITHERED')):
            try:
                setattr(m, attr, v)
            except Exception:
                pass
    if coat:
        setin(b, ['Coat Weight', 'Clearcoat'], coat)
    m.diffuse_color = hexc(color)
    _mats[name] = m
    return m


def tex_mat(name, kind, c1, c2, c3='#000000', scale=(1, 1, 1), rough=0.55, bump=0.15, brick=None, rot=0.0):
    """Procedural wood planks / brick / grain, in object space so it keeps its size."""
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    b = principled(m)
    nt = m.node_tree
    N, L = nt.nodes, nt.links
    tc = N.new('ShaderNodeTexCoord')
    mp = N.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = scale
    mp.inputs['Rotation'].default_value = (0, 0, rot)
    L.new(tc.outputs['Object'], mp.inputs['Vector'])
    if kind in ('planks', 'brick'):
        br = N.new('ShaderNodeTexBrick')
        br.inputs['Color1'].default_value = hexc(c1)
        br.inputs['Color2'].default_value = hexc(c2)
        br.inputs['Mortar'].default_value = hexc(c3)
        o = brick or {}
        br.inputs['Scale'].default_value = o.get('scale', 1.0)
        br.inputs['Mortar Size'].default_value = o.get('mortar', 0.01)
        br.inputs['Brick Width'].default_value = o.get('w', 0.5)
        br.inputs['Row Height'].default_value = o.get('h', 0.25)
        br.offset = o.get('offset', 0.5)
        L.new(mp.outputs['Vector'], br.inputs['Vector'])
        col = br.outputs['Color']
        # wood grain or brick grit on top
        nz = N.new('ShaderNodeTexNoise')
        nz.inputs['Scale'].default_value = 40 if kind == 'brick' else 3
        nz.inputs['Detail'].default_value = 8
        L.new(mp.outputs['Vector'], nz.inputs['Vector'])
        if kind == 'planks':
            wv = N.new('ShaderNodeTexWave')
            wv.inputs['Scale'].default_value = 1.4
            wv.inputs['Distortion'].default_value = 6
            wv.inputs['Detail'].default_value = 4
            L.new(mp.outputs['Vector'], wv.inputs['Vector'])
            mx = N.new('ShaderNodeMix')
            mx.data_type = 'RGBA'
            mx.blend_type = 'MULTIPLY'
            mx.inputs['Factor'].default_value = 0.35
            L.new(col, mx.inputs[6])
            L.new(wv.outputs['Color'], mx.inputs[7])
            col = mx.outputs[2]
        else:
            mx = N.new('ShaderNodeMix')
            mx.data_type = 'RGBA'
            mx.blend_type = 'MULTIPLY'
            mx.inputs['Factor'].default_value = 0.3
            L.new(col, mx.inputs[6])
            L.new(nz.outputs['Color'], mx.inputs[7])
            col = mx.outputs[2]
        L.new(col, b.inputs['Base Color'])
        bm = N.new('ShaderNodeBump')
        bm.inputs['Strength'].default_value = bump
        L.new(br.outputs['Fac'], bm.inputs['Height'])
        L.new(bm.outputs['Normal'], b.inputs['Normal'])
    else:  # 'grain' : plain wood
        wv = N.new('ShaderNodeTexWave')
        wv.inputs['Scale'].default_value = 2.0
        wv.inputs['Distortion'].default_value = 8
        wv.inputs['Detail'].default_value = 6
        L.new(mp.outputs['Vector'], wv.inputs['Vector'])
        cr = N.new('ShaderNodeValToRGB')
        cr.color_ramp.elements[0].color = hexc(c1)
        cr.color_ramp.elements[1].color = hexc(c2)
        L.new(wv.outputs['Fac'], cr.inputs['Fac'])
        L.new(cr.outputs['Color'], b.inputs['Base Color'])
    setin(b, 'Roughness', rough)
    m.diffuse_color = hexc(c1)
    _mats[name] = m
    return m


def snow_mat():
    if 'snow' in _mats:
        return _mats['snow']
    m = bpy.data.materials.new('snow')
    b = principled(m)
    nt = m.node_tree
    setin(b, 'Base Color', hexc('#eef2fa'))
    setin(b, 'Roughness', 0.75)
    setin(b, ['Subsurface Weight'], 0.15)
    nz = nt.nodes.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 6
    bm = nt.nodes.new('ShaderNodeBump')
    bm.inputs['Strength'].default_value = 0.2
    nt.links.new(nz.outputs['Fac'], bm.inputs['Height'])
    nt.links.new(bm.outputs['Normal'], b.inputs['Normal'])
    _mats['snow'] = m
    return m


def obj_from(mesh_name, bm, material, c, loc=(0, 0, 0), smooth=False):
    me = bpy.data.meshes.new(mesh_name)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    o = bpy.data.objects.new(mesh_name, me)
    o.location = loc
    if material:
        if isinstance(material, (list, tuple)):
            for mm in material:
                me.materials.append(mm)
        else:
            me.materials.append(material)
    c.objects.link(o)
    return o


def box(name, size, loc, material, c, rot=0.0, parent=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    o = obj_from(name, bm, material, c, loc)
    o.rotation_euler.z = rot
    if parent:
        o.parent = parent
    return o


def cyl(name, r, h, loc, material, c, seg=24, r2=None, parent=None, smooth=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
    bmesh.ops.translate(bm, vec=(0, 0, h / 2), verts=bm.verts)
    o = obj_from(name, bm, material, c, loc, smooth)
    if parent:
        o.parent = parent
    return o


def sphere(name, r, loc, material, c, sub=2, parent=None):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    o = obj_from(name, bm, material, c, loc, True)
    if parent:
        o.parent = parent
    return o


def empty(name, loc, rz, c):
    e = bpy.data.objects.new(name, None)
    e.location = loc
    e.rotation_euler.z = rz
    c.objects.link(e)
    return e


def light(name, kind, power, color, loc, c, size=0.1, spot=None, rot=None):
    ld = bpy.data.lights.new(name, kind)
    ld.energy = power
    ld.color = hexc(color)[:3]
    if kind in ('POINT', 'SPOT'):
        ld.shadow_soft_size = size
    if kind == 'AREA':
        ld.size = size
    if spot:
        ld.spot_size, ld.spot_blend = spot
    o = bpy.data.objects.new(name, ld)
    o.location = loc
    if rot:
        o.rotation_euler = rot
    c.objects.link(o)
    return o


def aim(o, target):
    d = Vector(target) - o.location
    o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


# ------------------------------------------------------------------ materials
SNOW = snow_mat()
EMIT_WARM = mat('win_warm', '#ffcf8a', emit='#ffb85c', estr=6)
EMIT_WARM2 = mat('win_warm2', '#ffd9a0', emit='#ffc97a', estr=3.5)
WIN_DARK = mat('win_dark', '#1a2233', rough=0.2)
TRIM = mat('trim', '#efe6d4', rough=0.5)
DARK = mat('ironwork', '#16161a', rough=0.4, metal=0.6)
GOLD = mat('gold', '#d6ad62', rough=0.25, metal=1.0)
BRASS = mat('brass', '#c9a052', rough=0.2, metal=1.0)
TIMBER = mat('timber', '#3b2618', rough=0.7)
BULB_WARM = mat('bulb_warm', '#fff1c8', emit='#ffd27a', estr=18)
BULB_RED = mat('bulb_red', '#ff6b5e', emit='#ff4a3a', estr=10)
BULB_GREEN = mat('bulb_green', '#8fe3a8', emit='#55d27f', estr=8)
BULB_BLUE = mat('bulb_blue', '#9fd6ff', emit='#6cc0ff', estr=8)
ORN_RED = mat('orn_red', '#b3121d', rough=0.15, metal=0.4, coat=1)
ORN_GOLD = mat('orn_gold', '#e0b45a', rough=0.15, metal=1)
FLAKE = mat('flake', '#ffffff', emit='#ffffff', estr=1.5)
TREE_GREEN = mat('tree_green', '#1c4a2a', rough=0.85)
TRUNK = mat('trunk', '#4a2e1c', rough=0.9)
WALL_COLOURS = ['#e8dcc0', '#c9b48e', '#a8432f', '#7a3326', '#4d5a6b', '#33503f', '#d6c4a2', '#8a5a37', '#b9a27c', '#5b3a2e']

# instance prototypes (hidden collection) -------------------------------------
proto_bulbs = coll('ProtoBulbs', PROTO)
for i, mm in enumerate([BULB_WARM, BULB_WARM, BULB_WARM, BULB_WARM, BULB_RED, BULB_GREEN]):
    sphere(f'bulb{i}', 0.5, (0, 0, -100), mm, proto_bulbs, sub=1)
proto_warm = coll('ProtoWarm', PROTO)
sphere('bulbw', 0.5, (0, 0, -100), BULB_WARM, proto_warm, sub=1)
proto_orn = coll('ProtoOrn', PROTO)
sphere('ornr', 0.5, (0, 0, -100), ORN_RED, proto_orn, sub=2)
sphere('orng', 0.5, (0, 0, -100), ORN_GOLD, proto_orn, sub=2)
FLAKE_OBJ = sphere('flake', 0.5, (0, 0, -100), FLAKE, PROTO, sub=1)


def scatter(o, name, count, inst_coll, size, seed, rand=0.3):
    mod = o.modifiers.new(name, 'PARTICLE_SYSTEM')
    ps = mod.particle_system
    s = ps.settings
    s.type = 'EMITTER'
    s.count = count
    s.frame_start = s.frame_end = 1
    s.lifetime = 100000
    s.emit_from = 'FACE'
    s.distribution = 'RAND'
    s.use_modifier_stack = True
    s.physics_type = 'NO'
    s.render_type = 'COLLECTION'
    s.instance_collection = inst_coll
    s.use_collection_pick_random = True
    s.particle_size = size
    s.size_random = rand
    ps.seed = seed
    try:
        s.display_method = 'NONE'
    except Exception:
        pass
    return ps


def make_tree(name, height, radius, c, loc, n_bulbs, n_orn, bulb_size, seed, warm_only=False):
    bm = bmesh.new()
    tiers = 7
    for i in range(tiers):
        f = i / tiers
        r1 = radius * (1 - f * 0.86)
        h = height * 0.30
        z0 = height * (0.08 + f * 0.70)
        geom = bmesh.ops.create_cone(bm, cap_ends=True, segments=40, radius1=r1, radius2=0.0, depth=h)
        bmesh.ops.translate(bm, vec=(0, 0, z0 + h / 2), verts=geom['verts'])
    o = obj_from(name, bm, TREE_GREEN, c, loc)
    sub = o.modifiers.new('sub', 'SUBSURF')
    sub.subdivision_type = 'SIMPLE'
    sub.levels = sub.render_levels = 2
    tx = bpy.data.textures.new(name + '_clouds', 'CLOUDS')
    tx.noise_scale = max(0.05, height * 0.035)
    dp = o.modifiers.new('fluff', 'DISPLACE')
    dp.texture = tx
    dp.strength = height * 0.05
    dp.mid_level = 0.45
    trunk = cyl(name + '_trunk', radius * 0.1, height * 0.12, loc, TRUNK, c)
    scatter(o, 'lights', n_bulbs, proto_warm if warm_only else proto_bulbs, bulb_size, seed)
    scatter(o, 'ornaments', n_orn, proto_orn, bulb_size * 2.2, seed + 1)
    star = sphere(name + '_star', height * 0.035, (loc[0], loc[1], loc[2] + height * 1.02), mat('star', '#ffe7a8', emit='#ffd36b', estr=4), c, sub=1)
    star.scale = (1, 0.35, 1.25)
    return o


# ------------------------------------------------------------------ village
def gable_roof(name, w, d, h, rh, wall_mat, c, parent, over=0.35):
    """Pitched roof with the ridge running front to back (gable faces the square)."""
    bm = bmesh.new()
    W, D = w / 2 + over, d / 2 + over
    v = [bm.verts.new(p) for p in [(-W, -D, h), (W, -D, h), (W, D, h), (-W, D, h), (0, -D, h + rh), (0, D, h + rh)]]
    f1 = bm.faces.new([v[0], v[4], v[5], v[3]])
    f2 = bm.faces.new([v[1], v[2], v[5], v[4]])
    g1 = bm.faces.new([v[0], v[1], v[4]])
    g2 = bm.faces.new([v[2], v[3], v[5]])
    bm.faces.new([v[0], v[3], v[2], v[1]])
    for f in (g1, g2):
        f.material_index = 1
    # give the snow some thickness
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.25)
    o = obj_from(name, bm, [SNOW, wall_mat], c)
    o.parent = parent
    return o


def windows(parent, c, w, h, d, floors_from, rng, door=True, back=True, col_w=1.3):
    cols = max(1, int((w - 0.8) / col_w))
    floors = max(1, int((h - floors_from) / 2.6))
    for side in ((1, 0),) + (((-1, math.pi),) if back else ()):
        s, rz = side
        for fl in range(floors):
            z = floors_from + 0.9 + fl * 2.6
            for k in range(cols):
                x = (k - (cols - 1) / 2) * (w - 1.0) / max(1, cols)
                if door and fl == 0 and k == cols // 2 and s == 1 and floors_from < 0.5:
                    box('door', (0.95, 0.12, 2.0), (x, s * (d / 2 + 0.02), 1.0), mat('door_' + str(rng.randint(0, 2)), rng.choice(['#5b1c1c', '#2b3d2f', '#3a2618']), 0.5), c, parent=parent)
                    continue
                lit = rng.random() > 0.22
                box('win', (0.72, 0.06, 1.15), (x, s * (d / 2 + 0.03), z), EMIT_WARM if lit and rng.random() > 0.5 else (EMIT_WARM2 if lit else WIN_DARK), c, parent=parent)
                box('sill', (0.9, 0.18, 0.1), (x, s * (d / 2 + 0.09), z - 0.62), SNOW, c, parent=parent)
                box('lintel', (0.86, 0.1, 0.1), (x, s * (d / 2 + 0.06), z + 0.62), TRIM, c, parent=parent)


def house(i, ang, rng, c, w=None, d=None, h=None, tower=False, ring=R):
    w = w or rng.uniform(7.0, 9.2)
    d = d or rng.uniform(7.5, 9.5)
    h = h or rng.uniform(6.5, 11.5)
    if tower:
        w, d, h = 6.0, 6.0, 19.0
    cx, cy = math.cos(ang) * (ring + d / 2), math.sin(ang) * (ring + d / 2)
    e = empty(f'house{i}', (cx, cy, 0), ang + math.pi / 2, c)
    wall = mat(f'wall{i % len(WALL_COLOURS)}', WALL_COLOURS[i % len(WALL_COLOURS)], 0.85)
    box('body', (w, d, h), (0, 0, h / 2), wall, c, parent=e)
    gable_roof('roof', w, d, h, 2.6 if not tower else 5.5, wall, c, e)
    windows(e, c, w, h, d, 0.0, rng)
    if not tower and rng.random() > 0.45:  # half-timbering
        for k in range(5):
            x = -w / 2 + 0.3 + k * (w - 0.6) / 4
            box('beam', (0.18, 0.08, h - 2.8), (x, d / 2 + 0.05, 2.8 + (h - 2.8) / 2), TIMBER, c, parent=e)
        for z in (2.8, h - 0.15):
            box('beamh', (w, 0.08, 0.18), (0, d / 2 + 0.05, z), TIMBER, c, parent=e)
    if not tower and rng.random() > 0.35:
        box('chimney', (0.7, 0.7, 2.4), (w * 0.22, -d * 0.2, h + 1.8), mat('chim', '#5a2e22', 0.9), c, parent=e)
        box('chimsnow', (0.8, 0.8, 0.15), (w * 0.22, -d * 0.2, h + 3.05), SNOW, c, parent=e)
    if tower:
        clock = cyl('clock', 1.3, 0.12, (0, d / 2 + 0.02, h - 3.2), mat('clockface', '#f6ecd2', emit='#ffe2a8', estr=1.4), c, seg=40, parent=e)
        clock.rotation_euler.x = math.pi / 2
        for k in range(12):
            a = k / 12 * math.tau
            box('tick', (0.08, 0.05, 0.3), (math.cos(a) * 1.05, d / 2 + 0.16, h - 3.2 + math.sin(a) * 1.05), DARK, c, parent=e).rotation_euler.y = -a + math.pi / 2
        hand = box('hand', (0.08, 0.05, 0.9), (0.0, d / 2 + 0.18, h - 3.2 + 0.42), DARK, c, parent=e)
        hand2 = box('hand2', (0.65, 0.05, 0.08), (0.3, d / 2 + 0.18, h - 3.2), DARK, c, parent=e)
    # snow along the base
    box('drift', (w + 0.4, 0.9, 0.25), (0, d / 2 + 0.3, 0.06), SNOW, c, parent=e)
    return e


def shop(c):
    """The workshop's own building: green shopfront, display window, red door."""
    y0 = -R  # facade plane
    e = empty('shop', (0, y0, 0), 0, c)
    green = mat('shop_green', '#1f3b2b', 0.45, coat=0.4)
    cream = mat('shop_cream', '#e8dcc0', 0.85)
    T = 0.3
    # facade around the display window opening x[-2,2] z[0.8,3.4]
    for (sx, sz, x, z, m) in [
        (3.5, 4.2, -3.75, 2.1, green), (3.5, 4.2, 3.75, 2.1, green),
        (4.0, 0.8, 0, 0.4, green), (4.0, 0.8, 0, 3.8, green),
        (SW, SD_H - 4.2, 0, 4.2 + (SD_H - 4.2) / 2, cream),
    ]:
        box('facade', (sx, T, sz), (x, -T / 2, z), m, c, parent=e)
    # window frame and mullions (the camera flies through the centre pane)
    for x in (-2.0, -0.7, 0.7, 2.0):
        box('mullion', (0.1, 0.16, 2.6), (x, 0.02, 2.1), mat('gilt', '#c9a35a', 0.3, metal=0.8), c, parent=e)
    for z in (0.8, 3.4, 2.95):
        box('transom', (4.1, 0.16, 0.09), (0, 0.02, z), mat('gilt', '#c9a35a', 0.3, metal=0.8), c, parent=e)
    # door with wreath
    box('door', (1.1, 0.1, 2.3), (3.75, 0.05, 1.15), mat('shop_door', '#9d1c22', 0.35, coat=0.6), c, parent=e)
    box('doorknob', (0.08, 0.08, 0.08), (3.4, 0.12, 1.15), GOLD, c, parent=e)
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, cap_ends=False, radius=0.34, segments=24)
    wr_ = obj_from('wreath', bm, TREE_GREEN, c)
    wr_.parent = e
    wr_.location = (3.75, 0.14, 1.75)
    wr_.rotation_euler.x = math.pi / 2
    sk = wr_.modifiers.new('skin', 'SKIN')
    for v in wr_.data.skin_vertices[0].data:
        v.radius = (0.11, 0.11)
    wr_.modifiers.new('sub', 'SUBSURF').levels = 1
    scatter(wr_, 'berries', 40, proto_orn, 0.05, 3, 0.2)
    # sign board
    box('signboard', (7.0, 0.12, 0.7), (-0.4, 0.06, 4.6), green, c, parent=e)
    fc = bpy.data.curves.new('sign', 'FONT')
    fc.body = 'LOVED ONES'
    fc.align_x = 'CENTER'
    fc.size = 0.46
    fc.extrude = 0.015
    t = bpy.data.objects.new('signtext', fc)
    t.data.materials.append(mat('signgold', '#f0cf86', 0.25, metal=1.0, emit='#ffd890', estr=0.6))
    c.objects.link(t)
    t.parent = e
    t.location = (-0.4, 0.13, 4.45)
    t.rotation_euler = (math.pi / 2, 0, math.pi)
    # side walls, roof, back
    for x in (-SW / 2, SW / 2):
        box('side', (T, SD, SD_H), (x - math.copysign(T / 2, x), -SD / 2, SD_H / 2), cream, c, parent=e)
    # the back of the shop is the workshop's own (thick) back wall, which has the window
    gr = gable_roof('shoproof', SW, SD, SD_H, 3.0, cream, c, None)
    gr.parent = e
    gr.location = (0, -SD / 2, 0)
    gr.rotation_euler.z = 0
    # upper floor windows
    for x in (-3.4, -1.1, 1.1, 3.4):
        box('upwin', (0.8, 0.06, 1.25), (x, 0.03, 6.4), EMIT_WARM if x != 1.1 else WIN_DARK, c, parent=e)
        box('upsill', (1.0, 0.18, 0.1), (x, 0.09, 5.73), SNOW, c, parent=e)
    box('drift', (SW + 0.4, 0.9, 0.25), (0, 0.3, 0.06), SNOW, c, parent=e)
    box('awning_snow', (7.2, 0.5, 0.1), (-0.4, 0.3, 5.0), SNOW, c, parent=e)
    return e


SD_H = 8.0  # shop height


def string_lights(c, a, b, n, sag, size, mats, prefix):
    pts = []
    for k in range(n + 1):
        t = k / n
        p = Vector(a).lerp(Vector(b), t)
        p.z -= math.sin(t * math.pi) * sag
        pts.append(p)
    for k, p in enumerate(pts):
        sphere(f'{prefix}{k}', size, p, mats[k % len(mats)], c, sub=1)
    # the wire
    cu = bpy.data.curves.new(prefix + 'wire', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = size * 0.12
    sp = cu.splines.new('POLY')
    sp.points.add(len(pts) - 1)
    for k, p in enumerate(pts):
        sp.points[k].co = (*p, 1)
    w = bpy.data.objects.new(prefix + 'wire', cu)
    w.data.materials.append(DARK)
    c.objects.link(w)


def build_village():
    rng = random.Random(11)
    g = cyl('ground', VILLAGE_EXTENT, 0.4, (0, 0, -0.4), SNOW, VILLAGE, seg=96)
    # cobbled square peeking through the snow
    shop(VILLAGE)
    slots = 14
    for k in range(1, slots):
        a = -math.pi / 2 + k * math.tau / slots
        house(k, a, rng, VILLAGE_N if k in (6, 7, 8) else VILLAGE, tower=(k == 10))
    make_tree('village_tree', 11.5, 3.6, VILLAGE, (0, 0, 0), 900, 120, 0.12, 21)
    # lamp posts around the square, none on the camera's line to the shop
    for k in range(8):
        a = math.radians(22.5 + 45 * k)
        p = Vector((math.cos(a) * 14, math.sin(a) * 14, 0))
        cyl('post', 0.09, 3.2, p, DARK, VILLAGE, seg=12)
        box('lantern', (0.34, 0.34, 0.45), p + Vector((0, 0, 3.4)), mat('lantern', '#fff1cf', emit='#ffc878', estr=12), VILLAGE)
        box('lantern_cap', (0.5, 0.5, 0.1), p + Vector((0, 0, 3.68)), SNOW, VILLAGE)
        light(f'lamp{k}', 'POINT', 450, '#ffc27a', p + Vector((0, 0, 3.3)), VFX, size=0.2)
    # strings of lights from the tree top out to the houses
    for k in range(10):
        a = -math.pi / 2 + (k + 0.5) * math.tau / 10
        b = (math.cos(a) * (R - 0.2), math.sin(a) * (R - 0.2), 5.6)
        string_lights(VILLAGE, (0, 0, 10.6), b, 26, 1.6, 0.09, [BULB_WARM, BULB_WARM, BULB_WARM, BULB_RED], f'str{k}_')
    # shopfront garland lights
    string_lights(VILLAGE, (-5.3, -R + 0.25, 4.15), (5.3, -R + 0.25, 4.15), 34, 0.35, 0.07, [BULB_WARM], 'shopstr')
    light('tree_glow', 'POINT', 3500, '#ffc483', (0, 0, 5.5), VFX, size=2.0)
    for k in range(3):
        a = k * math.tau / 3 + 0.4
        light(f'square_fill{k}', 'POINT', 2200, '#ffcf96', (math.cos(a) * 9, math.sin(a) * 9, 5), VFX, size=1.0)


def build_outskirts():
    rng = random.Random(5)
    big = cyl('snowfield', 260, 0.2, (0, 0, -0.42), SNOW, OUTSKIRTS, seg=64)
    for k in range(16):
        a = rng.uniform(0, math.tau)
        house(100 + k, a, rng, OUTSKIRTS, ring=rng.uniform(44, 60))
    for k in range(120):
        a = rng.uniform(0, math.tau)
        rr = rng.uniform(62, 140)
        hgt = rng.uniform(7, 16)
        cyl('pine', hgt * 0.32, hgt, (math.cos(a) * rr, math.sin(a) * rr, 0), mat('pine', '#14301f', 0.9), OUTSKIRTS, seg=10, r2=0.0)


# ------------------------------------------------------------------ workshop
def build_room():
    c = ROOM
    # inner faces of the room; walls are built outward from these so nothing overlaps the shop shell
    y_front = -R - 0.45
    y_back = -R - SD + 0.45
    xl, xr = -SW / 2 + 0.45, SW / 2 - 0.45
    depth = y_front - y_back
    cy = (y_front + y_back) / 2
    floor = tex_mat('floor_planks', 'planks', '#a5622f', '#86492a', '#3a2012', (1, 1, 1), 0.4, 0.1, {'scale': 1.0, 'mortar': 0.004, 'w': 1.9, 'h': 0.19, 'offset': 0.37}, rot=math.pi / 2)
    box('floor', (xr - xl + 0.3, depth + 0.5, 0.05), (0, cy, 0.0), floor, c)
    cream = mat('room_cream', '#e9dcc1', 0.9)
    wains = mat('wainscot', '#1e3a2a', 0.5, coat=0.3)
    box('ceiling', (xr - xl, depth, 0.1), (0, cy, ROOM_H + 0.05), mat('ceiling', '#d9cbb0', 0.9), c)
    for k in range(5):
        box('beam', (xr - xl, 0.22, 0.26), (0, y_back + 0.6 + k * (depth - 1.2) / 4, ROOM_H - 0.12), tex_mat('beamwood', 'grain', '#4a2e1a', '#2e1a0e', scale=(1, 6, 1)), c)
    # back wall with a window opening x[-1.55,0.95] z[1.55,3.45]
    wx0, wx1, wz0, wz1 = -1.55, 0.95, 1.55, 3.45
    t = 0.45
    yb = y_back - t / 2
    for (sx, sz, x, z) in [
        (wx0 - xl, ROOM_H, (xl + wx0) / 2, ROOM_H / 2), (xr - wx1, ROOM_H, (wx1 + xr) / 2, ROOM_H / 2),
        (wx1 - wx0, wz0, (wx0 + wx1) / 2, wz0 / 2), (wx1 - wx0, ROOM_H - wz1, (wx0 + wx1) / 2, (wz1 + ROOM_H) / 2),
    ]:
        box('backwall', (sx, t, sz), (x, yb, z), cream, c)
    # window frame + mullions
    for k in range(5):
        x = wx0 + k * (wx1 - wx0) / 4
        box('wmul', (0.07 if 0 < k < 4 else 0.12, 0.14, wz1 - wz0), (x, y_back + 0.02, (wz0 + wz1) / 2), TRIM, c)
    for k in range(4):
        z = wz0 + k * (wz1 - wz0) / 3
        box('wtran', (wx1 - wx0 + 0.12, 0.14, 0.07 if 0 < k < 3 else 0.12), ((wx0 + wx1) / 2, y_back + 0.02, z), TRIM, c)
    box('wsill', (wx1 - wx0 + 0.4, 0.3, 0.07), ((wx0 + wx1) / 2, y_back + 0.14, wz0 - 0.05), TRIM, c)
    # side walls
    t = 0.12
    for x, nm in ((xl, 'lwall'), (xr, 'rwall')):
        box(nm, (t, depth + 0.9, ROOM_H), (x + math.copysign(t / 2, x), cy, ROOM_H / 2), cream, c)
    # front wall (inside face of the shopfront) around the display window
    yf = y_front + t / 2
    for (sx, sz, x, z) in [((-2.0) - xl, ROOM_H, (xl - 2.0) / 2, ROOM_H / 2), (xr - 2.0, ROOM_H, (2.0 + xr) / 2, ROOM_H / 2),
                           (4.0, 0.8, 0, 0.4), (4.0, ROOM_H - 3.4, 0, (3.4 + ROOM_H) / 2)]:
        box('frontwall', (sx, t, sz), (x, yf, z), cream, c)
    # wainscot on back and side walls
    WH = 1.25
    box('wains_back', (xr - xl, 0.05, WH), (0, y_back + 0.03, WH / 2), wains, c)
    box('rail_back', (xr - xl, 0.09, 0.07), (0, y_back + 0.05, WH), mat('rail', '#152a1e', 0.4), c)
    for x in (xl, xr):
        box('wains_side', (0.05, depth, WH), (x - math.copysign(0.025, x), cy, WH / 2), wains, c)
    for k in range(9):  # raised panels
        x = xl + 0.6 + k * (xr - xl - 1.2) / 8
        box('panel', (0.9, 0.03, 0.75), (x, y_back + 0.065, 0.62), mat('panel', '#25463a', 0.45, coat=0.3), c)

    # fireplace on the left wall
    fy = y_back + 2.6
    brick = tex_mat('brick', 'brick', '#8c3b26', '#a24a2f', '#cbbca7', (1, 1, 1), 0.9, 0.25, {'scale': 4.0, 'mortar': 0.02, 'w': 0.5, 'h': 0.25})
    fx = xl + 0.45
    box('chimney_breast', (0.9, 2.6, ROOM_H), (fx, fy, ROOM_H / 2), brick, c)
    box('firebox', (0.6, 1.2, 1.0), (fx + 0.2, fy, 0.5), mat('soot', '#0c0806', 0.95), c)
    box('hearth', (1.4, 2.8, 0.12), (fx + 0.3, fy, 0.06), mat('hearth', '#3b3530', 0.7), c)
    box('mantel', (1.25, 2.9, 0.14), (fx + 0.15, fy, 1.42), tex_mat('mantelwood', 'grain', '#5a341c', '#3a1f10', scale=(1, 5, 1)), c)
    for k in range(5):  # fire
        sphere('flame', rnd.uniform(0.07, 0.13), (fx + 0.25, fy - 0.3 + k * 0.15, 0.22 + rnd.uniform(0, 0.1)), mat('fire', '#ffb347', emit='#ff7a1a', estr=30), c, sub=1)
    box('logs', (0.25, 0.8, 0.14), (fx + 0.25, fy, 0.16), TRUNK, c)
    light('fire', 'POINT', 260, '#ff8a3a', (fx + 0.6, fy, 0.45), c, size=0.3)
    # wreath on the chimney breast
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, cap_ends=False, radius=0.36, segments=28)
    w = obj_from('room_wreath', bm, TREE_GREEN, c, (fx + 0.47, fy, 2.4))
    w.rotation_euler.y = math.pi / 2
    w.modifiers.new('skin', 'SKIN')
    for v in w.data.skin_vertices[0].data:
        v.radius = (0.1, 0.1)
    w.modifiers.new('sub', 'SUBSURF').levels = 1
    scatter(w, 'berries', 50, proto_orn, 0.045, 4, 0.2)
    sphere('bow', 0.08, (fx + 0.5, fy, 2.05), mat('ribbon_red', '#b3121d', 0.4), c)
    for k in range(3):  # stockings
        y = fy - 0.8 + k * 0.8
        box('stocking', (0.08, 0.2, 0.42), (fx + 0.62, y, 1.12), mat('stocking' + str(k), ['#b3121d', '#2c5a3a', '#b3121d'][k], 0.8), c)
        box('stocking_cuff', (0.09, 0.22, 0.09), (fx + 0.62, y, 1.33), mat('cuff', '#f2ece0', 0.9), c)
        box('stocking_toe', (0.08, 0.3, 0.12), (fx + 0.62, y - 0.06, 0.95), mat('stocking' + str(k), '#b3121d'), c)

    # shelves of toys on the back wall, left of the window
    shelf = tex_mat('shelfwood', 'grain', '#6b4325', '#4a2c16', scale=(1, 6, 1))
    toy_mats = [mat('toy_red', '#b3121d', 0.4, coat=0.5), mat('toy_green', '#2c5a3a', 0.4, coat=0.5), GOLD, mat('toy_blue', '#2f4f7a', 0.4, coat=0.5), mat('toy_cream', '#efe6d4', 0.5)]
    for k, z in enumerate((2.0, 2.6, 3.2)):
        box('shelf', (2.9, 0.3, 0.05), (-3.35, y_back + 0.16, z), shelf, c)
        x = -4.65
        while x < -2.05:
            s = rnd.uniform(0.12, 0.26)
            m = rnd.choice(toy_mats)
            if rnd.random() > 0.5:
                cyl('toy', s * 0.45, s, (x, y_back + 0.16, z + 0.025), m, c, seg=16)
            else:
                box('toy', (s, s * 0.8, s), (x, y_back + 0.16, z + 0.025 + s / 2), m, c)
            x += s + rnd.uniform(0.05, 0.15)
    # tool rack right of the window
    box('rack', (1.6, 0.04, 1.0), (2.1, y_back + 0.04, 2.3), mat('pegboard', '#c4a678', 0.8), c)
    for k in range(9):
        box('tool', (0.04, 0.03, rnd.uniform(0.3, 0.6)), (1.45 + k * 0.16, y_back + 0.08, 2.3), rnd.choice([DARK, BRASS, TIMBER]), c)
    # framed picture
    box('frame', (0.7, 0.04, 0.5), (3.6, y_back + 0.04, 2.5), GOLD, c)
    box('picture', (0.6, 0.05, 0.4), (3.6, y_back + 0.05, 2.5), mat('picture', '#3f5a6e', 0.7), c)

    # the tree in the corner
    make_tree('room_tree', 3.3, 1.25, c, (xr - 1.45, y_back + 1.5, 0.0), 380, 70, 0.028, 33, warm_only=True)
    light('room_tree_glow', 'POINT', 120, '#ffc27a', (xr - 1.6, y_back + 2.1, 1.6), c, size=0.8)
    for k in range(5):
        s = rnd.uniform(0.25, 0.45)
        gx = xr - 1.45 + rnd.uniform(-1.0, 0.8)
        gy = y_back + 1.5 + rnd.uniform(0.6, 1.4)
        box('gift', (s, s * 0.9, s * 0.7), (gx, gy, s * 0.35), rnd.choice(toy_mats[:4]), c, rot=rnd.uniform(0, 1))

    # desk
    dk = tex_mat('desktop', 'grain', '#a8683a', '#7a4422', scale=(0.6, 3, 1), rough=0.35)
    dbody = mat('desk_body', '#24382c', 0.45, coat=0.4)
    box('desk_top', (2.7, 1.25, 0.06), (0, DESK_Y, DESK_TOP - 0.03), dk, c)
    box('desk_pedL', (0.75, 1.1, DESK_TOP - 0.06), (-0.92, DESK_Y, (DESK_TOP - 0.06) / 2), dbody, c)
    box('desk_pedR', (0.75, 1.1, DESK_TOP - 0.06), (0.92, DESK_Y, (DESK_TOP - 0.06) / 2), dbody, c)
    box('desk_modesty', (1.1, 0.04, 0.5), (0, DESK_Y + 0.5, 0.5), dbody, c)
    for x in (-0.92, 0.92):
        for k in range(3):
            box('drawer', (0.62, 0.02, 0.2), (x, DESK_Y + 0.56, 0.17 + k * 0.24), mat('drawer', '#2b4535', 0.4, coat=0.4), c)
            box('pull', (0.12, 0.03, 0.025), (x, DESK_Y + 0.575, 0.2 + k * 0.24), BRASS, c)
    box('chair_seat', (0.55, 0.5, 0.07), (0, DESK_Y - 0.95, 0.5), mat('leather', '#5a1e18', 0.5), c)
    box('chair_back', (0.55, 0.07, 0.6), (0, DESK_Y - 1.2, 0.82), mat('leather', '#5a1e18', 0.5), c)
    # desk lamp: black shade on an arm, pooling light on the desk
    L0 = Vector((-0.95, DESK_Y - 0.3, DESK_TOP))
    cyl('lamp_base', 0.13, 0.04, L0, DARK, c)
    arm = box('lamp_arm', (0.03, 0.03, 0.85), L0 + Vector((0.1, 0.05, 0.42)), DARK, c)
    arm.rotation_euler.y = 0.4
    sh = cyl('lamp_shade', 0.2, 0.22, L0 + Vector((0.42, 0.12, 0.78)), mat('shade', '#121212', 0.35, metal=0.4), c, r2=0.05, seg=32)
    sh.rotation_euler.y = math.radians(150)
    sphere('lamp_bulb', 0.05, L0 + Vector((0.46, 0.12, 0.72)), mat('lamp_bulb', '#fff4dc', emit='#ffd9a0', estr=9), c)
    sp = light('desk_lamp', 'SPOT', 220, '#ffd2a0', L0 + Vector((0.46, 0.12, 0.7)), c, size=0.06, spot=(math.radians(95), 0.6))
    sp.data.specular_factor = 0.25
    bpy.data.objects['lamp_bulb'].visible_glossy = False
    global DESK_SPOT
    DESK_SPOT = sp

    # things on the desk
    papers = mat('paper', '#f3eee3', 0.9)
    for k in range(3):
        box('paper', (0.3, 0.42, 0.002), (0.75 + k * 0.03, DESK_Y + 0.15 - k * 0.02, DESK_TOP + 0.001 + k * 0.002), papers, c, rot=rnd.uniform(-0.3, 0.3))
    for k in range(8):  # tools laid out
        box('tool', (0.025, 0.2, 0.02), (-0.5 + k * 0.06, DESK_Y + 0.38, DESK_TOP + 0.01), rnd.choice([DARK, BRASS, mat('toolred', '#a8242c', 0.4)]), c, rot=rnd.uniform(-0.1, 0.1))
    # nutcracker
    nx, ny = -0.45, DESK_Y + 0.0
    cyl('nc_boots', 0.04, 0.06, (nx, ny, DESK_TOP), DARK, c)
    cyl('nc_legs', 0.035, 0.1, (nx, ny, DESK_TOP + 0.06), mat('nc_white', '#efe6d4', 0.5), c)
    cyl('nc_body', 0.045, 0.12, (nx, ny, DESK_TOP + 0.16), mat('nc_red', '#b3121d', 0.4, coat=0.6), c)
    cyl('nc_belt', 0.047, 0.015, (nx, ny, DESK_TOP + 0.17), GOLD, c)
    sphere('nc_head', 0.035, (nx, ny, DESK_TOP + 0.31), mat('nc_face', '#e8c4a0', 0.6), c)
    cyl('nc_hat', 0.038, 0.1, (nx, ny, DESK_TOP + 0.33), mat('nc_black', '#111111', 0.5), c)
    # toy train
    tx, ty = 1.0, DESK_Y - 0.25
    box('train_cab', (0.12, 0.1, 0.11), (tx - 0.08, ty, DESK_TOP + 0.085), mat('toy_red'), c)
    cyl('train_boiler', 0.04, 0.16, (tx + 0.02, ty, DESK_TOP + 0.07), mat('toy_red'), c).rotation_euler.y = math.pi / 2
    cyl('train_stack', 0.015, 0.05, (tx + 0.08, ty, DESK_TOP + 0.1), DARK, c)
    for k in range(3):
        w_ = cyl('wheel', 0.03, 0.12, (tx - 0.1 + k * 0.08, ty - 0.06, DESK_TOP + 0.03), DARK, c)
        w_.rotation_euler.x = math.pi / 2
    # books
    for k in range(4):
        box('book', (0.36 - k * 0.02, 0.26, 0.05), (1.05, DESK_Y + 0.25, DESK_TOP + 0.025 + k * 0.05), toy_mats[k % 4], c, rot=0.1 * k)
    # a pot of brushes
    cyl('pot', 0.05, 0.12, (-0.75, DESK_Y + 0.3, DESK_TOP), mat('pot', '#2f4f7a', 0.3, coat=1), c)

    # room lights
    light('ceiling_soft', 'AREA', 70, '#ffdcb0', (0, cy, ROOM_H - 0.3), c, size=4.5, rot=(0, 0, 0))
    light('window_moon', 'AREA', 60, '#8fb0ff', ((wx0 + wx1) / 2, y_back + 0.5, (wz0 + wz1) / 2), c, size=2.0, rot=(math.radians(-90), 0, 0))
    light('front_fill', 'POINT', 80, '#ffd6a8', (0, y_front - 1.0, 2.6), c, size=1.0)


def build_globe():
    c = GLOBE
    gx, gy = GLOBE_XY
    cyl('globe_base', 0.105, BASE_H - 0.012, (gx, gy, DESK_TOP), tex_mat('globewood', 'grain', '#4a2a16', '#2b170b', scale=(8, 8, 8), rough=0.3), c, seg=64, r2=0.096)
    # the ring's top sits 2 mm under the snow disc: level with it, the two surfaces fought over
    # every pixel and the square flashed between snow and polished brass from frame to frame
    ring = cyl('globe_ring', 0.098, 0.012, (gx, gy, DESK_TOP + BASE_H - 0.014), BRASS, c, seg=64)
    cyl('globe_foot', 0.112, 0.012, (gx, gy, DESK_TOP), BRASS, c, seg=64)
    gm = bpy.data.materials.new('globe_glass')
    gb = principled(gm)
    setin(gb, 'Base Color', hexc('#eef4ff'))
    setin(gb, 'Roughness', 0.03)
    setin(gb, ['Coat Weight'], 1.0)
    setin(gb, 'Alpha', 0.1)
    for attr, v in (('surface_render_method', 'BLENDED'), ('use_backface_culling', True), ('use_transparency_overlap', False)):
        try:
            setattr(gm, attr, v)
        except Exception:
            pass
    glass = sphere('globe_glass', SPHERE_R, SPHERE_C, gm, c, sub=5)
    # the village, shrunk, standing on the snow disc
    inst = bpy.data.objects.new('mini_village', None)
    inst.instance_type = 'COLLECTION'
    inst.instance_collection = VILLAGE
    inst.location = MINI_O
    inst.scale = (MINI_S,) * 3
    c.objects.link(inst)
    # snow floating in the water
    em = sphere('globe_snow_emitter', SPHERE_R * 0.85, SPHERE_C, None, c, sub=2)
    em.hide_render = True
    mod = em.modifiers.new('snow', 'PARTICLE_SYSTEM')
    s = mod.particle_system.settings
    s.count = 500
    s.frame_start, s.frame_end = -400, 700
    s.lifetime = 900
    s.emit_from = 'VOLUME'
    s.normal_factor = 0
    s.effector_weights.gravity = 0.004
    s.brownian_factor = 0.004
    s.render_type = 'OBJECT'
    s.instance_object = FLAKE_OBJ
    s.particle_size = 0.0022
    s.size_random = 0.5
    try:
        em.show_instancer_for_render = False
    except Exception:
        pass
    light('globe_inner', 'POINT', 0.5, '#ffd8a0', SPHERE_C + Vector((0, 0.02, 0.085)), c, size=0.02)


def village_snow():
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=60)
    em = obj_from('snow_emitter', bm, None, VFX, (0, -10, 34))
    em.rotation_euler.x = math.pi  # normals point down
    em.hide_render = True
    try:
        em.show_instancer_for_render = False
    except Exception:
        pass
    mod = em.modifiers.new('snow', 'PARTICLE_SYSTEM')
    s = mod.particle_system.settings
    s.count = 26000
    s.frame_start, s.frame_end = -1100, 700
    s.lifetime = 1300
    s.normal_factor = 0.9
    s.factor_random = 0.2
    s.effector_weights.gravity = 0.0
    s.brownian_factor = 0.25
    s.render_type = 'OBJECT'
    s.instance_object = FLAKE_OBJ
    s.particle_size = 0.07
    s.size_random = 0.6


# ------------------------------------------------------------------ camera path
def mini_to_world(p):
    # the full-size village stands at the world origin
    return (Vector(p) - MINI_O) / MINI_S


T_CUT = 7.0
G = SPHERE_C.copy()
room_keys = [  # (time, position, look-at, focal length)
    (0.0, (0.0, -R - 0.75, 2.3), (0.0, -R - 5.6, 0.95), 17),
    (2.6, (-0.25, -R - 2.6, 1.7), (-0.15, -R - 5.4, 0.95), 22),
    (5.0, (G.x + 0.05, G.y + 0.6, G.z + 0.22), (G.x, G.y, G.z - 0.02), 30),
    (T_CUT, (G.x, G.y + 0.17, G.z + 0.06), (G.x, G.y, G.z - 0.035), 34),
]
cut_pos = mini_to_world(room_keys[-1][1])
cut_look = mini_to_world(room_keys[-1][2])
village_keys = [
    (T_CUT, tuple(cut_pos), tuple(cut_look), 34),
    (10.0, (30.0, 30.0, 22.0), (0, 0, 3.5), 30),
    (13.0, (19.0, -1.5, 11.0), (0, 0, 5.0), 28),  # inside the ring of houses, clear of the roofs
    (15.6, (11.5, -10.5, 4.2), (1.5, -15.0, 3.6), 26),  # already turning toward the shop so the pan stays slow
    (18.2, (0.0, -13.2, 2.6), (0, -24.0, 2.2), 26),
    (20.6, (0.0, -22.4, 2.25), (0, -26.0, 2.1), 24),
    (22.0, (0.0, -24.35, 2.2), (0, -28.5, 1.4), 19),
    (24.5, room_keys[0][1], room_keys[0][2], 17),
]
T_END = 24.5


def catmull(keys, t, idx):
    """Centripetal-ish Catmull-Rom over time keys with eased ends."""
    n = len(keys)
    for i in range(n - 1):
        if keys[i][0] <= t <= keys[i + 1][0]:
            break
    t0, t1 = keys[i][0], keys[i + 1][0]
    u = (t - t0) / (t1 - t0)
    P = [Vector(keys[max(0, min(n - 1, j))][idx]) if idx in (1, 2) else keys[max(0, min(n - 1, j))][idx] for j in (i - 1, i, i + 1, i + 2)]
    if idx == 3:
        return P[1] + (P[2] - P[1]) * (u * u * (3 - 2 * u))
    p0, p1, p2, p3 = P
    if i == 0:
        p0 = p1 - (p2 - p1) * 0.0001
    if i + 2 >= n:
        p3 = p2 + (p2 - p1) * 0.0001
    u2, u3 = u * u, u * u * u
    return 0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3)


def ease_time(keys, t):
    """Ease in at the very start and out at the very end of a segment."""
    a, b = keys[0][0], keys[-1][0]
    u = (t - a) / (b - a)
    # gentle S curve that keeps most of the motion linear
    k = 0.18
    if u < k:
        v = (u * u) / (2 * k * (1 - k))
    elif u > 1 - k:
        v = 1 - ((1 - u) ** 2) / (2 * k * (1 - k))
    else:
        v = (u - k / 2) / (1 - k)
    return a + v * (b - a)


def setup_camera():
    cd = bpy.data.cameras.new('cam')
    cam = bpy.data.objects.new('cam', cd)
    scene.collection.objects.link(cam)
    scene.camera = cam
    cd.clip_start = 0.002
    cd.clip_end = 600
    cd.sensor_width = 36
    if PORTRAIT:
        cd.sensor_fit = 'VERTICAL'
        cd.sensor_height = 36
    cd.dof.use_dof = True
    total = round(T_END * FPS)
    scene.frame_start, scene.frame_end = 1, total
    for f in range(1, total + 1):
        t = (f - 1) / FPS
        keys = room_keys if t < T_CUT else village_keys
        te = ease_time(keys, t)
        pos = catmull(keys, te, 1)
        look = catmull(keys, te, 2)
        lens = catmull(keys, te, 3)
        cam.location = pos
        d = look - pos
        cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        cd.lens = lens * (0.62 if PORTRAIT else 1.0)
        cd.dof.focus_distance = max(0.05, d.length)
        # stop down in the village so the whole square stays sharp
        cd.dof.aperture_fstop = min(128.0, max(2.8, 10.0 / max(0.05, d.length))) if t < T_CUT else 8.0
        cam.keyframe_insert('location', frame=f)
        cam.keyframe_insert('rotation_euler', frame=f)
        cd.keyframe_insert('lens', frame=f)
        cd.dof.keyframe_insert('focus_distance', frame=f)
        cd.dof.keyframe_insert('aperture_fstop', frame=f)
    # a soft bright flash hides the hand-off from the globe to the full-size village
    vs = scene.view_settings
    fc = round(T_CUT * FPS) + 1
    # kept gentle (+1 stop over ~0.4 s each way) so it reads as a glow, not a flicker
    for f, ev in ((fc - 10, 0.3), (fc - 1, 1.3), (fc, 1.3), (fc + 9, 0.3)):
        vs.exposure = ev
        vs.keyframe_insert('exposure', frame=f)
    vs.exposure = 0.3
    if cam.animation_data and cam.animation_data.action:
        try:
            for fcu in cam.animation_data.action.fcurves:
                for kp in fcu.keyframe_points:
                    kp.interpolation = 'LINEAR'
        except Exception:
            pass


# ------------------------------------------------------------------ world & render
def setup_world():
    w = bpy.data.worlds.new('night')
    scene.world = w
    try:
        w.use_nodes = True
    except Exception:
        pass
    nt = w.node_tree
    bg = nt.nodes.get('Background') or nt.nodes.new('ShaderNodeBackground')
    grad = nt.nodes.new('ShaderNodeTexGradient')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Generated'], sep.inputs['Vector'])
    cr = nt.nodes.new('ShaderNodeValToRGB')
    cr.color_ramp.elements[0].position = 0.45
    cr.color_ramp.elements[0].color = hexc('#2a3f6e')
    cr.color_ramp.elements[1].position = 0.75
    cr.color_ramp.elements[1].color = hexc('#060b1c')
    nt.links.new(sep.outputs['Z'], cr.inputs['Fac'])
    nt.links.new(cr.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 0.9
    moon = light('moon', 'SUN', 0.9, '#a9c0ff', (0, 0, 50), VFX, rot=(math.radians(50), 0, math.radians(-30)))
    moon.data.angle = math.radians(3)


def setup_render():
    r = scene.render
    r.engine = 'BLENDER_EEVEE'
    r.fps = FPS
    if PORTRAIT:
        r.resolution_x, r.resolution_y = 720, 1280
    else:
        r.resolution_x, r.resolution_y = 1280, 720
    r.resolution_percentage = 100
    ee = scene.eevee
    for attr, v in (('taa_render_samples', 32), ('use_raytracing', True), ('ray_tracing_method', 'SCREEN'),
                    ('use_shadows', True), ('shadow_ray_count', 1), ('shadow_step_count', 4),
                    ('use_fast_gi', True), ('fast_gi_method', 'GLOBAL_ILLUMINATION'), ('volumetric_tile_size', '8')):
        try:
            setattr(ee, attr, v)
        except Exception:
            pass
    try:
        ee.ray_tracing_options.resolution_scale = '2'
    except Exception:
        pass
    vs = scene.view_settings
    try:
        vs.view_transform = 'AgX'
        vs.look = 'AgX - Medium High Contrast'
    except Exception:
        try:
            vs.look = 'Medium High Contrast'
        except Exception:
            pass
    r.film_transparent = False
    # bloom for the fairy lights
    try:
        ng = bpy.data.node_groups.new('comp', 'CompositorNodeTree')
        scene.compositing_node_group = ng
        rl = ng.nodes.new('CompositorNodeRLayers')
        gl = ng.nodes.new('CompositorNodeGlare')
        out = ng.nodes.new('NodeGroupOutput')
        ng.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
        for key, val in (('Type', 'Bloom'), ('Quality', 'Medium'), ('Threshold', 2.2), ('Strength', 0.45), ('Size', 0.6)):
            if key in gl.inputs:
                try:
                    gl.inputs[key].default_value = val
                except Exception:
                    pass
        try:
            gl.glare_type = 'BLOOM'
        except Exception:
            pass
        ng.links.new(rl.outputs['Image'], gl.inputs['Image'])
        ng.links.new(gl.outputs['Image'], out.inputs[0])
        r.use_compositing = True
    except Exception as ex:
        print('compositor skipped:', ex)


build_village()
build_outskirts()
build_room()
for o in ROOM.all_objects:
    if o.parent is None:
        o.location.x = -o.location.x
        o.rotation_euler.y = -o.rotation_euler.y
        o.rotation_euler.z = -o.rotation_euler.z
aim(DESK_SPOT, (-0.15, DESK_Y, DESK_TOP))
build_globe()
village_snow()
setup_world()
setup_render()
setup_camera()
# keep the prototypes out of the render
for vc in bpy.context.view_layer.layer_collection.children:
    if vc.name == 'Proto':
        vc.exclude = True
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print('SAVED', OUT, 'frames', scene.frame_end, 'cut at', T_CUT, 'cut pos', tuple(round(x, 2) for x in cut_pos))
