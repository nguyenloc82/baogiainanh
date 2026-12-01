import { useRef, useState, type ReactNode } from 'react';
import { Upload } from 'lucide-react';

type DropzoneTone = 'slate' | 'pink' | 'sky';

const DROPZONE_TONES: Record<
  DropzoneTone,
  { idle: string; dragging: string }
> = {
  slate: {
    idle: 'border-slate-300 bg-slate-50/70 hover:bg-slate-100/70 text-slate-700',
    dragging: 'border-slate-600 bg-slate-100 text-slate-900',
  },
  pink: {
    idle: 'border-pink-300 bg-pink-50/40 hover:bg-pink-50 text-pink-700',
    dragging: 'border-pink-600 bg-pink-100/70 text-pink-800',
  },
  sky: {
    idle: 'border-sky-300 bg-sky-50/40 hover:bg-sky-50 text-sky-700',
    dragging: 'border-sky-500 bg-sky-100/80 text-sky-800',
  },
};

interface FileDropzoneButtonProps {
  onFilesSelected: (files: File[]) => void | Promise<void>;
  accept?: string;
  multiple?: boolean;
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  tone?: DropzoneTone;
  className?: string;
}

/**
 * Nút kéo-thả & chọn file tái sử dụng (tự quản lý trạng thái drag và input ẩn).
 */
export function FileDropzoneButton({
  onFilesSelected,
  accept = 'image/png,image/jpeg,image/webp,image/*',
  multiple = true,
  title,
  subtitle,
  icon,
  tone = 'slate',
  className = '',
}: FileDropzoneButtonProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const toneClass = DROPZONE_TONES[tone];

  return (
    <>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(true);
        }}
        onDragLeave={(e) => {
          e.stopPropagation();
          setIsDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(false);
          const dropped = Array.from(e.dataTransfer.files ?? []);
          if (dropped.length > 0) {
            void onFilesSelected(dropped);
          }
        }}
        className={`w-full flex flex-col items-center justify-center gap-0.5 px-3 py-2.5 rounded-xl border-2 border-dashed text-xs font-semibold transition-colors ${
          isDragging ? toneClass.dragging : toneClass.idle
        } ${className}`}
      >
        <span className="inline-flex items-center gap-1.5">
          {icon ?? <Upload className="w-4 h-4" />}
          {title}
        </span>
        {subtitle && (
          <span className="text-[10px] font-normal text-slate-500">
            {subtitle}
          </span>
        )}
      </button>
      <input
        ref={inputRef}
        type="file"
        multiple={multiple}
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          if (picked.length > 0) {
            void onFilesSelected(picked);
          }
          e.target.value = '';
        }}
      />
    </>
  );
}
