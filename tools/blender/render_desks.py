"""학교 책상 좌석 이미지를 Blender(Cycles, CPU)로 렌더한다.

실행(백그라운드, GUI 없음):
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b -P tools/blender/render_desks.py -- [옵션]

옵션:
  --out DIR        출력 폴더(기본 src/assets/desks)
  --only a,b       일부만 렌더 (예: wood,m-dark)
  --samples N      샘플 수(기본 96)
  --scale N        표시 크기(105x85) 대비 배율(기본 3 → 315x255)
  --png            WebP 외에 PNG도 같이 저장(용량 비교용)

결과: desk-wood / desk-m / desk-f (+ -dark) .webp  (투명 배경, 검은 외곽선 구워 넣음)
같은 스크립트를 다시 돌리면 같은 결과가 나온다(고정 시드·고정 배치).
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

# ---------------------------------------------------------------- 인자
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def opt(name, default=None):
    if name in argv:
        i = argv.index(name)
        return argv[i + 1] if i + 1 < len(argv) else default
    return default


HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = opt('--out', os.path.join(ROOT, 'src', 'assets', 'desks'))
SAMPLES = int(opt('--samples', 96))
SCALE = int(opt('--scale', 3))
PNG = '--png' in argv
ONLY = opt('--only')
ONLY = set(ONLY.split(',')) if ONLY else None

DISP_W, DISP_H = 105, 85          # 화면에 표시되는 좌석 크기(px) = 비율 105:85
RES_X, RES_Y = DISP_W * SCALE, DISP_H * SCALE

# ---------------------------------------------------------------- 치수(미터 느낌, 약간 과장)
W, D, TOP_T = 0.90, 0.78, 0.058   # 상판 폭·깊이·두께
LEG_H = 0.300                     # 다리 높이(바닥~상판 아랫면)
LEG = 0.030                       # 각 파이프 단면
ELEV = 36.0                       # 카메라 고도(°)
PX_PER_UNIT = 107.0               # 표시 크기 기준 1m 당 px → 책상 폭 ≈ 96px
OUTLINE_PX = 2.5                  # 표시 크기 기준 외곽선 두께
HULL_T = OUTLINE_PX / PX_PER_UNIT
TOP_MARGIN_PX = 3.4               # 외곽선 포함, 이미지 맨 위 여백(표시 px)


def hexlin(h):
    """#RRGGBB → 선형 RGBA"""
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [(x / 12.92) if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return (*lin, 1.0)


# ---------------------------------------------------------------- 장면 초기화
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    cy = sc.cycles
    cy.device = 'CPU'
    cy.samples = SAMPLES
    cy.seed = 7
    cy.use_animated_seed = False
    cy.use_denoising = True
    cy.denoiser = 'OPENIMAGEDENOISE'
    cy.max_bounces = 6
    cy.diffuse_bounces = 3
    cy.glossy_bounces = 3
    cy.transparent_max_bounces = 16
    sc.render.resolution_x = RES_X
    sc.render.resolution_y = RES_Y
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.image_settings.color_depth = '8'
    sc.render.image_settings.compression = 100
    sc.render.filter_size = 1.0
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.display_settings.display_device = 'sRGB'
    return sc


# ---------------------------------------------------------------- 메시 도우미
def box_mesh(name, size, loc, bevel=0.0, bevel_seg=3, smooth_angle=35.0):
    """size=(x,y,z) 전체 길이, loc=중심. bmesh로 만든 둥근 모서리 상자."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= size[0]
        v.co.y *= size[1]
        v.co.z *= size[2]
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=bevel_seg,
                        affect='EDGES', profile=0.5)
    ang = math.radians(smooth_angle)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > ang:
            e.smooth = False
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = loc
    return ob


def set_mat(ob, mat):
    ob.data.materials.clear()
    ob.data.materials.append(mat)


# ---------------------------------------------------------------- 재질
def n(nodes, kind, **kw):
    nd = nodes.new(kind)
    for k, v in kw.items():
        setattr(nd, k, v)
    return nd


def wood_material(name, light, dark):
    """절차적 나뭇결: 길게 늘인 노이즈로 왜곡한 Wave 밴드 + 잔줄 노이즈 + 범프."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nodes, links = nt.nodes, nt.links
    nodes.clear()
    out = n(nodes, 'ShaderNodeOutputMaterial')
    bsdf = n(nodes, 'ShaderNodeBsdfPrincipled')
    links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    tc = n(nodes, 'ShaderNodeTexCoord')
    # 결 방향 = X(폭). X 쪽은 주파수를 낮춰 길게 늘인다.
    mp = n(nodes, 'ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (0.10, 1.0, 1.0)
    links.new(tc.outputs['Object'], mp.inputs['Vector'])

    wave = n(nodes, 'ShaderNodeTexWave', wave_type='BANDS', bands_direction='Y',
             wave_profile='SAW')
    wave.inputs['Scale'].default_value = 10.5
    wave.inputs['Distortion'].default_value = 3.8
    wave.inputs['Detail'].default_value = 3.0
    wave.inputs['Detail Scale'].default_value = 1.4
    wave.inputs['Detail Roughness'].default_value = 0.6
    links.new(mp.outputs['Vector'], wave.inputs['Vector'])

    # 잔줄(섬유) — 아주 길게 늘인 고주파 노이즈
    mp2 = n(nodes, 'ShaderNodeMapping')
    mp2.inputs['Scale'].default_value = (0.05, 1.0, 1.0)
    links.new(tc.outputs['Object'], mp2.inputs['Vector'])
    fine = n(nodes, 'ShaderNodeTexNoise')
    fine.inputs['Scale'].default_value = 90.0
    fine.inputs['Detail'].default_value = 4.0
    fine.inputs['Roughness'].default_value = 0.55
    links.new(mp2.outputs['Vector'], fine.inputs['Vector'])

    # 넓은 얼룩(판재 색 차이)
    mp3 = n(nodes, 'ShaderNodeMapping')
    mp3.inputs['Scale'].default_value = (0.5, 2.5, 1.0)
    links.new(tc.outputs['Object'], mp3.inputs['Vector'])
    blot = n(nodes, 'ShaderNodeTexNoise')
    blot.inputs['Scale'].default_value = 2.2
    blot.inputs['Detail'].default_value = 2.0
    links.new(mp3.outputs['Vector'], blot.inputs['Vector'])

    # 밴드값 + 잔줄 + 얼룩 → 하나의 명암값
    mix1 = n(nodes, 'ShaderNodeMath', operation='MULTIPLY_ADD')
    links.new(wave.outputs['Fac'], mix1.inputs[0])
    mix1.inputs[1].default_value = 0.40
    links.new(fine.outputs['Fac'], mix1.inputs[2])
    mix2 = n(nodes, 'ShaderNodeMath', operation='MULTIPLY_ADD')
    links.new(blot.outputs['Fac'], mix2.inputs[0])
    mix2.inputs[1].default_value = 0.30
    links.new(mix1.outputs['Value'], mix2.inputs[2])

    norm = n(nodes, 'ShaderNodeMapRange')
    norm.inputs['From Min'].default_value = 0.12
    norm.inputs['From Max'].default_value = 0.95
    norm.inputs['To Min'].default_value = 0.0
    norm.inputs['To Max'].default_value = 1.0
    norm.clamp = True
    links.new(mix2.outputs['Value'], norm.inputs['Value'])

    ramp = n(nodes, 'ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = light
    ramp.color_ramp.elements[1].position = 1.0
    ramp.color_ramp.elements[1].color = dark
    links.new(norm.outputs['Result'], ramp.inputs['Fac'])
    links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])

    bump = n(nodes, 'ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.22
    bump.inputs['Distance'].default_value = 0.002
    links.new(fine.outputs['Fac'], bump.inputs['Height'])
    links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])

    bsdf.inputs['Roughness'].default_value = 0.45
    for key, val in (('Specular IOR Level', 0.40), ('Coat Weight', 0.04), ('Coat Roughness', 0.25)):
        if key in bsdf.inputs:
            bsdf.inputs[key].default_value = val
    return m


