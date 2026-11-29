"""Build a Blender dressing-room motion preview from the elf blockout."""
from math import cos, pi, sin, tau
from pathlib import Path

import bpy
from mathutils import Quaternion, Vector

OUT = Path(__file__).resolve().parent
bpy.ops.wm.open_mainfile(filepath=str(OUT.parent / 'elf-blockout' / 'elf-blockout.blend'))
bpy.context.preferences.filepaths.save_version = 0
bpy.context.preferences.filepaths.file_preview_type = 'NONE'
scene = bpy.context.scene
scene.name = 'Elf dressing room'
scene.render.fps = 48
rig = bpy.data.objects['Elf rig']
rig.animation_data_clear()
rig.rotation_mode = 'XYZ'
pivot = rig.data.bones['pelvis'].head_local.copy()
bone_axes = {
    bone.name: tuple(bone.matrix_local.to_quaternion().inverted() @ axis
                     for axis in (Vector((1, 0, 0)), Vector((0, 1, 0))))
    for bone in rig.data.bones
}
for bone in rig.pose.bones:
    bone.rotation_mode = 'QUATERNION'

patrol = bpy.data.collections['02  Moss Patrol']
court = bpy.data.collections['03  Moon Court']
boots = [[obj for obj in kit.all_objects
          if 'Toe and sole' in obj.name or 'Boot shaft' in obj.name] for kit in (patrol, court)]
back_props = {obj for kit in (patrol, court) for part in kit.children
              if 'Back props' in part.name for obj in part.all_objects}
roll_support = [obj for collection in (
    bpy.data.collections['01  Shared body and rig'], patrol, court)
    for obj in collection.all_objects if obj.type == 'MESH' and obj not in back_props]



def symmetric(arms, thighs, shins, forearms):
    return {f'{name}.{side}': value for side in ('L', 'R') for name, value in
            zip(('upper_arm', 'thigh', 'shin', 'forearm'), (arms, thighs, shins, forearms))}


def gait(t, running):
    wave = sin(tau*t)
    speed = 1.0 if running else .61
    angles = {'chest': -.13 if running else -.035}
    for side, sign in [('L', 1), ('R', -1)]:
        w = wave * sign
        angles.update({f'upper_arm.{side}': -.66*w*speed,
                       f'forearm.{side}': -.93 if running else -.31,
                       f'thigh.{side}': .81*w*speed,
                       f'shin.{side}': 1.16*max(0, -w)**1.2*speed,
                       f'foot.{side}': -.20*w*speed})
    lift = .065*abs(wave)**6 if running else 0
    return angles, lift, 0


def pulse(t, start, peak, end):
    return eased((t-start)/(peak-start)) * eased((end-t)/(end-peak))


def breaststroke(t):
    pull = pulse(t, .10, .38, .69)
    recover = pulse(t, .36, .61, .80)
    kick = pulse(t, .58, .72, .88)
    angles = symmetric(-2.89 + 1.6*pull, .30*recover, 1.20*recover, -.95*pull)
    for side, sign in [('L', 1), ('R', -1)]:
        angles[f'upper_arm.{side}'] = (angles[f'upper_arm.{side}'], sign*.87*pull)
        angles[f'thigh.{side}'] = (angles[f'thigh.{side}'], sign*(.44*recover+.38*kick))
        angles[f'foot.{side}'] = -.35+.50*kick
    return angles, .075*pull, pi/2-.15*pull


def freestyle(t):
    wave = sin(tau*t)
    angles = {'head': -.16}
    for side, sign in [('L', 1), ('R', -1)]:
        phase = tau*t + (0 if sign == 1 else pi)
        angles[f'upper_arm.{side}'] = (phase-pi, sign*(.20+.36*max(0, -sin(phase))))
        angles[f'forearm.{side}'] = -.15-.89*max(0, sin(phase))
        angles[f'thigh.{side}'] = .17*sin(3*phase)
        angles[f'shin.{side}'] = .20+.17*sin(3*phase+.75)
        angles[f'foot.{side}'] = -.35
    return angles, .014*cos(2*tau*t), pi/2+.020*wave


