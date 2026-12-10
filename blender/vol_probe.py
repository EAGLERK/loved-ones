import bpy
w = bpy.context.scene.world
if w and w.node_tree:
    print('WORLD', [(n.bl_idname, [l.to_socket.name for l in n.outputs[0].links] if n.outputs else '') for n in w.node_tree.nodes])
for m in bpy.data.materials:
    if not m.node_tree: continue
    out = [n for n in m.node_tree.nodes if n.bl_idname == 'ShaderNodeOutputMaterial']
    vol = any(o.inputs['Volume'].is_linked for o in out)
    em = [n.bl_idname for n in m.node_tree.nodes if 'Emission' in n.bl_idname]
    users = [o.name for o in bpy.data.objects if o.type in ('MESH','CURVE') and any(s.material == m for s in o.material_slots)]
    if vol or em:
        print('MAT', m.name, 'vol' if vol else '', em, getattr(m,'surface_render_method',''), users[:6], len(users))
for o in bpy.data.objects:
    if o.type == 'LIGHT':
        pass
print('LIGHTS', len([o for o in bpy.data.objects if o.type=='LIGHT']))
print('VOLOBJ', [o.name for o in bpy.data.objects if o.type == 'VOLUME'])
for c in bpy.data.collections:
    print('COLL', c.name, len(c.all_objects))
