"""Render a Diorama story in Blender.

Diorama's stage (three.js) is for editing; this is for the final picture. The page writes a bake: every
matrix of every part for every frame, the camera, the light and the captions (`SceneBake` in
proto/surfaces/v1/scene.proto, as JSON). This script rebuilds that scene from unit primitives, keys it,
gives it the look's materials and renders it. It decides nothing about motion, so the render shows what
the stage shows.

    blender --background --python diorama_render.py -- story.bake.json [options]

Options:
    --out PATH          video (.mp4), image (.png) or a folder for numbered PNGs. Default: beside the bake.
    --engine NAME       auto (default), cycles or eevee. Auto picks Cycles for clay, EEVEE for the rest.
    --still FRAME       render one frame to a PNG.
    --frames A:B        only frames A to B (counted from 0, B excluded).
    --size WxH          default 1920x1080.
    --percent N         render at N% of the size (a quick look at 50).
    --samples N         default 96 for Cycles, 48 for EEVEE.
    --gpu               use the GPU with Cycles when there is one.
    --save-blend PATH   also save the scene, to open and change in Blender.
    --no-render         build (and save) the scene without rendering.

It prints one `DIORAMA progress <done> <total>` line per frame, for a host app to follow. Tested with
Blender 4.0; written for 4.0 to 5.x (names that moved between versions are looked up, not assumed).
"""

import json
import math
import os
import sys
import time

import bmesh
import bpy
from mathutils import Matrix, Vector

# ---------------------------------------------------------------------------------------------------------------
# Arguments


def parse_args(argv):
    args = argv[argv.index("--") + 1 :] if "--" in argv else []
    if not args or args[0].startswith("-"):
        sys.exit("diorama_render: give the bake file first: blender -b -P diorama_render.py -- story.bake.json")
    opts = {"bake": args[0], "engine": "auto", "size": (1920, 1080), "percent": 100, "samples": None, "still": None, "frames": None, "out": None, "gpu": False, "save_blend": None, "render": True}
    i = 1
    while i < len(args):
        a = args[i]
        value = args[i + 1] if i + 1 < len(args) else None
        if a == "--out":
            opts["out"] = value
        elif a == "--engine":
            opts["engine"] = value
        elif a == "--still":
            opts["still"] = int(value)
        elif a == "--frames":
            lo, hi = value.split(":")
            opts["frames"] = (int(lo), int(hi))
        elif a == "--size":
            w, h = value.lower().split("x")
            opts["size"] = (int(w), int(h))
        elif a == "--percent":
            opts["percent"] = int(value)
        elif a == "--samples":
            opts["samples"] = int(value)
        elif a == "--save-blend":
            opts["save_blend"] = value
        elif a == "--gpu":
            opts["gpu"] = True
            i -= 1
        elif a == "--no-render":
            opts["render"] = False
            i -= 1
        else:
            sys.exit(f"diorama_render: unknown option {a}")
        i += 2
    return opts


# ---------------------------------------------------------------------------------------------------------------
# Small helpers


