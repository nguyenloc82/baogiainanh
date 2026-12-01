import type { FormEventHandler } from 'react';
import { NumberField } from './ui/NumberField';

interface MaterialFormProps {
  mode: 'add' | 'edit';
  name: string;
  packPriceVnd: number;
  sheetsPerPack: number;
  inkCostPerSheetVnd: number;
  onNameChange: (val: string) => void;
  onPackPriceChange: (val: number) => void;
  onSheetsPerPackChange: (val: number) => void;
  onInkCostChange: (val: number) => void;
  onCancel?: () => void;
  onSubmit: FormEventHandler<HTMLFormElement>;
}

/**
 * Form dùng chung cho Thêm mới & Sửa vật tư in trong sidebar.
 */
export function MaterialForm({
  mode,
  name,
  packPriceVnd,
  sheetsPerPack,
  inkCostPerSheetVnd,
  onNameChange,
  onPackPriceChange,
  onSheetsPerPackChange,
  onInkCostChange,
  onCancel,
  onSubmit,
}: MaterialFormProps) {
  return (
    <form
      onSubmit={onSubmit}
      className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-2"
    >
      {mode === 'add' && (
        <div className="text-xs font-bold text-slate-800">Thêm vật liệu mới</div>
      )}
      <input
        type="text"
        required
        placeholder={
          mode === 'add' ? 'Tên vật tư (VD: Giấy lụa mờ 260g)' : 'Tên vật tư'
        }
        value={name}
        onChange={(e) => onNameChange(e.target.value)}
        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium focus:border-slate-500 focus:outline-none"
      />
      <div className="grid grid-cols-3 gap-1.5">
        <NumberField
          label="Giá xấp (đ)"
          min={0}
          max={10_000_000}
          step={500}
          fallback={0}
          value={packPriceVnd}
          onChangeValue={onPackPriceChange}
        />
        <NumberField
          label="Tờ / xấp"
          min={1}
          max={500}
          fallback={1}
          round
          value={sheetsPerPack}
          onChangeValue={onSheetsPerPackChange}
        />
        <NumberField
          label="Mực/tờ (đ)"
          min={0}
          max={1_000_000}
          step={100}
          fallback={0}
          value={inkCostPerSheetVnd}
          onChangeValue={onInkCostChange}
        />
      </div>
      {mode === 'edit' && onCancel ? (
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onCancel}
            className="py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold"
          >
            Hủy
          </button>
          <button
            type="submit"
            className="py-1.5 rounded-lg bg-slate-700 hover:bg-slate-800 text-white text-xs font-bold"
          >
            Lưu thay đổi
          </button>
        </div>
      ) : (
        <button
          type="submit"
          className="w-full py-1.5 rounded-lg bg-slate-700 hover:bg-slate-800 text-white text-xs font-bold transition-colors"
        >
          Lưu &amp; Chọn vật tư này
        </button>
      )}
    </form>
  );
}
