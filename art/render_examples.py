"""Render the 5 bespoke 3D Example Circuit loops for /app/ in Blender 4.5 Cycles.

Each circuit has an unmistakable physical 3D hardware subject rendered in Pinout's shared obsidian/titanium/gold/violet/cyan studio:
  - limiter    : Rate limiter (#1023) — physical machined titanium iris gate letting 3 cyan pulses pass (lighting 3 pip LEDs) then slamming shut in crimson-amber!
  - adder      : 16-bit adder (#13) — two streams of light (violet A + amber-gold B) curving into a beveled silicon combiner core and merging into one unified cyan stream!
  - sevenseg   : Seven-segment decoder (#5) — real 3D recessed ceramic & crystal seven-segment display cycling brightly through glowing digits (0 -> 3 -> 7 -> 5)!
  - multiplier : 8x8 multiplier (#12) — 3D orthogonal 8x8 gold/silicon crossbar matrix where intersecting row & column waves ignite 64 luminous nodes!
  - counter    : Counter with memory (#4) — 3-chamber precision titanium & crystal latch carousel stepping cleanly around 3 memory chambers (0 -> 1 -> 2)!

Usage:
  blender -b -P art/render_examples.py -- --scene all --frames 30 --width 560 --height 350 --samples 24 --outdir ...
  blender -b -P art/render_examples.py -- --scene all --full --width 560 --height 350 --samples 24 --outdir art/frames/examples
"""
import argparse
import math
import os
import sys
import bpy
from mathutils import Vector, Euler

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from studio_common import (
    COL_AMBER,
    COL_CYAN,
    COL_EMERALD,
    COL_RED,
    COL_VIOLET,
    add_area_light,
    add_bevel,
    add_box,
    add_camera,
    add_curve_tube,
    add_cylinder,
    add_hollow_frame,
    add_obsidian_floor,
    configure_render,
    ease_in_out,
    hex_rgba,
    keyframe_value,
    make_ceramic_mat,
    make_emissive_mat,
    make_gold_mat,
    make_nickel_mat,
    make_silicon_die_mat,
    make_titanium_mat,
    make_wave_emissive_mat,
    reset_scene,
    set_smooth,
    setup_bloom_compositor,
    setup_studio_lights,
    setup_studio_world,
)

TOTAL_FRAMES = 60  # 3.0 seconds @ 20 fps (seamless loop)


def _init_common():
    scene = reset_scene()
    scene.render.fps = 20
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 1
    scene.cycles.glossy_bounces = 3
    scene.cycles.transmission_bounces = 2
    scene.cycles.adaptive_threshold = 0.036
    setup_studio_world(scene, bg_hex='#06070d')
    setup_studio_lights(center=(0.0, 0.0, 0.35), scale=0.82)
    setup_bloom_compositor(scene, threshold=1.15, size=7, mix=-0.45)
    add_obsidian_floor(z=0.0, radius=16.0)
    return scene