def butterfly(t):
    phase = tau*t
    recovery = max(0, -sin(phase))
    pull = max(0, sin(phase))
    dolphin = sin(2*phase+.45)
    angles = symmetric(-1.53-1.39*cos(phase), .26*dolphin,
                       .28+.24*sin(2*phase+1.1), -.15-.88*pull)
    for side, sign in [('L', 1), ('R', -1)]:
        angles[f'upper_arm.{side}'] = (angles[f'upper_arm.{side}'], sign*(.17+1.05*recovery))
        angles[f'foot.{side}'] = -.42
    angles['chest'] = -.18*sin(phase)
    return angles, .06*sin(phase)+.022*dolphin, pi/2-.12*sin(phase)


def jump(t):
    crouch = pulse(t, 0, .18, .29) + .86*pulse(t, .72, .82, 1)
    air = max(0, 1 - ((t-.505)/.225)**2)
    angles = symmetric(.74*crouch-1.70*air, -.82*crouch-.25*air,
                       1.42*crouch+.35*air, -.15*air)
    angles.update({'foot.L': -.68*crouch, 'foot.R': -.68*crouch})
    return angles, .49*air, .28*crouch


def eased(x):
    x = min(1, max(0, x))
    return x*x*(3-2*x)


def combat_roll(t):
    spin = eased((t-.19)/.63)
    tuck = eased((t-.03)/.28) * eased((.98-t)/.21)
    reach = pulse(t, .04, .23, .44)
    angles = symmetric(-1.16*reach-.32*tuck, -1.52*tuck,
                       2.00*tuck, -.94*tuck)
    angles['spine'] = .59*tuck
    angles['chest'] = .70*tuck
    angles['neck'] = .43*tuck
    angles['head'] = .41*tuck
    return angles, 0, tau*spin + .20*pulse(t, 0, .16, .24)


def backflip(t):
    spin = eased((t-.31)/.32)
    crouch = pulse(t, 0, .13, .23) + .85*pulse(t, .81, .88, 1)
    tuck = eased((t-.31)/.12) * eased((.63-t)/.13)
    arms = pulse(t, .12, .31, .49)
    lift = .86*eased((t-.23)/.125) * eased((.83-t)/.18)
    angles = symmetric(.60*crouch-2.50*arms-.42*tuck,
                       -.78*crouch-1.57*tuck, 1.37*crouch+1.99*tuck, -.9*tuck)
    angles.update({'foot.L': -.60*crouch, 'foot.R': -.60*crouch})
    angles['chest'] = .36*tuck
    angles['head'] = .23*tuck
    return angles, lift, -tau*spin


def tableau(t):
    strength = eased(t/.32) * eased((1-t)/.35)
    return ({'upper_arm.L': -1.13*strength, 'forearm.L': -.20*strength,
             'upper_arm.R': -.49*strength, 'forearm.R': -1.24*strength,
             'chest': .08*strength, 'head': .07*strength},
            0, 0)


clips = [
    ('Walk', 32, lambda t: gait(t, False)),
    ('Run', 24, lambda t: gait(t, True)),
    ('Jump', 34, jump),
    ('Combat Roll', 60, combat_roll),
    ('Breaststroke', 53, breaststroke),
    ('Freestyle', 41, freestyle),
    ('Butterfly', 45, butterfly),
    ('Archery Tableau', 48, tableau),
    ('Backflip', 65, backflip),
]
swimming = {'Breaststroke', 'Freestyle', 'Butterfly'}


def support_height(objects):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    return min((current.matrix_world @ vertex.co).z for original in objects
               for current in (original.evaluated_get(depsgraph),)
               for vertex in current.data.vertices)


