"""Makes an exported .glb smaller: normals, colours and weights fit in single bytes (KHR_mesh_quantization). Can add data for the game."""
import json
import struct
import numpy as np

KINDS = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTH = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def pack(path, extras=None):
    raw = open(path, 'rb').read()
    n = struct.unpack('<I', raw[12:16])[0]
    doc, blob = json.loads(raw[20:20 + n]), raw[28 + n:]
    use = {}
    for mesh in doc['meshes']:
        for prim in mesh['primitives']:
            prim.pop('material', None)
            for name, i in prim['attributes'].items():
                use[i] = name
    out, views = b'', []
    for i, a in enumerate(doc['accessors']):
        v = doc['bufferViews'][a['bufferView']]
        wide = WIDTH[a['type']]
        x = np.frombuffer(blob, KINDS[a['componentType']], a['count'] * wide, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, wide)
        kind = use.get(i, '')
        view = {'buffer': 0}
        if kind == 'NORMAL':
            x = np.c_[np.round(x * 127), np.zeros(len(x))].astype(np.int8)
            a |= {'componentType': 5120, 'normalized': True}
            view['byteStride'] = 4
        elif kind == 'COLOR_0':
            x = np.round(x / 65535 * 255).astype(np.uint8)
            a |= {'componentType': 5121, 'normalized': True}
        elif kind == 'WEIGHTS_0':
            w = np.floor(x / x.sum(1, keepdims=True) * 255 + .5).astype(int)
            w[np.arange(len(w)), w.argmax(1)] += 255 - w.sum(1)
            x = w.astype(np.uint8)
            a |= {'componentType': 5121, 'normalized': True}
        data = x.tobytes()
        a |= {'bufferView': len(views)}
        a.pop('byteOffset', None)
        views.append(view | {'byteOffset': len(out), 'byteLength': len(data)})
        out += data + b'\0' * (-len(data) % 4)
    doc |= {'bufferViews': views, 'buffers': [{'byteLength': len(out)}], 'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization']}
    doc.pop('materials', None)
    if extras:
        doc['scenes'][0]['extras'] = extras
    head = json.dumps(doc, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(head) + len(out)) + struct.pack('<I4s', len(head), b'JSON') + head + struct.pack('<I4s', len(out), b'BIN\0') + out)