# ==============================================================================
# 1. ex-limiter — Physical gate/turnstile letting 3 light pulses pass, then shutting
# ==============================================================================
def build_limiter_scene():
    scene = _init_common()
    mat_ceramic = make_ceramic_mat('LimCeramic', '#101424', 0.28)
    mat_titanium = make_titanium_mat('LimTitanium', '#242b40', 0.22)
    mat_gold = make_gold_mat('LimGold', '#e5bc6a', 0.14)
    mat_rail = make_gold_mat('LimRail', '#b88e46', 0.22)
    mat_gate_edge = make_emissive_mat('LimGateEdge', '#38e8ff', strength=3.0, base_hex='#1a2434')
    mat_pulse = make_emissive_mat('LimPulse', '#38e8ff', strength=11.0, base_hex='#38e8ff')
    mat_pips = [make_emissive_mat(f'LimPip_{i}', '#4ae3a0', strength=0.3, base_hex='#182628') for i in range(3)]

    root = bpy.data.objects.new('LimiterRoot', None)
    bpy.context.collection.objects.link(root)

    # Machined dark ceramic optical channel trough
    add_box('ChannelBase', (5.8, 2.2, 0.16), (0, 0, 0.08), mat_ceramic, bevel=0.03, segments=3, parent=root)
    for sy in (-0.52, 0.52):
        add_box(f'GuideRail_{sy}', (5.4, 0.09, 0.12), (0, sy, 0.21), mat_rail, bevel=0.012, segments=2, parent=root)

    # Heavy beveled titanium gate arch housing straddling the channel at X=0 (slim enough to reveal sliding shutter blades!)
    add_box('GatePillarF', (0.46, 0.48, 1.08), (0, -0.92, 0.68), mat_ceramic, bevel=0.03, segments=3, parent=root)
    add_box('GatePillarB', (0.46, 0.48, 1.08), (0, 0.92, 0.68), mat_ceramic, bevel=0.03, segments=3, parent=root)
    add_box('GateBridge', (0.58, 2.40, 0.30), (0, 0, 1.24), mat_titanium, bevel=0.032, segments=4, parent=root)
    # 3 glowing quota counter pip LEDs mounted across the top titanium bridge
    for i, py in enumerate([-0.55, 0.0, 0.55]):
        add_cylinder(f'PipBezel_{i}', 0.14, 0.06, (0, py, 1.40), mat_gold, verts=24, bevel=0.008, parent=root)
        add_cylinder(f'PipCore_{i}', 0.095, 0.08, (0, py, 1.41), mat_pips[i], verts=24, bevel=0.006, parent=root)

    # Twin sliding chamfered titanium gate shutter blades (meet at Y=0 to block channel!)
    blade_f = bpy.data.objects.new('GateBladeF', None)
    blade_b = bpy.data.objects.new('GateBladeB', None)
    bpy.context.collection.objects.link(blade_f)
    bpy.context.collection.objects.link(blade_b)
    blade_f.parent = root
    blade_b.parent = root

    add_box('BladeMeshF', (0.28, 0.54, 0.88), (0, -0.27, 0.62), mat_titanium, bevel=0.02, segments=3, parent=blade_f)
    add_box('BladeEdgeF', (0.31, 0.035, 0.84), (0, -0.015, 0.62), mat_gate_edge, bevel=0.005, segments=1, parent=blade_f)
    add_box('BladeMeshB', (0.28, 0.54, 0.88), (0, 0.27, 0.62), mat_titanium, bevel=0.02, segments=3, parent=blade_b)
    add_box('BladeEdgeB', (0.31, 0.035, 0.84), (0, 0.015, 0.62), mat_gate_edge, bevel=0.005, segments=1, parent=blade_b)

    # Glowing signal pulse capsule traveling along the gold guide rails
    pulse_obj = add_box('SignalCapsule', (0.58, 0.22, 0.14), (-2.8, 0, 0.28), mat_pulse, bevel=0.05, segments=4, parent=root)
    pulse_light = add_area_light('PulseLight', (0, 0, 0.25), (0, 0, -1.0), 14.0, COL_CYAN[:3], 0.5, 0.2, spread_deg=110.0)
    pulse_light.parent = pulse_obj

    cam, _ = add_camera('LimCam', loc=(-2.25, -4.05, 2.85), target=(0.0, 0.0, 0.52), lens=54.0, fstop=3.2)

    scene.frame_start = 1
    scene.frame_end = TOTAL_FRAMES
    edge_bsdf = mat_gate_edge.node_tree.nodes.get('Principled BSDF')
    pulse_bsdf = mat_pulse.node_tree.nodes.get('Principled BSDF')

    # Choreography over 60 frames:
    # Pulse 1 passes: f=1..14 (lights pip 0)
    # Pulse 2 passes: f=15..28 (lights pip 1)
    # Pulse 3 passes: f=29..42 (lights pip 2), gate slams shut at f=39..44!
    # Pulse 4 arrives & is BLOCKED at closed gate: f=43..55 (flashes crimson-amber), gate reopens f=56..60
    for f in range(1, TOTAL_FRAMES + 1):
        t = (f - 1) / float(TOTAL_FRAMES)
        ang = 2.0 * math.pi * t
        cam.location = Vector((-2.25 + 0.22 * math.sin(ang), -4.05 + 0.12 * math.cos(ang), 2.85))
        cam.keyframe_insert(data_path='location', frame=f)

        # Gate closed factor: 0 = open (blades retracted +-0.48), 1 = slammed shut (blades at 0)
        if f < 38:
            closed = 0.0
        elif f <= 43:
            closed = ease_in_out((f - 38) / 5.0)
        elif f <= 54:
            closed = 1.0
        else:
            closed = 1.0 - ease_in_out((f - 54) / 6.0)

        retract = (1.0 - closed) * 0.44
        blade_f.location = Vector((0, -retract, 0))
        blade_b.location = Vector((0, retract, 0))
        blade_f.keyframe_insert(data_path='location', frame=f)
        blade_b.keyframe_insert(data_path='location', frame=f)

        # Gate edge color: cyan when open, vivid crimson-amber when locked!
        er = COL_CYAN[0] * (1.0 - closed) + COL_RED[0] * closed
        eg = COL_CYAN[1] * (1.0 - closed) + COL_RED[1] * closed
        eb = COL_CYAN[2] * (1.0 - closed) + COL_RED[2] * closed
        edge_bsdf.inputs['Emission Color'].default_value = (er, eg, eb, 1.0)
        edge_bsdf.inputs['Emission Color'].keyframe_insert(data_path='default_value', frame=f)
        edge_bsdf.inputs['Emission Strength'].default_value = 2.5 + 8.5 * closed
        edge_bsdf.inputs['Emission Strength'].keyframe_insert(data_path='default_value', frame=f)

        # Pulse position & color
        if f <= 14:
            p = (f - 1) / 13.0
            px = -2.85 + p * 5.7
            blocked = 0.0
        elif f <= 28:
            p = (f - 15) / 13.0
            px = -2.85 + p * 5.7
            blocked = 0.0
        elif f <= 42:
            p = (f - 29) / 13.0
            px = -2.85 + p * 5.7
            blocked = 0.0
        else:
            # 4th pulse approaches X=-0.46, hits the shut titanium gate, bounces back slightly & fades
            p = (f - 43) / 17.0
            if p < 0.35:
                px = -2.85 + (p / 0.35) * 2.38
                blocked = 0.2
            elif p < 0.72:
                px = -0.47 - ((p - 0.35) / 0.37) * 0.28
                blocked = 1.0
            else:
                px = -0.75 - ((p - 0.72) / 0.28) * 2.1
                blocked = 1.0
        pulse_obj.location = Vector((px, 0, 0.28))
        pulse_obj.keyframe_insert(data_path='location', frame=f)

        pr = COL_CYAN[0] * (1.0 - blocked) + COL_AMBER[0] * blocked
        pg = COL_CYAN[1] * (1.0 - blocked) + COL_AMBER[1] * blocked
        pb = COL_CYAN[2] * (1.0 - blocked) + COL_AMBER[2] * blocked
        pulse_bsdf.inputs['Emission Color'].default_value = (pr, pg, pb, 1.0)
        pulse_bsdf.inputs['Emission Color'].keyframe_insert(data_path='default_value', frame=f)
        pulse_light.data.color = (pr, pg, pb)
        pulse_light.data.keyframe_insert(data_path='color', frame=f)

        # 3 counter pip LEDs light up sequentially as pulses 1, 2, 3 pass X=0, turn amber-red at full, then reset
        pip_on = [f >= 8 and f <= 56, f >= 22 and f <= 56, f >= 36 and f <= 56]
        for i in range(3):
            pb_node = mat_pips[i].node_tree.nodes.get('Principled BSDF')
            is_on = 1.0 if pip_on[i] else 0.0
            cr = COL_EMERALD[0] * (1.0 - closed) + COL_RED[0] * closed
            cg = COL_EMERALD[1] * (1.0 - closed) + COL_RED[1] * closed
            cb = COL_EMERALD[2] * (1.0 - closed) + COL_RED[2] * closed
            pb_node.inputs['Emission Color'].default_value = (cr, cg, cb, 1.0)
            pb_node.inputs['Emission Color'].keyframe_insert(data_path='default_value', frame=f)
            pb_node.inputs['Emission Strength'].default_value = 0.2 + 7.5 * is_on
            pb_node.inputs['Emission Strength'].keyframe_insert(data_path='default_value', frame=f)
    return scene


