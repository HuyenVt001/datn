"""
19 — Bu box BI THIEU trong nhan anh VN (train/val) bang model thay YOLO11x COCO — thi nghiem y3 (2026-12-05).

    python scripts/19_fill_vn_labels.py --root /content/yolo --teacher yolo11x.pt --conf 0.5 [--skip-classes chair book]

Van de: anh VN thuong chi gan box cho VAT CHINH (anh "cup" co ghe, chai ma khong co box). YOLO coi vung
khong co box la NEN -> model hoc "ghe/chai = nen" -> recall chair/bottle/book tut. Script nay CHI THEM box:
  - teacher = YOLO11x COCO (80 lop, chi lay cac lop CLASSES), imgsz 960, conf >= --conf;
  - box chong (IoU >= --iou) voi box da co (bat ke lop) hay box vua them -> bo: nhan nguoi gan luon thang;
  - anh am / am kho (ten co 'neg') KHONG dong vao — co tinh khong co vat the;
  - CHI vn/labels/{train,val}. Tap test (real_calib / real_test) KHONG BAO GIO bi sua -> so lieu cong bang.
--skip-classes (y3-fill2, 2026-12-06): KHONG bu box cho cac lop nay. Lan y3-fill bu ca 9 lop: bottle / motorcycle /
umbrella tang nhung chair (F1 CV 0.77 -> 0.40) va book tut manh — "ghe"/"sach" theo chuan COCO cua YOLO11x (ghe xa,
bi che, gay sach tren ke) khac cach nhom gan nhan -> bo 2 lop nay khi bu.
Model chay that van la YOLO11s; YOLO11x chi dung offline de gan nhan (mien phi, ~5 phut tren T4).

Chay sau 11_merge_external.py (11 ghi lai vn/ moi lan -> chay lai 11 thi chay lai 19). Lan dau sao luu nhan
goc vao vn/labels_orig/<split>; chay lai thi luon bat dau tu ban goc (khong cong don).
Ra: nhan da bu (ghi de vn/labels/<split>) + <root>/fill_report.json (so box them theo lop).
"""
from __future__ import annotations

import argparse
import json
import shutil
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from snapget12 import CLASSES  # noqa: E402
from snapget12.yolo import (  # noqa: E402
    COCO80_IDS,
    fill_missing_boxes,
    list_images,
    read_yolo_labels,
    write_yolo_labels,
)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default="/content/yolo", help="output cua 11_merge_external.py")
    ap.add_argument("--teacher", default="yolo11x.pt", help="model COCO 80 lop dung de gan nhan")
    ap.add_argument("--conf", type=float, default=0.5, help="nguong tin cay cua teacher (cao = it nhan sai)")
    ap.add_argument("--iou", type=float, default=0.5)
    ap.add_argument("--imgsz", type=int, default=960)
    ap.add_argument("--batch", type=int, default=16)
    ap.add_argument("--splits", nargs="+", default=["train", "val"], choices=["train", "val"])
    ap.add_argument("--skip-classes", nargs="*", default=[], help="lop KHONG bu box, vd chair book")
    args = ap.parse_args()

    from ultralytics import YOLO

    root = Path(args.root)
    bad = set(args.skip_classes) - set(CLASSES)
    if bad:
        raise SystemExit(f"!! --skip-classes co lop la {sorted(bad)} (hop le: {CLASSES})")
    skip = {CLASSES.index(c) for c in args.skip_classes}
    teacher = YOLO(args.teacher)
    if len(teacher.model.names) != 80:
        raise SystemExit(f"!! {args.teacher} khong phai model 80 lop COCO")
    coco2ours = {cid: i for i, cid in enumerate(COCO80_IDS)}

    report: dict = {"teacher": args.teacher, "conf": args.conf, "iou": args.iou, "skipClasses": args.skip_classes,
                    "splits": {}}
    for split in args.splits:
        lab_dir, orig_dir = root / "vn" / "labels" / split, root / "vn" / "labels_orig" / split
        imgs = list_images(root / "vn" / "images" / split)
        if not imgs:
            print(f"[{split}] khong co anh VN -> bo qua")
            continue
        if not orig_dir.exists():
            shutil.copytree(lab_dir, orig_dir)
        todo = [p for p in imgs if "neg" not in p.stem.lower()]
        added_by_cls: Counter = Counter()
        n_changed = 0
        for i in range(0, len(todo), args.batch):
            chunk = todo[i : i + args.batch]
            results = teacher.predict([str(p) for p in chunk], imgsz=args.imgsz, conf=min(args.conf, 0.25),
                                      classes=COCO80_IDS, verbose=False)
            for p, r in zip(chunk, results):
                preds = [(coco2ours[int(c)], *map(float, xywh), float(s))
                         for c, xywh, s in zip(r.boxes.cls.tolist(), r.boxes.xywhn.tolist(), r.boxes.conf.tolist())
                         if coco2ours[int(c)] not in skip]
                existing = read_yolo_labels(orig_dir / f"{p.stem}.txt")
                boxes, added = fill_missing_boxes(existing, preds, args.conf, args.iou)
                write_yolo_labels(lab_dir / f"{p.stem}.txt", boxes)
                if added:
                    n_changed += 1
                    added_by_cls.update(CLASSES[b[0]] for b in boxes[len(existing):])
        report["splits"][split] = {"images": len(imgs), "skippedNeg": len(imgs) - len(todo), "imagesChanged": n_changed,
                                   "boxesAdded": sum(added_by_cls.values()), "byClass": dict(added_by_cls)}
        print(f"[{split}] {n_changed}/{len(todo)} anh duoc bu, them {sum(added_by_cls.values())} box: {dict(added_by_cls)}")

    # Ultralytics cache nhan theo thu muc cua file nhan DAU danh sach (thuong la coco/labels/train.cache, gom ca
    # anh VN) -> xoa het cache duoi root de lan train sau doc nhan moi
    for cache in root.rglob("*.cache"):
        cache.unlink()
    (root / "fill_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"OK -> {root / 'fill_report.json'}. Tiep: 13_train_yolo.py (y3)")


if __name__ == "__main__":
    main()