def metal_material(name, color, rough=0.42, metallic=0.85):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = color
    b.inputs['Metallic'].default_value = metallic
    b.inputs['Roughness'].default_value = rough
    return m


def rubber_material(name, color):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = color
    b.inputs['Roughness'].default_value = 0.7
    return m


def outline_material():
    """반전 헐 재질: 법선을 뒤집은 헐은 카메라 반대편 면이 '앞면'이 된다.
    앞면(Backfacing=0)은 검정, 카메라 쪽 면(Backfacing=1)은 투명 = 백페이스 컬링."""
    m = bpy.data.materials.new('outline')
    m.use_nodes = True
    nt = m.node_tree
    nodes, links = nt.nodes, nt.links
    nodes.clear()
    out = n(nodes, 'ShaderNodeOutputMaterial')
    emi = n(nodes, 'ShaderNodeEmission')
    emi.inputs['Color'].default_value = (0.0, 0.0, 0.0, 1.0)
    tr = n(nodes, 'ShaderNodeBsdfTransparent')
    geo = n(nodes, 'ShaderNodeNewGeometry')
    mix = n(nodes, 'ShaderNodeMixShader')
    links.new(geo.outputs['Backfacing'], mix.inputs['Fac'])
    links.new(emi.outputs['Emission'], mix.inputs[1])
    links.new(tr.outputs['BSDF'], mix.inputs[2])
    links.new(mix.outputs['Shader'], out.inputs['Surface'])
    return m


