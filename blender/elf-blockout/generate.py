"""Build the editable elf blockout and its two orthographic comparison strips."""
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.geometry import intersect_point_line

OUT = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.length_unit = 'METERS'
bpy.context.preferences.filepaths.save_version = 0
bpy.context.preferences.filepaths.file_preview_type = 'NONE'


def collection(name, parent=None):
    result = bpy.data.collections.new(name)
    (parent or scene.collection).children.link(result)
    return result


body = collection('01  Shared body and rig')
kits = [collection('02  Moss Patrol'), collection('03  Moon Court')]
studio = collection('04  Preview studio')


def material(name, hex_color, metal=0):
    rgb = [int(hex_color[i:i+2], 16) / 255 for i in (0, 2, 4)]
    linear = [v / 12.92 if v < .04045 else ((v + .055) / 1.055) ** 2.4 for v in rgb]
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*linear, 1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = mat.diffuse_color
    shader.inputs['Metallic'].default_value = metal
    shader.inputs['Roughness'].default_value = .42 + .18 * (1 - metal)
    return mat


skin = material('Warm clay skin', 'C88D73')
hair = material('Chestnut', '683523')
hair_light = material('Braid highlights', '8C4E33')
eye = material('Dark olive eyes', '272D25')
lips = material('Terracotta lips', '985848')
under = material('Charcoal base layer', '333339')
stage = material('Slate studio floor', '333C46')
palette = [
    [material('Moss wool', '596D40'), material('Fern linen', '7B8B53'),
     material('Brown leather', '4F3827'), material('Aged brass', 'B69B58', .68)],
    [material('Midnight teal', '274B52'), material('Lagoon linen', '457278'),
     material('Blue black leather', '242D3D'), material('Moon silver', 'B8CED6', .75)],
]


def place(obj, target, mat=None):
    for previous in list(obj.users_collection):
        previous.objects.unlink(obj)
    target.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def mesh(name, vertices, faces, mat, target):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    obj = place(bpy.data.objects.new(name, data), target, mat)
    for polygon in data.polygons:
        polygon.use_smooth = True
    return obj


def oval(name, center, scale, mat, target=body):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, location=center)
    obj = bpy.context.object
    obj.name = name
    for v in obj.data.vertices:
        v.co.x *= scale[0]
        v.co.y *= scale[1]
        v.co.z *= scale[2]
    for p in obj.data.polygons:
        p.use_smooth = True
    return place(obj, target, mat)


