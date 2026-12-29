"""Render the 3 bespoke 3D "How it works" animations in Blender 4.5 Cycles (same Pinout hardware studio language).

Scenes:
  - scan   : Read a live circuit (optical cyan/violet laser bar scanning an etched silicon die + gold bond wires)
  - pins   : Name the pins (macro view of beveled gold gull-wing pins lighting up in color-coded logical groups)
  - verify : Generate & verify (converging signals locking a precision titanium-and-crystal verification seal in emerald)

Usage:
  blender -b -P art/render_how.py -- --scene scan --frames 15,30,45 --width 640 --height 400 --samples 28 --outdir ...
  blender -b -P art/render_how.py -- --scene all --full --width 640 --height 400 --samples 26 --outdir art/frames/how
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
    COL_EMERALD,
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
    add_weighted_normals,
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


def _create_pin(name, loc, rot_z, mat_gold, mat_pad, parent=None, width=0.09):
    profile_xz = [
        (-0.08, 0.22),
        (0.12, 0.22),
        (0.18, 0.195),
        (0.28, 0.045),
        (0.36, 0.016),
        (0.62, 0.016),
    ]
    thickness = 0.034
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
        ht, hw = thickness * 0.5, width * 0.5
        rings.append((
            bm.verts.new((px + nx * ht, -hw, pz + nz * ht)),
            bm.verts.new((px + nx * ht, hw, pz + nz * ht)),
            bm.verts.new((px - nx * ht, hw, pz - nz * ht)),
            bm.verts.new((px - nx * ht, -hw, pz - nz * ht)),
        ))
    for i in range(len(rings) - 1):
        for j in range(4):
            jn = (j + 1) % 4
            bm.faces.new((rings[i][j], rings[i][jn], rings[i + 1][jn], rings[i + 1][j]))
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
    add_bevel(obj, width=0.005, segments=2)
    set_smooth(obj)
    obj.data.materials.append(mat_gold)
    if parent:
        obj.parent = parent
    add_box(f'{name}_Pad', (0.34, width * 1.4, 0.014), (0.48, 0, 0.007), mat_pad, bevel=0.003, segments=1, parent=obj)
    return obj


def _init_common():
    scene = reset_scene()
    scene.render.fps = 20
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 1
    scene.cycles.glossy_bounces = 3
    scene.cycles.transmission_bounces = 2
    scene.cycles.adaptive_threshold = 0.035
    setup_studio_world(scene, bg_hex='#06070d')
    setup_studio_lights(center=(0.0, 0.0, 0.35), scale=0.85)
    setup_bloom_compositor(scene, threshold=1.15, size=7, mix=-0.45)
    add_obsidian_floor(z=0.0, radius=16.0)
    return scene


# ==============================================================================
# SCENE 1: how-scan — Optical laser gantry scanning an etched silicon die
# ==============================================================================
def build_scan_scene():
    scene = _init_common()
    mat_ceramic = make_ceramic_mat('ScanCeramic', '#111526', 0.28)
    mat_titanium = make_titanium_mat('ScanTitanium', '#242b40', 0.22)
    mat_gold = make_gold_mat('ScanGold', '#e5bc6a', 0.14)
    mat_gold_pad = make_gold_mat('ScanGoldPad', '#cda050', 0.22)
    mat_silicon = make_silicon_die_mat('ScanSilicon')
    mat_mesa = make_titanium_mat('ScanMesa', '#151c33', 0.15)
    mat_laser = make_emissive_mat('ScanLaserBar', '#38e8ff', strength=12.0, base_hex='#38e8ff')
    mat_die_wave, die_center, die_power, die_amb = make_wave_emissive_mat(
        'ScanDieWave', '#8b6eff', '#38e8ff', x_min=-1.3, x_max=1.3, width=0.32, base_hex='#172038'
    )

    root = bpy.data.objects.new('ScanRoot', None)
    bpy.context.collection.objects.link(root)

    # Ceramic carrier base & recessed beveled cavity
    add_box('CarrierBase', (4.4, 3.6, 0.26), (0, 0, 0.13), mat_ceramic, bevel=0.03, segments=3, parent=root)
    add_hollow_frame('CarrierRim', 4.0, 3.2, 2.75, 2.15, 0.22, (0, 0, 0.35), mat_ceramic, bevel=0.028, segments=3, parent=root)
    add_hollow_frame('BondShelf', 2.74, 2.14, 2.40, 1.80, 0.05, (0, 0, 0.28), mat_gold_pad, bevel=0.005, segments=2, parent=root)

    # Gold pins along front & back edges of carrier
    for i, x in enumerate([-1.35, -0.90, -0.45, 0.0, 0.45, 0.90, 1.35]):
        _create_pin(f'ScanPinF_{i}', (x, -2.0, 0.0), -math.pi * 0.5, mat_gold, mat_gold_pad, parent=root)
        _create_pin(f'ScanPinB_{i}', (x, 2.0, 0.0), math.pi * 0.5, mat_gold, mat_gold_pad, parent=root)

    # Iridescent etched silicon die
    die_top = 0.36
    add_box('SiliconWafer', (2.32, 1.72, 0.10), (0, 0, 0.31), mat_silicon, bevel=0.012, segments=3, parent=root)

    # Structured NAND gate array blocks + glowing scanned micro-traces
    cols = [-0.82, -0.41, 0.0, 0.41, 0.82]
    rows = [-0.46, 0.0, 0.46]
    for ci, cx in enumerate(cols):
        for ri, ry in enumerate(rows):
            add_box(f'GateBlock_{ci}_{ri}', (0.31, 0.34, 0.026), (cx, ry, die_top + 0.013), mat_mesa, bevel=0.005, segments=2, parent=root)
            add_hollow_frame(f'GateGold_{ci}_{ri}', 0.27, 0.30, 0.23, 0.26, 0.008, (cx, ry, die_top + 0.028), mat_gold_pad, bevel=0.001, segments=1, parent=root)
            for sub in (-0.07, 0.0, 0.07):
                add_box(f'GateTrace_{ci}_{ri}_{sub}', (0.20, 0.012, 0.008), (cx, ry + sub, die_top + 0.030), mat_die_wave, bevel=0.001, segments=1, parent=root)

    # Street micro-traces connecting gate columns
    for ry in (-0.68, -0.23, 0.23, 0.68):
        add_curve_tube(f'StreetBus_{ry}', [(-1.08, ry, die_top + 0.012), (1.08, ry, die_top + 0.012)], 0.009, mat_die_wave, 3, parent=root)

    # Arched gold bond wires around perimeter
    for wi, wx in enumerate([-0.96, -0.64, -0.32, 0.0, 0.32, 0.64, 0.96]):
        add_bezier_wire(f'ScanWireF_{wi}', (wx, -0.82, die_top + 0.01), (wx * 1.1, -1.04, 0.31), 0.12, 0.007, mat_gold, parent=root)
        add_bezier_wire(f'ScanWireB_{wi}', (wx, 0.82, die_top + 0.01), (wx * 1.1, 1.04, 0.31), 0.12, 0.007, mat_gold, parent=root)

    # Precision Machined Titanium Optical Scanner Bridge (slides along X over the die!)
    scanner = bpy.data.objects.new('OpticalScanner', None)
    bpy.context.collection.objects.link(scanner)
    scanner.parent = root

    # Twin side guide rails along carrier top
    for sy in (-1.45, 1.45):
        add_box(f'ScannerRail_{sy}', (3.4, 0.06, 0.05), (0, sy, 0.48), mat_titanium, bevel=0.008, segments=2, parent=root)

    # Moving gantry bridge + razor-thin glowing optical scanner head + downward area light
    add_box('GantryBridge', (0.16, 3.06, 0.11), (0, 0, 0.82), mat_titanium, bevel=0.018, segments=3, parent=scanner)
    add_box('GantryLegF', (0.18, 0.14, 0.36), (0, -1.45, 0.65), mat_titanium, bevel=0.015, segments=2, parent=scanner)
    add_box('GantryLegB', (0.18, 0.14, 0.36), (0, 1.45, 0.65), mat_titanium, bevel=0.015, segments=2, parent=scanner)
    add_box('GantryGoldCap', (0.06, 2.55, 0.02), (0, 0, 0.88), mat_gold, bevel=0.004, segments=2, parent=scanner)
    # Thin luminous optical scanner slit underneath the bridge
    add_box('ScannerLaserSlit', (0.024, 2.38, 0.028), (0, 0, 0.755), mat_laser, bevel=0.004, segments=1, parent=scanner)
    # Subtle laser projection line hugging the silicon surface directly underneath
    add_box('LaserSurfaceLine', (0.026, 2.02, 0.006), (0, 0, die_top + 0.036), mat_laser, bevel=0.001, segments=1, parent=scanner)

    scan_light = add_area_light('ScanBeamLight', (0, 0, 0.70), (0, 0, 0.30), 22.0, COL_CYAN[:3], 0.08, 2.1, spread_deg=26.0)
    scan_light.parent = scanner

    cam, _ = add_camera('ScanCam', loc=(-1.35, -4.75, 3.65), target=(0.0, 0.0, 0.42), lens=58.0, fstop=3.2)

    scene.frame_start = 1
    scene.frame_end = TOTAL_FRAMES
    for f in range(1, TOTAL_FRAMES + 1):
        t = (f - 1) / float(TOTAL_FRAMES)
        ang = 2.0 * math.pi * t
        # Smooth seamless back-and-forth optical scan pass across silicon die
        sx = -1.18 * math.cos(ang)
        scanner.location = Vector((sx, 0.0, 0.0))
        scanner.keyframe_insert(data_path='location', frame=f)
        keyframe_value(die_center, f, sx)
        keyframe_value(die_power, f, 10.0)
        keyframe_value(die_amb, f, 0.35)
        # Subtle living macro camera sway
        cam.location = Vector((-1.35 + 0.22 * math.sin(ang), -4.75 + 0.14 * math.cos(ang), 3.65))
        cam.keyframe_insert(data_path='location', frame=f)
    return scene


# ==============================================================================
# SCENE 2: how-pins — Macro gold pins lighting up one color-coded group at a time
# ==============================================================================
def build_pins_scene():
    scene = _init_common()
    mat_pcb = make_ceramic_mat('PinsPcb', '#080a13', 0.40)
    mat_ceramic = make_ceramic_mat('PinsCeramic', '#111526', 0.27)
    mat_titanium = make_titanium_mat('PinsTitanium', '#242b40', 0.22)
    mat_gold = make_gold_mat('PinsGold', '#e6bd6b', 0.13)
    mat_gold_pad = make_gold_mat('PinsGoldPad', '#cfa252', 0.22)

    # 3 distinct emissive group materials (Violet group A, Cyan group B, Emerald group C)
    mat_grp = [
        make_emissive_mat('PinGrp0', '#9b7dff', strength=0.4, base_hex='#241e3c'),
        make_emissive_mat('PinGrp1', '#38e8ff', strength=0.4, base_hex='#122b3a'),
        make_emissive_mat('PinGrp2', '#4ae3a0', strength=0.4, base_hex='#133029'),
    ]

    root = bpy.data.objects.new('PinsRoot', None)
    bpy.context.collection.objects.link(root)

    # Dark PCB base slab
    add_box('PinsPcbBoard', (6.4, 4.4, 0.16), (0, 0, 0.08), mat_pcb, bevel=0.03, segments=3, parent=root)
    # Chunky beveled processor edge entering from the back (+Y)
    add_box('ChipBodyEdge', (5.4, 2.2, 0.50), (0, 1.45, 0.42), mat_ceramic, bevel=0.04, segments=4, parent=root)
    add_box('ChipLidEdge', (4.9, 1.9, 0.14), (0, 1.48, 0.72), mat_titanium, bevel=0.03, segments=4, parent=root)
    add_box('ChipGoldStrip', (4.7, 0.05, 0.02), (0, 0.56, 0.79), mat_gold, bevel=0.004, segments=2, parent=root)

    # 3 groups of 4 beveled gold gull-wing pins along the front edge (with subtle grouping gap!)
    groups_x = [
        [-2.02, -1.72, -1.42, -1.12],  # Group 0 (violet: e.g. pin a)
        [-0.45, -0.15, 0.15, 0.45],    # Group 1 (cyan: e.g. pin b)
        [1.12, 1.42, 1.72, 2.02],      # Group 2 (emerald: e.g. output sum)
    ]

    grp_lights = []
    grp_colors = [COL_VIOLET[:3], COL_CYAN[:3], COL_EMERALD[:3]]
    for gi, xs in enumerate(groups_x):
        cx = sum(xs) / len(xs)
        # Sculpted grouping collar bar inset along the ceramic shoulder above each pin group
        add_box(f'GroupBar_{gi}', (1.16, 0.08, 0.036), (cx, 0.36, 0.675), mat_grp[gi], bevel=0.006, segments=2, parent=root)
        # Subtle bounce light for each group
        gl = add_area_light(f'GrpLight_{gi}', (cx, -0.25, 0.45), (cx, -0.5, 0.16), 0.0, grp_colors[gi], 1.1, 0.6, spread_deg=70.0)
        gl.parent = root
        grp_lights.append(gl)

        for pi, x in enumerate(xs):
            _create_pin(f'MacroPin_{gi}_{pi}', (x, 0.35, 0.16), -math.pi * 0.5, mat_gold, mat_gold_pad, parent=root, width=0.115)
            # Glowing pin spine & extending PCB trace
            pts = [
                (x, 0.35, 0.395),
                (x, 0.20, 0.382),
                (x, 0.04, 0.208),
                (x, -0.28, 0.180),
                (x, -1.85, 0.172),
            ]
            add_curve_tube(f'PinTrace_{gi}_{pi}', pts, 0.017, mat_grp[gi], 3, parent=root)

    cam, _ = add_camera('PinsCam', loc=(-1.6, -3.55, 2.15), target=(0.0, -0.15, 0.32), lens=62.0, fstop=2.8)

    scene.frame_start = 1
    scene.frame_end = TOTAL_FRAMES
    for f in range(1, TOTAL_FRAMES + 1):
        t = (f - 1) / float(TOTAL_FRAMES)
        ang = 2.0 * math.pi * t
        # Smooth macro dolly panning subtly across the gleaming pin bank
        cam.location = Vector((-1.55 + 0.55 * math.sin(ang), -3.50 + 0.16 * math.cos(ang), 2.12))
        cam.keyframe_insert(data_path='location', frame=f)

        # Sequential circular pulse activating Group 0 -> Group 1 -> Group 2 cleanly!
        for gi in range(3):
            center_t = (gi + 0.5) / 3.0
            dist = abs(((t - center_t + 0.5) % 1.0) - 0.5)
            pulse = math.exp(-((dist / 0.155) ** 2))
            bsdf = mat_grp[gi].node_tree.nodes.get('Principled BSDF')
            bsdf.inputs['Emission Strength'].default_value = 0.55 + 8.8 * pulse
            bsdf.inputs['Emission Strength'].keyframe_insert(data_path='default_value', frame=f)
            grp_lights[gi].data.energy = 1.5 + 16.0 * pulse
            grp_lights[gi].data.keyframe_insert(data_path='energy', frame=f)
    return scene


# ==============================================================================
# SCENE 3: how-verify — Precision concentric hardware seal locking & pulsing emerald
# ==============================================================================
def build_verify_scene():
    scene = _init_common()
    mat_ceramic = make_ceramic_mat('VerCeramic', '#101424', 0.28)
    mat_titanium = make_titanium_mat('VerTitanium', '#242b40', 0.22)
    mat_gold = make_gold_mat('VerGold', '#e5bc6a', 0.14)
    mat_gold_pad = make_gold_mat('VerGoldPad', '#cda050', 0.22)
    mat_silicon = make_silicon_die_mat('VerSilicon')

    mat_ring_glow = make_emissive_mat('VerRingGlow', '#38e8ff', strength=2.0, base_hex='#15303d')
    mat_check = make_emissive_mat('VerCheckGlow', '#4ae3a0', strength=2.5, base_hex='#143628')
    mat_in_wave, in_c, in_p, in_a = make_wave_emissive_mat('VerInWave', '#8b6eff', '#38e8ff', -2.8, -0.5, 0.55)
    mat_out_wave, out_c, out_p, out_a = make_wave_emissive_mat('VerOutWave', '#38e8ff', '#4ae3a0', 0.5, 2.8, 0.55)

    root = bpy.data.objects.new('VerifyRoot', None)
    bpy.context.collection.objects.link(root)

    # Dark obsidian carrier slab
    add_box('VerBase', (5.8, 3.6, 0.18), (0, 0, 0.09), mat_ceramic, bevel=0.035, segments=3, parent=root)

    # Left input buses & right verified output buses
    for i, y in enumerate([-0.55, -0.18, 0.18, 0.55]):
        add_curve_tube(f'VerIn_{i}', [(-2.85, y, 0.195), (-1.45, y * 0.65, 0.195), (-0.95, y * 0.45, 0.195)], 0.017, mat_in_wave, 3, parent=root)
        add_curve_tube(f'VerOut_{i}', [(0.95, y * 0.45, 0.195), (1.45, y * 0.65, 0.195), (2.85, y, 0.195)], 0.017, mat_out_wave, 3, parent=root)
        add_box(f'VerPadL_{i}', (0.14, 0.10, 0.02), (-1.45, y * 0.65, 0.19), mat_gold_pad, bevel=0.003, segments=1, parent=root)
        add_box(f'VerPadR_{i}', (0.14, 0.10, 0.02), (1.45, y * 0.65, 0.19), mat_gold_pad, bevel=0.003, segments=1, parent=root)

    # Circular dark ceramic verification cradle pedestal
    add_cylinder('VerPedestal', 1.28, 0.24, (0, 0, 0.29), mat_ceramic, verts=48, bevel=0.022, parent=root)
    add_cylinder('VerSiliconCore', 0.92, 0.08, (0, 0, 0.42), mat_silicon, verts=48, bevel=0.012, parent=root)

    # Rotating outer machined titanium precision lock ring (with 4 gold alignment lugs!)
    outer_ring = bpy.data.objects.new('OuterLockRing', None)
    bpy.context.collection.objects.link(outer_ring)
    outer_ring.parent = root
    outer_ring.location = Vector((0, 0, 0.48))

    bpy.ops.mesh.primitive_torus_add(major_radius=1.08, minor_radius=0.10, major_segments=48, minor_segments=16, location=(0, 0, 0))
    tor_out = bpy.context.active_object
    tor_out.scale = (1.0, 1.0, 0.65)
    bpy.ops.object.transform_apply(scale=True)
    set_smooth(tor_out)
    tor_out.data.materials.append(mat_titanium)
    tor_out.parent = outer_ring

    for k in range(4):
        a = k * math.pi * 0.5
        add_box(f'RingLug_{k}', (0.18, 0.14, 0.12), (math.cos(a) * 1.08, math.sin(a) * 1.08, 0.02), mat_gold, bevel=0.014, segments=2, rot=(0, 0, a), parent=outer_ring)

    # Inner glowing verification ring
    bpy.ops.mesh.primitive_torus_add(major_radius=0.78, minor_radius=0.036, major_segments=48, minor_segments=12, location=(0, 0, 0.49))
    tor_glow = bpy.context.active_object
    set_smooth(tor_glow)
    tor_glow.data.materials.append(mat_ring_glow)
    tor_glow.parent = root

    # Sculpted 3D metallic-and-emissive precision checkmark emblem inlaid cleanly at center of the silicon seal!
    chk_pts = [
        (-0.34, 0.02, 0.52),
        (-0.10, -0.22, 0.52),
        (0.38, 0.28, 0.52),
    ]
    add_curve_tube('VerifyCheckEmblem', chk_pts, 0.056, mat_check, 5, parent=root)

    ver_light = add_area_light('VerifyLight', (0, 0, 0.68), (0, 0, 0.2), 10.0, COL_EMERALD[:3], 1.1, 1.1, spread_deg=85.0)
    ver_light.parent = root

    cam, _ = add_camera('VerifyCam', loc=(0.0, -4.65, 3.65), target=(0.0, 0.0, 0.35), lens=60.0, fstop=3.2)

    scene.frame_start = 1
    scene.frame_end = TOTAL_FRAMES
    ring_bsdf = mat_ring_glow.node_tree.nodes.get('Principled BSDF')
    chk_bsdf = mat_check.node_tree.nodes.get('Principled BSDF')

    for f in range(1, TOTAL_FRAMES + 1):
        t = (f - 1) / float(TOTAL_FRAMES)
        ang = 2.0 * math.pi * t
        cam.location = Vector((0.35 * math.sin(ang), -4.65 + 0.14 * math.cos(ang), 3.65))
        cam.keyframe_insert(data_path='location', frame=f)

        # Outer titanium lock ring smoothly rotates 90 degrees & snaps into locked alignment (periodic 90° symmetry!)
        rot_p = ease_in_out(min(1.0, t / 0.42))
        outer_ring.rotation_euler = Euler((0, 0, math.radians(90.0 * rot_p)), 'XYZ')
        outer_ring.keyframe_insert(data_path='rotation_euler', frame=f)

        # Input wave arrives t in [0.0, 0.40]
        if t <= 0.42:
            p = t / 0.42
            keyframe_value(in_c, f, -2.9 + p * 2.4)
            keyframe_value(in_p, f, 9.0 * math.sin(p * math.pi))
        else:
            keyframe_value(in_c, f, -3.5)
            keyframe_value(in_p, f, 0.0)
        keyframe_value(in_a, f, 0.45)

        # Lock flash & verified emerald pulse t in [0.36, 0.84]
        lock_env = math.exp(-(((t - 0.52) / 0.16) ** 2))
        # Shift ring glow from cyan -> emerald on lock
        r = COL_CYAN[0] * (1.0 - lock_env) + COL_EMERALD[0] * lock_env
        g = COL_CYAN[1] * (1.0 - lock_env) + COL_EMERALD[1] * lock_env
        b = COL_CYAN[2] * (1.0 - lock_env) + COL_EMERALD[2] * lock_env
        ring_bsdf.inputs['Emission Color'].default_value = (r, g, b, 1.0)
        ring_bsdf.inputs['Emission Color'].keyframe_insert(data_path='default_value', frame=f)
        ring_bsdf.inputs['Emission Strength'].default_value = 1.6 + 6.5 * lock_env
        ring_bsdf.inputs['Emission Strength'].keyframe_insert(data_path='default_value', frame=f)

        chk_bsdf.inputs['Emission Strength'].default_value = 1.2 + 8.5 * lock_env
        chk_bsdf.inputs['Emission Strength'].keyframe_insert(data_path='default_value', frame=f)
        ver_light.data.energy = 4.0 + 22.0 * lock_env
        ver_light.data.keyframe_insert(data_path='energy', frame=f)

        # Verified output wave surges right t in [0.48, 0.94]
        if 0.48 <= t <= 0.94:
            p = (t - 0.48) / 0.46
            keyframe_value(out_c, f, 0.5 + p * 2.5)
            keyframe_value(out_p, f, 9.5 * math.sin(p * math.pi))
        else:
            keyframe_value(out_c, f, 3.5)
            keyframe_value(out_p, f, 0.0)
        keyframe_value(out_a, f, 0.45)
    return scene


SCENES = {
    'scan': build_scan_scene,
    'pins': build_pins_scene,
    'verify': build_verify_scene,
}


def main():
    argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument('--scene', type=str, default='all', choices=['all', 'scan', 'pins', 'verify'])
    parser.add_argument('--frames', type=str, default='28')
    parser.add_argument('--full', action='store_true')
    parser.add_argument('--width', type=int, default=640)
    parser.add_argument('--height', type=int, default=400)
    parser.add_argument('--samples', type=int, default=26)
    parser.add_argument('--outdir', type=str, required=True)
    args = parser.parse_args(argv)

    targets = list(SCENES.keys()) if args.scene == 'all' else [args.scene]
    for name in targets:
        out_sub = os.path.join(args.outdir, f'how-{name}')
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
