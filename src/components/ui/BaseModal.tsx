import { useEffect, type DragEventHandler, type FormEventHandler, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface BaseModalProps {
  isOpen?: boolean;
  onClose: () => void;
  icon?: ReactNode;
  title: string;
  subtitle?: string;
  as?: 'div' | 'form';
  onSubmit?: FormEventHandler<HTMLFormElement>;
  onDragOver?: DragEventHandler<HTMLElement>;
  onDragLeave?: DragEventHandler<HTMLElement>;
  onDrop?: DragEventHandler<HTMLElement>;
  backdropClassName?: string;
  containerClassName?: string;
  headerClassName?: string;
  iconContainerClassName?: string;
  bodyClassName?: string;
  footer?: ReactNode;
  headerRight?: ReactNode;
  children: ReactNode;
}

/**
 * Component modal cơ sở dùng chung cho toàn ứng dụng:
 * hỗ trợ backdrop blur, đóng bằng Escape, drag-and-drop, header/footer chuẩn.
 */
export function BaseModal({
  isOpen = true,
  onClose,
  icon,
  title,
  subtitle,
  as = 'div',
  onSubmit,
  onDragOver,
  onDragLeave,
  onDrop,
  backdropClassName = 'bg-slate-900/60 p-4',
  containerClassName = 'w-full max-w-2xl max-h-[92vh] rounded-2xl',
  headerClassName = 'px-5 py-3.5 bg-slate-50',
  iconContainerClassName = 'p-1.5 rounded-lg bg-slate-200 text-slate-700',
  bodyClassName = 'p-5 overflow-y-auto',
  footer,
  headerRight,
  children,
}: BaseModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const content = (
    <>
      <div
        className={`border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 ${headerClassName}`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {icon && <div className={`shrink-0 ${iconContainerClassName}`}>{icon}</div>}
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 truncate">{title}</h3>
            {subtitle && (
              <p className="text-[11px] text-slate-500 truncate">{subtitle}</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {headerRight}
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500 hover:text-slate-800 transition-colors"
            aria-label="Đóng popup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className={`flex-1 min-h-0 ${bodyClassName}`}>{children}</div>

      {footer && (
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
          {footer}
        </div>
      )}
    </>
  );

  const sharedClassName = `bg-white shadow-2xl border border-slate-200 flex flex-col overflow-hidden ${containerClassName}`;

  return (
    <div
      className={`fixed inset-0 z-50 backdrop-blur-sm flex items-center justify-center ${backdropClassName}`}
      onClick={onClose}
    >
      {as === 'form' ? (
        <form
          onSubmit={onSubmit}
          onClick={(e) => e.stopPropagation()}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
          className={sharedClassName}
        >
          {content}
        </form>
      ) : (
        <div
          onClick={(e) => e.stopPropagation()}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
          className={sharedClassName}
        >
          {content}
        </div>
      )}
    </div>
  );
}
