import type {
  MaterialConfig,
  PricingSettings,
  QuoteResult,
  SizePreset,
} from '../types';

function roundToThousand(amount: number): number {
  return Math.round(amount / 1000) * 1000;
}

export function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString('vi-VN')}đ`;
}

/**
 * Engine báo giá tự động theo vật tư Epson L8050, số tờ nguyên + % tờ lẻ cuối.
 */
export function calculateQuote(params: {
  totalPhotos: number;
  perSheet: number;
  material: MaterialConfig;
  sizeLabel: string;
  preset?: SizePreset;
  settings: PricingSettings;
}): QuoteResult {
  const { totalPhotos, perSheet, material, sizeLabel, settings } = params;

  const safeSheetsPerPack = Math.max(1, settings.sheetsPerPack || 1);
  const paperCostPerSheetVnd = material.packPriceVnd / safeSheetsPerPack;
  const sheetCostVnd = paperCostPerSheetVnd + Math.max(0, settings.inkCostPerSheetVnd);

  if (totalPhotos <= 0 || perSheet <= 0) {
    return {
      totalPhotos: 0,
      perSheet,
      totalSheetsPhysical: 0,
      fullSheets: 0,
      remainderPhotos: 0,
      partialSheetRatio: 0,
      billedSheets: 0,
      paperCostPerSheetVnd,
      sheetCostVnd,
      totalCostVnd: 0,
      retailPriceVnd: 0,
      shopeePriceVnd: 0,
      retailProfitVnd: 0,
      shopeeNetProfitVnd: 0,
      quoteMessage: 'Chưa có ảnh để lập báo giá.',
    };
  }

  const totalSheetsPhysical = Math.ceil(totalPhotos / perSheet);
  const fullSheets = Math.floor(totalPhotos / perSheet);
  const remainderPhotos = totalPhotos % perSheet;
  const partialSheetRatio =
    remainderPhotos > 0 ? Math.round((remainderPhotos / perSheet) * 1000) / 1000 : 0;

  const billedSheets = settings.chargePartialSheetExact
    ? fullSheets + partialSheetRatio
    : totalSheetsPhysical;

  const totalCostVnd = Math.round(billedSheets * sheetCostVnd);

  const multiplier = Math.max(1, settings.retailMultiplier || 1);
  const retailPriceVnd = roundToThousand(totalCostVnd * multiplier);

  const feeRatio = Math.min(0.5, Math.max(0, (settings.shopeeFeePct || 0) / 100));
  const shopeePriceVnd =
    feeRatio < 1
      ? roundToThousand(retailPriceVnd / (1 - feeRatio))
      : retailPriceVnd;

  const retailProfitVnd = retailPriceVnd - totalCostVnd;
  const shopeeNetProfitVnd =
    Math.round(shopeePriceVnd * (1 - feeRatio)) - totalCostVnd;

  const quoteMessage = [
    `📸 BÁO GIÁ IN ẢNH CHUẨN`,
    `• Chất liệu: ${material.name}`,
    `• Kích thước: ${sizeLabel}`,
    `• Số lượng: ${totalPhotos} ảnh`,
    `• Tổng thanh toán: ${formatVnd(retailPriceVnd)}`,
  ].join('\n');

  return {
    totalPhotos,
    perSheet,
    totalSheetsPhysical,
    fullSheets,
    remainderPhotos,
    partialSheetRatio,
    billedSheets,
    paperCostPerSheetVnd,
    sheetCostVnd,
    totalCostVnd,
    retailPriceVnd,
    shopeePriceVnd,
    retailProfitVnd,
    shopeeNetProfitVnd,
    quoteMessage,
  };
}