# ---------------------------------------------------------------- 책상 모델
def build_desk(top_mat, metal, dark_metal, rubber):
    parts = []   # 외곽선 헐을 만들 부품
    zt = LEG_H + TOP_T / 2           # 상판 중심 z

    # 상판(둥근 모서리 베벨, 두께 감)
    top = box_mesh('top', (W, D, TOP_T), (0, 0, zt), bevel=0.011, bevel_seg=4)
    set_mat(top, top_mat)
    parts.append(top)

    # 상판 아래 앞쪽 얇은 몰딩
    lip = box_mesh('lip', (W - 0.04, 0.012, 0.012), (0, -D / 2 + 0.03, LEG_H - 0.006), bevel=0.003, bevel_seg=2)
    set_mat(lip, dark_metal)
    parts.append(lip)

    # 철제 서랍칸(얇은 선반 트레이): 앞이 상판 앞쪽에 가깝게 내려와 앞에서 보인다
    ph = 0.090                                   # 앞판 높이
    tz0 = LEG_H - 0.010 - ph                     # 트레이 바닥 z
    fy = -D / 2 + 0.035                          # 앞판 y
    tw = W - 0.12
    td = D - 0.035 - 0.05
    cy = fy + td / 2
    pieces = [
        ('shelf', (tw, td, 0.008), (0, cy, tz0 + 0.004)),
        ('shelf_front', (tw, 0.008, ph), (0, fy, tz0 + ph / 2)),
        ('shelf_back', (tw, 0.008, ph), (0, fy + td, tz0 + ph / 2)),
        ('shelf_l', (0.008, td, ph), (-tw / 2, cy, tz0 + ph / 2)),
        ('shelf_r', (0.008, td, ph), (tw / 2, cy, tz0 + ph / 2)),
    ]
    for nm, sz, loc in pieces:
        o = box_mesh(nm, sz, loc, bevel=0.0025, bevel_seg=2)
        set_mat(o, metal)
        parts.append(o)

    # 다리(각진 금속 파이프) 4개 + 고무캡
    lx, ly = W / 2 - 0.07, D / 2 - 0.07
    cap_h = 0.016
    for sx in (-1, 1):
        for sy in (-1, 1):
            leg = box_mesh('leg', (LEG, LEG, LEG_H - cap_h + 0.004),
                           (sx * lx, sy * ly, cap_h + (LEG_H - cap_h) / 2 + 0.002),
                           bevel=0.0035, bevel_seg=2)
            set_mat(leg, metal)
            parts.append(leg)
            cap = box_mesh('cap', (LEG + 0.008, LEG + 0.008, cap_h), (sx * lx, sy * ly, cap_h / 2),
                           bevel=0.004, bevel_seg=2)
            set_mat(cap, rubber)
            parts.append(cap)
    # 다리끼리 잇는 낮은 가로대 4개
    for sy in (-1, 1):
        b = box_mesh('bar', (2 * lx, 0.018, 0.018), (0, sy * ly, 0.085), bevel=0.003, bevel_seg=2)
        set_mat(b, metal)
        parts.append(b)
    for sx in (-1, 1):
        b = box_mesh('bar_s', (0.018, 2 * ly, 0.018), (sx * lx, 0, 0.085), bevel=0.003, bevel_seg=2)
        set_mat(b, metal)
        parts.append(b)
    return parts


