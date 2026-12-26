import { useEffect } from 'react';
import { Keyboard, Mouse, Smartphone, X } from 'lucide-react';

interface GuideModalProps {
  open: boolean;
  onClose: () => void;
}

export default function GuideModal({ open, onClose }: GuideModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-700 bg-[#111827] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold text-slate-100">Cầm, xoay và quan sát</h2>
            <p className="text-xs text-slate-400">
              Hướng dẫn thao tác nhanh trong phòng giải phẫu 3D
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hướng dẫn"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 p-5 text-xs sm:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-[#0b0f17] p-3.5">
            <div className="mb-2 flex items-center gap-1.5 font-bold text-[#7DD1FF]">
              <Mouse className="h-4 w-4" />
              Chuột
            </div>
            <ul className="space-y-1.5 text-slate-300">
              <li>• Kéo chuột trái: xoay mô hình 3D</li>
              <li>• Kéo chuột phải / Shift + kéo: dịch khung hình</li>
              <li>• Cuộn chuột: phóng to / thu nhỏ</li>
              <li>• Nhấp vào cấu trúc: xem tên, mã FMA &amp; mảnh thành phần</li>
            </ul>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0b0f17] p-3.5">
            <div className="mb-2 flex items-center gap-1.5 font-bold text-[#7DD1FF]">
              <Smartphone className="h-4 w-4" />
              Cảm ứng
            </div>
            <ul className="space-y-1.5 text-slate-300">
              <li>• 1 ngón kéo: xoay mô hình</li>
              <li>• 2 ngón kéo / chụm–tách: dịch và thu phóng</li>
              <li>• Chạm mảnh bất kỳ: chọn cấu trúc</li>
              <li>• Dùng nút Toàn màn hình để rộng hơn trên tablet</li>
            </ul>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0b0f17] p-3.5 sm:col-span-2">
            <div className="mb-2 flex items-center gap-1.5 font-bold text-[#7DD1FF]">
              <Keyboard className="h-4 w-4" />
              Bàn phím
            </div>
            <div className="grid grid-cols-1 gap-1.5 text-slate-300 sm:grid-cols-2">
              <div><kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px]">R</kbd> Đặt lại góc nhìn, tách mảnh &amp; độ đục</div>
              <div><kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px]">F</kbd> Chuyển về góc nhìn Trước</div>
              <div><kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px]">/</kbd> Mở tab Tra cứu &amp; focus ô tìm</div>
              <div><kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px]">+</kbd> / <kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px]">-</kbd> Phóng to / Thu nhỏ</div>
              <div><kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px]">Shift + Mũi tên</kbd> Dịch chuyển khung hình</div>
              <div><kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px]">←</kbd> / <kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px]">→</kbd> Chuyển mục (trong Study)</div>
              <div><kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px]">0–9</kbd> Lọc vùng giải phẫu nhanh</div>
              <div><kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px]">Enter</kbd> Qua câu tiếp (sau khi đã lộ đáp án MCQ 2)</div>
            </div>
          </div>
        </div>

        <div className="border-t border-slate-800 bg-[#0b0f17]/70 px-5 py-3 text-[11px] leading-relaxed text-slate-400">
          <strong className="text-slate-200">Định hướng giải phẫu:</strong> Nam trưởng thành ·
          Trái/phải theo cơ thể người mẫu (khi nhìn từ phía trước, bên trái màn hình là bên phải cơ
          thể). Tự xoay dừng ngay khi bạn tương tác với mô hình.
        </div>
      </div>
    </div>
  );
}
