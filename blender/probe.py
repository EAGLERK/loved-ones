import bpy
s=bpy.context.scene.render.image_settings
print('MEDIA', [i.identifier for i in s.bl_rna.properties['media_type'].enum_items] if 'media_type' in s.bl_rna.properties else 'none')
try:
    s.media_type='VIDEO'
except Exception as e: print('mt',e)
print('FMT', [i.identifier for i in s.bl_rna.properties['file_format'].enum_items])
ff=bpy.context.scene.render.ffmpeg
print('CONTAINERS',[i.identifier for i in ff.bl_rna.properties['format'].enum_items])
print('CODECS',[i.identifier for i in ff.bl_rna.properties['codec'].enum_items])
print('CRF',[i.identifier for i in ff.bl_rna.properties['constant_rate_factor'].enum_items])
