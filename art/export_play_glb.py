"""Export the 5 approved /play/ 3D chip scenes from art/render_examples.py to GLB for real-time WebGL.

Preserves the approved silver/titanium/ceramic/gold geometry and adds named input rails/pads
where needed so Three.js can animate travelling pulses and real evaluated output reactions.

Usage:
  blender -b -P art/export_play_glb.py -- --outdir public/models/play
"""
import argparse
import os
import sys
import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import render_examples as rx
from studio_common import add_box, add_cylinder, add_curve_tube, make_emissive_mat, make_gold_mat, make_titanium_mat


def clean_scene_for_glb(scene, root_name):
    """Remove studio backdrop, cameras, lights, and animations; keep only the chip hierarchy."""
    for obj in list(bpy.data.objects):
        if obj.animation_data:
            obj.animation_data_clear()
    for mat in list(bpy.data.materials):
        if mat.node_tree and mat.node_tree.animation_data:
            mat.node_tree.animation_data_clear()
        if mat.animation_data:
            mat.animation_data_clear()
    scene.frame_set(1)

    root = bpy.data.objects.get(root_name)
    assert root is not None, f"Missing root {root_name}"

    keep = set()
    stack = [root]
    while stack:
        o = stack.pop()
        keep.add(o)
        for ch in o.children:
            stack.append(ch)

    for obj in list(bpy.data.objects):
        if obj not in keep or obj.type in ('CAMERA', 'LIGHT'):
            bpy.data.objects.remove(obj, do_unlink=True)

    # Convert curve objects to meshes so glTF exports clean geometry
    bpy.ops.object.select_all(action='DESELECT')
    for obj in list(bpy.data.objects):
        if obj.type == 'CURVE':
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.convert(target='MESH')
            obj.select_set(False)


def export_glb(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        export_apply=True,
        export_materials='EXPORT',
        export_normals=True,
        export_texcoords=False,
        export_cameras=False,
        export_lights=False,
        export_animations=False,
        export_yup=True,
    )


def build_sevenseg(out):
    scene = rx.build_sevenseg_scene()
    root = bpy.data.objects['SevenSegRoot']
    mat_gold = bpy.data.materials.get('SegGold') or make_gold_mat('SegGold', '#e5bc6a', 0.14)
    # Add 4 input pads + rails along the left side of the PCB (+1, +2, +4, +8) leading into the display module
    for k in range(4):
        y = 0.66 - k * 0.44
        m_pad = make_emissive_mat(f'SegInPadMat_{k}', '#8b6eff', strength=0.15, base_hex='#161a2c')
        m_rail = make_emissive_mat(f'SegInRailMat_{k}', '#38e8ff', strength=0.15, base_hex='#16243a')
        add_cylinder(f'SegInPadBezel_{k}', 0.135, 0.05, (-1.92, y, 0.165), mat_gold, verts=20, bevel=0.008, parent=root)
        add_cylinder(f'SegInPad_{k}', 0.095, 0.075, (-1.92, y, 0.18), m_pad, verts=20, bevel=0.01, parent=root)
        add_curve_tube(
            f'SegInRail_{k}',
            [(-1.82, y, 0.175), (-1.28, y, 0.175), (-0.96, y * 0.65, 0.24)],
            0.022,
            m_rail,
            3,
            parent=root,
        )
    clean_scene_for_glb(scene, 'SevenSegRoot')
    export_glb(os.path.join(out, 'sevenseg.glb'))


def build_adder(out):
    scene = rx.build_adder_scene()
    root = bpy.data.objects['AdderRoot']
    mat_gold = bpy.data.materials.get('AddGold') or make_gold_mat('AddGold', '#e5bc6a', 0.14)
    # Replace the 3 shared stream tubes with 4 distinct input lanes per side + crystal pads
    for side, hexcol in (('a', '#8b6eff'), ('b', '#ffb85c')):
        for k in range(4):
            m_pad = make_emissive_mat(f'AddPadMat_{side}_{k}', hexcol, strength=0.15, base_hex='#161a2c')
            x = -2.30 + k * 0.40
            y = 1.38 if side == 'a' else -1.38
            add_cylinder(f'AddPadBezel_{side}_{k}', 0.17, 0.05, (x, y, 0.18), mat_gold, verts=20, bevel=0.008, parent=root)
            add_cylinder(f'AddPad_{side}_{k}', 0.125, 0.08, (x, y, 0.20), m_pad, verts=20, bevel=0.01, parent=root)
    # Give each StreamA/B/Sum its own material so Three.js can light individual rails
    for prefix, count, hexcol in (('StreamA_', 3, '#8b6eff'), ('StreamB_', 3, '#ffb85c'), ('StreamSum_', 5, '#38e8ff')):
        for k in range(count):
            obj = bpy.data.objects.get(f'{prefix}{k}')
            if obj:
                m = make_emissive_mat(f'{prefix}Mat_{k}', hexcol, strength=0.25, base_hex='#151d32')
                obj.data.materials.clear()
                obj.data.materials.append(m)
    for name, hexcol in (('CoreMergeA', '#8b6eff'), ('CoreMergeB', '#ffb85c'), ('CoreMergeOut', '#38e8ff')):
        obj = bpy.data.objects.get(name)
        if obj:
            m = make_emissive_mat(f'{name}Mat', hexcol, strength=0.35, base_hex='#151d32')
            obj.data.materials.clear()
            obj.data.materials.append(m)
    clean_scene_for_glb(scene, 'AdderRoot')
    export_glb(os.path.join(out, 'adder.glb'))


