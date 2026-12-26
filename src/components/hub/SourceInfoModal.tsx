import { FileText, Info, ShieldCheck, X } from 'lucide-react';
import type { ModuleManifest } from '../../types/moduleHub';

interface SourceInfoModalProps {
  open: boolean;
  onClose: () => void;
  manifest: ModuleManifest | null;
}

export default function SourceInfoModal({ open, onClose, manifest }: SourceInfoModalProps) {
  if (!open || !manifest) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-[#111827] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Info className="h-4 w-4 text-[#7DD1FF]" />
            <h2 className="text-sm font-bold text-slate-100">
              Nguồn dữ liệu &amp; Quy chuẩn biên soạn — {manifest.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs text-slate-300">
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-emerald-100">
            <p className="flex items-center gap-1.5 font-bold">
              <ShieldCheck className="h-4 w-4 text-emerald-300" />
              Cam kết trung thực dữ liệu &amp; Chuẩn RemNote Zero-Hint
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[11px] leading-relaxed text-emerald-100/90">
              <li>
                Mọi tóm tắt, bảng biểu, số liệu và câu hỏi trắc nghiệm đều trích trực tiếp từ{' '}
                <strong>{manifest.sources.length} PDF bài giảng gốc</strong> (mỗi câu kèm số trang
                &amp; câu trích dẫn nguyên văn sau khi đã trả lời).
              </li>
              <li>
                <strong>{manifest.difficultyPolicy.removedNote}</strong>
              </li>
              <li>
                Toàn bộ câu hỏi được kiểm tra tự động cân bằng độ dài từ, cân bằng dấu ngoặc `()`,
                dấu câu và loại bỏ hoàn toàn phương án &ldquo;Tất cả các đáp án trên&rdquo;.
              </li>
              <li>
                Mô hình giải phẫu 3D: <strong>BodyParts3D (CC BY 4.0)</strong> &amp; danh pháp{' '}
                <strong>TA2 / Z-Anatomy (CC BY-SA 4.0)</strong>.
              </li>
            </ul>
          </div>

          {manifest.notes.length > 0 && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5">
              <p className="font-bold text-amber-200">Lưu ý đối chiếu chéo giữa các tài liệu gốc</p>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[11px] leading-relaxed text-amber-100/90">
                {manifest.notes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <FileText className="h-3.5 w-3.5" />
              Danh mục {manifest.sources.length} PDF nguồn
            </p>
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-[#1E2024] text-slate-300">
                  <tr>
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">Mã bài</th>
                    <th className="px-3 py-2">Tên file PDF gốc</th>
                    <th className="px-3 py-2 text-right">Trang</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 bg-[#0b0f17]/70">
                  {manifest.sources.map((s, idx) => (
                    <tr key={s.lessonId}>
                      <td className="px-3 py-1.5 text-slate-500">{idx + 1}</td>
                      <td className="px-3 py-1.5 font-mono text-[#7DD1FF]">{s.lessonId}</td>
                      <td className="px-3 py-1.5 text-slate-200">{s.sourceFile}</td>
                      <td className="px-3 py-1.5 text-right text-slate-400">{s.pageCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
