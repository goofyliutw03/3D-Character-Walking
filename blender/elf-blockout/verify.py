"""Run in a fresh Blender process after opening elf-blockout.blend."""
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

scene = bpy.context.scene
rig = bpy.data.objects['Elf rig']
body = bpy.data.collections['01  Shared body and rig']
kits = [bpy.data.collections[name] for name in ('02  Moss Patrol', '03  Moon Court')]


def mesh_world(obj):
    current = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    return ([current.matrix_world @ v.co for v in current.data.vertices],
            [tuple(p.vertices) for p in current.data.polygons])


def tree(obj):
    return BVHTree.FromPolygons(*mesh_world(obj))


def intersects(a, b):
    return bool(tree(a).overlap(tree(b)))


def select_parts(indices):
    for kit, index in zip(kits, range(2)):
        kit.hide_viewport = False
        for selected, part in zip(indices, kit.children):
            # Render selection and viewport selection must agree.
            part.hide_viewport = part.hide_render = selected != index
    bpy.context.view_layer.update()


def piece(index, name):
    return bpy.data.objects[('Patrol', 'Court')[index] + ' · ' + name]


assert len(rig.data.bones) == 17
assert scene.frame_current == 1
layout_outliner = next(area.spaces.active for area in bpy.data.screens['Layout'].areas
                       if area.type == 'OUTLINER')
assert layout_outliner.show_restrict_column_viewport
assert layout_outliner.show_restrict_column_render
assert not kits[0].hide_viewport and kits[1].hide_viewport
assert not kits[0].hide_render and kits[1].hide_render
expected_sockets = {
    'Head': ('head', (0, 0, 1.64)),
    'Back': ('chest', (0, .095, 1.25)),
}
for side, sign in [('L', 1), ('R', -1)]:
    expected_sockets['Wrist.' + side] = ('forearm.' + side, (sign*.312, -.028, .949))
    expected_sockets['Hand.' + side] = ('hand.' + side, (sign*.332, -.045, .89))
for name, (bone, location) in expected_sockets.items():
    mount = bpy.data.objects['Mount · ' + name]
    assert mount.parent == rig and mount.parent_bone == bone
    assert (mount.matrix_world.translation - Vector(location)).length < .0001, name

# All authored meshes either have normalized skinning or follow an attachment.
all_parts = list(body.objects) + [obj for kit in kits for obj in kit.all_objects]
for obj in all_parts:
    if obj.type != 'MESH':
        continue
    if obj.parent == rig:
        assert any(mod.type == 'ARMATURE' and mod.object == rig for mod in obj.modifiers), obj.name
        assert all(abs(sum(g.weight for g in v.groups) - 1) < .0001
                   for v in obj.data.vertices), obj.name
    else:
        assert obj.parent.type == 'EMPTY' and obj.parent.parent == rig, obj.name

head_top = max(v.z for v in mesh_world(bpy.data.objects['Hair · Crown'])[0])
assert abs(head_top - 1.72) < .0001, head_top
for index in range(2):
    select_parts([index] * 7)
    for side in ('L', 'R'):
        sole = piece(index, 'Toe and sole ' + side)
        assert abs(min(v.z for v in mesh_world(sole)[0])) < .0001, sole.name
        bare_foot = bpy.data.objects['Body · Foot ' + side]
        assert not intersects(sole, bare_foot), (sole.name, bare_foot.name)
        ear = bpy.data.objects['Ear · ' + side]
        for item in list(kits[index].children)[4].objects:
            assert not intersects(ear, item), (ear.name, item.name)

# Two reciprocal outfits, including a different boot/trouser combination each.
for index in range(2):
    other = 1 - index
    select_parts([index, other, index, other, index, other, index])
    belt = piece(index, 'Waist belt')
    for side in ('L', 'R'):
        for face in (-1, 1):
            panel = piece(other, f'Panel {side} {face}')
            assert intersects(belt, panel), (belt.name, panel.name)
        shaft = piece(other, 'Boot shaft ' + side)
        trouser = piece(index, 'Trouser ' + side)
        assert intersects(shaft, trouser), (shaft.name, trouser.name)

# Compare the same vertices, then return to rest and check reversibility.
for index in range(2):
    select_parts([index] * 7)
    tracked = [bpy.data.objects['Body · Arm L'], piece(index, 'Bracer L'),
               piece(index, 'Boot shaft R'), list(kits[index].children)[4].objects[0]]
    before = [mesh_world(obj)[0] for obj in tracked]
    scene.frame_set(16)
    for obj, vertices in zip(tracked, before):
        assert max((a - b).length for a, b in zip(vertices, mesh_world(obj)[0])) > .005, obj.name
    scene.frame_set(32)
    for obj, vertices in zip(tracked, before):
        assert max((a - b).length for a, b in zip(vertices, mesh_world(obj)[0])) < .0001, obj.name
    scene.frame_set(1)

print('PASS: 17 bones, 6 mounts, normalized weights, 1.72 m, four soles at Z=0,')
print('      ear clearances, two reciprocal seam mixes, and both reversible pose checks.')
