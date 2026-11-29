"""Verify the saved motion reel and optionally render a ten-pose sheet."""
from array import array
from pathlib import Path
from math import remainder, tau
import sys
from uuid import uuid4

import bpy

scene = bpy.context.scene
rig = bpy.data.objects['Elf rig']
patrol = bpy.data.collections['02  Moss Patrol']
court = bpy.data.collections['03  Moon Court']
track, = rig.animation_data.nla_tracks
expected = ['Walk', 'Run', 'Jump', 'Combat Roll', 'Breaststroke', 'Freestyle', 'Butterfly', 'Archery Tableau', 'Backflip']
assert [strip.name for strip in track.strips] == expected
assert [marker.name for marker in sorted(scene.timeline_markers, key=lambda m: m.frame)] == expected
assert len(rig.data.bones) == 17
assert scene.camera and bpy.data.objects['Looking glass'] and bpy.data.objects['Bench seat']


def vertices(obj):
    mesh = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    return [mesh.matrix_world @ v.co for v in mesh.data.vertices]


def state(frame):
    scene.frame_set(frame)
    return (rig.location.copy(), rig.rotation_euler.copy(),
            {b.name: b.rotation_quaternion.copy() for b in rig.pose.bones})


samples = []
for strip in track.strips:
    start, end = round(strip.frame_start), round(strip.frame_end)
    period = round((strip.frame_end-strip.frame_start)/strip.repeat)
    sample = start + round(period * (.25 if strip.name in {'Walk', 'Run', 'Breaststroke', 'Freestyle', 'Butterfly'} else .5))
    a = state(start)
    b = state(sample)
    assert max(abs(a[2][n].rotation_difference(b[2][n]).angle) for n in a[2]) > .2, strip.name
    if strip.name in {'Walk', 'Run', 'Breaststroke', 'Freestyle', 'Butterfly'}:
        c = state(sample + period)
        assert (b[0] - c[0]).length < .001, strip.name
        assert max(abs(b[2][n].rotation_difference(c[2][n]).angle) for n in b[2]) < .002
    else:
        c = state(end)
        assert (a[0] - c[0]).length < .001 and abs(remainder(c[1].x, tau)) < .001, strip.name
    samples.append(sample)

for kit, prefix in [(patrol, 'Patrol'), (court, 'Court')]:
    for variant in (patrol, court):
        variant.hide_viewport = variant.hide_render = variant != kit
    shoes = [obj for obj in kit.all_objects if 'Toe and sole' in obj.name]
    visible_meshes = [obj for collection in (kit, bpy.data.collections['01  Shared body and rig'])
                      for obj in collection.all_objects if obj.type == 'MESH']
    roll = track.strips['Combat Roll']
    for frame in range(round(roll.frame_start), round(roll.frame_end) + 1):
        scene.frame_set(frame)
        assert abs((rig.matrix_world @ rig.data.bones['pelvis'].head_local).y) < .001, frame
        assert min(p.z for obj in visible_meshes if not obj.hide_viewport
                   for p in vertices(obj)) > -.002, (prefix, frame)
    for strip, sample in zip(track.strips, samples):
        scene.frame_set(sample)
        assert min(p.z for obj in shoes for p in vertices(obj)) > -.012, (prefix, strip.name)
        if strip.name in {'Jump', 'Backflip'}:
            assert min(p.z for obj in shoes for p in vertices(obj)) > .24, (prefix, strip.name)
        if strip.name == 'Walk':
            assert abs(min(p.z for obj in shoes for p in vertices(obj))) < .020, prefix
        carried = bpy.data.objects[prefix + ' · Tableau prop · bow']
        stowed = bpy.data.objects[prefix + ' · Unstrung display bow']
        assert carried.parent == bpy.data.objects['Mount · Hand.L']
        assert carried.hide_render == (strip.name != 'Archery Tableau')
        assert stowed.hide_render == (strip.name in {'Combat Roll', 'Archery Tableau'})

print('PASS: nine saved actions, five checked loops, stand-alone moves return to rest, two kits and prop visibility.')
arguments = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
if '--render' in arguments:
    path = Path(bpy.data.filepath).parent
    scratch = path / f'.pose-{uuid4().hex}.png'
    width, height = 420, 295
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.cycles.samples = 8
    data = array('f', [0]) * (width*height*4*12)
    patrol.hide_viewport = patrol.hide_render = False
    court.hide_viewport = court.hide_render = True
    try:
        for i, frame in enumerate(samples + [samples[expected.index('Archery Tableau')]]):
            if i == len(samples):
                patrol.hide_viewport = patrol.hide_render = True
                court.hide_viewport = court.hide_render = False
            scene.frame_set(frame)
            scene.render.filepath = str(scratch)
            bpy.ops.render.render(write_still=True)
            tile = bpy.data.images.load(str(scratch), check_existing=False)
            pixels = array('f', [0]) * (width*height*4)
            tile.pixels.foreach_get(pixels)
            for row in range(height):
                start = row*width*4
                # Sheet is four tiles across, with Blender's bottom-origin pixel rows.
                dest = ((2-i//4)*height + row)*width*16 + (i%4)*width*4
                data[dest:dest+width*4] = pixels[start:start+width*4]
            bpy.data.images.remove(tile)
        sheet = bpy.data.images.new('Dressing room motions', width*4, height*3, alpha=False)
        sheet.pixels.foreach_set(data)
        sheet.filepath_raw = str(path / 'motion-preview.png')
        sheet.file_format = 'PNG'
        sheet.save()
    finally:
        scratch.unlink(missing_ok=True)