def linear(hex_color, alpha=1.0):
    """'#rrggbb' (sRGB, as the editor writes it) to the linear RGBA Blender's nodes take."""
    h = hex_color.lstrip("#")
    out = []
    for k in range(3):
        c = int(h[k * 2 : k * 2 + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, alpha)


def set_input(node, names, value):
    """Sets the first input that exists: socket names change between Blender versions."""
    for name in names if isinstance(names, (list, tuple)) else [names]:
        if name in node.inputs:
            node.inputs[name].default_value = value
            return True
    return False


def enum_items(struct, prop):
    return [item.identifier for item in struct.bl_rna.properties[prop].enum_items]


# The editor is Y up; Blender is Z up. A point (x, y, z) there is (x, -z, y) here.
TO_BLENDER = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
FROM_BLENDER = TO_BLENDER.inverted()


def to_matrix(values, offset=0):
    """16 column-major numbers from the bake to a Blender world matrix."""
    m = Matrix([[values[offset + col * 4 + row] for col in range(4)] for row in range(4)])
    return TO_BLENDER @ m @ FROM_BLENDER


def to_point(values):
    return Vector((values[0], -values[2], values[1]))


def fcurve(owner, path, index):
    """The F-curve for one channel, made by inserting a first key (the one way that works in every version)."""
    action = owner.animation_data.action
    try:
        curves = action.fcurves
    except AttributeError:  # Blender 5: an action's curves live in a channel bag per slot.
        from bpy_extras import anim_utils

        curves = anim_utils.action_get_channelbag_for_slot(action, owner.animation_data.action_slot).fcurves
    for fc in curves:
        if fc.data_path == path and fc.array_index == index:
            return fc
    raise RuntimeError(f"no F-curve for {path}[{index}]")


def key_channels(owner, path, frames, values, interpolation):
    """Keys `path` on `owner` at every frame in one go. `values[f]` is that frame's tuple."""
    if not frames:
        return
    width = len(values[0])
    owner.keyframe_insert(path, frame=frames[0])
    for index in range(width):
        fc = fcurve(owner, path, index)
        points = fc.keyframe_points
        points.add(len(frames) - len(points))
        co = []
        for f, v in zip(frames, values):
            co += (f, v[index])
        points.foreach_set("co", co)
        for p in points:
            p.interpolation = interpolation
        fc.update()


# ---------------------------------------------------------------------------------------------------------------
# Meshes: one per primitive and look, shared by every object that uses it


def unit_mesh(primitive, look):
    name = f"diorama-{primitive}-{look}"
    if name in bpy.data.meshes:
        return bpy.data.meshes[name]
    bm = bmesh.new()
    seg = 7 if look == "lowpoly" else 24 if look == "paper" else 40
    if primitive == "SCENE_PRIMITIVE_SPHERE":
        if look == "lowpoly":
            bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1)
        else:
            bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(8, seg * 3 // 4), radius=1)
    elif primitive == "SCENE_PRIMITIVE_CUBE":
        bmesh.ops.create_cube(bm, size=1)
        if look == "clay":
            bmesh.ops.bevel(bm, geom=bm.verts[:] + bm.edges[:], offset=0.12, segments=3, affect="EDGES", profile=0.5)
    else:
        top = 0 if primitive == "SCENE_PRIMITIVE_CONE" else 1
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=1, radius2=top, depth=1)
        bmesh.ops.translate(bm, verts=bm.verts, vec=(0, 0, 0.5))  # the bake's cylinders and cones stand on y = 0
    smooth = look not in ("lowpoly", "voxel")
    for face in bm.faces:
        # Round sides are smooth; caps and cube faces stay flat.
        face.smooth = smooth and (primitive == "SCENE_PRIMITIVE_SPHERE" or abs(face.normal.z) < 0.99 and primitive != "SCENE_PRIMITIVE_CUBE" or look == "clay")
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return mesh


# ---------------------------------------------------------------------------------------------------------------
# Materials per look