# ==============================================================================
# 2. ex-adder — Two streams of light merging into one unified stream via silicon core
# ==============================================================================
def build_adder_scene():
    scene = _init_common()
    mat_ceramic = make_ceramic_mat('AddCeramic', '#101424', 0.28)
    mat_titanium = make_titanium_mat('AddTitanium', '#242b40', 0.22)
    mat_gold = make_gold_mat('AddGold', '#e5bc6a', 0.14)
    mat_silicon = make_ceramic_mat('AddSiliconCore', '#090d1a', 0.26)

    mat_stream_a, sa_c, sa_p, sa_a = make_wave_emissive_mat('AddStreamA', '#8b6eff', '#c4b5fd', -3.0, 0.0, 0.65)
    mat_stream_b, sb_c, sb_p, sb_a = make_wave_emissive_mat('AddStreamB', '#ffb85c', '#8b6eff', -3.0, 0.0, 0.65)
    mat_stream_sum, ss_c, ss_p, ss_a = make_wave_emissive_mat('AddStreamSum', '#38e8ff', '#4ae3a0', -0.1, 3.0, 0.72)

    root = bpy.data.objects.new('AdderRoot', None)
    bpy.context.collection.objects.link(root)

    add_box('AdderBoard', (6.0, 3.6, 0.16), (0, 0, 0.08), mat_ceramic, bevel=0.035, segments=3, parent=root)

    # Central beveled silicon combiner die
    add_box('CombinerBody', (1.42, 1.42, 0.34), (0, 0, 0.33), mat_ceramic, bevel=0.03, segments=3, parent=root)
    add_hollow_frame('CombinerBezel', 1.24, 1.24, 0.88, 0.88, 0.08, (0, 0, 0.52), mat_gold, bevel=0.012, segments=2, parent=root)
    add_box('CombinerDie', (0.86, 0.86, 0.06), (0, 0, 0.51), mat_silicon, bevel=0.01, segments=2, parent=root)
    # Glowing internal Y-junction on the combiner die
    add_curve_tube('CoreMergeA', [(-0.42, 0.24, 0.55), (-0.05, 0.0, 0.55)], 0.022, mat_stream_a, 3, parent=root)
    add_curve_tube('CoreMergeB', [(-0.42, -0.24, 0.55), (-0.05, 0.0, 0.55)], 0.022, mat_stream_b, 3, parent=root)
    add_curve_tube('CoreMergeOut', [(-0.05, 0.0, 0.55), (0.44, 0.0, 0.55)], 0.032, mat_stream_sum, 4, parent=root)

    # Upper input stream A (3 parallel gold-flanked waveguides curving down-right into core)
    for k, dy in enumerate([-0.14, 0.0, 0.14]):
        pts_a = [
            (-2.95, 0.92 + dy, 0.21),
            (-1.65, 0.92 + dy, 0.21),
            (-1.02, 0.36 + dy * 0.7, 0.21),
            (-0.68, 0.32 + dy * 0.6, 0.34),
        ]
        add_curve_tube(f'StreamA_{k}', pts_a, 0.022, mat_stream_a, 3, parent=root)
        # Lower input stream B curving up-right into core
        pts_b = [
            (-2.95, -0.92 + dy, 0.21),
            (-1.65, -0.92 + dy, 0.21),
            (-1.02, -0.36 + dy * 0.7, 0.21),
            (-0.68, -0.32 + dy * 0.6, 0.34),
        ]
        add_curve_tube(f'StreamB_{k}', pts_b, 0.022, mat_stream_b, 3, parent=root)

    # Sculpted titanium channel bridges framing streams A, B, and unified Sum
    add_box('BridgeA', (0.36, 0.56, 0.14), (-1.95, 0.92, 0.24), mat_titanium, bevel=0.018, segments=2, parent=root)
    add_box('BridgeB', (0.36, 0.56, 0.14), (-1.95, -0.92, 0.24), mat_titanium, bevel=0.018, segments=2, parent=root)
    add_box('BridgeSum', (0.42, 0.82, 0.16), (1.75, 0.0, 0.25), mat_titanium, bevel=0.02, segments=2, parent=root)

    # Unified wider high-energy output stream (5 tightly packed cyan-emerald luminous lanes)
    for k, dy in enumerate([-0.24, -0.12, 0.0, 0.12, 0.24]):
        pts_s = [
            (0.68, dy * 0.75, 0.34),
            (1.02, dy, 0.215),
            (2.95, dy, 0.215),
        ]
        add_curve_tube(f'StreamSum_{k}', pts_s, 0.026, mat_stream_sum, 4, parent=root)

    core_light = add_area_light('AdderCoreLight', (0, 0, 0.85), (0, 0, 0.2), 16.0, COL_CYAN[:3], 0.9, 0.9, spread_deg=80.0)
    core_light.parent = root

    cam, _ = add_camera('AddCam', loc=(0.0, -4.55, 3.45), target=(0.0, 0.0, 0.28), lens=58.0, fstop=3.2)

    scene.frame_start = 1
    scene.frame_end = TOTAL_FRAMES
    for f in range(1, TOTAL_FRAMES + 1):
        t = (f - 1) / float(TOTAL_FRAMES)
        ang = 2.0 * math.pi * t
        cam.location = Vector((0.32 * math.sin(ang), -4.55 + 0.15 * math.cos(ang), 3.45))
        cam.keyframe_insert(data_path='location', frame=f)

        # Input streams A & B travel left -> center (t in [0.0, 0.56])
        if t <= 0.58:
            p = t / 0.58
            x_pos = -3.1 + p * 3.3
            pwr = 9.5 * math.sin(p * math.pi)
        else:
            x_pos, pwr = -3.8, 0.0
        keyframe_value(sa_c, f, x_pos)
        keyframe_value(sa_p, f, pwr)
        keyframe_value(sa_a, f, 0.65)
        keyframe_value(sb_c, f, x_pos)
        keyframe_value(sb_p, f, pwr)
        keyframe_value(sb_a, f, 0.65)

        # Unified brighter Sum stream bursts right from center (t in [0.38, 0.96])
        if 0.38 <= t <= 0.96:
            p = (t - 0.38) / 0.58
            sx = -0.2 + p * 3.4
            spwr = 12.0 * math.sin(p * math.pi)
        else:
            sx, spwr = 3.8, 0.0
        keyframe_value(ss_c, f, sx)
        keyframe_value(ss_p, f, spwr)
        keyframe_value(ss_a, f, 0.70)
        core_light.data.energy = 6.0 + 18.0 * math.exp(-(((t - 0.48) / 0.16) ** 2))
        core_light.data.keyframe_insert(data_path='energy', frame=f)
    return scene