def build_outline(parts):
    """부품 복제 → 합치기 → Solidify(바깥쪽, 법선 뒤집기) = 반전 헐."""
    bpy.ops.object.select_all(action='DESELECT')
    clones = []
    for p in parts:
        c = p.copy()
        c.data = p.data.copy()
        bpy.context.scene.collection.objects.link(c)
        clones.append(c)
    for c in clones:
        c.select_set(True)
    bpy.context.view_layer.objects.active = clones[0]
    bpy.ops.object.join()
    hull = bpy.context.view_layer.objects.active
    hull.name = 'outline_hull'
    hull.data.materials.clear()
    hull.data.materials.append(outline_material())
    sol = hull.modifiers.new('hull', 'SOLIDIFY')
    # offset=0: 안쪽 껍질은 책상 속에 숨고 바깥 껍질만 HULL_T 만큼 튀어나온다
    sol.thickness = HULL_T * 2
    sol.offset = 0.0
    sol.use_flip_normals = True
    sol.use_even_offset = True
    sol.use_rim = True
    # 그림자·반사에는 참여하지 않는다(검정 외곽선이 바닥 그림자를 더럽히지 않게)
    hull.visible_shadow = False
    hull.visible_glossy = False
    hull.visible_diffuse = False
    hull.visible_transmission = False
    hull.visible_volume_scatter = False
    return hull


# ---------------------------------------------------------------- 카메라·조명
def setup_camera(sc, parts):
    cam_data = bpy.data.cameras.new('cam')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = DISP_W / PX_PER_UNIT   # 가로 105px = 이 길이(m)
    cam_data.sensor_fit = 'HORIZONTAL'
    cam_data.clip_start = 0.01
    cam_data.clip_end = 20
    cam = bpy.data.objects.new('cam', cam_data)
    sc.collection.objects.link(cam)
    sc.camera = cam
    el = math.radians(ELEV)
    look = Vector((0, math.cos(el), -math.sin(el)))
    target = Vector((0, 0, LEG_H * 0.55))
    cam.location = target - look * 6.0
    cam.rotation_euler = (math.radians(90 - ELEV), 0, 0)
    bpy.context.view_layer.update()

    # 책상(헐 제외) 윤곽의 위쪽이 이미지 위에서 TOP_MARGIN_PX 가 되도록 세로 이동
    from bpy_extras.object_utils import world_to_camera_view
    ys = []
    for p in parts:
        for v in p.data.vertices:
            ys.append(world_to_camera_view(sc, cam, p.matrix_world @ v.co).y)
    top_y = max(ys)                          # 1=이미지 위, 0=아래
    want_top = 1.0 - (TOP_MARGIN_PX - OUTLINE_PX) / DISP_H
    # shift_y 는 가로 기준 단위. 카메라를 위로 옮기면(shift +) 피사체가 아래로 간다.
    cam_data.shift_y = (want_top - top_y) * (DISP_H / DISP_W) 
    return cam


