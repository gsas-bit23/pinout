"""Render the Pinout Hero 3D Processor cinematic loop in Blender 4.5 Cycles (v2 flagship craft).

Usage:
  blender -b -P art/render_hero.py -- --frames 24,64,100,144 --width 960 --height 600 --samples 48 --outdir /workspace/pinout-redesign-shots/agy/r3/hero_v2
  blender -b -P art/render_hero.py -- --full --width 1152 --height 720 --samples 48 --outdir art/frames/hero
"""
import argparse
import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Euler

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from studio_common import (
    COL_CYAN,
    COL_VIOLET,
    add_area_light,
    add_bevel,
    add_bezier_wire,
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

DEFAULT_TOTAL_FRAMES = 160  # 8.0 seconds @ 20 fps (seamless periodic loop)


def create_gull_wing_pin(name, loc, rot_z, mat_gold, mat_solder, parent=None, scale_y=1.0):
    """Creates a realistic beveled 3D gull-wing IC lead extending along +X from package wall."""
    profile_xz = [
        (-0.08, 0.22),
        (0.12, 0.22),
        (0.17, 0.205),
        (0.21, 0.165),
        (0.29, 0.055),
        (0.34, 0.022),
        (0.40, 0.016),
        (0.62, 0.016),
    ]
    thickness = 0.032
    width = 0.086 * scale_y

    bm = bmesh.new()
    rings = []
    for i, (px, pz) in enumerate(profile_xz):
        if i == 0:
            tx, tz = profile_xz[1][0] - px, profile_xz[1][1] - pz
        elif i == len(profile_xz) - 1:
            tx, tz = px - profile_xz[i - 1][0], pz - profile_xz[i - 1][1]
        else:
            tx, tz = profile_xz[i + 1][0] - profile_xz[i - 1][0], profile_xz[i + 1][1] - profile_xz[i - 1][1]
        tlen = math.hypot(tx, tz) or 1.0
        nx, nz = -tz / tlen, tx / tlen
        ht = thickness * 0.5
        hw = width * 0.5
        v0 = bm.verts.new((px + nx * ht, -hw, pz + nz * ht))
        v1 = bm.verts.new((px + nx * ht, hw, pz + nz * ht))
        v2 = bm.verts.new((px - nx * ht, hw, pz - nz * ht))
        v3 = bm.verts.new((px - nx * ht, -hw, pz - nz * ht))
        rings.append((v0, v1, v2, v3))

    for i in range(len(rings) - 1):
        r0 = rings[i]
        r1 = rings[i + 1]
        for j in range(4):
            jn = (j + 1) % 4
            bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
    bm.faces.new((rings[0][3], rings[0][2], rings[0][1], rings[0][0]))
    bm.faces.new((rings[-1][0], rings[-1][1], rings[-1][2], rings[-1][3]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = Vector(loc)
    obj.rotation_euler = Euler((0, 0, rot_z), 'XYZ')
    add_bevel(obj, width=0.006, segments=2)
    set_smooth(obj)
    obj.data.materials.append(mat_gold)
    if parent:
        obj.parent = parent

    add_box(
        f'{name}_Pad',
        size=(0.34, width * 1.4, 0.014),
        loc=(0.48, 0.0, 0.007),
        mat=mat_solder,
        bevel=0.003,
        segments=2,
        parent=obj,
    )
    return obj


def make_dark_mirror_die_inlay():
    """Polished obsidian-silicon top inlay on the lid (fast Cycles glossy coat, zero heavy refraction noise)."""
    mat = bpy.data.materials.new('LidObsidianInlayMat')
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Metallic'].default_value = 0.72
    bsdf.inputs['Roughness'].default_value = 0.14
    bsdf.inputs['Coat Weight'].default_value = 0.85
    bsdf.inputs['Coat Roughness'].default_value = 0.06

    lw = nt.nodes.new('ShaderNodeLayerWeight')
    lw.inputs['Blend'].default_value = 0.35
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = hex_rgba('#090c18')
    e1 = ramp.color_ramp.elements.new(0.55)
    e1.color = hex_rgba('#171c36')
    ramp.color_ramp.elements[1].position = 0.95
    ramp.color_ramp.elements[1].color = hex_rgba('#2c3a62')
    nt.links.new(lw.outputs['Facing'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    return mat


def build_hero_scene(total_frames=DEFAULT_TOTAL_FRAMES):
    scene = reset_scene()
    scene.render.fps = 20
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 1
    scene.cycles.glossy_bounces = 3
    scene.cycles.transmission_bounces = 2
    scene.cycles.adaptive_threshold = 0.032
    setup_studio_world(scene, bg_hex='#06070d')
    setup_studio_lights(center=(0.0, 0.0, 0.55), scale=1.18)
    setup_bloom_compositor(scene, threshold=1.15, size=7, mix=-0.45)
    add_obsidian_floor(z=0.0, radius=24.0)

    # Materials
    mat_pcb = make_ceramic_mat('PcbMat', base_hex='#080a13', roughness=0.40)
    mat_ceramic = make_ceramic_mat('PackageCeramicMat', base_hex='#111526', roughness=0.28)
    mat_ceramic_inner = make_ceramic_mat('CavityCeramicMat', base_hex='#080b15', roughness=0.35)
    mat_titanium = make_titanium_mat('LidTitaniumMat', base_hex='#242b40', roughness=0.22)
    mat_titanium_dark = make_titanium_mat('DarkAnodizedMat', base_hex='#141828', roughness=0.26)
    mat_gold = make_gold_mat('GoldLeadMat', base_hex='#e5bc6a', roughness=0.14)
    mat_gold_pad = make_gold_mat('GoldPadMat', base_hex='#cda050', roughness=0.22)
    mat_nickel = make_nickel_mat('NickelPinMat', base_hex='#9ea8c0', roughness=0.18)
    mat_silicon = make_silicon_die_mat('SiliconDieMat')
    mat_core_mesa = make_titanium_mat('DieCoreMesaMat', base_hex='#161e36', roughness=0.15)
    mat_lid_inlay = make_dark_mirror_die_inlay()
    mat_pin1 = make_emissive_mat('Pin1DotMat', '#a78bfa', strength=3.0, base_hex='#8b6eff')
    mat_seam_glow = make_emissive_mat('SeamGlowMat', '#8b6eff', strength=0.0, base_hex='#121626')
    mat_lid_accent = make_emissive_mat('LidAccentMat', '#38e8ff', strength=1.5, base_hex='#1a263c')

    # Rich jewel-toned signal wave shaders (gold-violet input -> violet-cyan die -> cyan-emerald output)
    mat_in_wave, in_center, in_power, in_amb = make_wave_emissive_mat(
        'InputSignalWave', '#a47dff', '#7c5cff', x_min=-5.0, x_max=-1.5, width=0.95, base_hex='#261f3d'
    )
    mat_die_wave, die_center, die_power, die_amb = make_wave_emissive_mat(
        'DieComputeWave', '#8b6eff', '#38e8ff', x_min=-1.0, x_max=1.0, width=0.58, base_hex='#18213a'
    )
    mat_out_wave, out_center, out_power, out_amb = make_wave_emissive_mat(
        'OutputSignalWave', '#38e8ff', '#4ae3a0', x_min=1.5, x_max=5.0, width=0.95, base_hex='#122c38'
    )

    root = bpy.data.objects.new('ProcessorAssembly', None)
    bpy.context.collection.objects.link(root)

    # ------------------------------------------------------------------
    # 1. Precision Carrier Substrate PCB (wider, sleeker, chamfered)
    # ------------------------------------------------------------------
    pcb_h = 0.16
    add_box('CarrierPCB', (9.8, 5.4, pcb_h), (0, 0, pcb_h * 0.5), mat_pcb, bevel=0.04, segments=3, parent=root)
    # Subtle recessed gold perimeter rails
    for sy in (-2.50, 2.50):
        add_box(f'PcbRailY_{sy}', (8.9, 0.03, 0.012), (0, sy, pcb_h + 0.004), mat_gold_pad, bevel=0.003, segments=1, parent=root)
    # Subtle dark titanium corner precision fiducials
    for cx in (-4.42, 4.42):
        for cy in (-2.24, 2.24):
            add_cylinder(f'StandoffOuter_{cx}_{cy}', 0.17, 0.04, (cx, cy, pcb_h + 0.018), mat_titanium_dark, verts=28, bevel=0.008, parent=root)
            add_cylinder(f'StandoffRing_{cx}_{cy}', 0.11, 0.055, (cx, cy, pcb_h + 0.024), mat_gold_pad, verts=28, bevel=0.005, parent=root)
            add_cylinder(f'StandoffCore_{cx}_{cy}', 0.055, 0.064, (cx, cy, pcb_h + 0.026), mat_ceramic_inner, verts=20, bevel=0.003, parent=root)

    # ------------------------------------------------------------------
    # 2. Monolithic Seamless Machined Dark Ceramic Package Housing
    # ------------------------------------------------------------------
    pkg_z0 = pcb_h + 0.008
    pkg_h = 0.44
    outer = 3.72
    inner = 2.40

    # Solid lower base plate under the die cavity
    add_box('CeramicBase', (outer, outer, 0.15), (0, 0, pkg_z0 + 0.075), mat_ceramic, bevel=0.026, segments=3, parent=root)
    # Seamless monolithic beveled hollow perimeter walls (NO corner joint seams!)
    wall_h = pkg_h - 0.14
    add_hollow_frame(
        'CeramicFrame',
        outer_x=outer,
        outer_y=outer,
        inner_x=inner,
        inner_y=inner,
        height=wall_h,
        loc=(0, 0, pkg_z0 + 0.14 + wall_h * 0.5),
        mat=mat_ceramic,
        bevel=0.032,
        segments=4,
        parent=root,
    )

    # Seamless gold bonding shelf framing the inside of the die cavity
    shelf_z = pkg_z0 + 0.19
    add_hollow_frame(
        'BondShelfFrame',
        outer_x=2.40,
        outer_y=2.40,
        inner_x=2.08,
        inner_y=2.08,
        height=0.05,
        loc=(0, 0, shelf_z),
        mat=mat_gold_pad,
        bevel=0.005,
        segments=2,
        parent=root,
    )

    # Luminous hairline inner cavity seam rim
    seam_z = pkg_z0 + pkg_h - 0.012
    add_hollow_frame(
        'CavitySeamGlow',
        outer_x=2.46,
        outer_y=2.46,
        inner_x=2.39,
        inner_y=2.39,
        height=0.022,
        loc=(0, 0, seam_z),
        mat=mat_seam_glow,
        bevel=0.003,
        segments=1,
        parent=root,
    )

    # Pin-1 index marker (front-left ceramic chamfer dot)
    add_cylinder('Pin1Marker', 0.062, 0.018, (-1.56, -1.56, pkg_z0 + pkg_h + 0.002), mat_pin1, verts=24, bevel=0.004, parent=root)

    # Telescoping precision corner guide rods (animated so they stay flush when lid is closed!)
    guide_rods = []
    for gx in (-1.44, 1.44):
        for gy in (-1.44, 1.44):
            add_cylinder(f'GuideSocket_{gx}_{gy}', 0.078, 0.03, (gx, gy, pkg_z0 + pkg_h + 0.005), mat_titanium_dark, verts=24, bevel=0.005, parent=root)
            rod = add_cylinder(f'GuideRod_{gx}_{gy}', 0.034, 0.65, (gx, gy, pkg_z0 + pkg_h - 0.34), mat_nickel, verts=20, bevel=0.004, parent=root)
            guide_rods.append((rod, gx, gy))

    # ------------------------------------------------------------------
    # 3. Gull-Wing Gold Pins & Routed PCB Signal Waveguides
    # ------------------------------------------------------------------
    left_ys_a = [0.42, 0.68, 0.94, 1.20]
    left_ys_b = [-1.20, -0.94, -0.68, -0.42]
    left_ys = left_ys_a + left_ys_b

    for idx, y in enumerate(left_ys):
        create_gull_wing_pin(f'PinIn_{idx}', (-outer * 0.5, y, pcb_h), math.pi, mat_gold, mat_gold_pad, parent=root)
        y_outer = y + (0.38 if y > 0 else -0.38)
        pts = [
            (-4.85, y_outer, pcb_h + 0.011),
            (-3.55, y_outer, pcb_h + 0.011),
            (-3.00, y, pcb_h + 0.011),
            (-2.32, y, pcb_h + 0.011),
        ]
        add_curve_tube(f'TraceIn_{idx}', pts, radius=0.016, mat=mat_in_wave, bevel_res=3, parent=root)
        pin_glow_pts = [
            (-2.32, y, pcb_h + 0.026),
            (-2.18, y, pcb_h + 0.088),
            (-2.04, y, pcb_h + 0.228),
            (-1.86, y, pcb_h + 0.236),
        ]
        add_curve_tube(f'PinInGlow_{idx}', pin_glow_pts, radius=0.010, mat=mat_in_wave, bevel_res=3, parent=root)
        add_cylinder(f'ViaIn_{idx}', 0.044, 0.016, (-3.55, y_outer, pcb_h + 0.008), mat_gold_pad, verts=16, bevel=0.003, parent=root)

    right_ys = [-1.05, -0.75, -0.45, -0.15, 0.15, 0.45, 0.75, 1.05]
    for idx, y in enumerate(right_ys):
        create_gull_wing_pin(f'PinOut_{idx}', (outer * 0.5, y, pcb_h), 0.0, mat_gold, mat_gold_pad, parent=root)
        y_outer = y * 1.24
        pts = [
            (2.32, y, pcb_h + 0.011),
            (3.00, y, pcb_h + 0.011),
            (3.55, y_outer, pcb_h + 0.011),
            (4.85, y_outer, pcb_h + 0.011),
        ]
        add_curve_tube(f'TraceOut_{idx}', pts, radius=0.016, mat=mat_out_wave, bevel_res=3, parent=root)
        pin_glow_pts = [
            (1.86, y, pcb_h + 0.236),
            (2.04, y, pcb_h + 0.228),
            (2.18, y, pcb_h + 0.088),
            (2.32, y, pcb_h + 0.026),
        ]
        add_curve_tube(f'PinOutGlow_{idx}', pin_glow_pts, radius=0.010, mat=mat_out_wave, bevel_res=3, parent=root)
        add_cylinder(f'ViaOut_{idx}', 0.044, 0.016, (3.55, y_outer, pcb_h + 0.008), mat_gold_pad, verts=16, bevel=0.003, parent=root)

    fb_xs = [-1.10, -0.66, -0.22, 0.22, 0.66, 1.10]
    for idx, x in enumerate(fb_xs):
        create_gull_wing_pin(f'PinFront_{idx}', (x, -outer * 0.5, pcb_h), -math.pi * 0.5, mat_nickel, mat_gold_pad, parent=root, scale_y=0.92)
        create_gull_wing_pin(f'PinBack_{idx}', (x, outer * 0.5, pcb_h), math.pi * 0.5, mat_nickel, mat_gold_pad, parent=root, scale_y=0.92)

    # ------------------------------------------------------------------
    # 4. Etched Iridescent Silicon Die + Fine Lithographic Micro-Circuitry + 32 Gold Bond Wires
    # ------------------------------------------------------------------
    die_z0 = pkg_z0 + 0.15
    add_box('DieThermalPlate', (2.06, 2.06, 0.038), (0, 0, die_z0 + 0.019), mat_gold_pad, bevel=0.007, segments=2, parent=root)
    die_top = die_z0 + 0.135
    add_box('SiliconDie', (1.92, 1.92, 0.098), (0, 0, die_z0 + 0.086), mat_silicon, bevel=0.014, segments=3, parent=root)

    # Structured semiconductor core floorplan (fine etched mesas + delicate micro-traces!)
    block_coords = [
        (-0.56, 0.45, 0.44, 0.54),
        (-0.56, -0.45, 0.44, 0.54),
        (-0.08, 0.48, 0.34, 0.42),
        (-0.08, -0.48, 0.34, 0.42),
        (0.28, 0.48, 0.26, 0.42),
        (0.28, -0.48, 0.26, 0.42),
        (0.06, 0.0, 0.64, 0.34),
        (0.64, 0.44, 0.30, 0.54),
        (0.64, -0.44, 0.30, 0.54),
    ]
    for bi, (bx, by, bw, bh) in enumerate(block_coords):
        add_box(f'DieBlock_{bi}', (bw, bh, 0.024), (bx, by, die_top + 0.012), mat_core_mesa, bevel=0.005, segments=2, parent=root)
        # Fine gold perimeter micro-rail on each logic tile
        add_hollow_frame(
            f'DieBlockGold_{bi}',
            outer_x=bw * 0.90,
            outer_y=bh * 0.90,
            inner_x=bw * 0.82,
            inner_y=bh * 0.82,
            height=0.008,
            loc=(bx, by, die_top + 0.026),
            mat=mat_gold_pad,
            bevel=0.001,
            segments=1,
            parent=root,
        )
        # Ultra-fine delicate glowing silicon micro-lines inside each tile
        for row in (-0.30, -0.10, 0.10, 0.30):
            add_box(
                f'DieFineLine_{bi}_{row}',
                (bw * 0.68, 0.009, 0.006),
                (bx, by + bh * row, die_top + 0.027),
                mat_die_wave,
                bevel=0.001,
                segments=1,
                parent=root,
            )

    # Fine routed luminous interconnect buses across die streets (delicate 0.0075 radius!)
    die_bus_ys = [-0.79, -0.66, -0.23, -0.14, -0.05, 0.05, 0.14, 0.23, 0.66, 0.79]
    for i, by in enumerate(die_bus_ys):
        pts = [
            (-0.90, by, die_top + 0.012),
            (-0.32, by, die_top + 0.012),
            (-0.20, by * 0.72, die_top + 0.012),
            (0.36, by * 0.72, die_top + 0.012),
            (0.48, by, die_top + 0.012),
            (0.90, by, die_top + 0.012),
        ]
        add_curve_tube(f'DieBus_{i}', pts, radius=0.0075, mat=mat_die_wave, bevel_res=3, parent=root)

    for vx in (-0.32, 0.06, 0.46):
        add_curve_tube(
            f'DieCross_{vx}',
            [(vx, -0.84, die_top + 0.010), (vx, 0.84, die_top + 0.010)],
            radius=0.0065,
            mat=mat_die_wave,
            bevel_res=3,
            parent=root,
        )

    # 32 Perimeter gold bond pads + real arched 3D gold bond wires!
    wire_coords = [-0.77, -0.55, -0.33, -0.11, 0.11, 0.33, 0.55, 0.77]
    for wi, c in enumerate(wire_coords):
        add_box(f'PadL_{wi}', (0.052, 0.052, 0.012), (-0.89, c, die_top + 0.006), mat_gold, bevel=0.002, segments=1, parent=root)
        add_bezier_wire(f'WireL_{wi}', (-0.89, c, die_top + 0.012), (-1.12, c * 1.15, shelf_z + 0.025), 0.14, 0.0072, mat_gold, parent=root)
        add_box(f'PadR_{wi}', (0.052, 0.052, 0.012), (0.89, c, die_top + 0.006), mat_gold, bevel=0.002, segments=1, parent=root)
        add_bezier_wire(f'WireR_{wi}', (0.89, c, die_top + 0.012), (1.12, c * 1.15, shelf_z + 0.025), 0.14, 0.0072, mat_gold, parent=root)
        add_box(f'PadF_{wi}', (0.052, 0.052, 0.012), (c, -0.89, die_top + 0.006), mat_gold, bevel=0.002, segments=1, parent=root)
        add_bezier_wire(f'WireF_{wi}', (c, -0.89, die_top + 0.012), (c * 1.15, -1.12, shelf_z + 0.025), 0.14, 0.0072, mat_gold, parent=root)
        add_box(f'PadB_{wi}', (0.052, 0.052, 0.012), (c, 0.89, die_top + 0.006), mat_gold, bevel=0.002, segments=1, parent=root)
        add_bezier_wire(f'WireB_{wi}', (c, 0.89, die_top + 0.012), (c * 1.15, 1.12, shelf_z + 0.025), 0.14, 0.0072, mat_gold, parent=root)

    # Internal animated cavity glow light (casts violet -> cyan radiance onto gold wires & lifting lid!)
    cavity_light_obj = add_area_light(
        'DieInternalGlow',
        loc=(0.0, 0.0, die_top + 0.06),
        target=(0.0, 0.0, 3.0),
        energy=0.0,
        color=COL_CYAN[:3],
        size_x=1.6,
        size_y=1.6,
        spread_deg=115.0,
    )
    cavity_light_obj.parent = root

    # ------------------------------------------------------------------
    # 5. Seamless Monolithic Machined Brushed-Titanium Heatspreader Lid
    # ------------------------------------------------------------------
    lid_root = bpy.data.objects.new('ProcessorLid', None)
    bpy.context.collection.objects.link(lid_root)
    lid_root.parent = root
    lid_z0 = pkg_z0 + pkg_h
    lid_root.location = Vector((0.0, 0.0, lid_z0))

    # Seamless lower dark-anodized precision skirt frame
    add_hollow_frame(
        'LidCollarFrame',
        outer_x=3.42,
        outer_y=3.42,
        inner_x=1.74,
        inner_y=1.74,
        height=0.075,
        loc=(0, 0, 0.038),
        mat=mat_titanium_dark,
        bevel=0.020,
        segments=3,
        parent=lid_root,
    )
    # Seamless upper brushed-titanium chamfered armor plate (ZERO joint lines!)
    add_hollow_frame(
        'LidTopFrame',
        outer_x=3.20,
        outer_y=3.20,
        inner_x=1.72,
        inner_y=1.72,
        height=0.11,
        loc=(0, 0, 0.118),
        mat=mat_titanium,
        bevel=0.030,
        segments=4,
        parent=lid_root,
    )
    # Seamless champagne-gold chamfered bezel ring framing the obsidian center die inlay
    add_hollow_frame(
        'LidGoldBezel',
        outer_x=1.82,
        outer_y=1.82,
        inner_x=1.66,
        inner_y=1.66,
        height=0.048,
        loc=(0, 0, 0.150),
        mat=mat_gold,
        bevel=0.008,
        segments=2,
        parent=lid_root,
    )
    # Sculpted dark obsidian-silicon center plate with sleek recessed architectural die geometry (no text, no clock hands!)
    add_box('LidCenterPlate', (1.66, 1.66, 0.075), (0, 0, 0.118), mat_lid_inlay, bevel=0.008, segments=2, parent=lid_root)
    # Concentric machined architectural micro-frame + glowing pin-1 violet dot & cyan output rail
    add_hollow_frame('LidArchOuter', 1.18, 1.18, 1.08, 1.08, 0.014, (0, 0, 0.160), mat_titanium, bevel=0.003, segments=2, parent=lid_root)
    add_hollow_frame('LidArchInner', 0.62, 0.62, 0.54, 0.54, 0.014, (0, 0, 0.160), mat_titanium_dark, bevel=0.003, segments=2, parent=lid_root)
    # Symmetrical micro-pin bars left & right + subtle cyan output status bar
    for dy in (-0.28, 0.0, 0.28):
        add_box(f'LidPinL_{dy}', (0.16, 0.032, 0.012), (-0.70, dy, 0.160), mat_gold_pad, bevel=0.002, segments=1, parent=lid_root)
        add_box(f'LidPinR_{dy}', (0.16, 0.032, 0.012), (0.70, dy, 0.160), mat_gold_pad, bevel=0.002, segments=1, parent=lid_root)
    add_box('LidStatusBar', (0.042, 0.42, 0.016), (0.38, 0.0, 0.162), mat_lid_accent, bevel=0.003, segments=1, parent=lid_root)
    add_cylinder('LidPin1Dot', 0.042, 0.016, (-0.38, -0.38, 0.162), mat_pin1, verts=24, bevel=0.003, parent=lid_root)

    # 4 corner recessed precision hex fasteners
    for fx in (-1.28, 1.28):
        for fy in (-1.28, 1.28):
            add_cylinder(f'LidBoltOuter_{fx}_{fy}', 0.09, 0.028, (fx, fy, 0.172), mat_titanium_dark, verts=24, bevel=0.006, parent=lid_root)
            add_cylinder(f'LidBoltInner_{fx}_{fy}', 0.05, 0.038, (fx, fy, 0.175), mat_gold, verts=6, bevel=0.004, parent=lid_root)

    # ------------------------------------------------------------------
    # 6. Camera Setup — Balanced wide macro framing with clean edge margins for HTML pin overlays
    # ------------------------------------------------------------------
    cam, cam_target = add_camera(
        'HeroCamera',
        loc=(0.0, -11.0, 7.1),
        target=(0.0, 0.06, 0.56),
        lens=60.0,
        fstop=3.8,
    )

    # ------------------------------------------------------------------
    # 7. Seamless 8-second Animation Choreography (Frames 1..total_frames)
    # ------------------------------------------------------------------
    scene.frame_start = 1
    scene.frame_end = total_frames

    seam_bsdf = mat_seam_glow.node_tree.nodes.get('Principled BSDF')
    accent_bsdf = mat_lid_accent.node_tree.nodes.get('Principled BSDF')

    for frame in range(1, total_frames + 1):
        t = (frame - 1) / float(total_frames)
        ang = 2.0 * math.pi * t

        # Smooth seamless product-film orbital drift + subtle dolly
        cam_x = 1.12 * math.sin(ang)
        cam_y = -10.85 + 0.45 * math.cos(ang)
        cam_z = 7.05 + 0.34 * math.sin(ang - 0.5)
        cam.location = Vector((cam_x, cam_y, cam_z))
        cam.keyframe_insert(data_path='location', frame=frame)

        # Lid lift envelope: rises smoothly 0.15..0.33, floats & tilts 0.33..0.64, seats smoothly 0.64..0.84
        if t < 0.15:
            lid_lift = 0.0
        elif t < 0.33:
            lid_lift = ease_in_out((t - 0.15) / 0.18)
        elif t < 0.64:
            lid_lift = 1.0 + 0.03 * math.sin(((t - 0.33) / 0.31) * math.pi)
        elif t < 0.84:
            lid_lift = 1.0 - ease_in_out((t - 0.64) / 0.20)
        else:
            lid_lift = 0.0

        lid_root.location = Vector((0.0, 0.0, lid_z0 + lid_lift * 1.48))
        lid_root.rotation_euler = Euler((math.radians(-6.5 * lid_lift), math.radians(1.8 * math.sin(ang) * lid_lift), 0.0), 'XYZ')
        lid_root.keyframe_insert(data_path='location', frame=frame)
        lid_root.keyframe_insert(data_path='rotation_euler', frame=frame)

        # Telescoping guide rods rise smoothly ONLY while lid is elevated (flush when closed!)
        rod_rise = min(1.0, lid_lift) * 0.52
        for rod, gx, gy in guide_rods:
            rod.location = Vector((gx, gy, pkg_z0 + pkg_h - 0.35 + rod_rise))
            rod.keyframe_insert(data_path='location', frame=frame)

        cam_target.location = Vector((0.0, 0.04, 0.44 + 0.34 * lid_lift))
        cam_target.keyframe_insert(data_path='location', frame=frame)

        # Phase 1: Input Signal Wave (t in [0.02, 0.36]) left PCB traces -> gold pins
        if 0.02 <= t <= 0.36:
            p = (t - 0.02) / 0.34
            in_x = -5.3 + p * 4.1
            env = math.sin(min(1.0, p) * math.pi) ** 0.72
            in_pow = 7.8 * env
        else:
            in_x = -6.0
            in_pow = 0.0
        keyframe_value(in_center, frame, in_x)
        keyframe_value(in_power, frame, in_pow)
        keyframe_value(in_amb, frame, 0.5 + 0.6 * (in_pow / 7.8))

        # Phase 2: Silicon Die Compute Wave (t in [0.23, 0.68]) sweeping across etched silicon die
        if 0.23 <= t <= 0.68:
            p = (t - 0.23) / 0.45
            die_x = -1.40 + p * 2.80
            env = math.sin(p * math.pi) ** 0.68
            die_pow = 7.2 * env
        else:
            die_x = -2.2
            die_pow = 0.0
        keyframe_value(die_center, frame, die_x)
        keyframe_value(die_power, frame, die_pow)
        keyframe_value(die_amb, frame, 0.42 + 1.35 * lid_lift)

        # Cavity internal bounce light & seam glow
        cav_energy = 10.0 * lid_lift + 26.0 * (die_pow / 7.2)
        cavity_light_obj.data.energy = cav_energy
        cavity_light_obj.data.keyframe_insert(data_path='energy', frame=frame)

        mix_c = max(0.0, min(1.0, (t - 0.28) / 0.34))
        c_r = COL_VIOLET[0] * (1.0 - mix_c) + COL_CYAN[0] * mix_c
        c_g = COL_VIOLET[1] * (1.0 - mix_c) + COL_CYAN[1] * mix_c
        c_b = COL_VIOLET[2] * (1.0 - mix_c) + COL_CYAN[2] * mix_c
        cavity_light_obj.data.color = (c_r, c_g, c_b)
        cavity_light_obj.data.keyframe_insert(data_path='color', frame=frame)

        seam_bsdf.inputs['Emission Strength'].default_value = 1.0 + 3.8 * lid_lift + 2.8 * (die_pow / 7.2)
        seam_bsdf.inputs['Emission Strength'].keyframe_insert(data_path='default_value', frame=frame)
        seam_bsdf.inputs['Emission Color'].default_value = (c_r, c_g, c_b, 1.0)
        seam_bsdf.inputs['Emission Color'].keyframe_insert(data_path='default_value', frame=frame)

        accent_bsdf.inputs['Emission Strength'].default_value = 1.4 + 2.8 * (die_pow / 7.2)
        accent_bsdf.inputs['Emission Strength'].keyframe_insert(data_path='default_value', frame=frame)

        # Phase 3: Output Signal Wave (t in [0.54, 0.90]) right gold pins -> output PCB traces
        if 0.54 <= t <= 0.90:
            p = (t - 0.54) / 0.36
            out_x = 1.2 + p * 4.2
            env = math.sin(p * math.pi) ** 0.72
            out_pow = 8.2 * env
        else:
            out_x = 6.0
            out_pow = 0.0
        keyframe_value(out_center, frame, out_x)
        keyframe_value(out_power, frame, out_pow)
        keyframe_value(out_amb, frame, 0.5 + 0.7 * (out_pow / 8.2))

    return scene


def main():
    argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument('--frames', type=str, default='24,64,100,144', help='Comma-separated frame list')
    parser.add_argument('--full', action='store_true', help='Render full loop')
    parser.add_argument('--total-frames', type=int, default=DEFAULT_TOTAL_FRAMES)
    parser.add_argument('--start', type=int, default=1)
    parser.add_argument('--end', type=int, default=0)
    parser.add_argument('--width', type=int, default=1152)
    parser.add_argument('--height', type=int, default=720)
    parser.add_argument('--samples', type=int, default=40)
    parser.add_argument('--outdir', type=str, required=True)
    parser.add_argument('--save-blend', type=str, default='')
    args = parser.parse_args(argv)

    os.makedirs(args.outdir, exist_ok=True)
    scene = build_hero_scene(total_frames=args.total_frames)
    configure_render(scene, args.width, args.height, samples=args.samples)

    if args.save_blend:
        os.makedirs(os.path.dirname(args.save_blend), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=args.save_blend)

    end_frame = args.end if args.end > 0 else args.total_frames
    if args.full:
        frames = list(range(args.start, end_frame + 1))
    else:
        frames = [int(x.strip()) for x in args.frames.split(',') if x.strip()]

    for f in frames:
        scene.frame_set(f)
        scene.render.filepath = os.path.join(args.outdir, f'frame_{f:04d}.png')
        bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    main()