def loft(name, rings, mat, target=body, sides=24):
    vertices = [(x + a * math.cos(t * math.tau / sides),
                 y + b * math.sin(t * math.tau / sides), z)
                for x, y, z, a, b in rings for t in range(sides)]
    faces = [tuple(reversed(range(sides)))]
    for start in range(0, len(vertices) - sides, sides):
        for j in range(sides):
            a, b = start + j, start + (j + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    faces.append(tuple(range(len(vertices) - sides, len(vertices))))
    return mesh(name, vertices, faces, mat, target)


def stroke(name, points, radius, mat, target=body):
    data = bpy.data.curves.new(name, 'CURVE')
    data.dimensions = '3D'
    data.bevel_depth = radius
    data.bevel_resolution = 3
    data.use_fill_caps = True
    spline = data.splines.new('BEZIER')
    spline.bezier_points.add(len(points) - 1)
    for point, co in zip(spline.bezier_points, points):
        point.co = co
        point.handle_left_type = point.handle_right_type = 'AUTO'
    obj = place(bpy.data.objects.new(name, data), target, mat)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.ops.object.convert(target='MESH')
    return obj


bones = {
    'pelvis': ((0, 0, .87), (0, 0, 1.02), None),
    'spine': ((0, 0, 1.02), (0, 0, 1.19), 'pelvis'),
    'chest': ((0, 0, 1.19), (0, 0, 1.42), 'spine'),
    'neck': ((0, 0, 1.42), (0, 0, 1.52), 'chest'),
    'head': ((0, 0, 1.52), (0, 0, 1.72), 'neck'),
}
for suffix, s in [('L', 1), ('R', -1)]:
    shoulder, elbow, wrist = (s*.155, 0, 1.386), (s*.244, -.005, 1.151), (s*.315, -.028, .936)
    hip, knee, ankle = (s*.087, 0, .934), (s*.091, -.013, .507), (s*.103, .012, .088)
    for name, a, b, parent in [
        ('upper_arm', shoulder, elbow, 'chest'), ('forearm', elbow, wrist, 'upper_arm.' + suffix),
        ('hand', wrist, (s*.337, -.045, .84), 'forearm.' + suffix),
        ('thigh', hip, knee, 'pelvis'), ('shin', knee, ankle, 'thigh.' + suffix),
        ('foot', ankle, (s*.103, -.123, .045), 'shin.' + suffix),
    ]:
        bones[f'{name}.{suffix}'] = a, b, parent

armature = bpy.data.armatures.new('Elf skeleton')
rig = place(bpy.data.objects.new('Elf rig', armature), body)
rig.show_in_front = True
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
for name, (a, b, parent) in bones.items():
    bone = armature.edit_bones.new(name)
    bone.head, bone.tail = a, b
    if parent:
        bone.parent = armature.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')
bpy.context.view_layer.update()


def bind(obj, *names):
    mod = obj.modifiers.new('Elf deform', 'ARMATURE')
    mod.object = rig
    obj.parent = rig
    groups = [obj.vertex_groups.new(name=n) for n in names]
    for v in obj.data.vertices:
        co = obj.matrix_basis @ v.co
        weights = []
        for n in names:
            a, b, _ = bones[n]
            _, t = intersect_point_line(co, Vector(a), Vector(b))
            p = Vector(a).lerp(Vector(b), min(1, max(0, t)))
            weights.append(1 / ((co - p).length_squared + .00045) ** 2)
        total = sum(weights)
        for group, weight in zip(groups, weights):
            group.add([v.index], weight / total, 'REPLACE')
    return obj


def socket(name, bone, point):
    obj = place(bpy.data.objects.new(name, None), body)
    obj.empty_display_type = 'PLAIN_AXES'
    obj.empty_display_size = .038
    obj.parent, obj.parent_type, obj.parent_bone = rig, 'BONE', bone
    # Bone-parent space starts at the posed tail.
    pose = rig.pose.bones[bone]
    parent = pose.matrix.copy()
    parent.translation = pose.tail
    obj.location = parent.inverted() @ Vector(point)
    return obj


head_mount = socket('Mount · Head', 'head', (0, 0, 1.64))
back_mount = socket('Mount · Back', 'chest', (0, .095, 1.25))
for suffix, s in [('L', 1), ('R', -1)]:
    socket(f'Mount · Wrist.{suffix}', 'forearm.' + suffix, (s*.312, -.028, .949))
    socket(f'Mount · Hand.{suffix}', 'hand.' + suffix, (s*.332, -.045, .89))
bpy.context.view_layer.update()


def attach(obj, mount):
    transform = obj.matrix_basis.copy()
    obj.parent = mount
    obj.matrix_parent_inverse = mount.matrix_world.inverted()
    obj.matrix_basis = transform
    return obj


torso = [(0, 0, .918, .124, .071), (0, 0, .988, .139, .079),
         (0, 0, 1.105, .101, .061), (0, -.005, 1.225, .129, .084),
         (0, -.004, 1.31, .147, .091), (0, 0, 1.383, .159, .061),
         (0, 0, 1.418, .068, .049)]
bind(loft('Body · Torso', torso, under), 'pelvis', 'spine', 'chest')
bind(loft('Body · Neck', [(0, 0, 1.39, .052, .045), (0, 0, 1.49, .037, .037),
                         (0, 0, 1.523, .05, .046)], skin), 'neck', 'head')
bind(loft('Body · Head', [(0, -.026, 1.475, .027, .033), (0, -.006, 1.501, .053, .052),
                         (0, 0, 1.551, .069, .064), (0, .004, 1.608, .073, .071),
                         (0, .009, 1.658, .061, .06), (0, .01, 1.696, .022, .031)],
          skin), 'head')
bind(oval('Hair · Crown', (0, .018, 1.632), (.076, .066, .088), hair), 'head')
bind(oval('Hair · Nape', (0, .042, 1.563), (.065, .042, .076), hair), 'head')
bind(oval('Face · Nose', (0, -.066, 1.548), (.012, .017, .018), skin), 'head')
bind(stroke('Face · Mouth', [(-.017, -.055, 1.516), (0, -.063, 1.514),
                            (.016, -.055, 1.516)], .0025, lips), 'head')

for suffix, s in [('L', 1), ('R', -1)]:
    bind(oval('Face · Eye ' + suffix, (s*.028, -.058, 1.57), (.014, .006, .0055), eye), 'head')
    bind(stroke('Face · Brow ' + suffix, [(s*.014, -.065, 1.585), (s*.028, -.062, 1.588),
                                         (s*.042, -.055, 1.585)], .0026, hair), 'head')
    bind(mesh('Ear · ' + suffix, [(s*.06, -.009, 1.546), (s*.059, -.014, 1.589),
                                  (s*.116, .009, 1.618), (s*.094, .014, 1.564),
                                  (s*.071, .013, 1.58)],
              [(0, 1, 2), (0, 2, 3), (4, 2, 1), (4, 3, 2), (4, 1, 0), (4, 0, 3)]
              if s == 1 else [(2, 1, 0), (3, 2, 0), (1, 2, 4), (2, 3, 4), (0, 1, 4), (3, 0, 4)],
              skin, body), 'head')
    bind(loft('Body · Arm ' + suffix, [(s*.318, -.025, .918, .021, .019),
              (s*.299, -.022, .985, .025, .024), (s*.269, -.012, 1.073, .037, .035),
              (s*.244, -.005, 1.15, .032, .034), (s*.204, 0, 1.269, .043, .042),
              (s*.159, 0, 1.377, .044, .047)], skin),
         'upper_arm.' + suffix, 'forearm.' + suffix, 'hand.' + suffix)
    bind(oval('Body · Hand ' + suffix, (s*.33, -.032, .886), (.025, .02, .052), skin),
         'hand.' + suffix)
    bind(oval('Body · Thumb ' + suffix, (s*.307, -.049, .902), (.011, .012, .022), skin),
         'hand.' + suffix)
    bind(loft('Body · Leg ' + suffix, [(s*.104, 0, .07, .033, .035),
              (s*.099, .017, .306, .043, .043), (s*.092, -.012, .507, .048, .047),
              (s*.088, .005, .74, .061, .064), (s*.078, .004, .955, .068, .067)], under),
         'thigh.' + suffix, 'shin.' + suffix, 'foot.' + suffix)
    bind(oval('Body · Foot ' + suffix, (s*.104, -.043, .036), (.037, .078, .025), under),
         'foot.' + suffix)

bind(stroke('Hair · Swept part', [(-.043, -.039, 1.669), (0, -.052, 1.682),
            (.046, -.045, 1.653), (.064, -.032, 1.616), (.067, -.013, 1.568)],
            .013, hair_light), 'head')
for i in range(20):
    t = i / 19
    angle = i * math.tau / 3
    obj = oval(f'Braid · Strand {i+1:02}', (.071 + .048*t + .011*math.cos(angle),
               -.005 - .098*t + .01*math.sin(angle), 1.574 - .309*t),
               (.018-.007*t, .015-.005*t, .023-.007*t), hair if i % 3 else hair_light)
    obj.rotation_euler.y = -.34 if i % 2 else .34
    bind(obj, 'head', 'neck', 'chest')
bind(oval('Braid · Tie', (.119, -.103, 1.248), (.014, .011, .011), palette[0][3]), 'chest')
bind(oval('Braid · Tail', (.123, -.104, 1.228), (.013, .009, .021), hair), 'chest')


def make_kit(index, kit):
    cloth, facing, leather, metal = palette[index]
    prefix = ('Patrol', 'Court')[index]
    wear = {name: collection(f'{i:02}  {name}', kit) for i, name in enumerate(
        ['Tunic', 'Panels', 'Trousers', 'Boots', 'Headpiece', 'Wrists', 'Back props'], 1)}
    tunic = [(x, y, z + (.052 if i == 0 else 0), a + .009, b + .011)
             for i, (x, y, z, a, b) in enumerate(torso)]
    bind(loft(prefix + ' · Short jacket', tunic, cloth, wear['Tunic']), 'pelvis', 'spine', 'chest')
    for s in (-1, 1):
        suffix = 'L' if s == 1 else 'R'
        cuff_z = 1.275 + .018*index
        bind(loft(prefix + ' · Sleeve ' + suffix, [
            (s*.211, 0, cuff_z, .047, .049),
            (s*.197, 0, 1.31, .055, .057), (s*.157, 0, 1.387, .052, .053)],
            facing, wear['Tunic']), 'upper_arm.' + suffix, 'chest')
        bind(loft(prefix + ' · Sleeve binding ' + suffix, [
            (s*.211, 0, cuff_z-.003, .048, .05),
            (s*.209, 0, cuff_z+.009, .05, .052)],
            metal, wear['Tunic']), 'upper_arm.' + suffix, 'chest')
        bind(loft(prefix + ' · Trouser ' + suffix, [(s*.102, .004, .082, .043, .042),
            (s*.1, .013, .28, .044, .045), (s*.093, -.013, .504, .052, .052),
            (s*.088, .005, .724, .068, .074), (s*.074, .003, .97, .077, .08)],
            under if index == 0 else leather, wear['Trousers']),
            'thigh.' + suffix, 'shin.' + suffix, 'foot.' + suffix)
        bind(loft(prefix + ' · Boot shaft ' + suffix, [(s*.104, 0, .06, .051, .05),
            (s*.103, .009, .18, .049, .05), (s*.099, .013, .315, .055, .057),
            (s*.096, -.004, .362 + index*.105, .061, .061)],
            leather, wear['Boots']), 'shin.' + suffix, 'foot.' + suffix)
        bind(loft(prefix + ' · Toe and sole ' + suffix, [
            (s*.104, -.048, 0, .051, .09), (s*.104, -.048, .012, .055, .095),
            (s*.104, -.044, .037, .055, .095), (s*.104, -.035, .060, .049, .079),
            (s*.104, -.014, .088, .045, .053)], leather, wear['Boots']), 'foot.' + suffix)
        top = .362 + index*.105
        bind(loft(prefix + ' · Boot cuff ' + suffix, [(s*.096, -.004, top-.021, .062, .062),
            (s*.096, -.004, top+.004, .063, .062)], facing, wear['Boots']), 'shin.' + suffix)
        bind(stroke(prefix + ' · Boot seam ' + suffix, [
            (s*.148, -.012, .13), (s*.152, -.010, .24), (s*.156, -.004, top-.012)],
            .0028, metal, wear['Boots']), 'shin.' + suffix)
        bind(loft(prefix + ' · Bracer ' + suffix, [(s*.306, -.026, .959, .028, .028),
            (s*.289, -.022, 1.017, .033, .032), (s*.269, -.011, 1.075-index*.026, .042, .04)],
            leather if not index else metal, wear['Wrists']), 'forearm.' + suffix)
        bind(loft(prefix + ' · Wrist ring ' + suffix, [(s*.317, -.027, .922, .025, .025),
            (s*.315, -.027, .935, .026, .025)], metal, wear['Wrists']),
            'forearm.' + suffix)
        for front in (-1, 1):
            hem = (.57 if front == -1 else .49) - index*.035
            points = [(s*.022, front*.076, 1.022), (s*.129, front*.054, 1.022),
                      (s*.173, front*.093, .83), (s*.221, front*.132, hem+.10),
                      (s*.151, front*.145, hem), (s*.071, front*.126, hem+.105),
                      (s*.054, front*.109, .836), (s*.104, front*.125, .82)]
            faces = [(0, 1, 7), (0, 7, 6), (1, 2, 7), (2, 3, 7), (3, 4, 7), (4, 5, 7), (5, 6, 7)]
            if s * front > 0:
                faces = [face[::-1] for face in faces]
            panel = mesh(prefix + f' · Panel {suffix} {front}', points, faces,
                         cloth if front == 1 else facing, wear['Panels'])
            panel.data.materials.append(metal)
            thickness = panel.modifiers.new('Fabric thickness', 'SOLIDIFY')
            thickness.thickness = .009
            thickness.material_offset_rim = 1
            bind(panel, 'pelvis', 'thigh.' + suffix)

    bind(loft(prefix + ' · Waist belt', [(0, 0, .993, .151, .093),
        (0, 0, 1.03, .146, .092)], leather, wear['Tunic']), 'pelvis', 'spine')
    bind(oval(prefix + ' · Belt clasp', (0, -.094, 1.012), (.027, .01, .019), metal, wear['Tunic']),
         'pelvis', 'spine')
    for x in (-.035, .035):
        bind(oval(prefix + ' · Belt rivet', (x, -.091, 1.013), (.005, .004, .005),
                  metal, wear['Tunic']), 'pelvis', 'spine')
    bind(stroke(prefix + ' · Diagonal closure', [(-.067, -.052, 1.406),
        (-.034, -.09, 1.35), (.02, -.109, 1.287), (.066, -.092, 1.194),
        (.09, -.06, 1.102), (.113, -.061, 1.015)], .009, facing, wear['Tunic']),
        'pelvis', 'spine', 'chest')
    head = wear['Headpiece']
    if index == 0:
        attach(oval('Patrol · Open helmet shell', (0, .021, 1.676), (.086, .081, .066),
                    leather, head), head_mount)
        attach(stroke('Patrol · Helmet brow', [(-.081, -.014, 1.652), (-.05, -.051, 1.637),
            (0, -.059, 1.634), (.05, -.051, 1.637), (.081, -.014, 1.652)],
            .008, metal, head), head_mount)
        for s in (-1, 1):
            attach(stroke('Patrol · Raised ear rail', [(s*.077, -.047, 1.639),
                (s*.099, -.009, 1.645), (s*.094, .046, 1.625), (s*.071, .067, 1.582)],
                .008, metal, head), head_mount)
    else:
        attach(stroke('Court · Silver circlet', [(-.067, .009, 1.643), (-.060, -.032, 1.634),
            (-.032, -.058, 1.625), (0, -.062, 1.616), (.032, -.058, 1.625),
            (.060, -.032, 1.634), (.067, .009, 1.643)], .0055, metal, head), head_mount)
        attach(oval('Court · Forehead stone', (0, -.067, 1.622), (.012, .008, .016),
                    facing, head), head_mount)
        attach(stroke('Court · Crown crest', [(-.037, -.059, 1.631), (0, -.032, 1.688),
            (.037, -.059, 1.631)], .004, metal, head), head_mount)

    props = wear['Back props']
    attach(stroke(prefix + ' · Back strap', [(-.145, .008, 1.373), (-.113, -.060, 1.35),
        (-.06, -.089, 1.283), (.08, -.062, 1.117), (.125, .025, 1.055),
        (.083, .076, 1.106), (0, .083, 1.206), (-.12, .073, 1.358),
        (-.145, .008, 1.373)], .010, leather, props), back_mount)
    attach(loft(prefix + ' · Quiver', [(.035, .125, 1.009, .031, .029),
        (.075, .134, 1.091, .034, .032), (.149, .144, 1.385, .04, .037)],
        leather, props), back_mount)
    attach(oval(prefix + ' · Quiver cap', (.149, .144, 1.387), (.041, .038, .01),
                metal, props), back_mount)
    for j in range(3):
        x, y, z = .137 + .018*j, .141 + .006*(j % 2), 1.51 + .018*(j % 2)
        attach(stroke(prefix + ' · Capped quiver insert', [(x-.035, y, 1.36), (x, y, z)],
                      .004, metal, props), back_mount)
        attach(oval(prefix + ' · Insert finial', (x, y, z-.013), (.012, .007, .024),
                    facing, props), back_mount)
    shift = -.023 * index
    attach(stroke(prefix + ' · Unstrung display bow', [
        (-.205+shift, .153, .916), (-.262+shift, .163, 1.035), (-.213+shift, .174, 1.178),
        (-.13+shift, .18, 1.26), (-.105+shift, .171, 1.405), (-.153+shift, .153, 1.565),
        (-.127+shift, .143, 1.641)], .0115, metal if index else leather, props), back_mount)
    attach(oval(prefix + ' · Display bow grip', (-.155+shift, .177, 1.23), (.025, .019, .05),
                facing, props), back_mount)


for i, kit in enumerate(kits):
    make_kit(i, kit)


def pose(frame, amount):
    for name, axis, angle in [('upper_arm.L', 0, -.27), ('forearm.L', 0, -.29),
                             ('thigh.R', 0, .16), ('shin.R', 0, -.24), ('head', 1, .12)]:
        bone = rig.pose.bones[name]
        bone.rotation_mode = 'XYZ'
        bone.rotation_euler[axis] = angle * amount
        bone.keyframe_insert(data_path='rotation_euler', frame=frame, group=name)


pose(1, 0)
pose(16, 1)
pose(32, 0)
rig.animation_data.action.name = 'Greybox motion check'
scene.frame_end = 32
for frame, name in [(1, 'REST'), (16, 'MOTION CHECK'), (32, 'REST')]:
    scene.timeline_markers.new(name, frame=frame)
scene.frame_set(1)

bpy.ops.mesh.primitive_plane_add(size=200)
floor = place(bpy.context.object, studio, stage)
floor.name = 'Studio floor'
floor.hide_set(True)
scene.world = bpy.data.worlds.new('Studio ambient')
scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.20, .24, .30, 1)
scene.world.node_tree.nodes['Background'].inputs[1].default_value = .4


