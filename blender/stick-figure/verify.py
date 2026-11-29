"""Reopen the delivered Blender rig and verify all eight target controls."""
from pathlib import Path
import sys

import bpy
from mathutils import Vector

scene = bpy.context.scene
rig = bpy.data.objects['Stick figure rig']
assert len(rig.data.bones) == 17
assert rig['dressingRoomCharacter'] == 'stick-figure'
track, = rig.animation_data.nla_tracks
assert track.mute and len(track.strips) == 9
assert {item.get('dressingRoomSlot') for item in bpy.data.collections['02  Workshop gear'].all_objects} == {
    'head', 'torso', 'wrists', 'shins',
}

for side in ('L', 'R'):
    for limb, lower, upper in [('Hand', 'forearm', 'upper_arm'), ('Foot', 'shin', 'thigh')]:
        endpoint = bpy.data.objects[f'IK {limb}.{side}']
        pole = bpy.data.objects[f'Pole {limb}.{side}']
        chain_end = rig.pose.bones[f'{lower}.{side}']
        chain_start = rig.pose.bones[f'{upper}.{side}']
        constraint, = chain_end.constraints
        assert constraint.target == endpoint and constraint.pole_target == pole
        assert constraint.chain_count == 2 and not constraint.use_stretch
        rest_tip = chain_end.tail.copy()
        before = chain_end.head.copy()
        endpoint.location = rest_tip.lerp(chain_start.head, .12)
        endpoint['IK'] = 1.0
        endpoint.update_tag()
        bpy.context.view_layer.update()
        error = (chain_end.tail - endpoint.location).length
        assert error < .018, (endpoint.name, error)
        assert (chain_end.head - before).length > .04, endpoint.name
        before_pole = chain_end.head.copy()
        pole.location += Vector((.18, 0, 0))
        bpy.context.view_layer.update()
        assert (chain_end.head - before_pole).length > .013, pole.name
        endpoint['IK'] = 0.0
        endpoint.update_tag()
        bpy.context.view_layer.update()
        assert (chain_end.tail - rest_tip).length < .001, endpoint.name

tableau = track.strips['Archery Tableau']
track.mute = False
roll = track.strips['Combat Roll']
scene.frame_set(round((roll.frame_start + roll.frame_end) / 2))
for obj in bpy.data.collections['02  Workshop gear'].all_objects:
    if obj.get('dressingRoomProp'):
        assert obj.hide_render and obj.hide_viewport, obj.name
scene.frame_set(round((tableau.frame_start + tableau.frame_end) / 2))
for obj in bpy.data.collections['02  Workshop gear'].all_objects:
    if role := obj.get('dressingRoomProp'):
        assert obj.hide_render == obj.hide_viewport == (role == 'stowed'), obj.name
track.mute = True
scene.frame_set(1)

print('PASS: 17 animated joints, four driven IK targets, four pole controls and four equipment slots.')
if '--render' in sys.argv:
    scene.render.filepath = str(Path(bpy.data.filepath).with_name('workshop-preview.png'))
    bpy.ops.render.render(write_still=True)
