export type MaterialId = string;

export interface MaterialConfig {
  id: MaterialId;
  name: string;
  shortName: string;
  description: string;
  /** Giá nhập 1 xấp từ đơn hàng chuẩn (VNĐ) */
  packPriceVnd: number;
  /** Số tờ trong 1 xấp (có thể điều chỉnh trực tiếp trên bảng giá) */
  defaultSheetsPerPack: number;
  /** Chi phí mực Epson L8050 ước tính trên mỗi tờ A4 (VNĐ) */
  defaultInkCostPerSheetVnd: number;
  /** Cấu hình đề xuất khi in trên Epson L8050 */
  printerProfile: string;
  /** Vật tư do người dùng tự thêm */
  isCustom?: boolean;
}

export type PresetCategory = 'id-photo' | 'photo' | 'sticker' | 'custom';

export interface SizePreset {
  id: string;
  label: string;
  widthMm: number;
  heightMm: number;
  category: PresetCategory;
  note?: string;
}

export type OrientationMode = 'auto' | 'portrait' | 'landscape';

export type PhotoFitMode = 'cover' | 'contain';

export type GridLayoutMode = 'center-grid' | 'equal-cells';

export interface GridConfig {
  /** Kích thước ảnh mục tiêu (mm) */
  photoWidthMm: number;
  photoHeightMm: number;
  /** Khe hở cắt tối thiểu giữa các ảnh (mm), mặc định 3mm */
  gutterMm: number;
  /** Lề an toàn 4 cạnh của Epson L8050 (mm), mặc định 5mm */
  safeMarginMm: number;
  /** Chế độ xoay ảnh để tối ưu số lượng trên tờ A4 */
  orientation: OrientationMode;
  /** Cách phân bố các ô trên tờ A4 */
  layoutMode?: GridLayoutMode;
  /** Cho phép ghép vừa đứng vừa xoay ngang (dồn đầu giấy + tận dụng phần dư) để tối đa số tấm Photobooth trên 1 tờ A4 */
  allowMixedOrientation?: boolean;
}

export interface GridCell {
  index: number;
  row: number;
  col: number;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  /** Ô này đang được xoay 90° trên tờ giấy hay không (hỗ trợ ghép xen kẽ dọc + ngang) */
  rotated?: boolean;
}

export interface GridLayout {
  sheetWidthMm: number;
  sheetHeightMm: number;
  printableWidthMm: number;
  printableHeightMm: number;
  safeMarginMm: number;
  gutterMm: number;
  layoutMode: GridLayoutMode;
  cols: number;
  rows: number;
  perSheet: number;
  cellWidthMm: number;
  cellHeightMm: number;
  /** Kích thước mỗi ô chia trên vùng in (bằng cell khi center-grid, bằng vùng in / cols,rows khi equal-cells) */
  slotWidthMm: number;
  slotHeightMm: number;
  rotated: boolean;
  /** True nếu trên cùng 1 tờ có cả tấm đặt dọc lẫn tấm xoay ngang */
  isMixedOrientation?: boolean;
  gridWidthMm: number;
  gridHeightMm: number;
  originXMm: number;
  originYMm: number;
  cells: GridCell[];
  /** Tỷ lệ sử dụng diện tích vùng in (%) */
  areaEfficiencyPct: number;
}

export interface CutLineSegment {
  orientation: 'vertical' | 'horizontal';
  /** Tọa độ trục chính (mm): x với đường dọc, y với đường ngang */
  positionMm: number;
  /** Điểm đầu và cuối theo trục vuông góc (mm) */
  startMm: number;
  endMm: number;
  /** Vai trò của đường cắt */
  role: 'cell-start' | 'cell-end';
}

export interface CutLineSpec {
  /** Đường dọc chạy từ mép trên (0) xuống mép dưới (297mm) */
  verticalPositionsMm: number[];
  /** Đường ngang chạy từ mép trái (0) sang mép phải (210mm) */
  horizontalPositionsMm: number[];
  segments: CutLineSegment[];
  color: string;
  /** Độ dày nét ở 300 DPI (px) */
  lineWidthPx300Dpi: number;
}

