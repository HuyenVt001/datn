"""
Lop vat the MODEL HOC — ten COCO chuan. THU TU o day = thu tu output cua model =
thu tu trong model_meta.json = `AI_MODEL_CLASSES` o server (server/src/common/constants.ts).

2026-11-27 (y2): train lai CHI 9 lop cua 6 quest y1 (QUEST_GROUPS ben duoi) — bo potted plant,
backpack, clock. Moi lop van GAN NHAN RIENG (cup va bottle la 2 lop); viec gop nhom chi xay ra
luc cham quest (pass neu bat ky lop nao trong nhom vuot nguong rieng).
y1 (12 lop, CLASSES_Y1) giu lai de doc du lieu/model cu.
2026-12-08 (fine-tune ft): THEM LAI clock (cuoi danh sach) va BO book (khong train nua) -> van 9 lop nhung KHAC
bo y2 (CLASSES_Y2). ONNX (1, 13, 8400); ai-service doc ten lop tu model_meta.json nen khong phai sua.
File diem cu cua 14 (scores_*.npz) khong luu ten lop -> doc thu tu lop tu thresholds.json cung thu muc.
"""

CLASSES = [
    "cup",
    "bottle",
    "chair",
    "laptop",
    "keyboard",
    "umbrella",
    "bicycle",
    "motorcycle",
    "clock",
]
# y2 (2026-11-27 -> 12-08): 9 lop co book, khong co clock — thu tu output cua y2-s / y3 dang deploy
CLASSES_Y2 = ["cup", "bottle", "book", "chair", "laptop", "keyboard", "umbrella", "bicycle", "motorcycle"]
# y1 (2026-11-23 -> 11-27): 12 lop — thu tu output cua y1 va chi so lop trong cac tap du lieu cu
CLASSES_Y1 = [
    "cup",
    "bottle",
    "book",
    "chair",
    "potted plant",
    "laptop",
    "keyboard",
    "backpack",
    "clock",
    "umbrella",
    "bicycle",
    "motorcycle",
]
DROPPED_CLASSES = [c for c in CLASSES_Y1 if c not in CLASSES]  # potted plant, backpack, book
CLASS_TO_IDX = {c: i for i, c in enumerate(CLASSES)}
NUM_CLASSES = len(CLASSES)

# Chuan hoa ImageNet — dung y het luc train, export va tren Space (model_meta.json)
IMAGENET_MEAN = [0.485, 0.456, 0.406]
IMAGENET_STD = [0.229, 0.224, 0.225]
INPUT_SIZE = 224

# 6 QUEST ra de (user chot 2026-11-27; bo book 2026-11-28; model bo lop book tu 2026-12-08) — KHOP `AI_QUEST_GROUPS` o server/src/common/constants.ts.
# Quest pass neu BAT KY lop nao trong nhom vuot nguong rieng (tang ti le pass, giam loai nham).
# "person" KHONG phai lop cua y1: model PHU YOLO11n COCO goc, diem = nguoi thu 2 sau NMS (>= 2 nguoi).
QUEST_GROUPS = {
    "bicycle": ["bicycle", "motorcycle"],
    "laptop": ["laptop", "keyboard"],
    "umbrella": ["umbrella"],
    "chair": ["chair"],
    "cup": ["cup", "bottle"],
    "clock": ["clock"],  # 2026-12-08: quest moi (chi danh gia o ml) — server CHUA ra de, them sau khi so lieu clock dat
    "person": ["person"],
}
EXTRA_CLASSES = ["person"]  # lop cua model phu (ngoai cac lop cua model chinh)