# ==============================================================================
# 3. ex-sevenseg — Real 3D physical glowing 7-segment hardware digit display
# ==============================================================================
# Standard 7-segment map (a=top, b=top-right, c=bot-right, d=bot, e=bot-left, f=top-left, g=mid)
DIGIT_MASKS = {
    0: (1, 1, 1, 1, 1, 1, 0),
    3: (1, 1, 1, 1, 0, 0, 1),
    7: (1, 1, 1, 0, 0, 0, 0),
    5: (1, 0, 1, 1, 0, 1, 1),
}
DIGIT_SEQ = [0, 3, 7, 5]


def build_sevenseg_scene():
    scene = _init_common()
    mat_ceramic = make_ceramic_mat('SegCeramic', '#0f1322', 0.28)
    mat_titanium = make_titanium_mat('SegTitanium', '#242b40', 0.22)
    mat_gold = make_gold_mat('SegGold', '#e5bc6a', 0.14)
    mat_face = make_ceramic_mat('SegFace', '#080b14', 0.20)

    root = bpy.data.objects.new('SevenSegRoot', None)
    bpy.context.collection.objects.link(root)

    # Angled dark hardware module housing (tilted slightly toward camera for macro hero appeal!)
    mod = bpy.data.objects.new('DisplayModule', None)
    bpy.context.collection.objects.link(mod)
    mod.parent = root
    mod.location = Vector((0, 0, 0.30))
    mod.rotation_euler = Euler((math.radians(24.0), 0, math.radians(-8.0)), 'XYZ')

    # Dark PCB pedestal underneath
    add_box('SegPcb', (4.8, 3.6, 0.14), (0, 0, 0.07), mat_ceramic, bevel=0.03, segments=3, parent=root)

    # Precision chamfered titanium display bezel & recessed dark ceramic face
    add_box('SegBody', (1.96, 2.52, 0.36), (0, 0, 0.18), mat_ceramic, bevel=0.04, segments=3, parent=mod)
    add_hollow_frame('SegBezel', 1.88, 2.44, 1.48, 2.04, 0.14, (0, 0, 0.39), mat_titanium, bevel=0.025, segments=3, parent=mod)
    add_hollow_frame('SegGoldTrim', 1.54, 2.10, 1.46, 2.02, 0.04, (0, 0, 0.44), mat_gold, bevel=0.005, segments=2, parent=mod)
    add_box('SegRecessFace', (1.46, 2.02, 0.04), (0, 0, 0.36), mat_face, bevel=0.005, segments=1, parent=mod)

    # 7 precision gold output pins emerging along the bottom edge of the display module
    for i in range(7):
        px = -0.66 + i * 0.22
        add_box(f'SegPin_{i}', (0.07, 0.32, 0.04), (px, -1.36, 0.14), mat_gold, bevel=0.008, segments=2, parent=mod)

    # 7 sculpted bevelled crystal diffuser segments (a..g)
    # Segment geometry: (cx, cy, sx, sy)
    seg_layout = [
        (0.0, 0.72, 0.68, 0.13),    # a: top
        (0.42, 0.36, 0.13, 0.60),   # b: top-right
        (0.42, -0.36, 0.13, 0.60),  # c: bot-right
        (0.0, -0.72, 0.68, 0.13),   # d: bottom
        (-0.42, -0.36, 0.13, 0.60), # e: bot-left
        (-0.42, 0.36, 0.13, 0.60),  # f: top-left
        (0.0, 0.0, 0.66, 0.13),     # g: middle
    ]
    seg_mats = []
    for si, (sx, sy, sw, sh) in enumerate(seg_layout):
        m = make_emissive_mat(f'SegMat_{si}', '#38e8ff', strength=0.1, base_hex='#121928', roughness=0.22)
        seg_mats.append(m)
        add_box(f'Segment_{si}', (sw, sh, 0.06), (sx, sy, 0.405), m, bevel=0.022, segments=3, parent=mod)

    # Decimal point accent jewel
    mat_dp = make_emissive_mat('SegDP', '#8b6eff', strength=3.5, base_hex='#241e3c')
    add_cylinder('SegDPDot', 0.065, 0.05, (0.60, -0.72, 0.405), mat_dp, verts=24, bevel=0.012, parent=mod)

    seg_light = add_area_light('SegGlowLight', (0, 0, 0.75), (0, 0, 0.3), 12.0, COL_CYAN[:3], 1.1, 1.5, spread_deg=95.0)
    seg_light.parent = mod

    cam, _ = add_camera('SegCam', loc=(0.45, -4.25, 3.15), target=(0.0, 0.0, 0.52), lens=58.0, fstop=3.2)

    scene.frame_start = 1
    scene.frame_end = TOTAL_FRAMES
    frames_per_digit = TOTAL_FRAMES // len(DIGIT_SEQ)  # 15 frames each

    for f in range(1, TOTAL_FRAMES + 1):
        t = (f - 1) / float(TOTAL_FRAMES)
        ang = 2.0 * math.pi * t
        cam.location = Vector((0.45 + 0.28 * math.sin(ang), -4.25 + 0.14 * math.cos(ang), 3.15))
        cam.keyframe_insert(data_path='location', frame=f)

        slot = (f - 1) // frames_per_digit
        local = (f - 1) % frames_per_digit
        cur_mask = DIGIT_MASKS[DIGIT_SEQ[slot % len(DIGIT_SEQ)]]
        nxt_mask = DIGIT_MASKS[DIGIT_SEQ[(slot + 1) % len(DIGIT_SEQ)]]
        # Smooth 3-frame crossfade at the end of each 15-frame digit hold
        blend = ease_in_out((local - (frames_per_digit - 3)) / 3.0) if local >= frames_per_digit - 3 else 0.0

        for si in range(7):
            val = cur_mask[si] * (1.0 - blend) + nxt_mask[si] * blend
            bsdf = seg_mats[si].node_tree.nodes.get('Principled BSDF')
            bsdf.inputs['Emission Strength'].default_value = 0.08 + 9.2 * val
            bsdf.inputs['Emission Strength'].keyframe_insert(data_path='default_value', frame=f)
    return scene


