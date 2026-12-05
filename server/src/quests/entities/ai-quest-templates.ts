import { AI_QUEST_CLASSES, AiQuestClass } from '../../common/constants';

/**
 * Cau quest AI — NGUON CHINH (user chot 2026-08-16 bo LLM sinh quest: AI chi lam
 * nhiem vu XAC MINH ANH, noi dung quest lay tu day). Van dong thoi la duong
 * FALLBACK neu sau nay bat lai LLM (`source: 'LLM' | 'FALLBACK'` van giu).
 *
 * 2026-12-05 (user chot): MOI QUEST CHI 1 CAU, ra de TRUC TIEP dung cac lop duoc chap nhan
 * ("Take a photo of a bicycle or motorbike"). Bo cac cau co noi dung phu (boi canh, goc chup,
 * "dang dung", "o quan cafe"...) vi YOLO chi phat hien VAT THE, khong cham duoc noi dung phu
 * -> user lam dung vat the nhung sai boi canh van qua = de khong trung thuc.
 * 6 quest x 1 cau (2026-11-28 bo book). Quest `person` = anh co >= 2 nguoi.
 * Tieng Anh, bat dau bang "Take a photo" hoac "Snap a photo", <= AI_QUEST_CONTENT_MAX ky tu.
 * Giu kieu mang (readonly string[]) de pickFallbackQuest/LLM khong phai doi.
 */
export const AI_QUEST_TEMPLATES: Record<AiQuestClass, readonly string[]> = {
  bicycle: ['Take a photo of a bicycle or motorbike'],
  laptop: ['Take a photo of a laptop or keyboard'],
  umbrella: ['Take a photo of an umbrella'],
  chair: ['Take a photo of a chair'],
  cup: ['Take a photo of a cup or bottle'],
  person: ['Snap a photo with your friend'],
};

/** Hash xac dinh (djb2) — chon lop/template theo ngay ma khong can luu state. */
export function seededIndex(seed: string, size: number): number {
  let hash = 5381;
  for (let i = 0; i < seed.length; i++) {
    hash = ((hash << 5) + hash + seed.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % size;
}

/**
 * Chon quest cho 1 ngay: lop seed theo ngay (bo qua `avoid` — vat the cua cac ngay
 * gan nhat), template seed theo ngay + lop. Cung input -> cung output (2 instance
 * server goi dong thoi van chon giong nhau).
 */
export function pickFallbackQuest(
  date: string,
  avoid: readonly string[] = [],
): { targetClass: AiQuestClass; content: string } {
  const candidates = AI_QUEST_CLASSES.filter((c) => !avoid.includes(c));
  const pool = candidates.length > 0 ? candidates : [...AI_QUEST_CLASSES];
  const targetClass = pool[seededIndex(date, pool.length)];
  const templates = AI_QUEST_TEMPLATES[targetClass];
  const content = templates[seededIndex(`${date}:${targetClass}`, templates.length)];
  return { targetClass, content };
}
