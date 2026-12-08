import json
import sys

# Sinh snapget_yolo_finetune.ipynb — fine-tune YOLO11s 9 lop (bo book, them clock, 2026-12-08) tu YOLO11s COCO.
# Chi fine-tune (dong bang backbone, 30 epoch) — train sau (deep train) la snapget_yolo_train.ipynb, KHONG dong vao.
# Sua notebook = sua file nay roi sinh lai.
cells = []
BS = "\\"


def md(s):
    cells.append({"cell_type": "markdown", "metadata": {}, "source": s.strip("\n").splitlines(keepends=True)})


def code(s):
    s = s.replace("<BS>", BS)
    cells.append({"cell_type": "code", "metadata": {}, "execution_count": None, "outputs": [],
                  "source": s.strip("\n").splitlines(keepends=True)})


md("""
# Snapget — fine-tune YOLO11s (bỏ `book`, thêm `clock`)

Khởi tạo từ **YOLO11s COCO** (head cắt còn 9 lớp, giữ nguyên trọng số COCO của từng lớp), **chỉ fine-tune**: đóng băng backbone, 30 epoch — không train sâu như `snapget_yolo_train.ipynb`.

- **9 lớp:** cup, bottle, chair, laptop, keyboard, umbrella, bicycle, motorcycle, **clock** — bỏ `book` (không ra quest, không train nữa), thêm `clock`. ONNX ra `(1, 13, 8400)`; ai-service đọc tên lớp từ `model_meta.json` nên không phải sửa. Box `book` trong dữ liệu bị bỏ (sách thành nền).
- **Bù box thiếu** (`19`): YOLO11x khoanh thêm vật thuộc 9 lớp mà ảnh VN train chưa gán (đặc biệt `clock`: ảnh gán theo bộ lớp cũ không có box đồng hồ). Không bù `chair` (bài học lượt y3-fill). Không động vào ảnh âm và ảnh test.
- **Kết quả để riêng** ở `artifacts/eval_ft/` — bộ ảnh test đã lọc lại, bộ lớp khác (bỏ book, thêm clock) nên **không so trực tiếp** với số liệu y2 cũ (`artifacts/eval/`).

| Ô | Nội dung | Thời gian (T4) |
|---|---|---|
| 0 | Drive, code, thư viện | 2 phút |
| 1 | Dữ liệu: COCO đúng bộ lớp mới + ảnh VN → gộp bằng `11`; **kiểm tra nhãn clock** | 10–15 phút (lần đầu thêm ~1 giờ tạo COCO) |
| 2 | Bù box thiếu bằng YOLO11x (`19`) | ~5 phút |
| 3 | Fine-tune (`13`) | ~2 giờ |
| 4 | Đánh giá YOLO11s COCO gốc và model fine-tune (`14`, kiểm định chéo 5-fold) | ~20 phút |
| 5 | Bảng tổng hợp, từng lớp, theo quest (`15`, `17`) | 2 phút |
| 6 | Export ONNX + Hugging Face (`16`) — hỏi lại trước khi chạy | 3 phút |

**Đánh giá:** ngưỡng chọn trên `real_calib`, báo cáo trên `real_test`; thêm kiểm định chéo 5-fold `real_cv` trên toàn bộ ảnh thật. Model deploy dùng ngưỡng chọn trên toàn bộ ảnh thật.

Colab ngắt giữa lúc train → chạy lại 0 → 1 → 2 rồi ô 3b (`--resume`).
""")
code("""
# 0. Drive + code + thư viện
from google.colab import drive
drive.mount('/content/drive')
WORK = '/content/drive/MyDrive/snapget-ml'
YOLO = '/content/yolo'
EXT = '/content/ext'
EVAL = f'{WORK}/artifacts/eval_ft'  # kết quả bộ lớp mới, tách khỏi artifacts/eval (y2)
RUN = 'ft-s'                        # tên lượt fine-tune
SKIP = 'chair'                      # lớp KHÔNG bù box ở ô 2
VN_MIN = 100                        # số ảnh VN train tối thiểu mỗi lớp (11 dừng nếu thiếu) — clock ít ảnh thì hạ, vd 30
import os
for d in [WORK, f'{WORK}/data', f'{WORK}/artifacts', YOLO, EXT]:
    os.makedirs(d, exist_ok=True)
%cd /content
!rm -rf datn && git clone --depth 1 https://github.com/HuyenVt001/datn.git datn
%cd /content/datn/ml
!pip install -q -r requirements.txt
# pip có thể báo 'dependency conflicts' fastapi <-> starlette: fiftyone (chỉ dùng ở ô 1, script 10) cần starlette cũ,
# fastapi (chỉ dùng ở ô 5b) cần bản mới -> bỏ qua cảnh báo; ô 5b mới nâng fastapi/starlette
!nvidia-smi --query-gpu=name,memory.total --format=csv
import sys
sys.path.insert(0, '/content/datn/ml')
from snapget12 import CLASSES
print(len(CLASSES), 'lớp:', CLASSES)
assert 'clock' in CLASSES and 'book' not in CLASSES, 'code trên GitHub chưa phải bộ lớp mới — push code rồi chạy lại ô 0'
""")
md("""
## 1. Dữ liệu
COCO theo bộ lớp mới lưu ở `data/coco_yolo_<mã bộ lớp>.zip` — tên có mã riêng nên không lẫn với `coco_yolo9.zip` cũ (có book, không có clock). Chưa có thì ô này tự tạo bằng `10` (~1 giờ, chỉ lần đầu). Ảnh VN: `vn.zip` + `snapget_vn_supplement.zip`, gộp bằng `11` (cùng seed chia `real_calib` / `real_test`).
""")
code("""
import glob, os
import hashlib
ZIP = f"{WORK}/data/coco_yolo_{hashlib.md5(','.join(CLASSES).encode()).hexdigest()[:6]}.zip"   # đổi bộ lớp -> tên mới
print('COCO:', ZIP)
if os.path.exists(ZIP):
    !unzip -q -o {ZIP} -d {YOLO}
else:
    !python scripts/10_export_coco_yolo.py --out {YOLO}/coco --max-per-class 2000 --negatives 1500 <BS>
        --test-max 3000 --test-negatives 500 --portrait-frac 0.2
    !cd {YOLO} && zip -q -r {ZIP} coco
!rm -rf {EXT}/vn {EXT}/snapget_vn_supplement
!mkdir -p {EXT}/vn && unzip -q -o "{WORK}/data/vn.zip" -d {EXT}/vn
!unzip -q -o {WORK}/data/snapget_vn_supplement.zip -d {EXT}

def find_vn(base):
    cands = [p.rstrip('/') for p in glob.glob(f'{base}/**/', recursive=True)
             if os.path.isdir(os.path.join(p, 'train', 'images')) or os.path.isdir(os.path.join(p, 'test', 'images'))]
    return sorted(cands, key=len)[0] if cands else None

VN_DIR = find_vn(f'{EXT}/vn')
SUP_DIR = f'{EXT}/snapget_vn_supplement' if os.path.isdir(f'{EXT}/snapget_vn_supplement/train') else None
""")
code("""
# 1b. Kiểm tra nhãn clock trong ảnh VN TRƯỚC khi gộp
from collections import Counter
from pathlib import Path
from snapget12.yolo import find_names, load_class_map, norm_name, read_yolo_labels
cmap = load_class_map('yolo_class_map.yaml')
for d in [VN_DIR, SUP_DIR]:
    if not d:
        continue
    names = find_names(d) or list(CLASSES)
    canon = [cmap.get(norm_name(n)) for n in names]
    print(f'{Path(d).name}: {len(names)} lớp trong file tên lớp — clock {"CÓ" if "clock" in canon else "KHÔNG có"}')
    for split in ('train', 'test'):
        labs = list(Path(d, split, 'labels').glob('*.txt'))
        if not labs:
            continue
        cnt, imgs = Counter(), 0
        for f in labs:
            got = {canon[b[0]] for b in read_yolo_labels(f) if 0 <= b[0] < len(canon)}
            cnt.update(got)
            imgs += 'clock' in got
        print(f'   [{split}] {len(labs)} file nhãn | ảnh có box clock: {imgs}')
    if 'clock' not in canon:
        print('   ⚠ Bộ này đã bị lọc mất lớp clock (notebook snapget_vn_data, bộ lớp y2). Ảnh test có đồng hồ khi đó bị đổi'
              ' thành self_neg_ -> chấm clock sẽ SAI. Khôi phục bản gốc từ data/backup/ trước khi train.')
""")
code("""
# 1c. Gộp
vn = f'--vn {VN_DIR}' + (f' --vn {SUP_DIR}' if SUP_DIR else '')
!python scripts/11_merge_external.py --root {YOLO} --coco {YOLO}/coco {vn} --class-map yolo_class_map.yaml --vn-min-train {VN_MIN}
META = f'--vn-meta {VN_DIR}/metadata.csv' if VN_DIR and os.path.exists(f'{VN_DIR}/metadata.csv') else ''
""")
md("""
## 2. Bù box thiếu bằng YOLO11x
Chỉ sửa nhãn ảnh VN train/val (sao lưu nhãn gốc ở `vn/labels_orig/`). Báo cáo số box thêm theo lớp lưu ở `artifacts/fill_report_<RUN>.json`.
""")
code("""
!python scripts/19_fill_vn_labels.py --root {YOLO} --teacher yolo11x.pt --conf 0.5 --skip-classes {SKIP}
!cp {YOLO}/fill_report.json {WORK}/artifacts/fill_report_{RUN}.json
""")
md("""
## 3. Fine-tune `RUN`
Từ YOLO11s COCO (head cắt 9 lớp), đóng băng backbone (`--freeze 10`), AdamW `lr0 2e-4`, 30 epoch, dừng sớm nếu 10 epoch liền không cải thiện; checkpoint lưu trên Drive mỗi epoch.
""")
code("""
# 3a. Fine-tune
!python scripts/13_train_yolo.py --data {YOLO}/data.yaml --model yolo11s.pt --project {WORK}/artifacts/yolo <BS>
    --name {RUN} --freeze 10 --lr0 0.0002 --epochs 30 --patience 10 --export-best {WORK}/artifacts/{RUN}/best.pt
""")
code("""
# 3b. Train tiếp sau khi Colab ngắt (đã chạy lại 0 → 1 → 2)
!python scripts/13_train_yolo.py --data {YOLO}/data.yaml --project {WORK}/artifacts/yolo --name {RUN} --resume <BS>
    --export-best {WORK}/artifacts/{RUN}/best.pt
""")
md("""
## 4. Đánh giá
`yolo11s-coco` = YOLO11s COCO gốc chưa fine-tune (mốc so sánh). Cùng quy tắc chọn ngưỡng (precision ≥ 0.80, tối đa recall).
""")
code("""
!python scripts/14_eval_yolo.py --root {YOLO} --out {EVAL} {META} --max-coco 2000 --cv 5 <BS>
    --model yolo11s-coco=yolo11s.pt --model {RUN}={WORK}/artifacts/{RUN}/best.pt
""")
md("""
## 5. Kết quả
Bảng so sánh (macro-F1, mAP cấp ảnh, AP50 / AP50-95 detection) trên `real_calib`, `real_test` và kiểm định chéo 5-fold; sau đó chỉ số từng lớp và bảng quest (có thêm quest `clock`).
""")
code("""
import json
rows = json.load(open(f'{EVAL}/ablation.json'))
by = {}
for r in rows:
    by.setdefault(r['model'], {})[r['split']] = r
f = lambda v: '-' if v is None else f'{v:.3f}'
print(f"{'model':14s} | {'calib F1':>8s} | {'test F1':>7s} {'test mAP':>8s} {'AP50 box':>8s} {'AP50-95':>8s} | {'CV5 F1':>13s} {'CV5 mAP':>7s}")
for m in [m for m in ('yolo11s-coco', RUN) if m in by]:
    c, t, v = by[m].get('real_calib', {}), by[m].get('real_test', {}), by[m].get('real_cv', {})
    cvf1 = f"{f(v.get('macroF1'))} ± {f(v.get('macroF1Std'))}" if v else '-'
    print(f"{m:14s} | {f(c.get('macroF1')):>8s} | {f(t.get('macroF1')):>7s} {f(t.get('imageMAP')):>8s} "
          f"{f(t.get('detMAP50')):>8s} {f(t.get('detMAP50_95')):>8s} | {cvf1:>13s} {f(v.get('imageMAP')):>7s}")
""")
code("""
# Từng lớp của RUN trên real_test
!python scripts/15_eval_report.py --eval {EVAL}/{RUN} --split real_test
""")
code("""
# Quest gộp nhóm (đúng quyết định của app, có thêm clock): real_test và kiểm định chéo 5-fold
!python scripts/17_eval_quests.py --eval {EVAL}/{RUN} --split real_test --out {WORK}/artifacts/quest_eval/{RUN}/test
!python scripts/17_eval_quests.py --eval {EVAL}/{RUN} --cv 5 --out {WORK}/artifacts/quest_eval/{RUN}/cv5
""")
code("""
# Biểu đồ của RUN cho báo cáo
from IPython.display import Image, display
import os
E = f'{EVAL}/{RUN}'
for p in [f'{E}/det_real_test/confusion_matrix_normalized.png', f'{E}/image_confusion_real_test.png',
          f'{E}/pr_curves_real_test.png', f'{E}/det_real_test/BoxF1_curve.png',
          f'{WORK}/artifacts/yolo/{RUN}/results.png']:
    if os.path.exists(p):
        print(p); display(Image(p, width=900))
""")
md("""
## 5b. Giả lập luồng AI của app trên ảnh điện thoại (`21`)
Ảnh tự chụp, chỉ xếp theo thư mục quest (không cần box), để **thẳng trên Drive** (không nén) ở `snapget-ml/data/app_test/`:
```
app_test/
├─ bicycle/   xe đạp hoặc xe máy      ├─ laptop/   laptop hoặc bàn phím
├─ umbrella/                          ├─ chair/
├─ cup/       cốc hoặc chai           ├─ clock/
├─ person/    ≥ 2 người
└─ none/      (nên có) ảnh không có vật nào của mọi quest — đo nhận nhầm
```
Ô này export ONNX **ra Drive, không upload** rồi chạy đúng code `/verify` của ai-service trên từng ảnh (thu nhỏ ≤ 640 như Cloudinary). Model person tải từ HF repo. Ảnh bị từ chối sai được chép vào `artifacts/app_eval/<RUN>/fail/` để xem lại.
""")
code("""
# Ảnh để thẳng trên Drive (snapget-ml/data/app_test/), chép sang đĩa Colab cho đọc nhanh — không sửa thư mục gốc
# Nâng fastapi + starlette cho 21 (code /verify của ai-service). pip sẽ báo fiftyone cần starlette cũ — bỏ qua,
# fiftyone chỉ dùng ở ô 1 (tạo COCO) đã chạy xong
!pip install -q -U fastapi httpx pillow-heif
SRC = f'{WORK}/data/app_test'
assert os.path.isdir(SRC), f'Chưa có thư mục {SRC}'
!rm -rf /content/app_test && cp -r "{SRC}" /content/app_test
APP_TEST = '/content/app_test'
for d in sorted(os.listdir(APP_TEST)):
    if os.path.isdir(f'{APP_TEST}/{d}'):
        print(f'  {d:9s} {len(os.listdir(f"{APP_TEST}/{d}"))} ảnh')
EXPORT = f'{WORK}/artifacts/{RUN}/export'
!python scripts/16_export_yolo_onnx.py --weights {WORK}/artifacts/{RUN}/best.pt <BS>
    --thresholds {EVAL}/{RUN}/thresholds_real_all.json --version ft --out {EXPORT}
!python scripts/21_eval_app_flow.py --images {APP_TEST} --model-dir {EXPORT} --hf-repo Flowerng/snapget-ai-model <BS>
    --out {WORK}/artifacts/app_eval/{RUN}
""")
md("""
## 6. Export ONNX + Hugging Face (hỏi lại trước khi chạy)
ONNX `(1, 13, 8400)`, `thresholds.json`, `model_meta.json` (9 lớp mới), ngưỡng chọn trên toàn bộ ảnh thật. Sau khi upload, restart Cloud Run (`/health` → `modelVersion: "ft"`). Quest `clock` chỉ xuất hiện trong app sau khi server thêm nhóm `clock`.
""")
code("""
from huggingface_hub import login
login()
MODEL_REPO = 'Flowerng/snapget-ai-model'
!python scripts/16_export_yolo_onnx.py --weights {WORK}/artifacts/{RUN}/best.pt <BS>
    --thresholds {EVAL}/{RUN}/thresholds_real_all.json --version ft --out {WORK}/artifacts/{RUN}/export <BS>
    --upload {MODEL_REPO}
""")

nb = {"cells": cells,
      "metadata": {"accelerator": "GPU", "colab": {"provenance": [], "gpuType": "T4"},
                   "kernelspec": {"display_name": "Python 3", "name": "python3"}, "language_info": {"name": "python"}},
      "nbformat": 4, "nbformat_minor": 0}
with open(sys.argv[1], "w", encoding="utf-8") as fh:
    json.dump(nb, fh, ensure_ascii=False, indent=1)
print("cells:", len(cells))