def capture(name, duration, motion):
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    rig.animation_data_create().action = action
    for frame in range(1, duration + 1):
        t = (frame-1)/(duration-1)
        angles, lift, tilt = motion(t)
        for bone in rig.pose.bones:
            angle = angles.get(bone.name, 0)
            pitch, spread = angle if isinstance(angle, tuple) else (angle, 0)
            # Use armature axes for symmetric lateral sweeps across mirrored bones.
            sagittal, lateral = bone_axes[bone.name]
            bone.rotation_quaternion = Quaternion(sagittal, pitch) @ Quaternion(lateral, -spread)
            bone.keyframe_insert('rotation_quaternion', frame=frame, group=bone.name)
        rig.rotation_euler.x = tilt
        rig.location = pivot - Quaternion((1, 0, 0), tilt) @ pivot
        bpy.context.view_layer.update()
        if name in swimming:
            rig.location.z -= .08 - lift
        elif name == 'Backflip':
            # During flight the pelvis follows the authored vertical trajectory.
            # Only grounded crouches use the sole height for foot contact.
            if .23 < t < .83:
                rig.location.z += lift
            else:
                rig.location.z -= support_height(boots[0] + boots[1])
        else:
            objects = roll_support if name == 'Combat Roll' else boots[0] + boots[1]
            clearance = (.017 if name == 'Combat Roll' else .008 if name == 'Jump' else 0)*eased(min(t, 1-t)*24)
            rig.location.z += lift + clearance - support_height(objects)
        rig.keyframe_insert('location', frame=frame, group='Preview root')
        rig.keyframe_insert('rotation_euler', frame=frame, group='Preview root')
    slot = rig.animation_data.action_slot
    for curve in action.layers[0].strips[0].channelbag(slot).fcurves:
        for key in curve.keyframe_points:
            key.interpolation = 'LINEAR'
    rig.animation_data.action = None
    return action, slot


court.hide_viewport = False
actions = [(name, *capture(name, 2*frames-1, motion)) for name, frames, motion in clips]
court.hide_viewport = True
scene.timeline_markers.clear()
track = rig.animation_data.nla_tracks.new()
track.name = 'Dressing room motion reel'
start = 1
for name, action, slot in actions:
    strip = track.strips.new(name, start, action)
    strip.action_slot = slot
    strip.extrapolation = 'NOTHING'
    if name in {'Walk', 'Run'} | swimming:
        strip.repeat = 2
    scene.timeline_markers.new(name, frame=start)
    start = round(strip.frame_end) + 1
scene.frame_end = start-1

# The unstrung display prop follows the left hand only during the tableau.
archery_strip = next(strip for strip in track.strips if strip.name == 'Archery Tableau')
archery_start = round(archery_strip.frame_start)
archery_end = round(archery_strip.frame_end)
roll_strip = track.strips['Combat Roll']
roll_start, roll_end = round(roll_strip.frame_start), round(roll_strip.frame_end)
mount = bpy.data.objects['Mount · Hand.L']
scene.frame_set(1)
for index, (kit, prefix) in enumerate([(patrol, 'Patrol'), (court, 'Court')]):
    prop_name = prefix + ' · Unstrung display bow'
    matching = (prop_name, prefix + ' · Display bow grip')
    for name in matching:
        stowed = bpy.data.objects[name]
        carried = stowed.copy()
        carried.name = prefix + ' · Tableau prop · ' + ('bow' if name == prop_name else 'grip')
        stowed.users_collection[0].objects.link(carried)
        carried.parent = mount
        # Position the pre-existing grip center on the hand, retaining the silhouette.
        grip_shift = Vector((-.155-.023*index, .177, 1.23))
        transform = carried.matrix_basis.copy()
        transform.translation -= grip_shift - mount.matrix_world.translation
        carried.matrix_parent_inverse = mount.matrix_world.inverted()
        carried.matrix_basis = transform
        for frame, shown in [(1, False), (archery_start+round(scene.render.fps*5/24), True),
                             (archery_end-round(scene.render.fps*4/24), False)]:
            for obj, hidden in [(carried, not shown), (stowed, shown)]:
                obj.hide_render = obj.hide_viewport = hidden
                obj.keyframe_insert('hide_render', frame=frame)
                obj.keyframe_insert('hide_viewport', frame=frame)
        for frame, hidden in [(roll_start, True), (roll_end+1, False)]:
            stowed.hide_render = stowed.hide_viewport = hidden
            stowed.keyframe_insert('hide_render', frame=frame)
            stowed.keyframe_insert('hide_viewport', frame=frame)
        for obj in (carried, stowed):
            for curve in obj.animation_data.action.layers[0].strips[0].channelbag(
                    obj.animation_data.action_slot).fcurves:
                for key in curve.keyframe_points:
                    key.interpolation = 'CONSTANT'
