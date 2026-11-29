"""Export original dressing-room assets and their accessory metadata."""
from pathlib import Path

import bpy

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'blender/elf-dressing-room/elf-dressing-room.blend'
OUTPUT = ROOT / 'public/assets/dressing-room'
CLIPS = {'Walk', 'Run', 'Jump', 'Combat Roll', 'Breaststroke', 'Freestyle', 'Butterfly', 'Archery Tableau', 'Backflip'}

ELF_SLOTS = dict(zip(
    ('Tunic', 'Panels', 'Trousers', 'Boots', 'Headpiece', 'Wrists', 'Back props'),
    ('torso', 'panels', 'trousers', 'boots', 'head', 'wrists', 'props'),
    strict=True,
))


def export_preview(source, filename, body_name, kits, rig_name):
    bpy.ops.wm.open_mainfile(filepath=str(source))
    scene = bpy.context.scene
    rig = bpy.data.objects[rig_name]
    animation = rig.animation_data
    source_track, = animation.nla_tracks
    actions = [(strip.name, strip.action, strip.action_slot) for strip in source_track.strips]
    assert {name for name, _, _ in actions} == CLIPS
    animation.nla_tracks.remove(source_track)
    for name, action, slot in actions:
        track = animation.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, 1, action)
        strip.action_slot = slot
    selected = [bpy.data.collections[body_name]]
    if rig.get('dressingRoomCharacter') == 'stick-figure':
        for curve in list(rig.animation_data.drivers):
            rig.animation_data.drivers.remove(curve)
        for bone in rig.pose.bones:
            for constraint in list(bone.constraints):
                bone.constraints.remove(constraint)
    else:
        rig['dressingRoomCharacter'] = 'elf'
    for variant, name in kits:
        collection = bpy.data.collections[name]
        selected.append(collection)
        collection.hide_viewport = collection.hide_render = False
        if variant != 'workshop-gear':
            for part in collection.children:
                slot = ELF_SLOTS[part.name.split('  ', 1)[1].split('.')[0]]
                for obj in part.all_objects:
                    obj['dressingRoomSlot'] = slot
        for obj in list(collection.all_objects):
            obj['dressingRoomVariant'] = variant
            if 'Tableau prop' in obj.name:
                obj['dressingRoomProp'] = 'held'
            elif 'Unstrung display bow' in obj.name or 'Display bow grip' in obj.name:
                obj['dressingRoomProp'] = 'stowed'
            obj.animation_data_clear()
            obj.hide_viewport = obj.hide_render = False
    scene.frame_set(1)
    scene.frame_set(0)
    rig.location = (0, 0, 0)
    rig.rotation_euler = (0, 0, 0)
    for bone in rig.pose.bones:
        bone.rotation_quaternion = (1, 0, 0, 0)
    bpy.ops.object.select_all(action='DESELECT')
    for collection in selected:
        for obj in collection.all_objects:
            obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(OUTPUT / filename), export_format='GLB',
                              use_selection=True, export_animation_mode='NLA_TRACKS',
                              export_frame_range=False, export_anim_slide_to_zero=True,
                              export_animations=True, export_extras=True,
                              export_optimize_animation_size=False)

elf_kits = [('moss-patrol', '02  Moss Patrol'), ('moon-court', '03  Moon Court')]
export_preview(SOURCE, 'elf-wardrobe.glb', '01  Shared body and rig', elf_kits, 'Elf rig')
export_preview(ROOT / 'blender/stick-figure/stick-figure.blend', 'workshop-wardrobe.glb',
               '01  Stick body and rig', [('workshop-gear', '02  Workshop gear')], 'Stick figure rig')
