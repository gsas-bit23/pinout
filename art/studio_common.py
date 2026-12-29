"""Shared Blender 4.5 Cycles dark-studio lighting, PBR material library, and camera helpers for Pinout 3D assets.

All lighting and shaders are 100% procedural (no external HDRIs or textures).
"""
import math
import os
import bpy
from mathutils import Vector, Euler

# Brand & studio palette (sRGB hex converted to linear for Cycles)
def srgb_to_linear(c: float) -> float:
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(h: str, a: float = 1.0):
    h = h.lstrip('#')
    r = srgb_to_linear(int(h[0:2], 16) / 255.0)
    g = srgb_to_linear(int(h[2:4], 16) / 255.0)
    b = srgb_to_linear(int(h[4:6], 16) / 255.0)
    return (r, g, b, a)


COL_BG = hex_rgba('#07080f')
COL_VIOLET = hex_rgba('#8b6eff')
COL_VIOLET_SOFT = hex_rgba('#c4b5fd')
COL_CYAN = hex_rgba('#38e8ff')
COL_EMERALD = hex_rgba('#4ae3a0')
COL_AMBER = hex_rgba('#ffb85c')
COL_RED = hex_rgba('#ff5468')
COL_GOLD = hex_rgba('#e2b866')
COL_NICKEL = hex_rgba('#9aa4bd')
COL_TITANIUM = hex_rgba('#232838')
COL_CERAMIC = hex_rgba('#0f121e')
COL_SILICON = hex_rgba('#0c1122')


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = 'OPENIMAGEDENOISE'
    scene.cycles.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.025
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 4
    scene.cycles.transparent_max_bounces = 6
    scene.cycles.volume_bounces = 0
    scene.cycles.sample_clamp_direct = 10.0
    scene.cycles.sample_clamp_indirect = 5.0
    scene.cycles.caustics_reflective = False
    scene.cycles.caustics_refractive = False

    # Film & color management
    scene.render.film_transparent = False
    scene.view_settings.view_transform = 'AgX'
    try:
        scene.view_settings.look = 'AgX - Punchy'
    except Exception:
        try:
            scene.view_settings.look = 'AgX - Medium High Contrast'
        except Exception:
            scene.view_settings.look = 'None'
    scene.view_settings.exposure = 0.15
    scene.view_settings.gamma = 1.0

    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.image_settings.color_depth = '8'
    scene.render.fps = 24
    return scene


def configure_render(scene, width: int, height: int, samples: int = 48):
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.cycles.samples = samples


def setup_bloom_compositor(scene, threshold=1.35, size=7, mix=-0.55):
    """Adds subtle photographic optical Fog Glow bloom around glowing violet/cyan/gold signal lights."""
    scene.use_nodes = True
    nt = scene.node_tree
    nt.nodes.clear()

    rl = nt.nodes.new('CompositorNodeRLayers')
    glare = nt.nodes.new('CompositorNodeGlare')
    glare.glare_type = 'FOG_GLOW'
    glare.quality = 'HIGH'
    try:
        if 'Threshold' in glare.inputs:
            glare.inputs['Threshold'].default_value = threshold
        else:
            glare.threshold = threshold
        if 'Size' in glare.inputs:
            glare.inputs['Size'].default_value = size
        else:
            glare.size = size
        if 'Mix' in glare.inputs:
            glare.inputs['Mix'].default_value = mix
        else:
            glare.mix = mix
    except Exception:
        pass

    comp = nt.nodes.new('CompositorNodeComposite')
    nt.links.new(rl.outputs['Image'], glare.inputs['Image'])
    nt.links.new(glare.outputs['Image'], comp.inputs['Image'])


