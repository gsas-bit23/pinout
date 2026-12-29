"""Render the 3D Pinout Processor Logo Mark in Blender 4.5 Cycles.

Matches the approved hero_v3 scene language (bright silver brushed-titanium lid,
dark ceramic package body, gleaming gold pins & inner bezel, violet pin-1 dot,
and glowing cyan-emerald die output accent), simplified and proportioned for
crisp legibility down to 16px–20px.

Usage:
  /workspace/stalkit-blender/blender45/blender -b -P art/render_logo.py -- \
    --out /workspace/pinout-redesign-shots/agy/r3/logo-512.png --size 512 --samples 64
"""
import argparse
import math
import os
import sys
import bpy
from mathutils import Vector, Euler

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from studio_common import (
    COL_CYAN,
    COL_EMERALD,
    COL_VIOLET,
    add_area_light,
    add_box,
    add_camera,
    add_cylinder,
    add_hollow_frame,
    configure_render,
    hex_rgba,
    make_ceramic_mat,
    make_emissive_mat,
    make_gold_mat,
    make_silicon_die_mat,
    make_titanium_mat,
    reset_scene,
    setup_bloom_compositor,
    setup_studio_lights,
    setup_studio_world,
)


def build_logo_scene():
    scene = reset_scene()
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 4
    scene.cycles.adaptive_threshold = 0.015

    # Transparent background for crisp compositing over dark header/footer/favicon
    scene.render.film_transparent = True
    scene.render.image_settings.color_mode = 'RGBA'

    setup_studio_world(scene, bg_hex='#06070d')
    setup_studio_lights(center=(0.0, 0.0, 0.45), scale=1.05)

    # Bright overhead softbox card tuned so the silver brushed-titanium lid gleams like hero_v3
    add_area_light(
        'LogoSilverKey',
        loc=(-0.8, -2.6, 7.0),
        target=(0.0, 0.0, 0.65),
        energy=220.0,
        color=(0.92, 0.95, 1.0),
        size_x=5.6,
        size_y=3.4,
        spread_deg=78.0,
    )

    # Materials locked to hero_v3 palette (bright silver brushed titanium, dark ceramic, gleaming gold)
    mat_ceramic = make_ceramic_mat('LogoCeramic', base_hex='#111526', roughness=0.26)
    mat_titanium = make_titanium_mat('LogoTitanium', base_hex='#4c5876', roughness=0.24)
    mat_titanium_dark = make_titanium_mat('LogoDarkAnod', base_hex='#1b2236', roughness=0.24)
    mat_gold = make_gold_mat('LogoGold', base_hex='#f0c872', roughness=0.14)
    mat_silicon = make_ceramic_mat('LogoSilicon', base_hex='#080c1a', roughness=0.24)
    mat_pin1 = make_emissive_mat('LogoPin1', '#b79aff', strength=6.5, base_hex='#8b6eff')
    mat_die_bar = make_emissive_mat('LogoDieBar', '#38e8ff', strength=8.0, base_hex='#38e8ff')
    mat_die_glow = make_emissive_mat('LogoDieGlow', '#4ae3a0', strength=3.8, base_hex='#183a36')

    root = bpy.data.objects.new('LogoProcessor', None)
    bpy.context.collection.objects.link(root)

    # Bold, simplified proportions tuned to fill a square cleanly and read crisply at 20px!
    # 1. Dark ceramic lower body (gives real 3D slab thickness & bevel depth)
    add_box('CeramicBody', (2.38, 2.38, 0.56), (0, 0, 0.28), mat_ceramic, bevel=0.09, segments=4, parent=root)

    # 2. 3 chunky gold pins on left & 3 on right (clearly readable even at 16px & 20px)
    pin_ys = [-0.74, 0.0, 0.74]
    for side_idx, sx in enumerate([-1.0, 1.0]):
        for pi, py in enumerate(pin_ys):
            add_box(
                f'PinArm_{side_idx}_{pi}',
                (0.64, 0.34, 0.18),
                (sx * 1.44, py, 0.24),
                mat_gold,
                bevel=0.035,
                segments=3,
                parent=root,
            )
            add_box(
                f'PinFoot_{side_idx}_{pi}',
                (0.36, 0.36, 0.14),
                (sx * 1.66, py, 0.09),
                mat_gold,
                bevel=0.030,
                segments=3,
                parent=root,
            )

    # 3. Dark anodized collar + bright silver brushed-titanium beveled armor lid
    add_hollow_frame(
        'LidSkirt',
        outer_x=2.26,
        outer_y=2.26,
        inner_x=1.26,
        inner_y=1.26,
        height=0.14,
        loc=(0, 0, 0.62),
        mat=mat_titanium_dark,
        bevel=0.04,
        segments=3,
        parent=root,
    )
    add_hollow_frame(
        'LidSilverTop',
        outer_x=2.14,
        outer_y=2.14,
        inner_x=1.24,
        inner_y=1.24,
        height=0.18,
        loc=(0, 0, 0.76),
        mat=mat_titanium,
        bevel=0.06,
        segments=4,
        parent=root,
    )

    # 4. Bold gold inner bezel framing the recessed dark silicon die core
    add_hollow_frame(
        'GoldBezel',
        outer_x=1.40,
        outer_y=1.40,
        inner_x=1.10,
        inner_y=1.10,
        height=0.12,
        loc=(0, 0, 0.83),
        mat=mat_gold,
        bevel=0.024,
        segments=3,
        parent=root,
    )
    add_box('DieFloor', (1.16, 1.16, 0.12), (0, 0, 0.72), mat_silicon, bevel=0.02, segments=2, parent=root)

    # 5. Distinctive high-contrast silicon die motif (echoes hero_v3 lid inlay, scaled for 20px):
    #    - Glowing violet Pin-1 dot (bottom-left)
    #    - Luminous cyan output bus bar (right)
    #    - Subtle emerald trace link bridging across the dark silicon die
    add_cylinder('Pin1Node', 0.17, 0.08, (-0.28, -0.26, 0.80), mat_pin1, verts=28, bevel=0.022, parent=root)
    add_box('OutputBar', (0.22, 0.78, 0.10), (0.28, 0.0, 0.805), mat_die_bar, bevel=0.04, segments=3, parent=root)
    add_box('TraceBridge', (0.36, 0.11, 0.06), (0.0, -0.26, 0.79), mat_die_glow, bevel=0.016, segments=2, parent=root)

    # Internal subtle glow bounce inside the bezel cavity
    add_area_light(
        'DieCavityBounce',
        loc=(0.05, 0.0, 0.90),
        target=(0.0, 0.0, 0.5),
        energy=10.0,
        color=COL_CYAN[:3],
        size_x=0.8,
        size_y=0.8,
        spread_deg=100.0,
    )

    # High top-3/4 macro tilt: fills ~88% of a square 20x20 icon while clearly showing 3D thickness, silver lid, and gold gull-wing leads!
    cam, _ = add_camera(
        'LogoCam',
        loc=(-0.65, -2.55, 7.15),
        target=(0.0, -0.02, 0.44),
        lens=78.0,
        fstop=8.0,
    )
    cam.data.dof.use_dof = False
    return scene


def main():
    argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', type=str, required=True)
    parser.add_argument('--size', type=int, default=512)
    parser.add_argument('--samples', type=int, default=64)
    args = parser.parse_args(argv)

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    scene = build_logo_scene()
    configure_render(scene, args.size, args.size, samples=args.samples)
    scene.render.filepath = args.out
    bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    main()