for obj in back_props:
    if obj.animation_data or obj.type != 'MESH':
        continue
    for frame, hidden in [(1, False), (roll_start, True), (roll_end+1, False)]:
        obj.hide_render = obj.hide_viewport = hidden
        obj.keyframe_insert('hide_render', frame=frame)
        obj.keyframe_insert('hide_viewport', frame=frame)

room = bpy.data.collections.new('05  Dressing room')
scene.collection.children.link(room)


def material(name, color, metal=0, rough=.5):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = mat.diffuse_color
    shader.inputs['Metallic'].default_value = metal
    shader.inputs['Roughness'].default_value = rough
    return mat


plaster = material('Slate green plaster', (.065, .107, .102))
wood = material('Walnut fixtures', (.13, .071, .04))
linen = material('Ochre upholstery', (.30, .19, .086))
metal = material('Burnished bronze trim', (.34, .20, .069), .65)
glass = material('Smoky looking glass', (.105, .156, .174), .95, .065)
floor_mat = material('Limestone stage', (.18, .154, .111))


def block(name, center, dimensions, mat, bevel=.015):
    bpy.ops.mesh.primitive_cube_add(size=1, location=center)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = dimensions
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    for source in list(obj.users_collection):
        source.objects.unlink(obj)
    room.objects.link(obj)
    obj.data.materials.append(mat)
    if bevel:
        modifier = obj.modifiers.new('Soft edges', 'BEVEL')
        modifier.width, modifier.segments = bevel, 3
        obj.modifiers.new('Weighted corners', 'WEIGHTED_NORMAL')
    return obj


bpy.data.objects['Studio floor'].hide_render = True
block('Limestone floor', (0, 0, -.055), (8, 8, .11), floor_mat, 0)
block('Back wall', (0, 1.38, 1.47), (7, .12, 3), plaster, 0)
block('Wall dado', (0, 1.303, .22), (7, .052, .44), wood)
block('Dado trim', (0, 1.26, .44), (7, .059, .042), metal)
for x in (-2.65, -1.55, -.55, .55, 1.55, 2.65):
    block('Wall pilaster', (x, 1.291, 1.67), (.038, .055, 2.3), wood)
block('Mirror frame', (1.11, 1.273, 1.52), (.78, .08, 1.65), metal, .065)
block('Looking glass', (1.11, 1.223, 1.52), (.71, .03, 1.57), glass, .059)
block('Bench cushion', (-1.15, .81, .47), (1.00, .37, .10), linen, .04)
block('Bench seat', (-1.15, .81, .395), (1.03, .39, .09), wood)
for x in (-1.55, -.75):
    for y in (.69, .93):
        block('Bench leg', (x, y, .18), (.065, .065, .36), wood)
for x in (-1.72, 1.72):
    block('Sconce backing', (x, 1.29, 2.12), (.13, .06, .27), metal)
    block('Sconce shade', (x, 1.226, 2.15), (.12, .085, .2), linen, .03)

camera = scene.camera
camera.location = (2.45, -6.5, 2.0)
camera.rotation_euler = (Vector((0, .08, 1.26)) - camera.location).to_track_quat('-Z', 'Y').to_euler()
camera.data.ortho_scale = 4.7
scene.render.resolution_x, scene.render.resolution_y = 900, 650
scene.frame_set(1)
bpy.ops.object.select_all(action='DESELECT')
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'elf-dressing-room.blend'), compress=True)
