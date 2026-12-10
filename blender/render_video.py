# blender -b file.blend -P render_video.py -- <out.mp4> <poster.jpg> [samples]
import bpy, sys
argv = sys.argv[sys.argv.index('--') + 1:]
out, poster = argv[0], argv[1]
samples = int(argv[2]) if len(argv) > 2 else 16
sc = bpy.context.scene
r = sc.render
sc.eevee.taa_render_samples = samples
r.resolution_percentage = 100
# poster: the opening frame, shown before the video loads
im = r.image_settings
im.media_type = 'IMAGE'
im.file_format = 'JPEG'
im.quality = 82
sc.frame_set(1)
r.filepath = poster
bpy.ops.render.render(write_still=True)
im.media_type = 'VIDEO'
im.file_format = 'FFMPEG'
ff = r.ffmpeg
ff.format = 'MPEG4'
ff.codec = 'H264'
ff.constant_rate_factor = 'MEDIUM'
ff.ffmpeg_preset = 'GOOD'
ff.gopsize = 24
ff.audio_codec = 'NONE'
r.filepath = out
bpy.ops.render.render(animation=True)
print('VIDEO', out)