def aim(obj, point):
    obj.rotation_euler = (Vector(point) - obj.location).to_track_quat('-Z', 'Y').to_euler()


for name, location, power, size, color in [
    ('Key', (-3, -4, 5), 480, 3.8, (1, .85, .73)),
    ('Fill', (4, -1, 3), 330, 4, (.73, .85, 1)),
    ('Rim', (0, 3, 4), 660, 3, (.84, .92, 1)),
]:
    light = bpy.data.lights.new(name, 'AREA')
    obj = place(bpy.data.objects.new(name, light), studio)
    obj.location = location
    light.energy, light.size, light.color = power, size, color
    aim(obj, (0, 0, 1))

views = [('front', (0, -5, .9)), ('side', (5, 0, .9)),
         ('back', (0, 5, .9)), ('three-quarter', (2.8, -4.2, 1.18))]
cameras = []
for name, location in views:
    data = bpy.data.cameras.new(name)
    obj = place(bpy.data.objects.new(name, data), studio)
    obj.location = location
    data.type, data.ortho_scale = 'ORTHO', 2.03
    aim(obj, (0, 0, .885))
    cameras.append(obj)

scene.render.engine = 'CYCLES'
scene.cycles.samples = 12
scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = 360, 580
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.camera = cameras[-1]
kits[1].hide_render = kits[1].hide_viewport = True
bpy.ops.object.select_all(action='DESELECT')
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
for area in bpy.context.screen.areas:
    if area.type == 'VIEW_3D':
        space = area.spaces.active
        space.region_3d.view_perspective = 'CAMERA'
        space.overlay.show_overlays = False
        space.shading.color_type = 'MATERIAL'
    elif area.type == 'OUTLINER':
        area.spaces.active.show_restrict_column_viewport = True
        area.spaces.active.show_restrict_column_render = True