class Materials:
    def __init__(self, look, engine):
        self.look = look
        self.engine = engine
        self.cache = {}

    def get(self, color, glow=False, shiny=False):
        key = (color, glow, shiny)
        if key not in self.cache:
            self.cache[key] = self.make(color, glow, shiny)
        return self.cache[key]

    def make(self, color, glow, shiny):
        mat = bpy.data.materials.new(f"diorama {self.look} {color}{' glow' if glow else ''}{' shiny' if shiny else ''}")
        mat.use_nodes = True
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        nodes.clear()
        out = nodes.new("ShaderNodeOutputMaterial")
        rgba = linear(color)
        mat.diffuse_color = rgba
        if glow:
            emit = nodes.new("ShaderNodeEmission")
            emit.inputs["Color"].default_value = rgba
            emit.inputs["Strength"].default_value = 4.0
            links.new(emit.outputs[0], out.inputs["Surface"])
            return mat
        toon = self.look in ("toon", "paper") and self.engine != "CYCLES"
        if toon:
            # Cel shading: light a plain diffuse surface, then cut that light into two or three flat bands.
            diffuse = nodes.new("ShaderNodeBsdfDiffuse")
            to_rgb = nodes.new("ShaderNodeShaderToRGB")
            ramp = nodes.new("ShaderNodeValToRGB")
            ramp.color_ramp.interpolation = "CONSTANT"
            stops = [(0.0, 0.6), (0.3, 1.0)] if self.look == "paper" else [(0.0, 0.55), (0.2, 0.8), (0.45, 1.0)]
            elements = ramp.color_ramp.elements
            while len(elements) < len(stops):
                elements.new(0.99)
            for element, (pos, shade) in zip(elements, stops):
                element.position = pos
                element.color = (shade, shade, shade, 1)
            tint = nodes.new("ShaderNodeMixRGB")
            tint.blend_type = "MULTIPLY"
            tint.inputs[0].default_value = 1
            tint.inputs[2].default_value = rgba
            emit = nodes.new("ShaderNodeEmission")
            links.new(diffuse.outputs[0], to_rgb.inputs[0])
            # Light arrives as sun (about 3.5) plus sky (about 1): scale it so shade, side and full light fall
            # in different bands.
            level = nodes.new("ShaderNodeRGBToBW")
            scaled = nodes.new("ShaderNodeMath")
            scaled.operation = "MULTIPLY"
            scaled.inputs[1].default_value = 0.25
            links.new(to_rgb.outputs["Color"], level.inputs[0])
            links.new(level.outputs[0], scaled.inputs[0])
            links.new(scaled.outputs[0], ramp.inputs["Fac"])
            links.new(ramp.outputs["Color"], tint.inputs[1])
            links.new(tint.outputs[0], emit.inputs["Color"])
            if shiny:
                # A hard highlight, so eyes still catch the light.
                glossy = nodes.new("ShaderNodeBsdfGlossy") if "ShaderNodeBsdfGlossy" in dir(bpy.types) else nodes.new("ShaderNodeBsdfAnisotropic")
                set_input(glossy, "Roughness", 0.15)
                add = nodes.new("ShaderNodeAddShader")
                links.new(emit.outputs[0], add.inputs[0])
                links.new(glossy.outputs[0], add.inputs[1])
                links.new(add.outputs[0], out.inputs["Surface"])
            else:
                links.new(emit.outputs[0], out.inputs["Surface"])
            return mat
        bsdf = nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Base Color"].default_value = rgba
        set_input(bsdf, ["Specular IOR Level", "Specular"], 0.35 if shiny else 0.2)
        links.new(bsdf.outputs[0], out.inputs["Surface"])
        if self.look == "clay":
            set_input(bsdf, "Roughness", 0.25 if shiny else 0.85)
            if not shiny:
                # Clay: a little light under the surface, and thumbprints.
                set_input(bsdf, ["Subsurface Weight", "Subsurface"], 0.12)
                set_input(bsdf, "Subsurface Radius", Vector((0.4, 0.2, 0.1)))
                set_input(bsdf, "Subsurface Scale", 0.05)
                set_input(bsdf, "Subsurface Color", rgba)  # 3.x; 4.x takes the base colour
                noise = nodes.new("ShaderNodeTexNoise")
                noise.inputs["Scale"].default_value = 18.0
                set_input(noise, "Detail", 6.0)
                coords = nodes.new("ShaderNodeTexCoord")
                bump = nodes.new("ShaderNodeBump")
                bump.inputs["Strength"].default_value = 0.18
                bump.inputs["Distance"].default_value = 0.02
                links.new(coords.outputs["Object"], noise.inputs["Vector"])
                links.new(noise.outputs["Fac"], bump.inputs["Height"])
                links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
        else:
            set_input(bsdf, "Roughness", 0.3 if shiny else (0.95 if self.look in ("toon", "paper") else 0.7))
        return mat


# ---------------------------------------------------------------------------------------------------------------
# The scene


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene


def build(bake, opts):
    scene = reset_scene()
    look = bake.get("look", "toon")
    fps = bake.get("fps", 24)
    frame_count = bake.get("frameCount", 1)
    stepped = bake.get("stepFps", 0) > 0
    engine = pick_engine(opts["engine"], look)
    scene.render.engine = engine
    scene.render.fps = int(round(fps))
    scene.render.fps_base = scene.render.fps / fps
    scene.frame_start, scene.frame_end = 0, frame_count - 1
    if opts["frames"]:
        scene.frame_start, scene.frame_end = opts["frames"][0], min(frame_count, opts["frames"][1]) - 1
    scene.render.resolution_x, scene.render.resolution_y = opts["size"]
    scene.render.resolution_percentage = opts["percent"]
    frames = list(range(frame_count))
    interpolation = "CONSTANT" if stepped else "LINEAR"

    materials = Materials(look, engine)
    no_outline = bpy.data.collections.new("No outline")
    scene.collection.children.link(no_outline)
    groups = {}

    for spec in bake.get("objects", []):
        group = spec.get("group", "set")
        if group not in groups:
            groups[group] = bpy.data.collections.new("Set" if group == "set" else group)
            scene.collection.children.link(groups[group])
        mesh = unit_mesh(spec.get("primitive", "SCENE_PRIMITIVE_CUBE"), look)
        obj = bpy.data.objects.new(f"{group}: {spec.get('name', spec['id'])}", mesh)
        # Each object has its own material slot on the object, so meshes stay shared.
        if not mesh.materials:
            mesh.materials.append(None)
        obj.material_slots[0].link = "OBJECT"
        obj.material_slots[0].material = materials.get(spec.get("color", "#cccccc"), spec.get("glow", False), spec.get("shiny", False))
        (no_outline if spec.get("noOutline") or spec.get("glow") else groups[group]).objects.link(obj)
        obj.rotation_mode = "QUATERNION"
        values = spec.get("frames") or []
        if values:
            keys = {"location": [], "rotation_quaternion": [], "scale": []}
            last = None
            for f in frames:
                loc, rot, scl = to_matrix(values, f * 16).decompose()
                if last is not None and last.dot(rot) < 0:
                    rot = -rot  # the short way round, so frames between keys do not spin
                last = rot
                keys["location"].append(tuple(loc))
                keys["rotation_quaternion"].append(tuple(rot))
                keys["scale"].append(tuple(scl))
            obj.animation_data_create()
            obj.animation_data.action = bpy.data.actions.new(obj.name)
            for path, vals in keys.items():
                key_channels(obj, path, frames, vals, interpolation)
        else:
            obj.matrix_world = to_matrix(spec.get("matrix") or [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])

    camera = build_camera(scene, bake, frames, look)
    build_world(scene, bake)
    build_light(scene, bake)
    build_look(scene, bake, engine, opts, no_outline)
    scene.camera = camera
    return scene


def pick_engine(choice, look):
    engines = enum_items(bpy.types.RenderSettings, "engine")
    eevee = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
    if choice == "cycles":
        return "CYCLES"
    if choice == "eevee":
        return eevee
    return "CYCLES" if look == "clay" else eevee


def build_camera(scene, bake, frames, look):
    data = bpy.data.cameras.new("Camera")
    data.sensor_fit = "VERTICAL"
    data.clip_start, data.clip_end = 0.05, 200
    camera = bpy.data.objects.new("Camera", data)
    scene.collection.objects.link(camera)
    aim = bpy.data.objects.new("Camera aim", None)
    scene.collection.objects.link(aim)
    track = camera.constraints.new("TRACK_TO")
    track.target = aim
    track.track_axis, track.up_axis = "TRACK_NEGATIVE_Z", "UP_Y"
    keys = bake.get("camera", [])
    if not keys:
        return camera
    used = frames[: len(keys)]
    for owner in (camera, aim, data):
        owner.animation_data_create()
        owner.animation_data.action = bpy.data.actions.new(owner.name)
    key_channels(camera, "location", used, [tuple(to_point(k["position"])) for k in keys], "LINEAR")
    key_channels(aim, "location", used, [tuple(to_point(k["target"])) for k in keys], "LINEAR")
    lens = [(data.sensor_height / 2 / math.tan(math.radians(k.get("fov", 40)) / 2),) for k in keys]
    key_channels(data, "lens", used, lens, "LINEAR")
    if look == "clay":
        # A shallow focus on the subject makes clay read as a miniature on a table.
        data.dof.use_dof = True
        data.dof.focus_object = aim
        data.dof.aperture_fstop = 2.2
    return camera