def add_hollow_frame(name, outer_x, outer_y, inner_x, inner_y, height, loc, mat, bevel=0.025, segments=3, parent=None):
    """Creates a monolithic seamless beveled rectangular frame with a true recessed cutout (no joint seams!)."""
    import bmesh
    bm = bmesh.new()
    ox, oy = outer_x * 0.5, outer_y * 0.5
    ix, iy = inner_x * 0.5, inner_y * 0.5
    hz = height * 0.5

    # Bottom ring (outer 0..3, inner 4..7) and Top ring (outer 8..11, inner 12..15)
    outer_pts = [(-ox, -oy), (ox, -oy), (ox, oy), (-ox, oy)]
    inner_pts = [(-ix, -iy), (ix, -iy), (ix, iy), (-ix, iy)]

    bo = [bm.verts.new((x, y, -hz)) for x, y in outer_pts]
    bi = [bm.verts.new((x, y, -hz)) for x, y in inner_pts]
    to = [bm.verts.new((x, y, hz)) for x, y in outer_pts]
    ti = [bm.verts.new((x, y, hz)) for x, y in inner_pts]

    for k in range(4):
        kn = (k + 1) % 4
        # Top annular face
        bm.faces.new((to[k], to[kn], ti[kn], ti[k]))
        # Bottom annular face
        bm.faces.new((bo[kn], bo[k], bi[k], bi[kn]))
        # Outer wall
        bm.faces.new((bo[k], bo[kn], to[kn], to[k]))
        # Inner cavity wall
        bm.faces.new((bi[kn], bi[k], ti[k], ti[kn]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = Vector(loc)
    if bevel > 0:
        add_bevel(obj, width=bevel, segments=segments)
    set_smooth(obj)
    add_weighted_normals(obj)
    if mat:
        obj.data.materials.append(mat)
    if parent:
        obj.parent = parent
    return obj


def setup_studio_world(scene, bg_hex: str = '#06070d'):
    """Camera sees pure deep obsidian; glossy rays see a procedural studio softbox cyclorama."""
    world = bpy.data.worlds.new('PinoutStudioWorld')
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputWorld')
    mix = nt.nodes.new('ShaderNodeMixShader')
    lp = nt.nodes.new('ShaderNodeLightPath')

    # Camera background: deep obsidian matching page #07080f after AgX
    bg_cam = nt.nodes.new('ShaderNodeBackground')
    bg_cam.inputs['Color'].default_value = hex_rgba(bg_hex)
    bg_cam.inputs['Strength'].default_value = 0.85

    # Reflection / GI environment: procedural dark studio strips (overhead softbox + violet/cyan rims)
    tex_coord = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tex_coord.outputs['Generated'], sep.inputs['Vector'])

    # Overhead reflection strip band (Z > 0.45)
    ramp_top = nt.nodes.new('ShaderNodeValToRGB')
    ramp_top.color_ramp.elements[0].position = 0.35
    ramp_top.color_ramp.elements[0].color = (0.004, 0.005, 0.012, 1.0)
    e1 = ramp_top.color_ramp.elements.new(0.68)
    e1.color = (0.045, 0.055, 0.11, 1.0)
    ramp_top.color_ramp.elements[1].position = 0.92
    ramp_top.color_ramp.elements[1].color = (0.28, 0.32, 0.48, 1.0)
    nt.links.new(sep.outputs['Z'], ramp_top.inputs['Fac'])

    # Subtle left-violet / right-cyan horizon tint for metallic bevel reflections
    ramp_lr = nt.nodes.new('ShaderNodeValToRGB')
    ramp_lr.color_ramp.elements[0].position = 0.18
    ramp_lr.color_ramp.elements[0].color = (0.14, 0.08, 0.38, 1.0)
    e_mid = ramp_lr.color_ramp.elements.new(0.5)
    e_mid.color = (0.012, 0.015, 0.032, 1.0)
    ramp_lr.color_ramp.elements[1].position = 0.82
    ramp_lr.color_ramp.elements[1].color = (0.04, 0.24, 0.36, 1.0)
    nt.links.new(sep.outputs['X'], ramp_lr.inputs['Fac'])

    add_env = nt.nodes.new('ShaderNodeMix')
    add_env.data_type = 'RGBA'
    add_env.blend_type = 'ADD'
    add_env.inputs['Factor'].default_value = 0.75
    nt.links.new(ramp_top.outputs['Color'], add_env.inputs['A'])
    nt.links.new(ramp_lr.outputs['Color'], add_env.inputs['B'])

    bg_refl = nt.nodes.new('ShaderNodeBackground')
    bg_refl.inputs['Strength'].default_value = 1.0
    nt.links.new(add_env.outputs['Result'], bg_refl.inputs['Color'])

    nt.links.new(lp.outputs['Is Camera Ray'], mix.inputs['Fac'])
    nt.links.new(bg_refl.outputs['Background'], mix.inputs[1])
    nt.links.new(bg_cam.outputs['Background'], mix.inputs[2])
    nt.links.new(mix.outputs['Shader'], out.inputs['Surface'])


def add_area_light(name, loc, target, energy, color, size_x, size_y=None, spread_deg=85.0):
    ld = bpy.data.lights.new(name=name, type='AREA')
    ld.energy = energy
    ld.color = color[:3]
    ld.shape = 'RECTANGLE' if size_y else 'DISK'
    ld.size = size_x
    if size_y:
        ld.size_y = size_y
    ld.spread = math.radians(spread_deg)
    obj = bpy.data.objects.new(name, ld)
    bpy.context.collection.objects.link(obj)
    obj.location = Vector(loc)
    direction = Vector(target) - Vector(loc)
    obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    return obj


def setup_studio_lights(center=(0.0, 0.0, 0.4), scale=1.0):
    c = Vector(center)
    s = scale
    # Overhead angled soft key strip (grazes chamfers cleanly without blowing out center top glass)
    add_area_light(
        'KeySoftbox',
        loc=c + Vector((-2.4 * s, 3.2 * s, 6.2 * s)),
        target=c,
        energy=155.0 * s * s,
        color=(0.86, 0.90, 1.0),
        size_x=6.5 * s,
        size_y=2.6 * s,
        spread_deg=78.0,
    )
    # Left brand violet rim light (#8b6eff)
    add_area_light(
        'RimViolet',
        loc=c + Vector((-6.2 * s, 1.6 * s, 2.5 * s)),
        target=c + Vector((-0.6 * s, 0, 0.2 * s)),
        energy=360.0 * s * s,
        color=COL_VIOLET[:3],
        size_x=1.8 * s,
        size_y=5.2 * s,
        spread_deg=68.0,
    )
    # Right brand cyan rim light (#38e8ff)
    add_area_light(
        'RimCyan',
        loc=c + Vector((6.2 * s, 1.6 * s, 2.5 * s)),
        target=c + Vector((0.6 * s, 0, 0.2 * s)),
        energy=340.0 * s * s,
        color=COL_CYAN[:3],
        size_x=1.8 * s,
        size_y=5.2 * s,
        spread_deg=68.0,
    )
    # Soft warm champagne front-low fill so front & side gold pins gleam richly
    add_area_light(
        'FrontGoldFill',
        loc=c + Vector((0.4 * s, -6.2 * s, 2.0 * s)),
        target=c + Vector((0, 0, 0.0)),
        energy=72.0 * s * s,
        color=(1.0, 0.91, 0.80),
        size_x=6.4 * s,
        size_y=1.6 * s,
        spread_deg=92.0,
    )
    # Crisp rear hairline kicker to outline the dark ceramic & floating titanium lid
    add_area_light(
        'BackKicker',
        loc=c + Vector((0.0, 5.6 * s, 3.6 * s)),
        target=c + Vector((0, 0, 0.5 * s)),
        energy=120.0 * s * s,
        color=(0.76, 0.82, 1.0),
        size_x=6.2 * s,
        size_y=1.0 * s,
        spread_deg=58.0,
    )


def add_obsidian_floor(z: float = 0.0, radius: float = 16.0):
    """Dark satin obsidian studio floor that fades invisibly into the void at the perimeter."""
    bpy.ops.mesh.primitive_circle_add(vertices=64, radius=radius, fill_type='NGON', location=(0, 0, z))
    floor = bpy.context.active_object
    floor.name = 'StudioFloor'

    mat = bpy.data.materials.new('ObsidianFloorMat')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputMaterial')
    mix_transp = nt.nodes.new('ShaderNodeMixShader')
    transp = nt.nodes.new('ShaderNodeBsdfTransparent')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')

    bsdf.inputs['Base Color'].default_value = hex_rgba('#090b15')
    bsdf.inputs['Metallic'].default_value = 0.15
    bsdf.inputs['Roughness'].default_value = 0.28
    bsdf.inputs['Specular IOR Level'].default_value = 0.55

    # Fine satin micro-texture for floor reflections
    tc = nt.nodes.new('ShaderNodeTexCoord')
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 28.0
    noise.inputs['Detail'].default_value = 5.0
    nt.links.new(tc.outputs['Object'], noise.inputs['Vector'])

    map_r = nt.nodes.new('ShaderNodeMapRange')
    map_r.inputs['From Min'].default_value = 0.3
    map_r.inputs['From Max'].default_value = 0.7
    map_r.inputs['To Min'].default_value = 0.22
    map_r.inputs['To Max'].default_value = 0.34
    nt.links.new(noise.outputs['Fac'], map_r.inputs['Value'])
    nt.links.new(map_r.outputs['Result'], bsdf.inputs['Roughness'])

    # Radial alpha falloff so no hard floor edge ever appears
    mapping = nt.nodes.new('ShaderNodeMapping')
    mapping.inputs['Scale'].default_value = (1.0 / (radius * 0.72), 1.0 / (radius * 0.72), 1.0)
    nt.links.new(tc.outputs['Object'], mapping.inputs['Vector'])

    grad = nt.nodes.new('ShaderNodeTexGradient')
    grad.gradient_type = 'QUADRATIC_SPHERE'
    nt.links.new(mapping.outputs['Vector'], grad.inputs['Vector'])

    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.05
    ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    ramp.color_ramp.elements[1].position = 0.55
    ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(grad.outputs['Fac'], ramp.inputs['Fac'])

    nt.links.new(ramp.outputs['Color'], mix_transp.inputs['Fac'])
    nt.links.new(transp.outputs['BSDF'], mix_transp.inputs[1])
    nt.links.new(bsdf.outputs['BSDF'], mix_transp.inputs[2])
    nt.links.new(mix_transp.outputs['Shader'], out.inputs['Surface'])

    floor.data.materials.append(mat)
    return floor


# ==============================================================================
# Procedural PBR Materials
# ==============================================================================
def make_ceramic_mat(name='DarkCeramicMat', base_hex='#101320', roughness=0.31):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = hex_rgba(base_hex)
    bsdf.inputs['Metallic'].default_value = 0.12
    bsdf.inputs['Specular IOR Level'].default_value = 0.6
    bsdf.inputs['Coat Weight'].default_value = 0.25
    bsdf.inputs['Coat Roughness'].default_value = 0.18

    tc = nt.nodes.new('ShaderNodeTexCoord')
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 180.0
    noise.inputs['Detail'].default_value = 8.0
    noise.inputs['Roughness'].default_value = 0.65
    nt.links.new(tc.outputs['Object'], noise.inputs['Vector'])

    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = 0.25
    mr.inputs['From Max'].default_value = 0.75
    mr.inputs['To Min'].default_value = max(0.08, roughness - 0.06)
    mr.inputs['To Max'].default_value = min(0.85, roughness + 0.07)
    nt.links.new(noise.outputs['Fac'], mr.inputs['Value'])
    nt.links.new(mr.outputs['Result'], bsdf.inputs['Roughness'])

    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.035
    bump.inputs['Distance'].default_value = 0.004
    nt.links.new(noise.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def make_titanium_mat(name='BrushedTitaniumMat', base_hex='#252b3d', roughness=0.22):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = hex_rgba(base_hex)
    bsdf.inputs['Metallic'].default_value = 0.94
    bsdf.inputs['Anisotropic'].default_value = 0.45
    bsdf.inputs['Coat Weight'].default_value = 0.18
    bsdf.inputs['Coat Roughness'].default_value = 0.14

    tc = nt.nodes.new('ShaderNodeTexCoord')
    mapping = nt.nodes.new('ShaderNodeMapping')
    mapping.inputs['Scale'].default_value = (12.0, 220.0, 12.0)
    nt.links.new(tc.outputs['Object'], mapping.inputs['Vector'])

    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 2.0
    noise.inputs['Detail'].default_value = 6.0
    nt.links.new(mapping.outputs['Vector'], noise.inputs['Vector'])

    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = 0.25
    mr.inputs['From Max'].default_value = 0.75
    mr.inputs['To Min'].default_value = roughness - 0.05
    mr.inputs['To Max'].default_value = roughness + 0.07
    nt.links.new(noise.outputs['Fac'], mr.inputs['Value'])
    nt.links.new(mr.outputs['Result'], bsdf.inputs['Roughness'])

    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.025
    bump.inputs['Distance'].default_value = 0.002
    nt.links.new(noise.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def make_gold_mat(name='GoldPinMat', base_hex='#e2b866', roughness=0.16):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = hex_rgba(base_hex)
    bsdf.inputs['Metallic'].default_value = 0.99
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Coat Weight'].default_value = 0.12
    bsdf.inputs['Coat Roughness'].default_value = 0.08

    tc = nt.nodes.new('ShaderNodeTexCoord')
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 95.0
    noise.inputs['Detail'].default_value = 4.0
    nt.links.new(tc.outputs['Object'], noise.inputs['Vector'])

    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = 0.3
    mr.inputs['From Max'].default_value = 0.7
    mr.inputs['To Min'].default_value = max(0.08, roughness - 0.04)
    mr.inputs['To Max'].default_value = roughness + 0.05
    nt.links.new(noise.outputs['Fac'], mr.inputs['Value'])
    nt.links.new(mr.outputs['Result'], bsdf.inputs['Roughness'])
    return mat


def make_nickel_mat(name='NickelPinMat', base_hex='#a7b0c4', roughness=0.18):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = hex_rgba(base_hex)
    bsdf.inputs['Metallic'].default_value = 0.98
    bsdf.inputs['Roughness'].default_value = roughness
    return mat


def make_silicon_die_mat(name='SiliconDieMat'):
    """Etched wafer silicon with subtle thin-film violet/cyan iridescence at grazing angles."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Metallic'].default_value = 0.82
    bsdf.inputs['Roughness'].default_value = 0.09
    bsdf.inputs['Coat Weight'].default_value = 0.95
    bsdf.inputs['Coat Roughness'].default_value = 0.04
    bsdf.inputs['Coat IOR'].default_value = 1.85

    lw = nt.nodes.new('ShaderNodeLayerWeight')
    lw.inputs['Blend'].default_value = 0.38

    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = hex_rgba('#0a0e1d')
    e1 = ramp.color_ramp.elements.new(0.45)
    e1.color = hex_rgba('#1d1b42')
    e2 = ramp.color_ramp.elements.new(0.75)
    e2.color = hex_rgba('#1a4a6e')
    ramp.color_ramp.elements[1].position = 0.96
    ramp.color_ramp.elements[1].color = hex_rgba('#4f3c8c')

    nt.links.new(lw.outputs['Facing'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])

    # Ultra-fine lithographic micro-grid bump
    tc = nt.nodes.new('ShaderNodeTexCoord')
    brick = nt.nodes.new('ShaderNodeTexBrick')
    brick.offset = 0.0
    brick.inputs['Scale'].default_value = 34.0
    brick.inputs['Mortar Size'].default_value = 0.06
    brick.inputs['Mortar Smooth'].default_value = 0.2
    brick.inputs['Brick Width'].default_value = 0.22
    brick.inputs['Row Height'].default_value = 0.22
    nt.links.new(tc.outputs['Object'], brick.inputs['Vector'])

    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.09
    bump.inputs['Distance'].default_value = 0.002
    nt.links.new(brick.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def make_smoked_glass_mat(name='SmokedGlassMat'):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = hex_rgba('#161b2f')
    bsdf.inputs['Metallic'].default_value = 0.05
    bsdf.inputs['Roughness'].default_value = 0.06
    bsdf.inputs['IOR'].default_value = 1.62
    bsdf.inputs['Transmission Weight'].default_value = 0.78
    bsdf.inputs['Coat Weight'].default_value = 0.6
    bsdf.inputs['Coat Roughness'].default_value = 0.03
    return mat


def make_emissive_mat(name, color_hex, strength=6.0, base_hex='#12172a', roughness=0.18):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = hex_rgba(base_hex)
    bsdf.inputs['Metallic'].default_value = 0.2
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Emission Color'].default_value = hex_rgba(color_hex)
    bsdf.inputs['Emission Strength'].default_value = strength
    return mat


def make_wave_emissive_mat(name, col_a_hex, col_b_hex, x_min=-1.0, x_max=1.0, width=0.55, base_hex='#1c233c'):
    """Shader whose emission sweeps smoothly along local/world X controlled by a keyframeable Value node."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = hex_rgba(base_hex)
    bsdf.inputs['Metallic'].default_value = 0.85
    bsdf.inputs['Roughness'].default_value = 0.16

    geom = nt.nodes.new('ShaderNodeNewGeometry')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(geom.outputs['Position'], sep.inputs['Vector'])

    # Pulse center value node (keyframe this!)
    v_center = nt.nodes.new('ShaderNodeValue')
    v_center.name = 'PulseCenter'
    v_center.outputs[0].default_value = x_min - 2.0

    # Overall intensity multiplier (keyframe this!)
    v_power = nt.nodes.new('ShaderNodeValue')
    v_power.name = 'PulsePower'
    v_power.outputs[0].default_value = 0.0

    # Distance from pulse center: exp(-((x - center)/width)^2)
    sub = nt.nodes.new('ShaderNodeMath')
    sub.operation = 'SUBTRACT'
    nt.links.new(sep.outputs['X'], sub.inputs[0])
    nt.links.new(v_center.outputs[0], sub.inputs[1])

    div = nt.nodes.new('ShaderNodeMath')
    div.operation = 'DIVIDE'
    div.inputs[1].default_value = width
    nt.links.new(sub.outputs[0], div.inputs[0])

    sq = nt.nodes.new('ShaderNodeMath')
    sq.operation = 'MULTIPLY'
    nt.links.new(div.outputs[0], sq.inputs[0])
    nt.links.new(div.outputs[0], sq.inputs[1])

    neg = nt.nodes.new('ShaderNodeMath')
    neg.operation = 'MULTIPLY'
    neg.inputs[1].default_value = -1.0
    nt.links.new(sq.outputs[0], neg.inputs[0])

    expn = nt.nodes.new('ShaderNodeMath')
    expn.operation = 'EXPONENT'
    nt.links.new(neg.outputs[0], expn.inputs[0])

    # Ambient residual glow + traveling pulse
    ambient = nt.nodes.new('ShaderNodeValue')
    ambient.name = 'AmbientGlow'
    ambient.outputs[0].default_value = 0.2

    mul = nt.nodes.new('ShaderNodeMath')
    mul.operation = 'MULTIPLY'
    nt.links.new(expn.outputs[0], mul.inputs[0])
    nt.links.new(v_power.outputs[0], mul.inputs[1])

    add = nt.nodes.new('ShaderNodeMath')
    add.operation = 'ADD'
    nt.links.new(mul.outputs[0], add.inputs[0])
    nt.links.new(ambient.outputs[0], add.inputs[1])

    # Color gradient along X from col_a to col_b
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.clamp = True
    mr.inputs['From Min'].default_value = x_min
    mr.inputs['From Max'].default_value = x_max
    nt.links.new(sep.outputs['X'], mr.inputs['Value'])

    mix_col = nt.nodes.new('ShaderNodeMix')
    mix_col.data_type = 'RGBA'
    mix_col.inputs['A'].default_value = hex_rgba(col_a_hex)
    mix_col.inputs['B'].default_value = hex_rgba(col_b_hex)
    nt.links.new(mr.outputs['Result'], mix_col.inputs['Factor'])

    nt.links.new(mix_col.outputs['Result'], bsdf.inputs['Emission Color'])
    nt.links.new(add.outputs[0], bsdf.inputs['Emission Strength'])
    return mat, v_center, v_power, ambient


def set_smooth(obj):
    if obj.type == 'MESH' and obj.data.polygons:
        for p in obj.data.polygons:
            p.use_smooth = True


def add_bevel(obj, width=0.02, segments=3, harden_normals=False):
    mod = obj.modifiers.new(name='Bevel', type='BEVEL')
    mod.width = width
    mod.segments = segments
    mod.limit_method = 'ANGLE'
    mod.angle_limit = math.radians(30.0)
    mod.harden_normals = harden_normals
    return mod


def add_weighted_normals(obj):
    """Eliminates smooth-shading pillowing on large flat CNC-machined faces next to curved bevels."""
    mod = obj.modifiers.new(name='WeightedNormal', type='WEIGHTED_NORMAL')
    mod.weight = 100
    mod.keep_sharp = True
    return mod


def add_box(name, size, loc, mat, bevel=0.02, segments=3, rot=(0, 0, 0), parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        add_bevel(obj, width=bevel, segments=segments)
    set_smooth(obj)
    add_weighted_normals(obj)
    if mat:
        obj.data.materials.append(mat)
    if parent:
        obj.parent = parent
    return obj


def add_cylinder(name, radius, depth, loc, mat, verts=32, bevel=0.008, rot=(0, 0, 0), parent=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    if bevel > 0:
        add_bevel(obj, width=bevel, segments=2)
    set_smooth(obj)
    if mat:
        obj.data.materials.append(mat)
    if parent:
        obj.parent = parent
    return obj


def add_camera(name, loc, target, lens=72.0, fstop=3.2):
    cd = bpy.data.cameras.new(name)
    cd.lens = lens
    cd.sensor_width = 36.0
    cd.clip_start = 0.05
    cd.clip_end = 100.0
    cd.dof.use_dof = True
    cd.dof.aperture_fstop = fstop

    cam = bpy.data.objects.new(name, cd)
    bpy.context.collection.objects.link(cam)
    cam.location = Vector(loc)

    tgt = bpy.data.objects.new(f'{name}_Target', None)
    bpy.context.collection.objects.link(tgt)
    tgt.location = Vector(target)

    c_track = cam.constraints.new(type='TRACK_TO')
    c_track.target = tgt
    c_track.track_axis = 'TRACK_NEGATIVE_Z'
    c_track.up_axis = 'UP_Y'

    cd.dof.focus_object = tgt
    bpy.context.scene.camera = cam
    return cam, tgt


def add_curve_tube(name, points, radius, mat, bevel_res=4, parent=None):
    curve_data = bpy.data.curves.new(name=f'{name}_Curve', type='CURVE')
    curve_data.dimensions = '3D'
    curve_data.resolution_u = 10
    curve_data.bevel_depth = radius
    curve_data.bevel_resolution = bevel_res
    curve_data.use_fill_caps = True

    spline = curve_data.splines.new('POLY')
    spline.points.add(len(points) - 1)
    for i, pt in enumerate(points):
        spline.points[i].co = (pt[0], pt[1], pt[2], 1.0)

    obj = bpy.data.objects.new(name, curve_data)
    bpy.context.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    if parent:
        obj.parent = parent
    return obj


def add_bezier_wire(name, p0, p1, arch_z, radius, mat, parent=None):
    """Creates a smooth arched gold bond wire from p0 to p1."""
    v0 = Vector(p0)
    v1 = Vector(p1)
    mid = (v0 + v1) * 0.5
    mid.z = max(v0.z, v1.z) + arch_z

    curve_data = bpy.data.curves.new(name=f'{name}_Curve', type='CURVE')
    curve_data.dimensions = '3D'
    curve_data.resolution_u = 8
    curve_data.bevel_depth = radius
    curve_data.bevel_resolution = 3
    curve_data.use_fill_caps = True

    spline = curve_data.splines.new('BEZIER')
    spline.bezier_points.add(2)  # 3 points total
    pts = spline.bezier_points

    pts[0].co = v0
    pts[0].handle_left_type = 'FREE'
    pts[0].handle_right_type = 'FREE'
    pts[0].handle_left = v0 + Vector((0, 0, -0.02))
    pts[0].handle_right = v0 + Vector((0, 0, arch_z * 0.85))

    pts[1].co = mid
    pts[1].handle_left_type = 'AUTO'
    pts[1].handle_right_type = 'AUTO'

    pts[2].co = v1
    pts[2].handle_left_type = 'FREE'
    pts[2].handle_right_type = 'FREE'
    pts[2].handle_left = v1 + Vector((0, 0, arch_z * 0.7))
    pts[2].handle_right = v1 + Vector((0, 0, -0.02))

    obj = bpy.data.objects.new(name, curve_data)
    bpy.context.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    if parent:
        obj.parent = parent
    return obj


def ease_in_out(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return t * t * (3.0 - 2.0 * t)


def ease_out_cubic(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return 1.0 - (1.0 - t) ** 3


def keyframe_value(node, frame: int, val: float):
    node.outputs[0].default_value = val
    node.outputs[0].keyframe_insert(data_path='default_value', frame=frame)