export type QualityLevel = 'ok' | 'warning' | 'critical';

export type EnhanceMethod = 'upscalerjs' | 'unsharp-x2' | 'realesrgan-local';

export type StandardFrameAssignMode = 'single' | 'cycle' | 'manual';

export interface PhotoItem {
  id: string;
  name: string;
  relativePath: string;
  /** Preset gợi ý từ tên thư mục con (ví dụ '4x6', '6x9') */
  detectedPresetId?: string;
  originalUrl: string;
  enhancedUrl?: string;
  activeUrl: string;
  originalWidth: number;
  originalHeight: number;
  width: number;
  height: number;
  /** Số bản in của ảnh này */
  copies: number;
  /** Độ lệch crop ngang [-1, 1], 0 là chính giữa */
  panX: number;
  /** Độ lệch crop dọc [-1, 1], 0 là chính giữa */
  panY: number;
  /** Hệ số phóng to vùng crop (>= 1) */
  zoom: number;
  /** Xoay thủ công thêm cho ảnh (độ) */
  rotationDeg: 0 | 90 | 180 | 270;
  isEnhanced: boolean;
  enhanceMethod?: EnhanceMethod;
  isEnhancing?: boolean;
  /** Frame riêng cho ảnh này ở chế độ In ảnh thường ('none' = không ghép Frame) */
  standardFrameId?: string;
}

export interface DpiAssessment {
  dpi: number;
  level: QualityLevel;
  label: string;
}

export interface SheetPlacement {
  cell: GridCell;
  photo: PhotoItem;
  copyIndex: number;
  globalIndex: number;
  giftId?: string;
}

export interface ManualGiftPlacement {
  id: string;
  sheetIndex: number;
  photoId: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  rotated?: boolean;
}

export interface SheetLayout {
  sheetIndex: number;
  totalSheets: number;
  grid: GridLayout;
  placements: SheetPlacement[];
}

export interface PricingSettings {
  sheetsPerPack: number;
  inkCostPerSheetVnd: number;
  /** Hệ số nhân giá bán lẻ trên giá vốn (ví dụ 2.5) */
  retailMultiplier: number;
  /** Phí sàn Shopee (%) để tính giá bán sau phí */
  shopeeFeePct: number;
  /** Làm tròn lên tờ nguyên khi tính tiền cho khách hay tính theo % tờ lẻ */
  chargePartialSheetExact: boolean;
}

export interface QuoteResult {
  totalPhotos: number;
  perSheet: number;
  totalSheetsPhysical: number;
  fullSheets: number;
  remainderPhotos: number;
  partialSheetRatio: number;
  billedSheets: number;
  paperCostPerSheetVnd: number;
  sheetCostVnd: number;
  totalCostVnd: number;
  retailPriceVnd: number;
  shopeePriceVnd: number;
  retailProfitVnd: number;
  shopeeNetProfitVnd: number;
  quoteMessage: string;
}

export type CloudSyncStatus =
  | 'connecting'
  | 'connected'
  | 'needs-setup'
  | 'error';

export interface SavedQuoteRecord {
  id: string;
  customerName: string;
  materialName: string;
  sizeLabel: string;
  totalPhotos: number;
  perSheet: number;
  billedSheets: number;
  totalCostVnd: number;
  retailPriceVnd: number;
  shopeePriceVnd: number;
  quoteMessage: string;
  createdAt: number;
}

export type AppMode = 'standard' | 'photobooth';

export type PhotoboothSlotPreset = 'strip-4' | 'strip-3' | 'grid-2x2' | 'single-1' | 'custom-grid';

export type PhotoboothOverlayMode = 'under-frame' | 'over-frame';

export type PhotoboothViewMode = 'frame' | 'a4';

export type PhotoboothSlotShape =
  | 'rect'
  | 'rounded'
  | 'ellipse';

