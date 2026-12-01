import type { SizePreset } from '../types';

/** Khổ giấy A4 chuẩn (mm) */
export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;

/** Chuẩn xuất PDF 300 DPI tương ứng 210 x 297 mm */
export const PRINT_DPI = 300;
export const A4_WIDTH_PX = 2480;
export const A4_HEIGHT_PX = 3508;

/** Lề an toàn mặc định của Epson L8050 (mm) -> vùng xếp ảnh tối đa 200 x 287 mm */
export const DEFAULT_SAFE_MARGIN_MM = 5;

/** Khe hở cắt mặc định (mm) */
export const DEFAULT_GUTTER_MM = 3;
export const MIN_GUTTER_MM = 0;
export const MAX_GUTTER_MM = 5;

/** Thông số đường line cắt chuẩn ở 300 DPI */
export const CUT_LINE_COLOR = '#9E9E9E';
export const CUT_LINE_WIDTH_PX_300DPI = 1;

/** Ngưỡng DPI cảnh báo chất lượng ảnh (Giai đoạn 4) */
export const DPI_WARNING_THRESHOLD = 200;
export const DPI_CRITICAL_THRESHOLD = 150;

export const SIZE_PRESETS: SizePreset[] = [
  {
    id: '2x3',
    label: '2 × 3 cm',
    widthMm: 20,
    heightMm: 30,
    category: 'id-photo',
    note: 'Ảnh thẻ mini / bằng lái',
  },
  {
    id: '3x4',
    label: '3 × 4 cm',
    widthMm: 30,
    heightMm: 40,
    category: 'id-photo',
    note: 'Ảnh thẻ hồ sơ phổ thông',
  },
  {
    id: '4x6',
    label: '4 × 6 cm',
    widthMm: 40,
    heightMm: 60,
    category: 'id-photo',
    note: 'Ảnh thẻ hộ chiếu / visa',
  },
  {
    id: '6x9',
    label: '6 × 9 cm',
    widthMm: 60,
    heightMm: 90,
    category: 'photo',
    note: 'Ảnh ví / Polaroid mini',
  },
  {
    id: '10x15',
    label: '10 × 15 cm',
    widthMm: 100,
    heightMm: 150,
    category: 'photo',
    note: 'Ảnh kỷ niệm khổ phổ thông',
  },
  {
    id: 'tem-2x2',
    label: 'Tem 2 × 2 cm',
    widthMm: 20,
    heightMm: 20,
    category: 'sticker',
    note: 'Tem vuông dán sản phẩm',
  },
  {
    id: '9x12',
    label: '9 × 12 cm',
    widthMm: 90,
    heightMm: 120,
    category: 'photo',
    note: 'Ảnh khung vừa',
  },
  {
    id: '89x127',
    label: '3.5 × 5" (9×13)',
    widthMm: 89,
    heightMm: 127,
    category: 'photo',
    note: 'Tỷ lệ 10:7 · 1051 × 1500 px @ 300 DPI',
  },
  {
    id: '13x18',
    label: '13 × 18 cm',
    widthMm: 130,
    heightMm: 180,
    category: 'photo',
    note: 'Ảnh cỡ lớn (tương đương 5 × 7")',
  },
  {
    id: '152x203',
    label: '6 × 8" (15×20)',
    widthMm: 152,
    heightMm: 203,
    category: 'photo',
    note: 'Tỷ lệ 4:3 · 1795 × 2398 px @ 300 DPI',
  },
  {
    id: '203x254',
    label: '8 × 10" (20×25)',
    widthMm: 203,
    heightMm: 254,
    category: 'photo',
    note: 'Tỷ lệ 5:4 · Cần lề 0–3 mm (tràn viền)',
  },
  {
    id: 'a6',
    label: 'Khổ A6',
    widthMm: 105,
    heightMm: 148,
    category: 'photo',
    note: '4.13 × 5.83" · 1240 × 1748 px @ 300 DPI',
  },
  {
    id: 'a5',
    label: 'Khổ A5',
    widthMm: 148,
    heightMm: 210,
    category: 'photo',
    note: '5.83 × 8.27" · 1748 × 2480 px @ 300 DPI',
  },
  {
    id: 'a4',
    label: 'Khổ A4',
    widthMm: 210,
    heightMm: 297,
    category: 'photo',
    note: '8.27 × 11.69" · Toàn tờ A4 (lề 0 mm)',
  },
];

export const DEFAULT_PRESET_ID = '6x9';
