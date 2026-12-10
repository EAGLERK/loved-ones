# Reference renders for the cake screen's camera.
#
# The web scene is CSS 3D: the table and the cake canvas are tilted with
# perspective(1500px) rotateX(tilt) about the board centre, and zoom scales the
# scene about that point. This builds the same thing as real geometry, so each
# web screenshot can be laid next to a true render from the same camera.
#
#   blender -b --factory-startup -P camera_check.py -- <out_dir> <tilt> <zoom> [w h pivot_y]
#
# Units: 1 Blender unit = 100 CSS px at zoom 1.
import bpy, math, sys, os
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
OUT, TILT, ZOOM = argv[0], float(argv[1]), float(argv[2])
W, H, PIVOT_Y = (int(argv[3]), int(argv[4]), float(argv[5])) if len(argv) > 5 else (1280, 800, 456)
HERE = os.path.dirname(os.path.abspath(__file__))
TEX = os.path.join(HERE, '..', 'app', 'public', 'media', 'tabletop.jpg')

# ---- sizes taken from the web code, for a 1280 x 800 window ----
ANCHOR = min(0.88 * W, H - 230, 720)          # .stage-anchor width in px
PX = ANCHOR / 600 * 0.8                        # one cake-space unit in px (canvas 600 wide, VIEW_K 0.8)
R_CAKE = 228 * 0.93 * PX                       # medium round
R_BOARD = (228 * 0.93 + 24) * PX
LAYER = 24 / math.tan(math.radians(27)) * PX   # side drawn 24 units at the 27 degree home angle
FOOT = 8 / math.tan(math.radians(27)) * PX     # the extra 8 units under the bottom layer
TABLE_R = min(max(900, 1.10 * max(W, H)), 1500)
LAYERS = 3
BU = 0.01                                      # px to Blender units

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene


def mat(name, color, rough=0.6, emit=0.0, tex=None, tile=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = color
    b.inputs['Roughness'].default_value = rough
    if tex:
        img = nt.nodes.new('ShaderNodeTexImage')
        img.image = bpy.data.images.load(tex)
        tc = nt.nodes.new('ShaderNodeTexCoord')
        mp = nt.nodes.new('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = (tile, tile, 1)
        nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
        nt.links.new(mp.outputs['Vector'], img.inputs['Vector'])
        nt.links.new(img.outputs['Color'], b.inputs['Base Color'])
        img.extension = 'REPEAT'
    return m


def disc(name, r, z0, z1, m, verts=128):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r * BU * ZOOM, depth=(z1 - z0) * BU * ZOOM, location=(0, 0, (z0 + z1) / 2 * BU * ZOOM))
    o = bpy.context.object
    o.name = name
    o.data.materials.append(m)
    bpy.ops.object.shade_smooth()
    return o


# table: a round top, textured with the same wood as the web, one tile per 760 px
disc('table', TABLE_R, -6, 0, mat('wood', (0.3, 0.18, 0.1, 1), 0.7, tex=TEX, tile=1 / (760 * BU * ZOOM)))
gold = mat('board', (0.78, 0.6, 0.28, 1), 0.35)
gold.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = 0.8
disc('board', R_BOARD, 0, 3, gold)
sponge = mat('sponge', (0.36, 0.04, 0.06, 1), 0.8)
cream = mat('filling', (0.93, 0.86, 0.72, 1), 0.5)
icing = mat('icing', (0.1, 0.3, 0.17, 1), 0.35)
z = 3
for i in range(LAYERS):
    h = LAYER + (FOOT if i == 0 else 0)
    seam = LAYER * 4 / 24
    disc(f'layer{i}', R_CAKE, z, z + h - (seam if i < LAYERS - 1 else 0), sponge)
    if i < LAYERS - 1:
        disc(f'filling{i}', R_CAKE, z + h - seam, z + h, cream)
    z += h
disc('icing', R_CAKE * 0.985, z, z + 1.2, icing)

# lamp over the middle of the table and a dim room
lamp = bpy.data.lights.new('lamp', 'AREA')
lamp.energy = 900
lamp.size = 4
lamp.color = (1, 0.86, 0.68)
lo = bpy.data.objects.new('lamp', lamp)
sc.collection.objects.link(lo)
lo.location = (0, 0, 9)
world = bpy.data.worlds.new('room')
sc.world = world
world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.03, 0.015, 0.008, 1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.6

# camera: 1500 px from the board centre (perspective(1500px)), looking straight at it.
# rotateX(tilt) leans the table back by tilt, so the camera sits tilt degrees off overhead.
cd = bpy.data.cameras.new('cam')
cam = bpy.data.objects.new('cam', cd)
sc.collection.objects.link(cam)
sc.camera = cam
t = math.radians(TILT)
D = 1500 * BU
cam.location = (0, -D * math.sin(t), D * math.cos(t))
cam.rotation_euler = (Vector((0, 0, 0)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
cd.sensor_fit = 'HORIZONTAL'
cd.sensor_width = 36
cd.lens = 18 * 1500 / (W / 2)                  # the window is W px wide at 1500 px
cd.shift_y = (PIVOT_Y - H / 2) / W              # the board centre sits below the middle of the window
cd.clip_end = 200

r = sc.render
r.engine = 'BLENDER_EEVEE'
r.resolution_x, r.resolution_y = W, H
r.resolution_percentage = 100
sc.view_settings.view_transform = 'AgX'
r.image_settings.file_format = 'PNG'
r.filepath = os.path.join(OUT, f'blender_t{int(TILT)}_z{ZOOM:g}.png')
bpy.ops.render.render(write_still=True)
print('REF', r.filepath, f'cake r={R_CAKE:.1f}px layer={LAYER:.1f}px')