# ==============================================================================
# 4. ex-multiplier — 3D orthogonal 8x8 silicon crossbar matrix with intersecting waves
# ==============================================================================
def build_multiplier_scene():
    scene = _init_common()
    mat_ceramic = make_ceramic_mat('MulCeramic', '#101424', 0.28)
    mat_gold = make_gold_mat('MulGold', '#e5bc6a', 0.14)
    mat_silicon = make_silicon_die_mat('MulSilicon')

    mat_row, row_c, row_p, row_a = make_wave_emissive_mat('MulRowWave', '#8b6eff', '#c4b5fd', -1.5, 1.5, 0.45)
    mat_col, col_c, col_p, col_a = make_wave_emissive_mat('MulColWave', '#38e8ff', '#4ae3a0', -1.5, 1.5, 0.45)
    # 8 diagonal wave-groups for the 64 intersection nodes (d = r + c in 0..14 -> 8 buckets)
    node_mats = [make_emissive_mat(f'MulDiag_{d}', '#38e8ff', strength=0.3, base_hex='#182238') for d in range(15)]

    root = bpy.data.objects.new('MultiplierRoot', None)
    bpy.context.collection.objects.link(root)

    # Dark ceramic square carrier + iridescent wafer bed
    add_box('MulBase', (3.9, 3.9, 0.22), (0, 0, 0.11), mat_ceramic, bevel=0.035, segments=3, parent=root)
    add_hollow_frame('MulGoldRim', 3.42, 3.42, 3.16, 3.16, 0.06, (0, 0, 0.24), mat_gold, bevel=0.008, segments=2, parent=root)
    add_box('MulWafer', (3.12, 3.12, 0.05), (0, 0, 0.23), mat_silicon, bevel=0.008, segments=2, parent=root)

    coords = [-1.225 + i * 0.35 for i in range(8)]
    # 8 horizontal row rails + 8 vertical column rails + 64 sculpted micro-junction nodes!
    for i, c in enumerate(coords):
        add_box(f'RowRail_{i}', (2.96, 0.036, 0.028), (0, c, 0.28), mat_row, bevel=0.004, segments=1, parent=root)
        add_box(f'ColRail_{i}', (0.036, 2.96, 0.028), (c, 0, 0.315), mat_col, bevel=0.004, segments=1, parent=root)
        # Edge gold pins on left and right
        add_box(f'MulPinL_{i}', (0.28, 0.09, 0.04), (-2.05, c, 0.12), mat_gold, bevel=0.006, segments=1, parent=root)
        add_box(f'MulPinR_{i}', (0.28, 0.09, 0.04), (2.05, c, 0.12), mat_gold, bevel=0.006, segments=1, parent=root)

    for r, y in enumerate(coords):
        for c, x in enumerate(coords):
            d = r + c
            add_box(f'Node_{r}_{c}', (0.11, 0.11, 0.075), (x, y, 0.31), node_mats[d], bevel=0.015, segments=2, parent=root)

    cam, _ = add_camera('MulCam', loc=(-1.65, -4.45, 3.85), target=(0.0, 0.0, 0.25), lens=58.0, fstop=3.2)

    scene.frame_start = 1
    scene.frame_end = TOTAL_FRAMES
    for f in range(1, TOTAL_FRAMES + 1):
        t = (f - 1) / float(TOTAL_FRAMES)
        ang = 2.0 * math.pi * t
        cam.location = Vector((-1.65 + 0.35 * math.sin(ang), -4.45 + 0.18 * math.cos(ang), 3.85))
        cam.keyframe_insert(data_path='location', frame=f)

        # Seamless periodic rail sweep & diagonal multiplication wave across diagonals 0..14!
        sweep = -1.55 * math.cos(ang)
        keyframe_value(row_c, f, sweep)
        keyframe_value(row_p, f, 5.5)
        keyframe_value(row_a, f, 0.4)
        keyframe_value(col_c, f, sweep)
        keyframe_value(col_p, f, 5.5)
        keyframe_value(col_a, f, 0.4)

        diag_pos = t * 15.0
        for d in range(15):
            # Periodic distance mod 15 for seamless wrap!
            dist = min(abs(d - diag_pos), 15.0 - abs(d - diag_pos))
            val = math.exp(-((dist / 1.75) ** 2))
            bsdf = node_mats[d].node_tree.nodes.get('Principled BSDF')
            mix = d / 14.0
            cr = COL_VIOLET[0] * (1.0 - mix) + COL_CYAN[0] * mix
            cg = COL_VIOLET[1] * (1.0 - mix) + COL_CYAN[1] * mix
            cb = COL_VIOLET[2] * (1.0 - mix) + COL_CYAN[2] * mix
            bsdf.inputs['Emission Color'].default_value = (cr, cg, cb, 1.0)
            bsdf.inputs['Emission Color'].keyframe_insert(data_path='default_value', frame=f)
            bsdf.inputs['Emission Strength'].default_value = 0.25 + 9.5 * val
            bsdf.inputs['Emission Strength'].keyframe_insert(data_path='default_value', frame=f)
    return scene


