
"""Render reactive 3D stills for the /play/ page in the approved silver/titanium studio look.

Reuses the approved example scenes from art/render_examples.py and drives their lights from
real circuit state instead of time:
  sevenseg   : one still per distinct real output pattern (segments a..g exactly as the circuit drives them)
  adder      : base (all dark) + one still per input switch with its own input lane lit + output glow levels
  multiplier : base + one still per input switch lighting its row/column rail + output glow levels
  limiter    : gate open / shut, memory pips 0..3, knock pulse present or not
  counter    : memory chamber 0, 1, 2 lit, with the blink output lit or not

Usage:
  blender -b -P art/render_play_reactive.py -- --scene all --outdir /workspace/pinout-play-shots/frames --samples 32
"""
import argparse
import math
import os
import sys
import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import render_examples as rx
from studio_common import add_box, configure_render, make_emissive_mat

# Real seven-segment output patterns (bits a..g, a = bit 0) produced by processor 39 circuit #5.
SEG_PATTERNS = {
    '0': 0b0111111,
    '1': 0b0000110,
    '2': 0b1011011,
    '3': 0b1001111,
    '4': 0b1100110,
    '5': 0b1101101,
    '6': 0b1111101,
    '7': 0b0000111,
    '8': 0b1111111,
    '9': 0b1101111,
}


def bsdf(mat):
    return mat.node_tree.nodes.get('Principled BSDF')


def set_emission(mat, strength):
    bsdf(mat).inputs['Emission Strength'].default_value = strength


def clear_anim(scene):
    for obj in bpy.data.objects:
        if obj.animation_data:
            obj.animation_data_clear()
    for mat in bpy.data.materials:
        if mat.node_tree and mat.node_tree.animation_data:
            mat.node_tree.animation_data_clear()
        if mat.animation_data:
            mat.animation_data_clear()
    for light in bpy.data.lights:
        if light.animation_data:
            light.animation_data_clear()
    scene.frame_set(1)


def fix_camera(scene, loc):
    cam = scene.camera
    cam.location = Vector(loc)


