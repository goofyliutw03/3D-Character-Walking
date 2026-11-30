"""Extract the two prototype pieces directly from the exported elf GLB."""
import json
import struct
from pathlib import Path


def split_elf_wardrobe(source):
    data = source.read_bytes()
    json_size, = struct.unpack_from('<I', data, 12)
    bundle = json.loads(data[20:20 + json_size])
    binary = memoryview(data)[28 + json_size:]
    nodes = bundle['nodes']
    parents = {child: index for index, node in enumerate(nodes) for child in node.get('children', [])}
    if bundle.get('extensionsUsed') or bundle.get('images') or len(bundle['buffers']) != 1:
        raise ValueError('The elf splitter expects a single uncompressed, texture-free GLB')

    pieces = {}
    for slot in ('torso', 'head'):
        equipment_id = f'moss-patrol/{slot}'
        parts = {index for index, node in enumerate(nodes)
                 if node.get('extras', {}).get('dressingRoomEquipmentId') == equipment_id}
        skins = {nodes[index]['skin'] for index in parts if 'skin' in nodes[index]}
        if not parts or bool(skins) != (slot == 'torso'):
            raise ValueError(f'Unexpected source for {equipment_id}')
        keep = parts.union(joint for skin in skins for joint in bundle['skins'][skin]['joints'])
        for index in tuple(keep):
            while index in parents:
                index = parents[index]
                keep.add(index)
        remap_nodes = {index: new for new, index in enumerate(sorted(keep))}
        result = {'asset': bundle['asset'], 'scene': 0}
        blob = bytearray()
        indices = {}

        def copy_index(table, index):
            key = (table, index)
            if key in indices:
                return indices[key]
            row = dict(bundle[table][index])
            if table == 'bufferViews':
                offset = row.get('byteOffset', 0)
                row['byteOffset'] = len(blob)
                blob.extend(binary[offset:offset + row['byteLength']])
                blob.extend(bytes(-len(blob) % 4))
            elif table == 'accessors':
                if 'sparse' in row:
                    raise ValueError('Sparse accessors are unsupported by the elf splitter')
                row['bufferView'] = copy_index('bufferViews', row['bufferView'])
            elif table == 'meshes':
                primitives = row['primitives']
                if len(primitives) != 1 or 'targets' in primitives[0]:
                    raise ValueError(f'{equipment_id} requires one primitive per mesh and no morph targets')
                row['primitives'] = [
                    dict(primitive, attributes={name: copy_index('accessors', accessor)
                                               for name, accessor in primitive['attributes'].items()},
                         indices=copy_index('accessors', primitive['indices']),
                         material=copy_index('materials', primitive['material']))
                    for primitive in primitives
                ]
            elif table == 'skins':
                row['joints'] = [remap_nodes[joint] for joint in row['joints']]
                if 'skeleton' in row:
                    row['skeleton'] = remap_nodes[row['skeleton']]
                row['inverseBindMatrices'] = copy_index('accessors', row['inverseBindMatrices'])
            target = result.setdefault(table, [])
            indices[key] = len(target)
            target.append(row)
            return indices[key]

        result['nodes'] = []
        for index in remap_nodes:
            row = {key: value for key, value in nodes[index].items() if key not in ('mesh', 'skin', 'children')}
            children = [remap_nodes[child] for child in nodes[index].get('children', []) if child in keep]
            if children:
                row['children'] = children
            if index in parts:
                row['mesh'] = copy_index('meshes', nodes[index]['mesh'])
                if 'skin' in nodes[index]:
                    row['skin'] = copy_index('skins', nodes[index]['skin'])
            result['nodes'].append(row)
        result['scenes'] = [{'nodes': [remap_nodes[index] for index in bundle['scenes'][bundle['scene']]['nodes']
                                       if index in keep]}]
        result['buffers'] = [{'byteLength': len(blob)}]
        payload = json.dumps(result, separators=(',', ':')).encode()
        payload += b' ' * (-len(payload) % 4)
        header = struct.pack('<4sIIII', b'glTF', 2, 28 + len(payload) + len(blob), len(payload), 0x4E4F534A)
        pieces[f'elf-patrol-{slot}.glb'] = header + payload + struct.pack('<II', len(blob), 0x004E4942) + blob
    for filename, piece in pieces.items():
        source.with_name(filename).write_bytes(piece)


if __name__ == '__main__':
    split_elf_wardrobe(Path(__file__).resolve().parents[2] / 'public/assets/dressing-room/elf-wardrobe.glb')