# ==============================================================================
# 5. ex-counter — 3-chamber precision latch memory carousel stepping mod-3
# ==============================================================================
def build_counter_scene():
    scene = _init_common()
    mat_ceramic = make_ceramic_mat('CntCeramic', '#101424', 0.28)
    mat_titanium = make_titanium_mat('CntTitanium', '#242b40', 0.22)
    mat_gold = make_gold_mat('CntGold', '#e5bc6a', 0.14)
    mat_silicon = make_silicon_die_mat('CntSilicon')
    mat_pointer = make_emissive_mat('CntPointer', '#38e8ff', strength=8.5, base_hex='#38e8ff')
    mat_cells = [make_emissive_mat(f'CntCell_{i}', '#8b6eff', strength=0.3, base_hex='#171e34') for i in range(3)]

    root = bpy.data.objects.new('CounterRoot', None)
    bpy.context.collection.objects.link(root)

    # Circular dark ceramic base ring & silicon core
    add_cylinder('CntBase', 1.95, 0.24, (0, 0, 0.12), mat_ceramic, verts=56, bevel=0.025, parent=root)
    add_cylinder('CntInnerDie', 1.48, 0.08, (0, 0, 0.26), mat_silicon, verts=56, bevel=0.012, parent=root)

    bpy.ops.mesh.primitive_torus_add(major_radius=1.68, minor_radius=0.055, major_segments=56, minor_segments=14, location=(0, 0, 0.28))
    ring = bpy.context.active_object
    set_smooth(ring)
    ring.data.materials.append(mat_gold)
    ring.parent = root

    # 3 sculpted memory latch chambers arranged at 120° triad around the center rotor
    cell_angles = [math.radians(90.0), math.radians(210.0), math.radians(330.0)]
    cell_lights = []
    for i, a in enumerate(cell_angles):
        r = 1.08
        cx, cy = math.cos(a) * r, math.sin(a) * r
        # Machined ceramic chamber housing + gold collar + luminous crystal latch core
        add_cylinder(f'CellHousing_{i}', 0.48, 0.30, (cx, cy, 0.38), mat_titanium, verts=32, bevel=0.022, parent=root)
        add_cylinder(f'CellGoldRing_{i}', 0.36, 0.34, (cx, cy, 0.39), mat_gold, verts=32, bevel=0.010, parent=root)
        add_cylinder(f'CellCore_{i}', 0.26, 0.40, (cx, cy, 0.42), mat_cells[i], verts=32, bevel=0.020, parent=root)
        cl = add_area_light(f'CellLight_{i}', (cx, cy, 0.85), (cx, cy, 0.3), 1.0, COL_CYAN[:3], 0.5, 0.5, spread_deg=70.0)
        cl.parent = root
        cell_lights.append(cl)

    # Central stepped brushed-titanium clock rotor with glowing cyan pointer arm!
    rotor = bpy.data.objects.new('ClockRotor', None)
    bpy.context.collection.objects.link(rotor)
    rotor.parent = root
    rotor.location = Vector((0, 0, 0.44))

    add_cylinder('RotorHub', 0.46, 0.28, (0, 0, 0.0), mat_titanium, verts=36, bevel=0.02, parent=rotor)
    add_cylinder('RotorCap', 0.24, 0.32, (0, 0, 0.02), mat_gold, verts=24, bevel=0.01, parent=rotor)
    # Pointer arm pointing along +Y at angle 0 (which aligns with cell 0 at 90°)
    add_box('RotorArm', (0.12, 0.58, 0.10), (0, 0.44, 0.04), mat_titanium, bevel=0.015, segments=2, parent=rotor)
    add_box('RotorBeam', (0.048, 0.48, 0.04), (0, 0.48, 0.10), mat_pointer, bevel=0.008, segments=2, parent=rotor)

    cam, _ = add_camera('CntCam', loc=(0.0, -4.35, 3.65), target=(0.0, 0.0, 0.32), lens=58.0, fstop=3.2)

    scene.frame_start = 1
    scene.frame_end = TOTAL_FRAMES
    beat_len = TOTAL_FRAMES // 3  # 20 frames per state (0 -> 1 -> 2 -> 0)
    cell_cols = [COL_VIOLET[:3], COL_CYAN[:3], COL_EMERALD[:3]]

    for f in range(1, TOTAL_FRAMES + 1):
        t = (f - 1) / float(TOTAL_FRAMES)
        ang = 2.0 * math.pi * t
        cam.location = Vector((0.35 * math.sin(ang), -4.35 + 0.14 * math.cos(ang), 3.65))
        cam.keyframe_insert(data_path='location', frame=f)

        # Stepped mechanical detent rotation: holds state cleanly then snaps smoothly 120° to next latch!
        step_idx = (f - 1) // beat_len
        local = (f - 1) % beat_len
        snap = ease_in_out(min(1.0, max(0.0, (local - 13) / 7.0)))
        rotor_deg = (step_idx + snap) * 120.0
        rotor.rotation_euler = Euler((0, 0, math.radians(rotor_deg)), 'XYZ')
        rotor.keyframe_insert(data_path='rotation_euler', frame=f)

        for i in range(3):
            active_cur = 1.0 if (step_idx % 3) == i else 0.0
            active_nxt = 1.0 if ((step_idx + 1) % 3) == i else 0.0
            glow = active_cur * (1.0 - snap) + active_nxt * snap
            bsdf = mat_cells[i].node_tree.nodes.get('Principled BSDF')
            bsdf.inputs['Emission Color'].default_value = (*cell_cols[i], 1.0)
            bsdf.inputs['Emission Color'].keyframe_insert(data_path='default_value', frame=f)
            bsdf.inputs['Emission Strength'].default_value = 0.25 + 9.0 * glow
            bsdf.inputs['Emission Strength'].keyframe_insert(data_path='default_value', frame=f)
            cell_lights[i].data.color = cell_cols[i]
            cell_lights[i].data.energy = 0.5 + 16.0 * glow
            cell_lights[i].data.keyframe_insert(data_path='energy', frame=f)
    return scene