scene.render.filepath = '//'
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'elf-blockout.blend'), compress=True)

arguments = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
if '--render' in arguments:
    from array import array
    from uuid import uuid4

    width, height = scene.render.resolution_x, scene.render.resolution_y
    scratch = OUT / f'.render-{uuid4().hex}.png'
    try:
        for index, kit in enumerate(kits):
            for candidate in kits:
                candidate.hide_render = candidate.hide_viewport = candidate != kit
            strip = array('f', [0]) * (width * height * 4 * len(cameras))
            for column, camera in enumerate(cameras):
                scene.camera = camera
                scene.render.filepath = str(scratch)
                bpy.ops.render.render(write_still=True)
                tile = bpy.data.images.load(str(scratch), check_existing=False)
                pixels = array('f', [0]) * (width * height * 4)
                tile.pixels.foreach_get(pixels)
                for row in range(height):
                    start = row * width * 4
                    destination = (row * len(cameras) + column) * width * 4
                    strip[destination:destination + width * 4] = pixels[start:start + width * 4]
                bpy.data.images.remove(tile)
            image = bpy.data.images.new(kit.name, width * len(cameras), height, alpha=False)
            image.pixels.foreach_set(strip)
            image.filepath_raw = str(OUT / ['moss-patrol.png', 'moon-court.png'][index])
            image.file_format = 'PNG'
            image.save()
            bpy.data.images.remove(image)
    finally:
        scratch.unlink(missing_ok=True)
