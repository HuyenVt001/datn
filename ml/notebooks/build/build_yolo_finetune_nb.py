import json
import sys

# Sinh snapget_yolo_improve.ipynb — y3-fill: bu box thieu + dong bang backbone (YOLO11s, 2026-12-05).
# Notebook train chinh (snapget_yolo_train.ipynb) KHONG dong vao. Sua notebook = sua file nay roi sinh lai.
cells = []
BS = "\\"


def md(s):
    cells.append({"cell_type": "markdown", "metadata": {}, "source": s.strip("\n").splitlines(keepends=True)})


def code(s):
    s = s.replace("<BS>", BS)
    cells.append({"cell_type": "code", "metadata": {}, "execution_count": None, "outputs": [],
                  "source": s.strip("\n").splitlines(keepends=True)})


md("""
# Snapget y3 — YOLO11s, bù nhãn thiếu + đóng băng backbone

> **Lượt 2 — `y3-fill2` (2026-12-06):** lượt 1 (`y3-fill`, bù cả 9 lớp) làm bottle / motorcycle / umbrella tăng nhưng chair (F1 CV 0.77 → 0.40) và book tụt mạnh: "ghế" / "sách" theo chuẩn COCO của YOLO11x khác cách nhóm gán nhãn. Lượt 2 **không bù chair và book** (`SKIP`), giữ nguyên mọi thứ khác. Kết quả lượt 1 và y2-s đã có sẵn trong `ablation.json` nên ô 4 chỉ đánh giá model mới.

Model vẫn là **YOLO11s 9 lớp**, cùng định dạng ONNX với y2 → ai-service và server dùng nguyên. y3 khác y2-s ở 2 điểm:

1. **Bù box thiếu** (`19_fill_vn_labels.py`): ảnh VN thường chỉ gán box cho vật chính (ảnh "cup" có ghế, chai mà không có box) nên model học nhầm các vật đó là nền. YOLO11x (chỉ dùng offline để gán nhãn) khoanh bổ sung các vật trong 9 lớp còn thiếu — chỉ **thêm** box (conf ≥ 0.5, không chồng box có sẵn), không sửa nhãn người gán, không động vào ảnh âm và **không động vào ảnh test**.
2. **Đóng băng backbone** (`--freeze 10`), AdamW `lr0 2e-4`, 30 epoch: chỉ train neck + head, giữ đặc trưng COCO không bị "quên".

| Ô | Nội dung | Thời gian (T4) |
|---|---|---|
| 0 | Drive, code, thư viện | 2 phút |
| 1 | Dữ liệu: COCO 9 lớp + ảnh VN → gộp bằng `11` | 10–15 phút |
| 2 | Bù box thiếu bằng YOLO11x (`19`) | ~5 phút |
| 3 | Train y3-fill (`13`) | ~2 giờ |
| 4 | Đánh giá `yolo11s-coco` / `y2-s` / `y3-fill` (`14`, có kiểm định chéo 5-fold) | ~20 phút |
| 5 | Bảng tổng hợp, từng lớp, theo quest (`15`, `17`) | 2 phút |
| 6 | Export ONNX + Hugging Face (`16`) — chỉ khi y3 tốt hơn y2-s | 3 phút |

**Đánh giá:** ngưỡng chọn trên `real_calib`, báo cáo trên `real_test`; thêm **kiểm định chéo 5-fold** `real_cv` trên toàn bộ ảnh thật (mỗi phần chấm bằng ngưỡng chọn trên 4 phần còn lại, kèm độ lệch chuẩn). Model deploy dùng ngưỡng chọn trên toàn bộ ảnh thật.

Colab ngắt giữa lúc train → chạy lại 0 → 1 → 2 rồi ô 3b (`--resume`). Ô 2 phải chạy lại vì `11` dựng lại nhãn gốc.
""")
code("""
# 0. Drive + code + thư viện
from google.colab import drive
drive.mount('/content/drive')
WORK = '/content/drive/MyDrive/snapget-ml'
YOLO = '/content/yolo'
EXT = '/content/ext'
EVAL = f'{WORK}/artifacts/eval'
RUN = 'y3-fill2'          # tên lượt train (lượt 1: 'y3-fill')
SKIP = 'chair book'       # lớp KHÔNG bù box (lượt 1: không bỏ lớp nào)
import os
for d in [WORK, f'{WORK}/data', f'{WORK}/artifacts', YOLO, EXT]:
    os.makedirs(d, exist_ok=True)
%cd /content
!rm -rf datn && git clone --depth 1 https://github.com/HuyenVt001/datn.git datn
%cd /content/datn/ml
!pip install -q -r requirements.txt
!nvidia-smi --query-gpu=name,memory.total --format=csv
""")
md("""
## 1. Dữ liệu
Giống ô 1–3 của `snapget_yolo_train.ipynb`, cùng seed → `real_calib` / `real_test` trùng khớp với lần đánh giá y2-s. Chưa có `coco_yolo9.zip` trên Drive thì tạo lại bằng `10` (~1 giờ).
""")
code("""
import glob, os
ZIP = f'{WORK}/data/coco_yolo9.zip'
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
vn = f'--vn {VN_DIR}' + (f' --vn {EXT}/snapget_vn_supplement' if os.path.isdir(f'{EXT}/snapget_vn_supplement/train') else '')
!python scripts/11_merge_external.py --root {YOLO} --coco {YOLO}/coco {vn} --class-map yolo_class_map.yaml --vn-min-train 100
META = f'--vn-meta {VN_DIR}/metadata.csv' if VN_DIR and os.path.exists(f'{VN_DIR}/metadata.csv') else ''
""")
md("""
## 2. Bù box thiếu bằng YOLO11x
Chỉ sửa nhãn ảnh VN train/val (sao lưu nhãn gốc ở `vn/labels_orig/`). Báo cáo số box thêm theo lớp lưu ở `artifacts/fill_report_<RUN>.json` — đưa vào báo cáo phần dữ liệu.
""")
code("""
!python scripts/19_fill_vn_labels.py --root {YOLO} --teacher yolo11x.pt --conf 0.5 --skip-classes {SKIP}
!cp {YOLO}/fill_report.json {WORK}/artifacts/fill_report_{RUN}.json
""")
md("""
## 3. Train `RUN`
Khởi tạo từ YOLO11s COCO (head cắt 9 lớp), đóng băng backbone, 30 epoch, dừng sớm nếu 10 epoch liền không cải thiện; checkpoint lưu trên Drive mỗi epoch.
""")
code("""
# 3a. Train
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
Cùng tập ảnh, cùng quy tắc chọn ngưỡng (precision ≥ 0.80, tối đa recall). Model đã đánh giá trước đó (`yolo11s-coco`, `y2-s`, `y3-fill`) giữ nguyên trong `ablation.json`; model nào chưa có thì ô này tự đánh giá thêm.
""")
code("""
import os
import json
done = {r['model'] for r in json.load(open(f'{EVAL}/ablation.json')) if r['split'] == 'real_cv'} if os.path.exists(f'{EVAL}/ablation.json') else set()
cands = {'yolo11s-coco': 'yolo11s.pt', 'y2-s': f'{WORK}/artifacts/y2-s/best.pt', 'y3-fill': f'{WORK}/artifacts/y3-fill/best.pt'}
models = ''.join(f' --model {n}={w}' for n, w in cands.items() if n not in done and (n == 'yolo11s-coco' or os.path.exists(w)))
models += f' --model {RUN}={WORK}/artifacts/{RUN}/best.pt'
print('Đánh giá:', models)
!python scripts/14_eval_yolo.py --root {YOLO} --out {EVAL} {META} --max-coco 2000 --cv 5 {models}
""")
md("""
## 5. Kết quả
Bảng so sánh (macro-F1, mAP cấp ảnh, AP50 / AP50-95 detection) trên `real_calib`, `real_test` và kiểm định chéo 5-fold; sau đó chỉ số từng lớp và bảng quest của `RUN` (so với bảng của y2-s ở `artifacts/quest_eval/y2-s/`).
""")
code("""
import json
rows = json.load(open(f'{EVAL}/ablation.json'))
by = {}
for r in rows:
    by.setdefault(r['model'], {})[r['split']] = r
f = lambda v: '-' if v is None else f'{v:.3f}'
print(f"{'model':14s} | {'calib F1':>8s} | {'test F1':>7s} {'test mAP':>8s} {'AP50 box':>8s} {'AP50-95':>8s} | {'CV5 F1':>13s} {'CV5 mAP':>7s}")
for m in [m for m in ('yolo11s-coco', 'y2-s', 'y3-fill', RUN) if m in by]:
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
# 6 quest gộp nhóm (đúng quyết định của app): real_test và kiểm định chéo 5-fold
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
## 6. Export ONNX + Hugging Face (chỉ khi `RUN` tốt hơn y2-s — hỏi lại trước khi chạy)
Cùng định dạng y2 (ONNX `(1, 13, 8400)`, `thresholds.json`, `model_meta.json`), ngưỡng chọn trên toàn bộ ảnh thật. Sau khi upload, restart Cloud Run để ai-service tải model mới (`/health` → `modelVersion: "y3"`).
""")
code("""
from huggingface_hub import login
login()
MODEL_REPO = 'Flowerng/snapget-ai-model'
!python scripts/16_export_yolo_onnx.py --weights {WORK}/artifacts/{RUN}/best.pt <BS>
    --thresholds {EVAL}/{RUN}/thresholds_real_all.json --version y3 --out {WORK}/artifacts/{RUN}/export <BS>
    --upload {MODEL_REPO}
""")

nb = {"cells": cells,
      "metadata": {"accelerator": "GPU", "colab": {"provenance": [], "gpuType": "T4"},
                   "kernelspec": {"display_name": "Python 3", "name": "python3"}, "language_info": {"name": "python"}},
      "nbformat": 4, "nbformat_minor": 0}
with open(sys.argv[1], "w", encoding="utf-8") as fh:
    json.dump(nb, fh, ensure_ascii=False, indent=1)
print("cells:", len(cells))