SCENES = {
    'limiter': build_limiter_scene,
    'adder': build_adder_scene,
    'sevenseg': build_sevenseg_scene,
    'multiplier': build_multiplier_scene,
    'counter': build_counter_scene,
}


def main():
    argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument('--scene', type=str, default='all', choices=['all', *SCENES.keys()])
    parser.add_argument('--frames', type=str, default='30')
    parser.add_argument('--full', action='store_true')
    parser.add_argument('--width', type=int, default=560)
    parser.add_argument('--height', type=int, default=350)
    parser.add_argument('--samples', type=int, default=24)
    parser.add_argument('--outdir', type=str, required=True)
    args = parser.parse_args(argv)

    targets = list(SCENES.keys()) if args.scene == 'all' else [args.scene]
    for name in targets:
        out_sub = os.path.join(args.outdir, f'ex-{name}')
        os.makedirs(out_sub, exist_ok=True)
        scene = SCENES[name]()
        configure_render(scene, args.width, args.height, samples=args.samples)
        frames = list(range(1, TOTAL_FRAMES + 1)) if args.full else [int(x.strip()) for x in args.frames.split(',') if x.strip()]
        for f in frames:
            scene.frame_set(f)
            scene.render.filepath = os.path.join(out_sub, f'frame_{f:04d}.png')
            bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    main()
