import bpy
for cn in ('Globe', 'VillageFX', 'ProtoWarm', 'ProtoBulbs'):
    c = bpy.data.collections[cn]
    print('C', cn, [(o.name, o.type, o.instance_type, o.instance_collection.name if o.instance_collection else '') for o in c.objects])
for o in bpy.data.objects:
    if o.type == 'LIGHT':
        l = o.data
        print('L', o.name, l.type, round(l.energy, 3), o.users_collection[0].name, tuple(round(x, 2) for x in o.matrix_world.translation), getattr(l, 'use_shadow', None), round(getattr(l, 'shadow_soft_size', 0), 3), round(getattr(l,'cutoff_distance',0),2) if hasattr(l,'cutoff_distance') else '')
for m in bpy.data.materials:
    if m.node_tree:
        em = [(n.bl_idname, round(n.inputs['Strength'].default_value, 2) if 'Strength' in n.inputs else (round(n.inputs['Emission Strength'].default_value,2) if 'Emission Strength' in n.inputs else '')) for n in m.node_tree.nodes if n.bl_idname in ('ShaderNodeEmission', 'ShaderNodeBsdfPrincipled')]
        print('M', m.name, getattr(m, 'surface_render_method', ''), em)
