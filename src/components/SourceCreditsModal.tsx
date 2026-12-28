import { useEffect, useState } from 'react';
import { Check, Copy, Database, X } from 'lucide-react';

interface SourceCreditsModalProps {
  open: boolean;
  onClose: () => void;
}

const CITATIONS = [
  {
    id: 'bp3d',
    title: 'BodyParts3D 4.0 (DBCLS)',
    license: 'CC BY 4.0',
    meta: 'Mitsuhashi N. et al. (2009), Nucleic Acids Research · DOI: 10.1093/nar/gkn613',
    citation:
      'Mitsuhashi N, Fujieda K, Tamura T, Kawamoto S, Takagi T, Okubo K. BodyParts3D: 3D structure database for anatomical concepts. Nucleic Acids Research. 2009;37(Database issue):D782-D785. doi:10.1093/nar/gkn613. License: CC BY 4.0.',
    note: 'Nguồn lưới hình học 3D cho 12 hệ cơ quan và lớp vỏ cơ thể mờ tham chiếu (body_silhouette.glb từ FJ2810.obj, ~628 KB Meshopt, Fresnel rim click-through). Đã đóng gói sang GLB chia shard & nén meshopt.',
  },
  {
    id: 'ta2',
    title: 'Terminologia Anatomica 2 (TA2) / Z-Anatomy',
    license: 'CC BY-SA 4.0',
    meta: 'Danh pháp Latin/Anh & mô hình bổ sung supplemental_organs.glb (~40 KB)',
    citation:
      'FIPAT / Z-Anatomy TA2 nomenclature table & Startup.glb supplemental organs (Pleura, Thyroid, Parathyroid, Parotid, Palatine tonsils). License: CC BY-SA 4.0.',
    note: 'Đối chiếu danh pháp Latin/mã TA2 và bổ sung các cấu trúc nhỏ còn thiếu trong BodyParts3D 4.0 (Màng phổi mờ, Tuyến giáp, 4 Cận giáp, Tuyến mang tai & phụ mang tai, Amidan khẩu cái). Đã căn chỉnh hệ tọa độ cứng với sai số đo ~0.5–1.5 mm.',
  },
  {
    id: 'rasa',
    title: 'Tham chiếu thuật ngữ tiếng Việt — RASA Human Atlas',
    license: 'Tham khảo đối chiếu',
    meta: 'https://www.rasa.org.vn/vi/human-atlas',
    citation:
      'RASA Human Atlas Vietnamese FMA terminology reference (BodyParts3D 4.0 / FMA). https://www.rasa.org.vn/vi/human-atlas',
    note: 'Dùng đối chiếu tên tiếng Việt và phân nhóm 9 hệ chính (Hệ xương, Hệ cơ, Động mạch, Tĩnh mạch, Thần kinh, Hô hấp, Tiêu hóa, Tiết niệu, Mô liên kết). Các mục mới chưa có giáo trình kiểm chứng sẽ không tự sinh mô tả chức năng.',
  },
  {
    id: 'textbooks',
    title: 'Giáo trình & tài liệu cục bộ đã nạp',
    license: 'Tài liệu học tập cá nhân',
    meta: '18 PDF Module Tiêu hóa · 7.2. HỆ TIẾT NIỆU - SINH DỤC.pdf · Bài giảng Giải phẫu học Tập 1–2 (Nguyễn Quang Quyền)',
    citation:
      'Giáo trình Giải phẫu học Tập 1 & 2 (Nguyễn Quang Quyền); 7.2. HỆ TIẾT NIỆU - SINH DỤC.pdf; 18 bài giảng PDF Module Tiêu hóa.',
    note: 'Nguồn cho các mô tả chức năng tiếng Việt đã kiểm chứng và 375 câu trắc nghiệm trong Module Hub.',
  },
];

export default function SourceCreditsModal({ open, onClose }: SourceCreditsModalProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-[#111827] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-[#7DD1FF]" />
            <div>
              <h2 className="text-base font-bold text-slate-100">Nguồn dữ liệu &amp; Trích dẫn</h2>
              <p className="text-xs text-slate-400">
                Học liệu tham khảo cho sinh viên và bác sĩ
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng nguồn dữ liệu"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5 text-xs">
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-amber-100">
            <strong>Lưu ý y khoa:</strong> Mô hình nam trưởng thành tham chiếu dùng cho mục đích học
            tập và ôn tập giải phẫu. Không dùng cho chẩn đoán, điều trị hoặc lập kế hoạch phẫu
            thuật. Màu sắc chỉ hỗ trợ phân biệt hệ cơ quan, không biểu thị màu mô thực tế.
          </div>

          {CITATIONS.map((c) => (
            <div key={c.id} className="rounded-xl border border-slate-800 bg-[#0b0f17] p-3.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold text-slate-100">{c.title}</h3>
                  <p className="mt-0.5 text-[11px] text-[#7DD1FF]">{c.meta}</p>
                </div>
                <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                  {c.license}
                </span>
              </div>
              <p className="mt-2 leading-relaxed text-slate-400">{c.note}</p>
              <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-2">
                <code className="min-w-0 flex-1 break-words text-[10px] text-slate-300">
                  {c.citation}
                </code>
                <button
                  type="button"
                  onClick={() => copyText(c.id, c.citation)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-700 bg-[#1E2024] px-2 py-1 text-[10px] font-semibold text-slate-200 hover:border-[#7DD1FF]"
                >
                  {copiedId === c.id ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" />
                      Đã chép
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      Sao chép
                    </>
                  )}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