def build_world(scene, bake):
    world_spec = bake.get("world", {})
    world = bpy.data.worlds.new("Diorama sky")
    scene.world = world
    world.use_nodes = True
    nodes, links = world.node_tree.nodes, world.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputWorld")
    coords = nodes.new("ShaderNodeTexCoord")
    split = nodes.new("ShaderNodeSeparateXYZ")
    links.new(coords.outputs["Generated"], split.inputs[0])
    # What the camera sees: the sky gradient, horizon to zenith.
    sky = nodes.new("ShaderNodeValToRGB")
    sky.color_ramp.elements[0].color = linear(world_spec.get("skyHorizon", "#ffffff"))
    sky.color_ramp.elements[1].position = 0.6
    sky.color_ramp.elements[1].color = linear(world_spec.get("skyTop", "#88aaff"))
    links.new(split.outputs["Z"], sky.inputs["Fac"])
    # What lights the scene: the ambient colour from above and the ground's from below, as the editor's
    # hemisphere light does. Keyed by build_light when the light changes.
    up = nodes.new("ShaderNodeMapRange")
    up.inputs["From Min"].default_value = -1
    links.new(split.outputs["Z"], up.inputs["Value"])
    ambient = nodes.new("ShaderNodeMixRGB")
    ambient.name = "Ambient"
    ambient.inputs[1].default_value = linear(world_spec.get("groundColor", "#888888"))
    ambient.inputs[2].default_value = (1, 1, 1, 1)
    links.new(up.outputs[0], ambient.inputs[0])
    camera_bg = nodes.new("ShaderNodeBackground")
    links.new(sky.outputs["Color"], camera_bg.inputs["Color"])
    light_bg = nodes.new("ShaderNodeBackground")
    light_bg.name = "Ambient light"
    links.new(ambient.outputs[0], light_bg.inputs["Color"])
    path = nodes.new("ShaderNodeLightPath")
    mix = nodes.new("ShaderNodeMixShader")
    links.new(path.outputs["Is Camera Ray"], mix.inputs[0])
    links.new(light_bg.outputs[0], mix.inputs[1])
    links.new(camera_bg.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], out.inputs["Surface"])


def build_light(scene, bake):
    data = bpy.data.lights.new("Sun", "SUN")
    data.angle = math.radians(3)
    sun = bpy.data.objects.new("Sun", data)
    scene.collection.objects.link(sun)
    sun.rotation_mode = "QUATERNION"
    ambient = scene.world.node_tree.nodes["Ambient"]
    light_bg = scene.world.node_tree.nodes["Ambient light"]
    prefs = bpy.context.preferences.edit
    before = prefs.keyframe_new_interpolation_type
    prefs.keyframe_new_interpolation_type = "CONSTANT"  # light changes at a cut, never fades
    try:
        for key in bake.get("lights", []) or [{"sunColor": "#ffffff", "ambientColor": "#bbbbbb", "intensity": 2, "sunDirection": [0.5, 0.8, 0.4]}]:
            frame = key.get("frame", 0)
            toward = to_point(key.get("sunDirection", [0, 1, 0])).normalized()
            sun.rotation_quaternion = toward.to_track_quat("Z", "Y")  # a sun shines down its -Z
            data.color = linear(key.get("sunColor", "#ffffff"))[:3]
            data.energy = key.get("intensity", 2) * 1.8
            ambient.inputs[2].default_value = linear(key.get("ambientColor", "#bbbbbb"))
            light_bg.inputs["Strength"].default_value = 0.9
            sun.keyframe_insert("rotation_quaternion", frame=frame)
            data.keyframe_insert("color", frame=frame)
            data.keyframe_insert("energy", frame=frame)
            ambient.inputs[2].keyframe_insert("default_value", frame=frame)
    finally:
        prefs.keyframe_new_interpolation_type = before


