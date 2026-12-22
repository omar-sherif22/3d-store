# Step 1 of the models: opens the three .blend masters (read only, never saved), makes the men and the women from them
# with calmer faces, and writes every body as plain numbers: base, heavy and thin shape, skin weights and joints.
#   blender.exe -b --python scripts/blender/dump_bodies.py
import bpy, os, numpy as np
from bl_ext.user_default.mpfb.services.targetservice import TargetService
from bl_ext.user_default.mpfb.entities.objectproperties import HumanObjectProperties

DL = os.path.join(os.path.expanduser("~"), "Downloads")
OUT = os.path.join(DL, "glb-models", "v3", "bodies")
os.makedirs(OUT, exist_ok=True)

# extra targets for "heavy": the weight macro alone barely grows a belly
def belly(sex):
    return {"stomach-pregnant-incr": 0.45 if sex == "male" else 0.35, "measure-waist-circ-incr": 1.0, "measure-hips-circ-incr": 0.5,
            "neck-double-incr": 0.5, "measure-thigh-circ-incr": 0.4, "measure-upperarm-circ-incr": 0.4}

both = lambda name, amount: {"l-" + name: amount, "r-" + name: amount}
FACE = {
    "male": {"eyebrows-trans-up": 0.55, "eyebrows-angle-up": 0.0, "eyebrows-trans-backward": 0.35, "forehead-nubian-decr": 0.2, "mouth-angles-up": 0.25,
             "head-oval": 0.35, "nose-hump-decr": 0.3, "nose-scale-horiz-decr": 0.3, "chin-prominent-incr": 0.15, "mouth-scale-horiz-incr": 0.15,
             **both("eye-height2-incr", 0.25), **both("eye-bag-decr", 0.4), **both("cheek-bones-incr", 0.2)},
    "female": {"eyebrows-trans-up": 0.7, "eyebrows-trans-backward": 0.6, "head-oval": 0.55, "chin-width-decr": 0.45, "chin-prominent-decr": 0.25, "chin-height-decr": 0.25,
               "chin-jaw-drop-decr": 0.3, "chin-bones-decr": 0.5, "nose-scale-horiz-decr": 0.5, "nose-width2-decr": 0.35, "nose-hump-decr": 0.5, "nose-point-width-decr": 0.4,
               "nose-scale-vert-decr": 0.25, "nose-point-up": 0.25, "mouth-angles-up": 0.35, "mouth-upperlip-volume-incr": 0.45, "mouth-lowerlip-volume-incr": 0.4, "mouth-scale-horiz-decr": 0.1,
               "forehead-nubian-incr": 0.2, "neck-scale-horiz-decr": 0.35,
               **both("eye-scale-incr", 0.4), **both("eye-height2-incr", 0.4), **both("eye-corner2-up", 0.25), **both("eye-bag-decr", 0.5), **both("cheek-volume-incr", 0.25), **both("cheek-bones-incr", 0.25)},
}

def load(body, targets, prefix):
    keys = []
    for name, amount in targets.items():
        full = TargetService.target_full_path(name)
        assert full, "missing target " + name
        keys.append(TargetService.load_target(body, full, weight=amount, name=prefix + name))
    return keys

def dump(blend, sex, name):
    bpy.ops.wm.open_mainfile(filepath=os.path.join(DL, blend), load_ui=False, use_scripts=False)
    body = next(o for o in bpy.data.objects if o.get("MPFB_GEN_object_type") == "Basemesh")
    macro = lambda key, value: HumanObjectProperties.set_value(key, value, entity_reference=body)
    if sex == "female":
        for key, value in (("gender", 0.0), ("cupsize", 0.55), ("firmness", 0.6)): macro(key, value)
    start = HumanObjectProperties.get_value("weight", entity_reference=body)
    load(body, FACE[sex], "face_")
    data = {}
    for key, weight in (("base", start), ("heavy", 1.0), ("thin", 0.0)):
        macro("weight", weight)
        TargetService.reapply_macro_details(body, remove_zero_weight_targets=False)
        extra = load(body, belly(sex), "tmp_") if key == "heavy" else []
        mix = body.shape_key_add(name="tmp_mix", from_mix=True)
        co = np.empty(len(mix.data) * 3, np.float32); mix.data.foreach_get("co", co)
        data[key] = co.reshape(-1, 3)
        body.shape_key_remove(mix)
        for k in extra: body.shape_key_remove(k)
    me = body.data
    data["faces"] = np.array([list(p.vertices) for p in me.polygons], np.int32)
    data["uv"] = np.array([[me.uv_layers[0].data[i].uv[:] for i in p.loop_indices] for p in me.polygons], np.float32)
    names = {g.index: g.name for g in body.vertex_groups}
    bones = sorted(n for n in names.values() if n.startswith("DEF-"))
    col = {n: i for i, n in enumerate(bones)}
    weights, joints, skin = np.zeros((len(me.vertices), len(bones)), np.float32), {}, np.zeros(len(me.vertices), bool)
    for v in me.vertices:
        for g in v.groups:
            n = names[g.group]
            if n in col: weights[v.index, col[n]] = g.weight
            elif n.startswith("joint-"): joints.setdefault(n, []).append(v.index)
            elif n == "body" and g.weight > 0: skin[v.index] = True
    data.update(weights=weights, bones=np.array(bones), skin=skin, joint_names=np.array(sorted(joints)), joint_verts=np.array([sorted(joints[n])[:8] for n in sorted(joints)], np.int32))
    np.savez_compressed(os.path.join(OUT, name + ".npz"), **data)
    print("BODY", name, me.name, len(me.vertices), "height", round(float(data["base"][skin][:, 2].max() - data["base"][skin][:, 2].min()), 3))

for sex in ("male", "female"):
    for blend, kind in (("male master.blend", "normal"), ("male slim master.blend", "slim"), ("male muscle master.blend", "muscle")):
        dump(blend, sex, f"{sex}-{kind}")
print("DONE")