def make_area(name, loc, target, size, energy, color=(1, 1, 1)):
    ld = bpy.data.lights.new(name, 'AREA')
    ld.shape = 'SQUARE'
    ld.size = size
    ld.energy = energy
    ld.color = color
    ob = bpy.data.objects.new(name, ld)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = loc
    d = Vector(target) - Vector(loc)
    ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    return ob


def setup_lights(sc, dark):
    k = 0.40 if dark else 1.0
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    if dark:
        bg.inputs['Color'].default_value = (0.55, 0.62, 0.80, 1.0)
        bg.inputs['Strength'].default_value = 0.10
    else:
        bg.inputs['Color'].default_value = (0.92, 0.94, 1.0, 1.0)
        bg.inputs['Strength'].default_value = 0.30
    sc.world = world
    # 키: 위·앞·왼쪽의 큰 소프트박스 / 필: 오른쪽·앞, 약하게 / 위쪽 은은한 보조
    make_area('key', (-1.3, -2.2, 2.0), (0, 0, 0.2), 2.4, 110 * k, color=(1.0, 0.97, 0.92))
    make_area('fill', (1.8, -2.0, 0.8), (0, 0, 0.2), 2.0, 52 * k, color=(0.92, 0.95, 1.0))
    make_area('top', (0, 0.2, 3.0), (0, 0, 0.2), 2.2, 22 * k)


def setup_floor():
    bpy.ops.mesh.primitive_plane_add(size=6.0, location=(0, 0, 0))
    fl = bpy.context.active_object
    fl.name = 'floor'
    fl.is_shadow_catcher = True
    return fl


# ---------------------------------------------------------------- 렌더
VARIANTS = {
    # 이름: (밝은색, 어두운색) — 오크 / 블루 스테인(#8FB2DA 계열) / 로즈 스테인(#E9A3B3 계열)
    'wood': (hexlin('#E8B672'), hexlin('#B87A38')),
    'm':    (hexlin('#A9C5E6'), hexlin('#6F96C4')),
    'f':    (hexlin('#F4BFCB'), hexlin('#D58C9F')),
}


def render_variant(key, dark):
    sc = reset_scene()
    light, darkc = VARIANTS[key]
    if dark:
        # 어두운 바탕에서 어울리게 나무 색을 한 단계 눌러 준다
        light = tuple(c * 0.78 for c in light[:3]) + (1.0,)
        darkc = tuple(c * 0.72 for c in darkc[:3]) + (1.0,)
    top_mat = wood_material(f'wood_{key}', light, darkc)
    metal = metal_material('steel', hexlin('#838A95'), rough=0.46, metallic=0.7)
    dark_metal = metal_material('steel_dark', hexlin('#5E6470'), rough=0.5)
    rubber = rubber_material('rubber', hexlin('#2B2D33'))

    parts = build_desk(top_mat, metal, dark_metal, rubber)
    setup_camera(sc, parts)
    build_outline([p for p in parts if p.name.split('.')[0] in ('top', 'leg', 'cap')])
    setup_lights(sc, dark)
    setup_floor()

    name = f'desk-{key}' + ('-dark' if dark else '')
    os.makedirs(OUT, exist_ok=True)
    bpy.ops.render.render()
    # WebP(기본, 용량 작음) + 비교용 PNG(--png)
    img = bpy.data.images['Render Result']
    outs = [('WEBP', '.webp')] + ([('PNG', '.png')] if PNG else [])
    for fmt, ext in outs:
        sc.render.image_settings.file_format = fmt
        sc.render.image_settings.quality = 90
        path = os.path.join(OUT, name + ext)
        img.save_render(path, scene=sc)
        print('RENDERED', path)


def main():
    for dark in (False, True):
        for key in VARIANTS:
            tag = key + ('-dark' if dark else '')
            if ONLY and tag not in ONLY:
                continue
            render_variant(key, dark)


main()