def render(scene, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def mats_by_prefix(prefix):
    out = []
    i = 0
    while True:
        m = bpy.data.materials.get(f'{prefix}{i}')
        if m is None:
            break
        out.append(m)
        i += 1
    return out


# ---------------------------------------------------------------- seven segment
def scene_sevenseg(out, samples):
    scene = rx.build_sevenseg_scene()
    clear_anim(scene)
    fix_camera(scene, (0.45, -4.25, 3.15))
    configure_render(scene, 560, 350, samples=samples)
    segs = mats_by_prefix('SegMat_')
    assert len(segs) == 7, len(segs)
    glow = bpy.data.objects.get('SegGlowLight')
    for name, pat in list(SEG_PATTERNS.items()) + [('blank', 0)]:
        lit = 0
        for i, m in enumerate(segs):
            on = (pat >> i) & 1
            lit += on
            set_emission(m, 0.08 + 9.2 * on)
        if glow:
            glow.data.energy = 2.0 + 1.6 * lit
        render(scene, os.path.join(out, 'sevenseg', f'{name}.png'))


# ---------------------------------------------------------------- adder
def scene_adder(out, samples):
    scene = rx.build_adder_scene()
    clear_anim(scene)
    fix_camera(scene, (0.0, -4.55, 3.45))
    configure_render(scene, 560, 350, samples=samples)
    A = bpy.data.materials['AddStreamA']
    B = bpy.data.materials['AddStreamB']
    S = bpy.data.materials['AddStreamSum']
    core = bpy.data.objects.get('AdderCoreLight')

    # Four slim input lanes per side, one per switch (+1, +2, +4, +8), sitting on the board
    # just outside the existing stream bundles.
    lanes = {'a': [], 'b': []}
    # Four crystal input pads per side, one per switch (+1, +2, +4, +8), placed on the visible
    # part of each input stream: side A on the upper-left run, side B on the lower-left run.
    from studio_common import add_cylinder
    for side, hexcol in (('a', '#8b6eff'), ('b', '#ffb85c')):
        for k in range(4):
            m = make_emissive_mat(f'Lane_{side}_{k}', hexcol, strength=0.15, base_hex='#161a2c')
            if side == 'a':
                x, y = -2.25 + k * 0.40, 1.38
            else:
                x, y = -2.25 + k * 0.40, -1.38
            add_cylinder(f'LanePad_{side}_{k}', 0.15, 0.10, (x, y, 0.25), m, verts=24, bevel=0.012)
            lanes[side].append(m)

    def lanes_set(mask_a, mask_b):
        for k in range(4):
            set_emission(lanes['a'][k], 0.12 + 11.0 * ((mask_a >> k) & 1))
            set_emission(lanes['b'][k], 0.12 + 11.0 * ((mask_b >> k) & 1))

    def streams(a_on, b_on, level):
        A.node_tree.nodes['PulsePower'].outputs[0].default_value = 3.0 * a_on
        A.node_tree.nodes['PulseCenter'].outputs[0].default_value = -1.8
        B.node_tree.nodes['PulsePower'].outputs[0].default_value = 3.0 * b_on
        B.node_tree.nodes['PulseCenter'].outputs[0].default_value = -1.8
        S.node_tree.nodes['PulsePower'].outputs[0].default_value = 12.0 * level
        S.node_tree.nodes['PulseCenter'].outputs[0].default_value = 1.8
        if core:
            core.data.energy = 4.0 + 20.0 * level

    d = os.path.join(out, 'adder')
    lanes_set(0, 0); streams(0, 0, 0)
    render(scene, os.path.join(d, 'base.png'))
    for k in range(4):
        lanes_set(1 << k, 0); streams(1, 0, 0)
        render(scene, os.path.join(d, f'a{k}.png'))
        lanes_set(0, 1 << k); streams(0, 1, 0)
        render(scene, os.path.join(d, f'b{k}.png'))
    for lvl, v in enumerate((0.34, 0.67, 1.0), start=1):
        lanes_set(0, 0); streams(0, 0, v)
        render(scene, os.path.join(d, f'out{lvl}.png'))


# ---------------------------------------------------------------- multiplier
def scene_multiplier(out, samples):
    scene = rx.build_multiplier_scene()
    clear_anim(scene)
    fix_camera(scene, (-1.65, -4.45, 3.85))
    configure_render(scene, 560, 350, samples=samples)
    rows = bpy.data.materials['MulRowWave']
    cols = bpy.data.materials['MulColWave']
    nodes = mats_by_prefix('MulDiag_')
    coords = [-1.225 + i * 0.35 for i in range(8)]

    row_mats, col_mats = [], []
    for k in range(4):
        m = make_emissive_mat(f'PlayRow_{k}', '#8b6eff', strength=0.12, base_hex='#161a2c')
        add_box(f'PlayRowPin_{k}', (0.30, 0.10, 0.05), (-2.05, coords[k], 0.17), m, bevel=0.008, segments=2)
        row_mats.append(m)
        m2 = make_emissive_mat(f'PlayCol_{k}', '#38e8ff', strength=0.12, base_hex='#161a2c')
        add_box(f'PlayColPin_{k}', (0.10, 0.30, 0.05), (coords[k], -2.05, 0.17), m2, bevel=0.008, segments=2)
        col_mats.append(m2)
    # matching dark pins for the unused rails so the look stays even
    dark = make_emissive_mat('PlayPinDark', '#1a2033', strength=0.05, base_hex='#1a2033')
    for k in range(4, 8):
        add_box(f'PlayRowPin_{k}', (0.30, 0.10, 0.05), (-2.05, coords[k], 0.17), dark, bevel=0.008, segments=2)
        add_box(f'PlayColPin_{k}', (0.10, 0.30, 0.05), (coords[k], -2.05, 0.17), dark, bevel=0.008, segments=2)

    rail_objs_row = [bpy.data.objects[f'RowRail_{i}'] for i in range(8)]
    rail_objs_col = [bpy.data.objects[f'ColRail_{i}'] for i in range(8)]
    row_on = [make_emissive_mat(f'PlayRowRail_{k}', '#a78bfa', strength=0.2, base_hex='#1a1d33') for k in range(4)]
    col_on = [make_emissive_mat(f'PlayColRail_{k}', '#38e8ff', strength=0.2, base_hex='#16243a') for k in range(4)]

    def rails(mask_a, mask_b):
        for k in range(4):
            on_a = (mask_a >> k) & 1
            on_b = (mask_b >> k) & 1
            set_emission(row_mats[k], 0.12 + 12.0 * on_a)
            set_emission(col_mats[k], 0.12 + 12.0 * on_b)
            rail_objs_row[k].data.materials.clear()
            rail_objs_row[k].data.materials.append(row_on[k] if on_a else rows)
            set_emission(row_on[k], 7.0)
            rail_objs_col[k].data.materials.clear()
            rail_objs_col[k].data.materials.append(col_on[k] if on_b else cols)
            set_emission(col_on[k], 7.0)
        set_emission(rows, 0.15)
        set_emission(cols, 0.15)

    def glow(level):
        for m in nodes:
            set_emission(m, 0.25 + 6.5 * level)

    d = os.path.join(out, 'multiplier')
    rails(0, 0); glow(0)
    render(scene, os.path.join(d, 'base.png'))
    for k in range(4):
        rails(1 << k, 0); glow(0)
        render(scene, os.path.join(d, f'a{k}.png'))
        rails(0, 1 << k); glow(0)
        render(scene, os.path.join(d, f'b{k}.png'))
    for lvl, v in enumerate((0.34, 0.67, 1.0), start=1):
        rails(0, 0); glow(v)
        render(scene, os.path.join(d, f'out{lvl}.png'))


# ---------------------------------------------------------------- limiter
def scene_limiter(out, samples):
    scene = rx.build_limiter_scene()
    clear_anim(scene)
    fix_camera(scene, (-2.25, -4.05, 2.85))
    configure_render(scene, 560, 350, samples=samples)
    edge = bpy.data.materials['LimGateEdge']
    pulse = bpy.data.materials['LimPulse']
    pips = mats_by_prefix('LimPip_')
    bf = bpy.data.objects['GateBladeF']
    bb = bpy.data.objects['GateBladeB']
    cap = bpy.data.objects['SignalCapsule']
    d = os.path.join(out, 'limiter')
    # "Fresh start" switch: an amber crystal pad on the near guide rail that lights while it is on.
    from studio_common import add_cylinder
    reset_mat = make_emissive_mat('PlayResetPad', '#ffb85c', strength=0.15, base_hex='#1d1a14')
    add_cylinder('PlayResetPad', 0.17, 0.10, (-1.25, -0.52, 0.30), reset_mat, verts=24, bevel=0.012)
    for mem in range(4):
      for reset in (0, 1):
        for knock in (0, 1):
            set_emission(reset_mat, 0.15 + 11.0 * reset)
            closed = 1.0 if mem >= 3 else 0.0
            retract = (1.0 - closed) * 0.44
            bf.location = Vector((0, -retract, 0))
            bb.location = Vector((0, retract, 0))
            eb = bsdf(edge)
            col_open = rx.COL_CYAN
            col_closed = rx.COL_RED
            eb.inputs['Emission Color'].default_value = tuple(col_open[i] * (1 - closed) + col_closed[i] * closed for i in range(3)) + (1.0,)
            set_emission(edge, 2.5 + 8.5 * closed)
            for i in range(3):
                pb = bsdf(pips[i])
                pb.inputs['Emission Color'].default_value = tuple(rx.COL_EMERALD[j] * (1 - closed) + rx.COL_RED[j] * closed for j in range(3)) + (1.0,)
                set_emission(pips[i], 0.2 + 7.5 * (1.0 if mem > i else 0.0))
            set_emission(pulse, 11.0 if knock else 0.15)
            cap.location = Vector((-1.9, 0, 0.28))
            render(scene, os.path.join(d, f'm{mem}-k{knock}-r{reset}.png'))


# ---------------------------------------------------------------- counter
def scene_counter(out, samples):
    scene = rx.build_counter_scene()
    clear_anim(scene)
    fix_camera(scene, (0.0, -4.35, 3.65))
    configure_render(scene, 560, 350, samples=samples)
    cells = mats_by_prefix('CntCell_')
    rotor = bpy.data.objects['ClockRotor']
    pointer = bpy.data.materials['CntPointer']
    cols = [rx.COL_VIOLET[:3], rx.COL_CYAN[:3], rx.COL_EMERALD[:3]]
    d = os.path.join(out, 'counter')
    for st in range(3):
        for blink in (0, 1):
            rotor.rotation_euler = (0, 0, math.radians(st * 120.0))
            for i in range(3):
                bsdf(cells[i]).inputs['Emission Color'].default_value = (*cols[i], 1.0)
                set_emission(cells[i], 0.25 + 9.0 * (1.0 if i == st else 0.0))
            set_emission(pointer, 12.0 if blink else 2.0)
            render(scene, os.path.join(d, f's{st}-b{blink}.png'))


SCENES = {
    'sevenseg': scene_sevenseg,
    'adder': scene_adder,
    'multiplier': scene_multiplier,
    'limiter': scene_limiter,
    'counter': scene_counter,
}


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument('--scene', default='all', choices=['all', *SCENES])
    p.add_argument('--samples', type=int, default=32)
    p.add_argument('--outdir', required=True)
    a = p.parse_args(argv)
    for name in (list(SCENES) if a.scene == 'all' else [a.scene]):
        SCENES[name](a.outdir, a.samples)


if __name__ == '__main__':
    main()

