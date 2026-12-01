import type { MaterialConfig, MaterialId } from '../types';

/**
 * Thông số vật tư chuẩn theo giá vốn thực tế cho máy in Epson L8050.
 * - Kodak 270g: 14.000đ / xấp
 * - Decal đế trắng: 21.000đ / xấp
 * - Decal đế trong: 19.000đ / xấp
 */
export const MATERIALS: MaterialConfig[] = [
  {
    id: 'kodak-270g',
    name: 'Giấy ảnh Kodak RC Glossy 270g',
    shortName: 'Kodak 270g',
    description: 'Giấy ảnh bóng chuyên dụng dày 270gsm, lên màu chuẩn Epson L8050.',
    packPriceVnd: 14000,
    defaultSheetsPerPack: 20,
    defaultInkCostPerSheetVnd: 1500,
    printerProfile: 'Epson Premium Glossy · High · Tắt High Speed',
  },
  {
    id: 'decal-white',
    name: 'Decal ảnh đế trắng A4',
    shortName: 'Decal đế trắng',
    description: 'Decal nhựa/giấy nền trắng bám mực tốt, bóc dán trực tiếp.',
    packPriceVnd: 21000,
    defaultSheetsPerPack: 20,
    defaultInkCostPerSheetVnd: 1500,
    printerProfile: 'Epson Photo Paper Glossy · High · Actual Size 100%',
  },
  {
    id: 'decal-clear',
    name: 'Decal ảnh đế trong A4',
    shortName: 'Decal đế trong',
    description: 'Decal trong suốt dán ly, hộp, bao bì sản phẩm.',
    packPriceVnd: 19000,
    defaultSheetsPerPack: 20,
    defaultInkCostPerSheetVnd: 1500,
    printerProfile: 'Epson Photo Paper Glossy · High · Actual Size 100%',
  },
];

export const MATERIAL_MAP: Record<MaterialId, MaterialConfig> = MATERIALS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<MaterialId, MaterialConfig>
);

export const DEFAULT_MATERIAL_ID: MaterialId = 'kodak-270g';

const CUSTOM_MATERIALS_STORAGE_KEY = 'print-layout-a4-pro.custom-materials.v1';
const MATERIALS_STORAGE_KEY = 'print-layout-a4-pro.materials.v2';

function isValidMaterial(item: unknown): item is MaterialConfig {
  if (!item || typeof item !== 'object') return false;
  const candidate = item as Partial<MaterialConfig>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.shortName === 'string' &&
    typeof candidate.packPriceVnd === 'number'
  );
}

export function loadStoredMaterials(): MaterialConfig[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return MATERIALS.map((m) => ({ ...m }));
  }
  try {
    const rawV2 = window.localStorage.getItem(MATERIALS_STORAGE_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2);
      if (Array.isArray(parsed)) {
        const valid = parsed.filter(isValidMaterial);
        if (valid.length > 0) return valid;
      }
    }

    // Di chuyển dữ liệu vật tư tự thêm từ v1 nếu có
    const rawV1 = window.localStorage.getItem(CUSTOM_MATERIALS_STORAGE_KEY);
    if (rawV1) {
      const parsedV1 = JSON.parse(rawV1);
      if (Array.isArray(parsedV1)) {
        const validV1 = parsedV1.filter(isValidMaterial);
        if (validV1.length > 0) {
          return [...MATERIALS.map((m) => ({ ...m })), ...validV1];
        }
      }
    }
  } catch {
    // Bỏ qua lỗi đọc localStorage
  }
  return MATERIALS.map((m) => ({ ...m }));
}

export function saveStoredMaterials(materials: MaterialConfig[]): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(MATERIALS_STORAGE_KEY, JSON.stringify(materials));
  } catch {
    // Bỏ qua nếu trình duyệt chặn lưu localStorage
  }
}

export function resetStoredMaterials(): MaterialConfig[] {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(MATERIALS_STORAGE_KEY);
      window.localStorage.removeItem(CUSTOM_MATERIALS_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  return MATERIALS.map((m) => ({ ...m }));
}
