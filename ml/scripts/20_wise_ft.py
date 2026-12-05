"""
20 — WiSE-FT: noi suy trong so YOLO11s COCO (chua fine-tune) <-> ban fine-tune — thi nghiem y3 (2026-12-05).

    python scripts/20_wise_ft.py --ft artifacts/y3-s/best.pt --alphas 0.3 0.5 0.7 --out artifacts/wise

theta(alpha) = (1 - alpha) * theta_COCO + alpha * theta_ft  (Wortsman et al., CVPR 2022, "Robust fine-tuning
of zero-shot models"). Fine-tune tren it anh lam model "quen" COCO; noi suy giu duoc ca hai: thuong tot hon
CA model goc lan ban fine-tune tren anh khac phan phoi (anh dien thoai that). KHONG train them, KHONG doi
kien truc: ra van la YOLO11s 9 lop -> 14 danh gia / 16 export / ai-service dung nguyen.

alpha CHON TREN real_calib (14_eval_yolo.py bao cao them dong real_calib), KHONG chon tren real_test.
Ra: <out>/wise-a<alpha>.pt (vd wise-a0.5.pt).
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from snapget12 import CLASSES  # noqa: E402
from snapget12.yolo import interpolate_state, slice_coco_head  # noqa: E402


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ft", required=True, help="best.pt da fine-tune (9 lop, thu tu CLASSES)")
    ap.add_argument("--base", default="yolo11s.pt", help="YOLO11 COCO 80 lop CUNG co (s) voi --ft")
    ap.add_argument("--alphas", type=float, nargs="+", default=[0.3, 0.5, 0.7])
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    from ultralytics import YOLO

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    ft = YOLO(args.ft)
    names = [ft.model.names[i] for i in range(len(ft.model.names))]
    if names != CLASSES:
        raise SystemExit(f"!! thu tu lop {names} khac CLASSES")
    base = YOLO(args.base)
    if len(base.model.names) != 80:
        raise SystemExit(f"!! {args.base} khong phai model 80 lop COCO")
    slice_coco_head(base)
    sd_base = {k: v.float() if v.is_floating_point() else v for k, v in base.model.state_dict().items()}
    sd_ft = {k: v.float() if v.is_floating_point() else v for k, v in ft.model.state_dict().items()}

    for a in args.alphas:
        if not 0.0 <= a <= 1.0:
            raise SystemExit(f"!! alpha {a} ngoai [0, 1]")
        m = YOLO(args.ft)  # nap lai de khong cong don giua cac alpha
        m.model.float().load_state_dict(interpolate_state(sd_base, sd_ft, a))
        dst = out / f"wise-a{a:g}.pt"
        m.save(str(dst))
        print(f"alpha={a:g} -> {dst}")
    print("Tiep: 14_eval_yolo.py --model wise-a0.5=<out>/wise-a0.5.pt ... (chon alpha theo real_calib)")


if __name__ == "__main__":
    main()
