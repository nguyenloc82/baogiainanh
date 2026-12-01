import type { ButtonHTMLAttributes, ReactNode } from 'react';

type SidebarBarActionTone = 'neutral' | 'solid';

const ACTION_TONE_CLASSES: Record<SidebarBarActionTone, string> = {
  neutral:
    'border-slate-300 bg-white hover:bg-slate-100 hover:border-slate-400 text-slate-700',
  solid:
    'border-sky-600 bg-sky-600 hover:bg-sky-700 text-white',
};

interface SidebarBarActionButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: SidebarBarActionTone;
}

/**
 * Nút hành động kích thước cố định nằm gọn bên phải thanh tiêu đề mục.
 */
export function SidebarBarActionButton({
  tone = 'neutral',
  className = '',
  type = 'button',
  children,
  ...rest
}: SidebarBarActionButtonProps) {
  return (
    <button
      type={type}
      className={`h-6 px-2 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors disabled:opacity-50 disabled:pointer-events-none shrink-0 ${ACTION_TONE_CLASSES[tone]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

function AccordionTriangle({ expanded }: { expanded: boolean }) {
  return (
    <svg
      viewBox="0 0 10 10"
      className={`w-2.5 h-2.5 text-slate-800 shrink-0 transition-transform duration-150 ${
        expanded ? 'rotate-90' : ''
      }`}
      aria-hidden="true"
    >
      <polygon points="3,1.5 8,5 3,8.5" fill="currentColor" />
    </svg>
  );
}

interface SidebarSectionHeaderProps {
  icon?: ReactNode;
  title: string;
  badge?: ReactNode;
  expanded: boolean;
  onToggle: () => void;
  actions?: ReactNode;
}

/**
 * Thanh tiêu đề mục chuẩn chiều cao cố định h-10: giữ nền trắng đồng nhất cả lúc đóng và lúc mở.
 */
function SidebarSectionHeader({
  icon,
  title,
  badge,
  expanded,
  onToggle,
  actions,
}: SidebarSectionHeaderProps) {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-expanded={expanded}
      onClick={onToggle}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onToggle();
        }
      }}
      title={expanded ? `Bấm để thu gọn ${title}` : `Bấm để mở rộng ${title}`}
      className="w-full h-10 box-border flex items-center justify-between gap-2 rounded-none px-3.5 cursor-pointer select-none transition-colors hover:bg-slate-50"
    >
      <div className="flex items-center gap-2 min-w-0">
        <AccordionTriangle expanded={expanded} />
        {icon}
        <span className="text-[13px] font-bold text-slate-900 truncate">
          {title}
        </span>
        {badge}
      </div>
      {actions && (
        <div
          className="flex items-center gap-1.5 shrink-0"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          {actions}
        </div>
      )}
    </div>
  );
}

interface SidebarSectionProps {
  icon?: ReactNode;
  title: string;
  badge?: ReactNode;
  expanded: boolean;
  onToggle: () => void;
  actions?: ReactNode;
  bodyClassName?: string;
  children: ReactNode;
}

/**
 * Component base accordion cho mọi mục trong Sidebar:
 * - Lúc đóng: thanh trắng gọn `▸ Tiêu đề`
 * - Lúc mở: giữ nền trắng `▾ Tiêu đề` + nội dung bên trong
 */
export function SidebarSection({
  icon,
  title,
  badge,
  expanded,
  onToggle,
  actions,
  bodyClassName = 'space-y-2',
  children,
}: SidebarSectionProps) {
  return (
    <section className="rounded-none bg-white">
      <SidebarSectionHeader
        icon={icon}
        title={title}
        badge={badge}
        expanded={expanded}
        onToggle={onToggle}
        actions={actions}
      />
      {expanded && (
        <div className={`px-3.5 pb-3.5 pt-0.5 ${bodyClassName}`}>{children}</div>
      )}
    </section>
  );
}