def build_multiplier(out):
    scene = rx.build_multiplier_scene()
    root = bpy.data.objects['MultiplierRoot']
    coords = [-1.225 + i * 0.35 for i in range(8)]
    for k in range(4):
        m_r = make_emissive_mat(f'MulRowRailMat_{k}', '#a78bfa', strength=0.18, base_hex='#1a1d33')
        m_c = make_emissive_mat(f'MulColRailMat_{k}', '#38e8ff', strength=0.18, base_hex='#16243a')
        r_obj = bpy.data.objects.get(f'RowRail_{k}')
        c_obj = bpy.data.objects.get(f'ColRail_{k}')
        if r_obj:
            r_obj.data.materials.clear()
            r_obj.data.materials.append(m_r)
        if c_obj:
            c_obj.data.materials.clear()
            c_obj.data.materials.append(m_c)
        add_box(f'MulInPadA_{k}', (0.30, 0.11, 0.055), (-2.05, coords[k], 0.17), m_r, bevel=0.008, segments=2, parent=root)
        add_box(f'MulInPadB_{k}', (0.11, 0.30, 0.055), (coords[k], -2.05, 0.17), m_c, bevel=0.008, segments=2, parent=root)
    clean_scene_for_glb(scene, 'MultiplierRoot')
    export_glb(os.path.join(out, 'multiplier.glb'))


def build_limiter(out):
    scene = rx.build_limiter_scene()
    root = bpy.data.objects['LimiterRoot']
    mat_gold = bpy.data.materials.get('LimGold') or make_gold_mat('LimGold', '#e5bc6a', 0.14)
    # Reset ("Fresh start") amber pad on the near guide rail
    m_reset = make_emissive_mat('LimResetPadMat', '#ffb85c', strength=0.15, base_hex='#1d1a14')
    add_cylinder('LimResetBezel', 0.19, 0.05, (-1.25, -0.52, 0.27), mat_gold, verts=20, bevel=0.008, parent=root)
    add_cylinder('LimResetPad', 0.145, 0.085, (-1.25, -0.52, 0.295), m_reset, verts=20, bevel=0.01, parent=root)
    # Knock pad on the far guide rail
    m_knock = make_emissive_mat('LimKnockPadMat', '#38e8ff', strength=0.15, base_hex='#14222c')
    add_cylinder('LimKnockBezel', 0.19, 0.05, (-1.25, 0.52, 0.27), mat_gold, verts=20, bevel=0.008, parent=root)
    add_cylinder('LimKnockPad', 0.145, 0.085, (-1.25, 0.52, 0.295), m_knock, verts=20, bevel=0.01, parent=root)
    # Reset blade/capsule positions to neutral
    bpy.data.objects['GateBladeF'].location = Vector((0, -0.44, 0))
    bpy.data.objects['GateBladeB'].location = Vector((0, 0.44, 0))
    bpy.data.objects['SignalCapsule'].location = Vector((-2.1, 0, 0.28))
    clean_scene_for_glb(scene, 'LimiterRoot')
    export_glb(os.path.join(out, 'limiter.glb'))


def build_counter(out):
    scene = rx.build_counter_scene()
    bpy.data.objects['ClockRotor'].rotation_euler = (0, 0, 0)
    clean_scene_for_glb(scene, 'CounterRoot')
    export_glb(os.path.join(out, 'counter.glb'))


BUILDERS = {
    'sevenseg': build_sevenseg,
    'adder': build_adder,
    'multiplier': build_multiplier,
    'limiter': build_limiter,
    'counter': build_counter,
}


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument('--outdir', default='public/models/play')
    p.add_argument('--scene', default='all', choices=['all', *BUILDERS])
    a = p.parse_args(argv)
    for name in (list(BUILDERS) if a.scene == 'all' else [a.scene]):
        BUILDERS[name](a.outdir)
        print(f'Exported {name}.glb')


if __name__ == '__main__':
    main()
