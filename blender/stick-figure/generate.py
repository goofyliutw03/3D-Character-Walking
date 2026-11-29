"""Build the editable articulated stick figure and its original workshop gear."""
from math import radians, sin, tau
from pathlib import Path

import bpy
from mathutils import Vector

OUT = Path(__file__).resolve().parent
bpy.ops.wm.open_mainfile(filepath=str(OUT.parent / 'elf-dressing-room' / 'elf-dressing-room.blend'))
bpy.context.preferences.filepaths.save_version = 0
bpy.context.preferences.filepaths.file_preview_type = 'NONE'
scene = bpy.context.scene
rig = bpy.data.objects['Elf rig']
rig.name = 'Stick figure rig'
rig['dressingRoomCharacter'] = 'stick-figure'
track, = rig.animation_data.nla_tracks
track.mute = True
rig.data.pose_position = 'REST'
scene.frame_set(1)
rig.location = (0, 0, 0)
rig.rotation_euler = (0, 0, 0)
for bone in rig.pose.bones:
    bone.rotation_quaternion = (1, 0, 0, 0)

body = bpy.data.collections['01  Shared body and rig']
body.name = '01  Stick body and rig'
for obj in list(body.objects):
    if obj.type == 'MESH':
        bpy.data.objects.remove(obj, do_unlink=True)
for name in ('02  Moss Patrol', '03  Moon Court'):
    kit = bpy.data.collections[name]
    for obj in list(kit.all_objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for group in list(kit.children):
        bpy.data.collections.remove(group)
    bpy.data.collections.remove(kit)


def collection(name, parent=None):
    result = bpy.data.collections.new(name)
    (parent or scene.collection).children.link(result)
    return result


gear = collection('02  Workshop gear')
slots = {key: collection(label, gear) for key, label in [
    ('head', 'Head'), ('torso', 'Torso and back'), ('wrists', 'Wrists'), ('shins', 'Shins'),
]}
controls = collection('03  Pose controls')


def material(name, rgb, metal=0):
    result = bpy.data.materials.new(name)
    result.diffuse_color = (*rgb, 1)
    result.use_nodes = True
    shader = result.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = result.diffuse_color
    shader.inputs['Metallic'].default_value = metal
    shader.inputs['Roughness'].default_value = .40
    return result


graphite = material('Stick · Graphite', (.035, .045, .056), .12)
joint = material('Stick · Blue steel', (.105, .18, .245), .35)
amber = material('Workshop · Amber enamel', (.76, .27, .044), .18)
teal = material('Workshop · Tool steel', (.035, .29, .30), .35)
visor = material('Workshop · Visor', (.16, .43, .53), .32)
ivory = material('Stick · Face marks', (.71, .9, .92))


def place(obj, name, parent, mat, slot):
    obj.name = name
    for coll in list(obj.users_collection):
        coll.objects.unlink(obj)
    (slots[slot] if slot else body).objects.link(obj)
    obj.data.materials.append(mat)
    for polygon in obj.data.polygons:
        polygon.use_smooth = True
    transform = obj.matrix_basis.copy()
    if isinstance(parent, str):
        pose = rig.pose.bones[parent]
        parent_world = rig.matrix_world @ pose.bone.matrix_local
        parent_world.translation = rig.matrix_world @ pose.bone.tail_local
        obj.parent = rig
        obj.parent_type = 'BONE'
        obj.parent_bone = parent
    else:
        parent_world = parent.matrix_world.copy()
        obj.parent = parent
    obj.matrix_parent_inverse = parent_world.inverted()
    obj.matrix_basis = transform
    if slot:
        obj['dressingRoomSlot'] = slot
    return obj


def oval(name, center, axes, parent, mat, slot=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, location=center)
    obj = bpy.context.object
    for vertex in obj.data.vertices:
        for axis, size in enumerate(axes):
            vertex.co[axis] *= size
    return place(obj, name, parent, mat, slot)


def rod(name, a, b, radius, parent, mat, slot=None):
    a, b = Vector(a), Vector(b)
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=radius, depth=(b-a).length,
                                       location=(a+b)/2)
    obj = bpy.context.object
    obj.rotation_euler = (b-a).to_track_quat('Z', 'Y').to_euler()
    return place(obj, name, parent, mat, slot)


