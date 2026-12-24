import json
import sys

# Sinh snapget_compare_finetune.ipynb — so sanh YOLO11s COCO (chua fine-tune) vs y2-s (da fine-tune) cho slide.
#   python build/build_compare_nb.py snapget_compare_finetune.ipynb
cells = []


def md(s):
    cells.append({"cell_type": "markdown", "metadata": {}, "source": s.strip("\n").splitlines(keepends=True)})


def code(s):
    cells.append({"cell_type": "code", "metadata": {}, "execution_count": None, "outputs": [],
                  "source": s.strip("\n").splitlines(keepends=True)})


md("""
# YOLO11s trước và sau fine-tune

- **Trước:** YOLO11s pretrained COCO (cắt head còn 9 lớp, không train).
- **Sau:** `y2-s` — YOLO11s fine-tune 9 lớp.
- **Tập đánh giá:** ảnh test tự chụp trong `vn.zip`.
""")
code("""
# 0. Drive + code + thư viện
from google.colab import drive
drive.mount('/content/drive')
WORK = '/content/drive/MyDrive/snapget-ml'           # thư mục Drive dùng lúc train
CMP = '/content/cmp'                                 # thư mục làm việc (đĩa Colab)
OUT = f'{WORK}/artifacts/compare_finetune'           # kết quả cho slide (Drive)
import os, sys
for d in (CMP, OUT):
    os.makedirs(d, exist_ok=True)
%cd /content
!rm -rf datn && git clone -q --depth 1 https://github.com/HuyenVt001/datn.git datn
%cd /content/datn/ml
!pip install -q "ultralytics>=8.3,<9" scikit-learn pyyaml
sys.path.insert(0, '/content/datn/ml')
""")
code("""
# 1. Cấu hình
FT_WEIGHTS = None          # None = tự tìm best.pt của y2-s trên Drive; hoặc ghi đường dẫn .pt
BASE_WEIGHTS = 'yolo11s.pt'  # YOLO11s COCO gốc (Ultralytics tự tải)
CV_FOLDS = 5
MIN_PRECISION = 0.80       # quy tắc chọn ngưỡng giống lúc deploy
N_EXAMPLES = 6             # số ảnh minh hoạ trước/sau
SHOW_CONF = 0.25           # ngưỡng hiển thị box trên ảnh minh hoạ

if FT_WEIGHTS is None:
    for p in (f'{WORK}/artifacts/y2-s/best.pt', f'{WORK}/artifacts/yolo/y2-s/weights/best.pt'):
        if os.path.exists(p):
            FT_WEIGHTS = p
            break
assert FT_WEIGHTS and os.path.exists(FT_WEIGHTS), 'Không thấy best.pt của y2-s — sửa FT_WEIGHTS'
print('Model fine-tune:', FT_WEIGHTS)
""")
md("""
## 2. Tập đánh giá (vn.zip)
""")
code("""
import glob, shutil, zipfile
from pathlib import Path
from snapget12 import CLASSES, QUEST_GROUPS
from snapget12.yolo import (find_names, load_class_map, map_class, list_images, label_path_for,
                            read_yolo_labels, write_yolo_labels)

DATA = Path(CMP) / 'data'
shutil.rmtree(DATA, ignore_errors=True)
(DATA / 'images').mkdir(parents=True)

def find_vn(base):
    # file nén có thể bọc thêm 1–2 tầng thư mục
    c = [p.rstrip('/') for p in glob.glob(f'{base}/**/', recursive=True) if os.path.isdir(os.path.join(p, 'test', 'images'))]
    return sorted(c, key=len)[0] if c else None

def extract(zip_path, dst):
    # zipfile thay cho unzip: chịu được zip nén trên Windows (đường dẫn dùng dấu gạch ngược), zip64
    dst = Path(dst)
    shutil.rmtree(dst, ignore_errors=True)
    with zipfile.ZipFile(zip_path) as zf:
        bad = zf.testzip()
        if bad:
            print('!! mục hỏng trong zip (bỏ qua):', bad)
        for info in zf.infolist():
            name = info.filename.replace(chr(92), '/')
            if name.endswith('/') or '..' in Path(name).parts:
                continue
            out = dst / name
            out.parent.mkdir(parents=True, exist_ok=True)
            try:
                with zf.open(info) as fi, open(out, 'wb') as fo:
                    shutil.copyfileobj(fi, fo)
            except Exception as e:
                print('!! không giải nén được', name, '-', e)

extract(f'{WORK}/data/vn.zip', '/content/ext/vn')
VN = find_vn('/content/ext/vn')
assert VN, 'vn.zip không có thư mục test/images'
# nhãn -> đúng thứ tự 9 lớp của model
names = find_names(VN) or list(CLASSES)
cmap = load_class_map('yolo_class_map.yaml')
idx_of = [map_class(n, cmap) for n in names]
for img in list_images(f'{VN}/test/images'):
    boxes = [(idx_of[c], x, y, w, h) for c, x, y, w, h in read_yolo_labels(label_path_for(img))
             if 0 <= c < len(idx_of) and idx_of[c] is not None]
    shutil.copy(img, DATA / 'images' / img.name)
    write_yolo_labels(DATA / 'labels' / f'{img.stem}.txt', boxes)

DATA_YAML = DATA / 'data.yaml'
DATA_YAML.write_text(f'path: {DATA}\\ntrain: images\\nval: images\\ntest: images\\nnames:\\n'
                     + ''.join(f'  {i}: {c}\\n' for i, c in enumerate(CLASSES)))
PATHS = list_images(DATA / 'images')
SET_NAME = 'ảnh tự chụp'
cnt = {c: 0 for c in CLASSES}
n_neg = 0
for p in PATHS:
    cls = {CLASSES[b[0]] for b in read_yolo_labels(label_path_for(p))}
    n_neg += not cls
    for c in cls:
        cnt[c] += 1
print(f'Tập: {SET_NAME} — {len(PATHS)} ảnh ({n_neg} ảnh không chứa lớp nào)')
for c, n in cnt.items():
    print(f'  {c:11s} {n:4d} ảnh')
""")
md("""
## 3. Hai model
""")
code("""
import numpy as np, torch
from ultralytics import YOLO
from snapget12.yolo import slice_coco_head

base = YOLO(BASE_WEIGHTS)
slice_coco_head(base)
BASE9 = f'{CMP}/yolo11s-coco9.pt'
base.save(BASE9)

MODELS = {'before': BASE9, 'after': FT_WEIGHTS}
LABEL = {'before': 'YOLO11s COCO (trước fine-tune)', 'after': 'y2-s (sau fine-tune)'}
SHORT = {'before': 'Trước fine-tune', 'after': 'Sau fine-tune'}
for k, w in MODELS.items():
    names = [YOLO(w).model.names[i] for i in range(len(CLASSES))]
    assert names == CLASSES, f'{k}: lớp {names} khác {CLASSES}'
    print(f'{k:6s} {w}')
DEVICE = 0 if torch.cuda.is_available() else 'cpu'
print('device:', DEVICE)
""")
md("""
## 4. Detection (Ultralytics val)
""")
code("""
DET = {}
for k, w in MODELS.items():
    m = YOLO(w).val(data=str(DATA_YAML), split='test', imgsz=640, batch=16, conf=0.001, iou=0.6, device=DEVICE,
                    plots=True, project=f'{CMP}/det', name=k, exist_ok=True, verbose=False)
    b = m.box
    per = {CLASSES[int(ci)]: {'ap50': float(b.ap50[j]), 'ap50_95': float(b.ap[j]),
                              'precision': float(b.p[j]), 'recall': float(b.r[j])}
           for j, ci in enumerate(b.ap_class_index)}
    DET[k] = {'mAP50': float(b.map50), 'mAP50_95': float(b.map), 'precision': float(b.mp), 'recall': float(b.mr),
              'perClass': per, 'dir': str(m.save_dir)}
    print(f"{LABEL[k]:32s} mAP50={b.map50:.3f}  mAP50-95={b.map:.3f}  P={b.mp:.3f}  R={b.mr:.3f}")
""")
md("""
## 5. Xác minh ảnh (ngưỡng precision ≥ 0.80, 5-fold)
""")
code("""
from snapget12.yolo import letterbox, load_rgb, image_scores_from_raw, multi_hot
from snapget12.metrics import cv_evaluate, evaluate, group_scores

def image_scores(weights, paths, batch=16):
    net = YOLO(weights).model.to('cuda' if torch.cuda.is_available() else 'cpu').eval()
    dev = next(net.parameters()).device
    out = []
    for i in range(0, len(paths), batch):
        x = np.concatenate([letterbox(load_rgb(p))[0] for p in paths[i:i + batch]])
        with torch.no_grad():
            raw = net(torch.from_numpy(x).to(dev))
        raw = raw[0] if isinstance(raw, (list, tuple)) else raw
        out.append(image_scores_from_raw(raw.float().cpu().numpy()))
    return np.concatenate(out)

Y = np.stack([multi_hot(read_yolo_labels(label_path_for(p))) for p in PATHS])
QUESTS = {q: g for q, g in QUEST_GROUPS.items() if all(c in CLASSES for c in g)}   # bỏ quest person (model phụ)
S, VER, QST = {}, {}, {}
for k, w in MODELS.items():
    S[k] = image_scores(w, PATHS)
    VER[k], s_norm = cv_evaluate(Y, S[k], CV_FOLDS, MIN_PRECISION)
    # quest: pass nếu bất kỳ lớp nào trong nhóm vượt ngưỡng (điểm đã chuẩn hoá theo ngưỡng fold -> ngưỡng 1.0)
    yq, sq = group_scores(Y, s_norm, {c: 1.0 for c in CLASSES}, QUESTS)
    QST[k] = evaluate(yq, sq, {q: 1.0 for q in QUESTS}, list(QUESTS))
    frr = [v['falseRejectRate'] for v in VER[k]['perClass'].values() if v['falseRejectRate'] is not None]
    VER[k]['meanFalseReject'] = float(np.mean(frr))
    print(f"{LABEL[k]:32s} AP ảnh={VER[k]['mAP']:.3f}  macro-F1={VER[k]['macroF1']:.3f} ± {VER[k]['macroF1Std']:.3f}"
          f"  từ chối sai TB={VER[k]['meanFalseReject']:.3f}")
""")
md("""
## 6. Bảng tổng hợp
""")
code("""
import pandas as pd, json

ROWS = [  # (nhóm, tên chỉ số, hàm lấy giá trị, cao hơn là tốt?)
    ('Detection', 'mAP50', lambda k: DET[k]['mAP50'], True),
    ('Detection', 'mAP50-95', lambda k: DET[k]['mAP50_95'], True),
    ('Detection', 'Precision', lambda k: DET[k]['precision'], True),
    ('Detection', 'Recall', lambda k: DET[k]['recall'], True),
    ('Xác minh ảnh', 'AP ảnh (mAP)', lambda k: VER[k]['mAP'], True),
    ('Xác minh ảnh', 'Macro-F1', lambda k: VER[k]['macroF1'], True),
    ('Xác minh ảnh', 'Tỉ lệ từ chối sai TB', lambda k: VER[k]['meanFalseReject'], False),
    ('Quest', 'Macro-F1 quest', lambda k: QST[k]['macroF1'], True),
]
summary = pd.DataFrame([{'Nhóm': g, 'Chỉ số': n, 'Trước': f('before'), 'Sau': f('after'),
                         'Chênh lệch': f('after') - f('before'), 'Cao hơn là tốt': hi} for g, n, f, hi in ROWS])

per_class = pd.DataFrame([{
    'Lớp': c, 'Số ảnh': VER['after']['perClass'][c]['support'],
    'mAP50 trước': DET['before']['perClass'].get(c, {}).get('ap50'), 'mAP50 sau': DET['after']['perClass'].get(c, {}).get('ap50'),
    'F1 trước': VER['before']['perClass'][c]['f1'], 'F1 sau': VER['after']['perClass'][c]['f1'],
    'Từ chối sai trước': VER['before']['perClass'][c]['falseRejectRate'], 'Từ chối sai sau': VER['after']['perClass'][c]['falseRejectRate'],
} for c in CLASSES])

per_quest = pd.DataFrame([{
    'Quest': q, 'Lớp': ' / '.join(g), 'Số ảnh': QST['after']['perClass'][q]['support'],
    'F1 trước': QST['before']['perClass'][q]['f1'], 'F1 sau': QST['after']['perClass'][q]['f1'],
    'Từ chối sai trước': QST['before']['perClass'][q]['falseRejectRate'], 'Từ chối sai sau': QST['after']['perClass'][q]['falseRejectRate'],
} for q, g in QUESTS.items()])

summary.to_csv(f'{OUT}/summary.csv', index=False, encoding='utf-8-sig')
per_class.to_csv(f'{OUT}/per_class.csv', index=False, encoding='utf-8-sig')
per_quest.to_csv(f'{OUT}/per_quest.csv', index=False, encoding='utf-8-sig')
json.dump({'evalSet': SET_NAME, 'nImages': len(PATHS), 'cvFolds': CV_FOLDS, 'minPrecision': MIN_PRECISION,
           'weights': MODELS, 'detection': DET, 'verify': VER, 'quest': QST},
          open(f'{OUT}/results.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1, default=float)
pd.options.display.float_format = '{:.3f}'.format
display(summary.drop(columns='Cao hơn là tốt'))
display(per_class)
display(per_quest)
""")
md("""
## 7. Biểu đồ
""")
code("""
import matplotlib.pyplot as plt
import matplotlib.image as mpimg

C_BEFORE, C_AFTER = '#a3a3a3', '#257de0'   # xám = mốc so sánh, xanh = model của nhóm
INK, INK2, GRID = '#191919', '#666666', '#e6e6e6'
plt.rcParams.update({'font.family': 'DejaVu Sans', 'font.size': 14, 'axes.edgecolor': GRID, 'axes.labelcolor': INK2,
                     'xtick.color': INK2, 'ytick.color': INK2, 'axes.spines.top': False, 'axes.spines.right': False,
                     'axes.titlesize': 20, 'axes.titleweight': 'bold', 'axes.titlecolor': INK, 'axes.titlelocation': 'left'})
FIG = (13.33, 7.5)

def save(fig, name):
    fig.savefig(f'{OUT}/{name}.png', dpi=200, bbox_inches='tight', facecolor='white')
    plt.show()

def grouped_bars(ax, cats, before, after, horizontal=False, fmt='{:.2f}', lim=1.0):
    pos = np.arange(len(cats))
    h = 0.38
    for off, vals, col, lab in ((-h / 2, before, C_BEFORE, SHORT['before']), (h / 2, after, C_AFTER, SHORT['after'])):
        vals = np.nan_to_num(np.array(vals, dtype=float))
        if horizontal:
            bars = ax.barh(pos - off, vals, h - 0.04, color=col, label=lab)
        else:
            bars = ax.bar(pos + off, vals, h - 0.04, color=col, label=lab)
        for b, v in zip(bars, vals):
            if horizontal:
                ax.text(v + lim * 0.01, b.get_y() + b.get_height() / 2, fmt.format(v), va='center', fontsize=11, color=INK)
            else:
                ax.text(b.get_x() + b.get_width() / 2, v + lim * 0.015, fmt.format(v), ha='center', fontsize=12, color=INK)
    if horizontal:
        ax.set_yticks(pos, cats)
        ax.invert_yaxis()
        ax.set_xlim(0, lim * 1.1)
        ax.grid(axis='x', color=GRID)
    else:
        ax.set_xticks(pos, cats)
        ax.set_ylim(0, lim * 1.12)
        ax.grid(axis='y', color=GRID)
    ax.set_axisbelow(True)
    # legend dưới trục để không đè thanh / nhãn giá trị
    ax.legend(frameon=False, loc='upper center', bbox_to_anchor=(0.5, -0.12 if horizontal else -0.08), ncols=2)

# 7a. Tổng quan: các chỉ số "cao hơn là tốt"
hi = summary[summary['Cao hơn là tốt']]
fig, ax = plt.subplots(figsize=FIG)
grouped_bars(ax, [n.replace(' (mAP)', '') for n in hi['Chỉ số']], hi['Trước'], hi['Sau'])
for i, d in enumerate(hi['Chênh lệch']):
    ax.text(i, max(hi['Trước'].iloc[i], hi['Sau'].iloc[i]) + 0.09, f'{d:+.2f}', ha='center', fontsize=13,
            fontweight='bold', color=INK)
ax.set_title(f'YOLO11s trước và sau fine-tune — {SET_NAME}, {len(PATHS)} ảnh')
ax.set_ylabel('Điểm (0–1)')
save(fig, '1_tong_quan')

# 7b. mAP50 detection từng lớp
fig, ax = plt.subplots(figsize=FIG)
grouped_bars(ax, CLASSES, per_class['mAP50 trước'], per_class['mAP50 sau'], horizontal=True)
ax.set_title('Detection mAP50 theo lớp')
ax.set_xlabel('mAP50')
save(fig, '2_map50_theo_lop')

# 7c. F1 xác minh ảnh từng lớp
fig, ax = plt.subplots(figsize=FIG)
grouped_bars(ax, CLASSES, per_class['F1 trước'], per_class['F1 sau'], horizontal=True)
ax.set_title(f'F1 xác minh ảnh theo lớp (precision ≥ {MIN_PRECISION:.2f}, {CV_FOLDS}-fold)')
ax.set_xlabel('F1')
save(fig, '3_f1_theo_lop')

# 7d. Tỉ lệ từ chối sai theo quest (thấp hơn là tốt) — trải nghiệm thực của người dùng
fig, ax = plt.subplots(figsize=FIG)
qlab = [f"{q} ({' / '.join(g)})" if len(g) > 1 else q for q, g in QUESTS.items()]
frr_max = np.nanmax(per_quest[['Từ chối sai trước', 'Từ chối sai sau']].astype(float).values)
grouped_bars(ax, qlab, per_quest['Từ chối sai trước'], per_quest['Từ chối sai sau'], horizontal=True, fmt='{:.0%}',
             lim=max(0.1, float(np.nan_to_num(frr_max))))
ax.set_title('Tỉ lệ ảnh đúng bị từ chối theo quest (thấp hơn là tốt)')
ax.set_xlabel('Tỉ lệ từ chối sai')
ax.xaxis.set_major_formatter(plt.FuncFormatter(lambda v, _: f'{v:.0%}'))
save(fig, '4_tu_choi_sai_theo_quest')

# 7e. Confusion matrix detection (chuẩn hoá) cạnh nhau
fig, axs = plt.subplots(1, 2, figsize=(20, 9))
for ax, k in zip(axs, MODELS):
    ax.imshow(mpimg.imread(f"{DET[k]['dir']}/confusion_matrix_normalized.png"))
    ax.set_title(LABEL[k])
    ax.axis('off')
save(fig, '5_confusion_matrix')

# 7f. Bảng tổng hợp dạng ảnh
tbl = summary.copy()
for col in ('Trước', 'Sau'):
    tbl[col] = tbl[col].map('{:.3f}'.format)
tbl['Chênh lệch'] = summary['Chênh lệch'].map('{:+.3f}'.format)
fig, ax = plt.subplots(figsize=(13.33, 0.5 * len(tbl) + 0.8))
ax.axis('off')
t = ax.table(cellText=tbl[['Nhóm', 'Chỉ số', 'Trước', 'Sau', 'Chênh lệch']].values,
             colLabels=['Nhóm', 'Chỉ số', SHORT['before'], SHORT['after'], 'Chênh lệch'], loc='center', cellLoc='center')
t.auto_set_font_size(False)
t.set_fontsize(14)
t.scale(1, 2.0)
for (r, c), cell in t.get_celld().items():
    cell.set_edgecolor(GRID)
    if r == 0:
        cell.set_facecolor('#f2f2f2')
        cell.set_text_props(fontweight='bold')
    elif c == 4:
        d = summary['Chênh lệch'].iloc[r - 1]
        better = (d > 0) == summary['Cao hơn là tốt'].iloc[r - 1]
        cell.set_text_props(fontweight='bold', color=INK2 if abs(d) < 5e-4 else '#008a17' if better else '#c62828')
ax.set_title(f'Tổng hợp — {SET_NAME}, {len(PATHS)} ảnh', pad=10)
save(fig, '6_bang_tong_hop')
""")
md("""
## 8. Ảnh minh hoạ trước / sau
""")
code("""
from PIL import Image as PILImage

gain = []
for i, p in enumerate(PATHS):
    cls = np.flatnonzero(Y[i])
    if len(cls):
        j = cls[np.argmax(S['after'][i, cls] - S['before'][i, cls])]
        gain.append((S['after'][i, j] - S['before'][i, j], i, CLASSES[j]))
picked, used = [], set()
for g, i, c in sorted(gain, reverse=True):
    if c not in used:
        picked.append((i, c, g))
        used.add(c)
    if len(picked) == N_EXAMPLES:
        break

nets = {k: YOLO(w) for k, w in MODELS.items()}
fig, axs = plt.subplots(len(picked), 2, figsize=(12, 5.2 * len(picked)))
axs = np.atleast_2d(axs)
for r, (i, c, g) in enumerate(picked):
    for col, k in enumerate(MODELS):
        res = nets[k].predict(str(PATHS[i]), conf=SHOW_CONF, imgsz=640, device=DEVICE, verbose=False)[0]
        axs[r, col].imshow(res.plot(line_width=3)[..., ::-1])
        axs[r, col].set_title(f"{SHORT[k]} — điểm '{c}' = {S[k][i, CLASSES.index(c)]:.2f}", fontsize=14, loc='center')
        axs[r, col].axis('off')
fig.tight_layout()
save(fig, '7_anh_minh_hoa')
""")
md("""
## 9. Tải kết quả
""")
code("""
import shutil
for k in MODELS:   # kèm các biểu đồ gốc của Ultralytics (PR curve, F1 curve, confusion matrix)
    shutil.copytree(DET[k]['dir'], f'{OUT}/ultralytics_{k}', dirs_exist_ok=True)
zip_path = shutil.make_archive('/content/compare_finetune', 'zip', OUT)
print('Đã lưu trên Drive:', OUT)
!ls {OUT}
from google.colab import files
files.download(zip_path)
""")

nb = {"cells": cells,
      "metadata": {"accelerator": "GPU", "colab": {"provenance": [], "gpuType": "T4"},
                   "kernelspec": {"display_name": "Python 3", "name": "python3"}, "language_info": {"name": "python"}},
      "nbformat": 4, "nbformat_minor": 0}
with open(sys.argv[1], "w", encoding="utf-8") as fh:
    json.dump(nb, fh, ensure_ascii=False, indent=1)
print("cells:", len(cells))