export interface PhotoboothSlotRect {
  /** Tọa độ chuẩn hóa [0..1] bên trong Frame */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Hình dáng ô ảnh (mặc định 'rect' — hỗ trợ bo góc, tròn/oval) */
  shape?: PhotoboothSlotShape;
  /** Độ bo góc chuẩn hóa theo cạnh ngắn [0..0.5] khi shape = 'rounded' */
  borderRadius?: number;
}

export interface PhotoboothSlotArea {
  top: number;
  bottom: number;
  left: number;
  right: number;
  gapX: number;
  gapY: number;
}

export interface PhotoboothFrame {
  id: string;
  name: string;
  slotPreset: PhotoboothSlotPreset;
  /** Số ảnh trong 1 tấm frame */
  slotCount: number;
  /** Kích thước vật lý 1 tấm photobooth (mm) — tỷ lệ tự khớp theo ảnh Frame tải lên */
  widthMm: number;
  heightMm: number;
  /** Kích thước pixel gốc của file Frame */
  pixelWidth?: number;
  pixelHeight?: number;
  /** Danh sách tọa độ từng ô ảnh (tự động phát hiện từ lỗ trong suốt hoặc chia lưới) */
  customSlots?: PhotoboothSlotRect[];
  /** Đã khóa vị trí các ô ảnh sau khi tự khoanh vùng hoặc căn chỉnh thủ công */
  slotsLocked?: boolean;
  /** Nguồn xác định tọa độ ô ảnh */
  slotDetectionMethod?: 'alpha' | 'opaque' | 'grid' | 'manual';
  gridRows?: number;
  gridCols?: number;
  slotArea?: PhotoboothSlotArea;
  /** Ảnh nằm dưới Frame (Frame ở trên) hay đè lên ô Frame */
  overlayMode?: PhotoboothOverlayMode;
  /** Tự đục lỗ trong suốt theo tọa độ các ô khi ảnh Frame là nền đặc (chưa có alpha) */
  punchSlotsOnOpaqueFrame?: boolean;
  /** Màu nền frame */
  backgroundColor: string;
  /** Màu chữ */
  textColor: string;
  /** Màu viền trang trí bên trong (tùy chọn) */
  accentColor?: string;
  /** Ảnh Frame do người dùng tải lên (Data URL) */
  overlayImageUrl?: string;
  isCustom?: boolean;
}

export type PhotoboothPrintMode = 'single' | 'multi';

export type GiftSizePresetId = 'auto' | '6x9' | '4x6' | '3x4' | '2x3' | 'custom';

export interface PhotoboothGiftConfig {
  enabled: boolean;
  sizePresetId: GiftSizePresetId;
  widthMm: number;
  heightMm: number;
  /** Số ảnh tặng tối đa trên mỗi tờ A4 (0 = tự lấp đầy chỗ trống) */
  maxPerSheet: number;
}

export interface PhotoboothCardSpec {
  id: string;
  frameId: string;
  copies: number;
  /** Danh sách ID ảnh gán riêng cho từng ô của tấm này (null = lấy ảnh tiếp theo không trùng) */
  slotPhotoIds?: (string | null)[];
}

export interface PhotoboothCardPlacement {
  cell: GridCell;
  cardIndex: number;
  /** Danh sách ảnh gán vào từng ô (0..slotCount-1) của card này */
  slotPhotos: (PhotoItem | null)[];
  frame: PhotoboothFrame;
  specId?: string;
}

export interface PhotoboothSheetLayout {
  sheetIndex: number;
  totalSheets: number;
  grid: GridLayout;
  cards: PhotoboothCardPlacement[];
  /** Các ảnh tặng khách được tự động chèn vào vùng giấy thừa trên tờ A4 này */
  giftPlacements?: SheetPlacement[];
  /** Các khoảng giấy trống còn lại có thể kéo thả thêm ảnh tặng */
  remainingFreeRects?: {
    x: number;
    y: number;
    width: number;
    height: number;
  }[];
}
