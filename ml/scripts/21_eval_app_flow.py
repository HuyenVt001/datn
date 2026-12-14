"""
21 — Gia lap LUONG AI CUA APP tren anh dien thoai that (chi phan loai theo thu muc, KHONG can box) — 2026-12-08.

    python scripts/21_eval_app_flow.py --images /content/app_test --model-dir /content/y2_model \
        --hf-repo user/snapget-ai-model --out artifacts/app_eval/y2-s
    (--model-dir rong + --hf-repo = tai DUNG model dang deploy tu HF repo; hoac thu muc export cua 16)

Luong that: app chup -> JPEG -> Cloudinary (server chen w_640,h_640,c_limit,f_jpg,q_auto) -> server goi
ai-service POST /verify {targetClass, targetClasses = nhom lop cua quest} -> matched -> quest hoan thanh.
Script nay chay DUNG code /verify cua ml/ai-service/app.py (import truc tiep, khong viet lai):
  - anh -> xoay EXIF -> thu nho canh dai <= 640 (giu ti le) -> JPEG q80 (~ Cloudinary c_limit + q_auto);
  - model = thu muc export cua 16 (model.onnx + thresholds.json + model_meta.json), model phu person o <model-dir>/person/
    (thieu thi tai tu --hf-repo neu co, khong thi bo qua quest person);
  - nhom lop cua quest = QUEST_GROUPS (snapget12/classes.py, khop AI_QUEST_GROUPS cua server).

Cau truc thu muc anh (ten thu muc = key quest; anh trong thu muc LUON dung voi quest do):
    app_test/
      bicycle/   xe dap HOAC xe may        laptop/   laptop HOAC ban phim     umbrella/
      chair/                               cup/      coc HOAC chai
      person/    >= 2 nguoi
      none/      (tuy chon) anh KHONG co vat nao cua moi quest -> do "nhan nham" sach
Thu muc la (khong phai quest, vd clock/) -> bo qua. Thu muc rong / khong co -> bo qua quest do.

Chi so:
  - Ti le qua (= do chinh xac theo app): moi anh trong <quest>/ gui dung quest do -> matched?  Truot = "tu choi sai".
  - Nhan nham (none/): moi anh none/ gui lan luot TUNG quest -> matched = nhan nham.
  - Cheo (tham khao): anh <quest A>/ gui quest B. KHONG tinh la loi vi anh co the that su co vat cua B
    (anh coc co ghe) — xem danh sach anh trong app_eval_cross.csv de tu kiem tra.
Ra (--out): app_eval.json, app_eval.md (bang cho bao cao), app_eval_images.csv (tung anh), app_eval_cross.csv,
            fail/<quest>/ (ban sao anh bi tu choi sai, kem diem trong ten file) de xem lai.
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import os
import shutil
import sys
from pathlib import Path

ML = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ML))

from snapget12.classes import QUEST_GROUPS  # noqa: E402

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".heic", ".heif"}
NONE_DIR = "none"
API_KEY = "local-app-eval"


def cloudinary_like(path: Path, max_side: int, quality: int) -> bytes:
    """Anh goc -> bytes nhu ai-service nhan duoc: xoay EXIF, canh dai <= max_side (khong phong to), JPEG."""
    from PIL import Image, ImageOps

    if path.suffix.lower() in (".heic", ".heif"):
        from pillow_heif import register_heif_opener

        register_heif_opener()
    img = ImageOps.exif_transpose(Image.open(path)).convert("RGB")
    img.thumbnail((max_side, max_side), Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=quality)
    return buf.getvalue()


def load_service(model_dir: Path, hf_repo: str | None, overrides: str | None):
    """Import ml/ai-service/app.py voi env tro vao model local -> (module app, TestClient)."""
    os.environ["MODEL_DIR"] = str(model_dir)
    os.environ["MODEL_REPO"] = hf_repo or ""  # chi tai phan con thieu (vd person/) — model.onnx co san thi khong tai
    os.environ["API_KEY"] = API_KEY
    os.environ["ENABLE_LLM"] = "0"
    os.environ["THRESHOLD_OVERRIDES"] = overrides or ""
    sys.path.insert(0, str(ML / "ai-service"))
    import app as svc
    from fastapi.testclient import TestClient

    return svc, TestClient(svc.app)  # khong dung `with` -> khong chay lifespan (LLM)


def list_imgs(d: Path) -> list[Path]:
    return sorted(p for p in d.iterdir() if p.is_file() and p.suffix.lower() in IMAGE_EXTS) if d.is_dir() else []


def pct(v: float | None) -> str:
    return "-" if v is None else f"{100 * v:.1f}%"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--images", required=True, help="thu muc anh, moi thu muc con = 1 quest (+ none/)")
    ap.add_argument("--model-dir", required=True, help="thu muc export cua 16 (model.onnx, thresholds.json, model_meta.json)")
    ap.add_argument("--hf-repo", help="HF Model repo de tai model phu con thieu (vd person/)")
    ap.add_argument("--threshold-overrides", help='JSON nhu bien THRESHOLD_OVERRIDES cua Cloud Run, vd {"chair": 0.3}')
    ap.add_argument("--max-side", type=int, default=640, help="= Cloudinary w_640,h_640,c_limit")
    ap.add_argument("--quality", type=int, default=80, help="JPEG gui cho model (~ Cloudinary q_auto)")
    ap.add_argument("--no-cross", action="store_true", help="bo phan kiem tra cheo (nhanh hon)")
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    root, out = Path(args.images), Path(args.out)
    subdirs = sorted(p.name for p in root.iterdir() if p.is_dir()) if root.is_dir() else []
    unknown = [d for d in subdirs if d not in QUEST_GROUPS and d != NONE_DIR]
    if unknown:  # vd clock/ (khong phai quest cua y2) -> bo qua, khong tinh
        print(f"!! bo qua thu muc khong phai quest: {unknown} (quest: {list(QUEST_GROUPS)} + '{NONE_DIR}')")
    svc, client = load_service(Path(args.model_dir), args.hf_repo, args.threshold_overrides)
    if not svc.verifier.ready:
        raise SystemExit(f"!! khong nap duoc model chinh o {args.model_dir} (can model.onnx)")

    def ready(quest: str) -> bool:
        v = [svc.resolve_verifier(c) for c in QUEST_GROUPS[quest]]
        return all(x is not None and x.ready for x in v)

    quests = [q for q in QUEST_GROUPS if list_imgs(root / q)]
    skipped = [q for q in quests if not ready(q)]
    quests = [q for q in quests if q not in skipped]
    if skipped:
        print(f"!! bo qua quest {skipped}: model chua co lop nay (person can <model-dir>/person/ hoac --hf-repo)")
    if not quests:
        raise SystemExit("!! khong co quest nao de danh gia")
    none_imgs = list_imgs(root / NONE_DIR)
    print(f"Model {svc.verifier.model_version} | quest: {quests} | none/: {len(none_imgs)} anh")

    cache: dict[Path, bytes] = {}

    def verify(img: Path, quest: str) -> dict:
        if img not in cache:
            cache[img] = cloudinary_like(img, args.max_side, args.quality)
        svc.fetch_image = _fake_fetch(cache[img])  # route /verify goi fetch_image(url) -> tra anh local
        group = QUEST_GROUPS[quest]
        r = client.post("/verify", headers={"X-API-Key": API_KEY},
                        json={"imageUrl": "https://local/" + img.name, "targetClass": group[0], "targetClasses": group})
        if r.status_code != 200:
            raise SystemExit(f"!! /verify {img} ({quest}) -> HTTP {r.status_code}: {r.text}")
        return r.json()

    rows, cross, summary = [], [], {}
    for q in quests:
        imgs = list_imgs(root / q)
        ok, lat = 0, []
        for img in imgs:
            r = verify(img, q)
            ok += r["matched"]
            lat.append(r["latencyMs"])
            rows.append({"image": f"{q}/{img.name}", "quest": q, "kind": "positive", "matched": r["matched"],
                         "matchedClass": r["matchedClass"] or "", "score": r["score"], "threshold": r["threshold"],
                         "latencyMs": r["latencyMs"]})
            if not r["matched"]:
                dst = out / "fail" / q / f"{img.stem}__{r['score']:.2f}-thr{r['threshold']:.2f}{img.suffix}"
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(img, dst)
        fa = 0
        for img in none_imgs:
            r = verify(img, q)
            fa += r["matched"]
            rows.append({"image": f"{NONE_DIR}/{img.name}", "quest": q, "kind": "negative", "matched": r["matched"],
                         "matchedClass": r["matchedClass"] or "", "score": r["score"], "threshold": r["threshold"],
                         "latencyMs": r["latencyMs"]})
        summary[q] = {"classes": QUEST_GROUPS[q], "images": len(imgs), "passed": ok,
                      "passRate": round(ok / len(imgs), 4), "falseRejectRate": round(1 - ok / len(imgs), 4),
                      "noneImages": len(none_imgs), "falseAccepts": fa,
                      "falseAcceptRate": round(fa / len(none_imgs), 4) if none_imgs else None,
                      "medianLatencyMs": sorted(lat)[len(lat) // 2]}
        print(f"  {q:9s} qua {ok}/{len(imgs)} ({pct(ok / len(imgs))})"
              + (f" | nhan nham none/ {fa}/{len(none_imgs)}" if none_imgs else ""))

    if not args.no_cross:
        for src in quests:
            for img in list_imgs(root / src):
                for q in quests:
                    if q == src:
                        continue
                    r = verify(img, q)
                    if r["matched"]:
                        cross.append({"image": f"{src}/{img.name}", "askedQuest": q, "matchedClass": r["matchedClass"],
                                      "score": r["score"], "threshold": r["threshold"]})

    pos = [r for r in rows if r["kind"] == "positive"]
    neg = [r for r in rows if r["kind"] == "negative"]
    n_ok = sum(r["matched"] for r in pos)
    overall = {"positiveTrials": len(pos), "passed": n_ok, "passRate": round(n_ok / len(pos), 4),
               "macroPassRate": round(sum(s["passRate"] for s in summary.values()) / len(summary), 4),
               "negativeTrials": len(neg), "falseAccepts": sum(r["matched"] for r in neg),
               "falseAcceptRate": round(sum(r["matched"] for r in neg) / len(neg), 4) if neg else None,
               "crossMatches": None if args.no_cross else len(cross)}
    if neg:  # do chinh xac tren ca luot dung (qua dung) lan luot sai (chan dung)
        overall["accuracy"] = round((n_ok + len(neg) - overall["falseAccepts"]) / (len(pos) + len(neg)), 4)

    out.mkdir(parents=True, exist_ok=True)
    report = {"model": svc.verifier.model_version, "images": str(root), "skippedQuests": skipped,
              "preprocess": f"EXIF -> long side <= {args.max_side} -> JPEG q{args.quality}",
              "thresholdOverrides": args.threshold_overrides, "overall": overall, "quests": summary}
    (out / "app_eval.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    for name, data in (("app_eval_images.csv", rows), ("app_eval_cross.csv", cross)):
        with open(out / name, "w", newline="", encoding="utf-8") as fh:
            if data:
                w = csv.DictWriter(fh, fieldnames=list(data[0]))
                w.writeheader()
                w.writerows(data)

    md = [f"# Giả lập luồng AI của app — model `{report['model']}`", "",
          f"Ảnh điện thoại thật, xử lý như trong app: {report['preprocess']} (≈ Cloudinary), chấm bằng đúng code "
          "`/verify` của ai-service (quest pass khi bất kỳ lớp nào trong nhóm vượt ngưỡng).", "",
          "| Quest | Lớp chấp nhận | Ảnh | Qua | Tỉ lệ qua | Từ chối sai | Nhận nhầm (none/) |",
          "|---|---|---|---|---|---|---|"]
    for q, s in summary.items():
        fa = f"{s['falseAccepts']}/{s['noneImages']} ({pct(s['falseAcceptRate'])})" if s["noneImages"] else "-"
        md.append(f"| {q} | {' / '.join(s['classes'])} | {s['images']} | {s['passed']} | {pct(s['passRate'])} | "
                  f"{pct(s['falseRejectRate'])} | {fa} |")
    md.append(f"| **Tổng** | | {overall['positiveTrials']} | {overall['passed']} | **{pct(overall['passRate'])}** "
              f"(TB quest {pct(overall['macroPassRate'])}) | {pct(1 - overall['passRate'])} | "
              f"{pct(overall['falseAcceptRate']) if neg else '-'} |")
    if "accuracy" in overall:
        md += ["", f"**Độ chính xác** (cho qua ảnh đúng + chặn ảnh none/, {len(pos) + len(neg)} lượt): "
                   f"**{pct(overall['accuracy'])}**"]
    if skipped:
        md += ["", f"> Bỏ qua quest {', '.join(skipped)}: chưa có model cho lớp này."]
    if not args.no_cross:
        md += ["", f"> Kiểm tra chéo (tham khảo, không tính lỗi): {len(cross)} lượt ảnh của quest khác được cho qua — "
                   "xem `app_eval_cross.csv` (nhiều ảnh thật sự chứa vật của quest đó)."]
    (out / "app_eval.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    print("\n" + "\n".join(md))
    print(f"\nOK -> {out} (anh bi tu choi sai: {out / 'fail'})")


def _fake_fetch(data: bytes):
    async def fetch(_url: str) -> bytes:
        return data

    return fetch


if __name__ == "__main__":
    main()