def build_look(scene, bake, engine, opts, no_outline):
    look = bake.get("look", "toon")
    flat_colour = look in ("toon", "paper", "lowpoly", "voxel")
    for transform in (["Standard"] if flat_colour else ["AgX", "Filmic", "Standard"]):
        try:  # the list of transforms comes from the colour config, so it is tried, not read
            scene.view_settings.view_transform = transform
            break
        except TypeError:
            continue
    if engine == "CYCLES":
        cycles = scene.cycles
        cycles.samples = opts["samples"] or 96
        # Some Linux builds of Blender ship without OpenImageDenoise: render more samples there instead.
        denoise = bool(getattr(bpy.app.build_options, "openimagedenoise", False))
        cycles.use_denoising = denoise
        if not denoise and not opts["samples"]:
            cycles.samples = 256
        cycles.device = "CPU"
        if opts["gpu"]:
            try:
                prefs = bpy.context.preferences.addons["cycles"].preferences
                for kind in ("OPTIX", "CUDA", "HIP", "METAL", "ONEAPI"):
                    try:
                        prefs.compute_device_type = kind
                        prefs.get_devices()
                        if any(d.type == kind for d in prefs.devices):
                            for d in prefs.devices:
                                d.use = True
                            cycles.device = "GPU"
                            break
                    except TypeError:
                        continue
            except KeyError:
                pass
        print(f"DIORAMA engine Cycles on the {cycles.device}", flush=True)
    else:
        eevee = scene.eevee
        eevee.taa_render_samples = opts["samples"] or 48
        for name, value in (("use_gtao", True), ("use_soft_shadows", True), ("shadow_cube_size", "1024"), ("shadow_cascade_size", "2048")):
            if hasattr(eevee, name):
                setattr(eevee, name, value)
        print("DIORAMA engine EEVEE", flush=True)

    if bake.get("outline"):
        # Ink lines with Freestyle: silhouettes and borders, the same width on every part, in either engine.
        scene.render.use_freestyle = True
        scene.render.line_thickness_mode = "RELATIVE"
        settings = bpy.context.view_layer.freestyle_settings
        settings.crease_angle = math.radians(120)
        lineset = settings.linesets[0] if settings.linesets else settings.linesets.new("Ink")
        lineset.select_by_visibility = True
        lineset.select_by_edge_types = True
        lineset.select_silhouette = True
        lineset.select_border = True
        lineset.select_crease = False
        lineset.select_by_collection = True
        lineset.collection = no_outline
        lineset.collection_negation = "EXCLUSIVE"
        if lineset.linestyle is None:  # an empty file has no line style to start from
            lineset.linestyle = bpy.data.linestyles.new("Ink")
        style = lineset.linestyle
        style.color = (0.06, 0.06, 0.09)
        style.thickness = 2.4 if look == "paper" else 1.6

    fog = bake.get("world", {}).get("fog", 0)
    if fog > 0:
        add_fog(scene, bake, fog)


