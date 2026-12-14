import json
import sys

# Sinh snapget_app_eval.ipynb — gia lap luong AI cua app (21_eval_app_flow.py) voi model DANG DEPLOY (y2, tai tu HF).
# Chay duoc tren CPU. Sua notebook = sua file nay roi sinh lai.
cells = []


def md(s):
    cells.append({"cell_type": "markdown", "metadata": {}, "source": s.strip("\n").splitlines(keepends=True)})


def code(s):
    cells.append({"cell_type": "code", "metadata": {}, "execution_count": None, "outputs": [],
                  "source": s.strip("\n").splitlines(keepends=True)})


md("""
# Snapget — giả lập luồng AI của app trên ảnh điện thoại (model y2)

Chấm ảnh tự chụp bằng **đúng model đang chạy trên Cloud Run** (tải từ Hugging Face: `model.onnx` + `thresholds.json` + `model_meta.json`) và **đúng code `/verify` của ai-service**. Ảnh được xử lý như trong app: xoay EXIF → thu nhỏ cạnh dài ≤ 640 (như Cloudinary) → JPEG.

Ảnh để thẳng trên Drive ở `snapget-ml/data/app_test/`, xếp theo thư mục quest (không cần box):
```
app_test/
├─ bicycle/   xe đạp hoặc xe máy      ├─ laptop/   laptop hoặc bàn phím
├─ umbrella/                          ├─ chair/
├─ cup/       cốc hoặc chai           ├─ person/   ≥ 2 người
└─ none/      ảnh không có vật nào của mọi quest — đo nhận nhầm
```
Thư mục không phải quest (vd `clock/`) được bỏ qua. **Quest person**: Hugging Face chưa có model person — muốn chấm thì chép 3 file `model.onnx`, `thresholds.json`, `model_meta.json` của model person lên Drive `snapget-ml/artifacts/person_model/`.

Chạy trên CPU được (Runtime → Change runtime type → CPU). Kết quả: `artifacts/app_eval/y2-s/` (`app_eval.md` = bảng cho báo cáo, `fail/` = ảnh bị từ chối sai).
""")
code("""
# 0. Drive + code + thư viện (chỉ gói cần cho ai-service, không cần torch)
from google.colab import drive
drive.mount('/content/drive')
WORK = '/content/drive/MyDrive/snapget-ml'
MODEL_REPO = 'Flowerng/snapget-ai-model'
import os
%cd /content
!rm -rf datn && git clone --depth 1 https://github.com/HuyenVt001/datn.git datn
%cd /content/datn/ml
!pip install -q -U fastapi httpx onnxruntime huggingface_hub pillow-heif
""")
code("""
# 1. Giả lập với model y2 đang deploy
SRC = f'{WORK}/data/app_test'
assert os.path.isdir(SRC), f'Chưa có thư mục {SRC}'
!rm -rf /content/app_test && cp -r "{SRC}" /content/app_test
for d in sorted(os.listdir('/content/app_test')):
    if os.path.isdir(f'/content/app_test/{d}'):
        print(f'  {d:9s} {len(os.listdir(f"/content/app_test/{d}"))} ảnh')
MODEL = '/content/y2_model'   # để trống -> 21 tải model đang deploy từ MODEL_REPO
!rm -rf {MODEL} && mkdir -p {MODEL}
PERSON = f'{WORK}/artifacts/person_model'
if os.path.exists(f'{PERSON}/model.onnx'):
    !cp -r "{PERSON}" {MODEL}/person
    print('Có model person -> chấm cả quest person')
!python scripts/21_eval_app_flow.py --images /content/app_test --model-dir {MODEL} --hf-repo {MODEL_REPO} <BS>
    --out {WORK}/artifacts/app_eval/y2-s
""".replace("<BS>", "\\"))

nb = {"cells": cells,
      "metadata": {"colab": {"provenance": []},
                   "kernelspec": {"display_name": "Python 3", "name": "python3"}, "language_info": {"name": "python"}},
      "nbformat": 4, "nbformat_minor": 0}
with open(sys.argv[1], "w", encoding="utf-8") as fh:
    json.dump(nb, fh, ensure_ascii=False, indent=1)
print("cells:", len(cells))