def bone_segment(name, radius, pin):
    bone = rig.data.bones[name]
    rod('Link · ' + name, bone.head_local, bone.tail_local, radius, name, graphite)
    oval('Pivot · ' + name, bone.head_local, (pin,)*3, name, joint)


for name in ('pelvis', 'spine', 'chest', 'neck'):
    bone_segment(name, .026, .033)
for side, sign in [('L', 1), ('R', -1)]:
    for name, radius, pin in [('upper_arm', .018, .034), ('forearm', .016, .027),
                               ('thigh', .023, .035), ('shin', .018, .031)]:
        bone_segment(f'{name}.{side}', radius, pin)
    rod('Shoulder bar ' + side, (0, 0, 1.386), (sign*.155, 0, 1.386), .022, 'chest', graphite)
    rod('Hip bar ' + side, (0, 0, .933), (sign*.087, 0, .933), .026, 'pelvis', graphite)
    oval('Hand ' + side, (sign*.329, -.038, .891), (.023, .022, .047), f'hand.{side}', graphite)
    oval('Wrist pivot ' + side, rig.data.bones[f'hand.{side}'].head_local, (.022,)*3, f'hand.{side}', joint)
    oval('Ankle pivot ' + side, rig.data.bones[f'foot.{side}'].head_local, (.028,)*3, f'foot.{side}', joint)
    oval('Foot ' + side, (sign*.104, -.043, .035), (.039, .076, .035), f'foot.{side}', graphite)
    oval('Eye ' + side, (sign*.028, -.076, 1.61), (.012, .006, .014), 'head', ivory)
    rod('Workshop · Wrist cuff ' + side, (sign*.308, -.025, .96), (sign*.290, -.019, 1.01),
        .029, f'forearm.{side}', teal, 'wrists')
    rod('Workshop · Shin shell ' + side, (sign*.101, .006, .16), (sign*.096, -.008, .382),
        .032, f'shin.{side}', teal, 'shins')
    oval('Workshop · Shin trim ' + side, (sign*.096, -.032, .29), (.026, .015, .08),
         f'shin.{side}', amber, 'shins')
oval('Stick · Round head', (0, 0, 1.613), (.087, .080, .106), 'head', graphite)
oval('Workshop · Amber helmet cap', (0, .003, 1.672), (.096, .086, .060), 'head', amber, 'head')
oval('Workshop · Visor plate', (0, -.081, 1.635), (.066, .016, .023), 'head', visor, 'head')
oval('Workshop · Chest shield', (0, -.035, 1.28), (.099, .039, .092), 'chest', amber, 'torso')
oval('Workshop · Backpack', (0, .057, 1.237), (.078, .040, .114), 'chest', teal, 'torso')

bpy.context.view_layer.update()
tableau = track.strips['Archery Tableau']
roll = track.strips['Combat Roll']
for role, socket, center in [('stowed', 'Mount · Back', (-.11, .10, 1.23)),
                             ('held', 'Mount · Hand.L', (.332, -.045, .89))]:
    mount = bpy.data.objects[socket]
    x, y, z = center
    # Rounded, disconnected arcs form a purely decorative, unstrung prop.
    top = oval(f'Workshop · Display crescent {role}', (x, y, z),
               (.022, .029, .19), mount, amber, 'torso')
    grip = oval(f'Workshop · Display grip {role}', (x, y, z),
                (.035, .027, .038), mount, teal, 'torso')
    for obj in (top, grip):
        obj['dressingRoomProp'] = role
        for frame, playing in [(1, False), (round(tableau.frame_start+scene.render.fps*5/24), True),
                               (round(tableau.frame_end-scene.render.fps*4/24), False)]:
            obj.hide_render = obj.hide_viewport = (role == 'held') != playing
            obj.keyframe_insert('hide_render', frame=frame)
            obj.keyframe_insert('hide_viewport', frame=frame)
        if role == 'stowed':
            for frame, hidden in [(round(roll.frame_start), True), (round(roll.frame_end)+1, False)]:
                obj.hide_render = obj.hide_viewport = hidden
                obj.keyframe_insert('hide_render', frame=frame)
                obj.keyframe_insert('hide_viewport', frame=frame)