def add_fog(scene, bake, density):
    """The editor's fog (three.js FogExp2: 1 - e^-(density·distance)^2) from the mist pass, in the compositor."""
    try:
        layer = bpy.context.view_layer
        layer.use_pass_mist = True
        scene.world.mist_settings.start = 0
        scene.world.mist_settings.depth = 100
        scene.world.mist_settings.falloff = "LINEAR"
        scene.use_nodes = True
        tree = scene.node_tree
    except AttributeError:
        print("DIORAMA note: this Blender's compositor is not the one this script knows; rendering without fog", flush=True)
        return
    nodes, links = tree.nodes, tree.links
    nodes.clear()
    layers = nodes.new("CompositorNodeRLayers")
    composite = nodes.new("CompositorNodeComposite")

    def math_node(op, a=None, b=None):
        n = nodes.new("CompositorNodeMath")
        n.operation = op
        if a is not None:
            n.inputs[0].default_value = a
        if b is not None:
            n.inputs[1].default_value = b
        return n

    scaled = math_node("MULTIPLY", b=100 * density)  # metres times density
    links.new(layers.outputs["Mist"], scaled.inputs[0])
    squared = math_node("POWER", b=2)
    links.new(scaled.outputs[0], squared.inputs[0])
    negative = math_node("MULTIPLY", b=-1)
    links.new(squared.outputs[0], negative.inputs[0])
    exp = math_node("EXPONENT")
    links.new(negative.outputs[0], exp.inputs[0])
    amount = math_node("SUBTRACT", a=1)
    links.new(exp.outputs[0], amount.inputs[1])
    # The sky is at infinite distance: leave it as it is.
    near = math_node("LESS_THAN", b=0.999)
    links.new(layers.outputs["Mist"], near.inputs[0])
    fac = math_node("MULTIPLY")
    links.new(amount.outputs[0], fac.inputs[0])
    links.new(near.outputs[0], fac.inputs[1])
    mix = nodes.new("CompositorNodeMixRGB")
    mix.inputs[2].default_value = linear(bake["world"].get("skyHorizon", "#ffffff"))
    links.new(fac.outputs[0], mix.inputs[0])
    links.new(layers.outputs["Image"], mix.inputs[1])
    links.new(mix.outputs[0], composite.inputs["Image"])


# ---------------------------------------------------------------------------------------------------------------
# Rendering


def render(scene, bake, opts):
    base = os.path.splitext(opts["bake"])[0]
    if base.endswith(".bake"):
        base = base[: -len(".bake")]
    started = time.time()
    if opts["still"] is not None:
        out = opts["out"] or f"{base}-frame{opts['still']}.png"
        scene.frame_set(opts["still"])
        scene.render.image_settings.file_format = "PNG"
        scene.render.filepath = os.path.abspath(out)
        bpy.ops.render.render(write_still=True)
        print(f"DIORAMA progress 1 1\nDIORAMA wrote {scene.render.filepath} in {time.time() - started:.1f}s", flush=True)
        return
    out = opts["out"] or f"{base}.mp4"
    if out.endswith(".mp4") and "FFMPEG" in enum_items(scene.render.image_settings, "file_format"):
        scene.render.image_settings.file_format = "FFMPEG"
        scene.render.ffmpeg.format = "MPEG4"
        scene.render.ffmpeg.codec = "H264"
        scene.render.ffmpeg.constant_rate_factor = "HIGH"
        scene.render.filepath = os.path.abspath(out)
    else:
        folder = out[:-4] if out.endswith(".mp4") else out
        os.makedirs(folder, exist_ok=True)
        scene.render.image_settings.file_format = "PNG"
        scene.render.filepath = os.path.join(os.path.abspath(folder), "frame-")
    total = scene.frame_end - scene.frame_start + 1
    done = [0]

    def after_frame(_scene, *_):
        done[0] += 1
        print(f"DIORAMA progress {done[0]} {total}", flush=True)

    bpy.app.handlers.render_post.append(after_frame)
    bpy.ops.render.render(animation=True)
    print(f"DIORAMA wrote {scene.render.filepath} in {time.time() - started:.1f}s", flush=True)


def main():
    opts = parse_args(sys.argv)
    with open(opts["bake"], encoding="utf-8") as f:
        bake = json.load(f)
    if bake.get("version", 1) > 1:
        sys.exit(f"diorama_render: this bake is version {bake['version']}; this script reads version 1")
    scene = build(bake, opts)
    print(f"DIORAMA built \"{bake.get('title', '')}\": {len(bake.get('objects', []))} objects, {bake.get('frameCount', 1)} frames", flush=True)
    if opts["save_blend"]:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(opts["save_blend"]))
    if opts["render"]:
        render(scene, bake, opts)


if __name__ == "__main__":
    main()
