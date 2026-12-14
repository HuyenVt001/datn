"""
snapget12 — bo cong cu train/danh gia model xac minh anh y2 (YOLO11s 9 lop) cho AI Daily Quest.

Import chinh:
    from snapget12 import CLASSES, QUEST_GROUPS
(metrics/yolo khong can torch, tru slice_coco_head.)
"""
from .classes import CLASSES, CLASSES_Y1, DROPPED_CLASSES, CLASS_TO_IDX, NUM_CLASSES, QUEST_GROUPS

__all__ = ["CLASSES", "CLASSES_Y1", "DROPPED_CLASSES", "CLASS_TO_IDX", "NUM_CLASSES", "QUEST_GROUPS"]