rig.data.pose_position = 'POSE'
rig.show_in_front = True
rig.data.display_type = 'OCTAHEDRAL'

# The shared reel supplies the joint poses. Bake contact against the stick
# figure's own mesh before the editable IK controls are installed.
support = [obj for group in (body, gear) for obj in group.all_objects if obj.type == 'MESH'
           and not obj.get('dressingRoomProp')]
feet = [obj for obj in support if obj.name.startswith('Foot ')]
track.mute = False
for strip in track.strips:
    if strip.name not in {'Walk', 'Run', 'Jump', 'Combat Roll', 'Archery Tableau', 'Backflip'}:
        continue
    curves = strip.action.layers[0].strips[0].channelbag(strip.action_slot).fcurves
    height = curves.find('location', index=2)
    frames = height.keyframe_points
    meshes = support if strip.name == 'Combat Roll' else feet
    corrections = []
    for index, key in enumerate(frames):
        t = index/(len(frames)-1)
        if (strip.name == 'Jump' and .28 < t < .73
                or strip.name == 'Backflip' and .23 < t < .83):
            continue
        scene.frame_set(round(strip.frame_start + key.co.x - frames[0].co.x))
        graph = bpy.context.evaluated_depsgraph_get()
        floor = min((mesh.matrix_world @ vertex.co).z for obj in meshes if not obj.hide_viewport
                    for mesh in (obj.evaluated_get(graph),) for vertex in mesh.data.vertices)
        lift = .065*abs(sin(tau*t))**6 if strip.name == 'Run' else 0
        if strip.name in {'Combat Roll', 'Jump'}:
            lift += (.017 if strip.name == 'Combat Roll' else .008)*min(1, 24*t, 24*(1-t))
        corrections.append((index, lift-floor))
    for index, correction in corrections:
        frames[index].co.y += correction
    height.update()
track.mute = True
scene.frame_set(1)
rig.location = (0, 0, 0)
rig.rotation_euler = (0, 0, 0)
for bone in rig.pose.bones:
    bone.rotation_quaternion = (1, 0, 0, 0)


def target(name, point, shape, size):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = shape
    obj.empty_display_size = size
    controls.objects.link(obj)
    obj.parent = rig
    obj.location = point
    return obj


for side in ('L', 'R'):
    for label, end_bone, pole_direction, limit in [
        ('Hand', f'forearm.{side}', Vector((0, .35, 0)), 150),
        ('Foot', f'shin.{side}', Vector((0, -.35, 0)), 155),
    ]:
        bone = rig.pose.bones[end_bone]
        endpoint = target(f'IK {label}.{side}', bone.bone.tail_local, 'CUBE', .048)
        pole = target(f'Pole {label}.{side}', bone.bone.head_local + pole_direction, 'SPHERE', .033)
        constraint = bone.constraints.new('IK')
        constraint.name = f'{label} IK'
        constraint.target, constraint.pole_target = endpoint, pole
        constraint.chain_count = 2
        constraint.use_stretch = False
        constraint.pole_angle = radians(-90 if label == 'Hand' else 90)
        constraint.influence = 0
        endpoint['IK'] = 0.0
        endpoint.id_properties_ui('IK').update(min=0, max=1, description='Blend this limb from FK to IK')
        driver = constraint.driver_add('influence').driver
        driver.type = 'AVERAGE'
        variable = driver.variables.new()
        variable.name = 'blend'
        variable.targets[0].id = endpoint
        variable.targets[0].data_path = '["IK"]'
        bone.use_ik_limit_x = True
        bone.ik_min_x, bone.ik_max_x = (radians(-limit), 0) if label == 'Hand' else (0, radians(limit))
        bone.lock_ik_y = bone.lock_ik_z = True

bpy.ops.object.select_all(action='DESELECT')
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
scene.name = 'Articulated stick figure'
for area in bpy.context.screen.areas:
    if area.type == 'VIEW_3D':
        area.spaces.active.overlay.show_overlays = True
        area.spaces.active.region_3d.view_perspective = 'CAMERA'
scene.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'stick-figure.blend'), compress=True)
