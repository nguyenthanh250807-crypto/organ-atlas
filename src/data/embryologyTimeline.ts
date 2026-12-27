export type EmbryologySystemId = 'tieu-hoa' | 'tim-mach';

export interface EmbryologyFmaLink {
  id: string;
  system: string;
  label: string;
}

export interface EmbryologyAnomaly {
  group: string;
  name: string;
  mechanism: string;
  sourcePage: number;
}

export interface EmbryologyStage {
  id: string;
  order: number;
  timeLabel: string;
  shortTitle: string;
  title: string;
  sourcePages: string;
  summary: string;
  bullets: string[];
  plateIds: string[];
  fmaLinks: EmbryologyFmaLink[];
  anomalies: EmbryologyAnomaly[];
  sourceNote?: string;
}

export interface EmbryologySystemPlan {
  id: EmbryologySystemId;
  moduleId: string;
  default3DSystem: string;
  title: string;
  subtitle: string;
  sourceFile: string;
  sourceNote: string;
  quizHref: string;
  quizLabel: string;
  accent: string;
  stages: EmbryologyStage[];
  allAnomalies: EmbryologyAnomaly[];
}

const TIEU_HOA_ANOMALIES: EmbryologyAnomaly[] = [
  {
    group: 'Ruột trước',
    name: 'Rò khí – thực quản',
    mechanism:
      'Vách khí – thanh quản được tạo ra không hoàn toàn tạo nên một lỗ rò thông giữa thực quản và khí quản.',
    sourcePage: 7,
  },
  {
    group: 'Ruột trước',
    name: 'Tịt thực quản',
    mechanism:
      'Do sự di chuyển tự phát của vách khí – thanh quản về phía sau hoặc do một yếu tố cơ học đẩy thành lưng của đoạn sau ruột trước về phía bụng.',
    sourcePage: 7,
  },
  {
    group: 'Ruột trước',
    name: 'Phì đại môn vị bẩm sinh',
    mechanism: 'Phì đại của lớp cơ vòng gây chít hẹp môn vị bẩm sinh.',
    sourcePage: 7,
  },
  {
    group: 'Ruột trước',
    name: 'Tịt túi mật và các đường dẫn mật',
    mechanism:
      'Do không xảy ra quá trình không bào hóa của các dây tế bào biểu mô đặc để tạo lòng túi mật và các đường dẫn mật (các dị tật khác: túi mật có vách ngăn, túi mật có túi thừa).',
    sourcePage: 7,
  },
  {
    group: 'Ruột trước',
    name: 'Tật tụy hình vòng',
    mechanism:
      'Do rối loạn sự di chuyển của mầm tụy bụng khi đến sáp nhập với mầm tụy lưng; kết quả là mô tụy bao xung quanh tá tràng.',
    sourcePage: 7,
  },
  {
    group: 'Ruột trước',
    name: 'Mô tụy lạc chỗ',
    mechanism:
      'Những tiểu đảo tụy lạc chỗ có thể thấy dọc ống tiêu hóa, thường thấy ở dạ dày và túi thừa Merkel (nguyên văn PDF; thường viết Meckel).',
    sourcePage: 7,
  },
  {
    group: 'Ruột giữa',
    name: 'Túi thừa Merkel (nguyên văn PDF)',
    mechanism:
      'Khoảng 2–4% trẻ ra đời có tật này, do một phần của cuống noãn hoàng còn sót lại dưới dạng túi thừa của hồi tràng. Bình thường cuống noãn hoàng biến mất vào khoảng tuần thứ 6.',
    sourcePage: 8,
  },
  {
    group: 'Ruột giữa',
    name: 'U nang noãn hoàng (u nang ruột)',
    mechanism:
      'Hai đầu cuống noãn hoàng teo lại thành dãy xơ, còn đoạn giữa nở to thành u nang.',
    sourcePage: 8,
  },
  {
    group: 'Ruột giữa',
    name: 'Lỗ rò rốn – mạc – treo',
    mechanism:
      'Cuống noãn hoàng có một đầu thông với ống tiêu hóa, một đầu thông với môi trường ngoài ở rốn.',
    sourcePage: 8,
  },
  {
    group: 'Ruột giữa',
    name: 'Thoát vị rốn bẩm sinh',
    mechanism:
      'Do sự thụt vào khoang màng bụng của các quai ruột xảy ra không hoàn toàn nên một số quai ruột còn nằm lại trong khoang ngoài phôi ở dây rốn.',
    sourcePage: 8,
  },
  {
    group: 'Ruột giữa',
    name: 'Thoát tạng ổ bụng',
    mechanism: 'Do thành bụng trước không khép ở phía đuôi phôi.',
    sourcePage: 8,
  },
  {
    group: 'Ruột giữa',
    name: 'Các quai ruột xoay bất thường / xoắn ruột',
    mechanism:
      'Gây ra sự xoắn các quai ruột non cùng với mạch máu và dẫn tới tắc ruột và hoại tử.',
    sourcePage: 8,
  },
  {
    group: 'Ruột giữa',
    name: 'Tịt và hẹp ống tiêu hóa',
    mechanism:
      'Có thể xuất hiện bất cứ chỗ nào của quai ruột nguyên thủy, do ống tiêu hóa kém phát triển hoặc phát triển không hoàn toàn.',
    sourcePage: 8,
  },
  {
    group: 'Ruột sau',
    name: 'Không thủng hậu môn',
    mechanism:
      'Do màng hậu môn không rách, tạo ra một vách ngăn giữa phần nội bì và phần ngoại bì của ống hậu môn.',
    sourcePage: 8,
  },
  {
    group: 'Ruột sau',
    name: 'Tịt trực tràng',
    mechanism:
      'Có thể do có lớp mô liên kết dày giữa đầu tận cùng trực tràng và phần ngoại bì phủ ngoài, hoặc do lõm hậu môn không phát triển, hoặc do vách niệu – trực tràng chia ổ nhớp không đều.',
    sourcePage: 8,
  },
  {
    group: 'Ruột sau',
    name: 'Rò trực – tràng (âm đạo / bàng quang / niệu đạo)',
    mechanism:
      'Đoạn trực tràng mở không đúng vị trí, có thể mở vào xoang niệu – sinh dục hoặc những chỗ khác.',
    sourcePage: 8,
  },
];

const TIM_MACH_ANOMALIES: EmbryologyAnomaly[] = [
  {
    group: 'Ngăn tâm nhĩ',
    name: 'Tật còn lỗ bầu dục',
    mechanism:
      'Khoảng 20% trẻ ra đời có sự khép kín giữa vách nguyên phát và vách thứ phát không hoàn toàn sau khi áp lực nhĩ trái tăng lúc tuần hoàn phổi bắt đầu.',
    sourcePage: 13,
  },
  {
    group: 'Ngăn tâm nhĩ',
    name: 'Thông liên nhĩ (rối loạn vách nguyên phát / thứ phát)',
    mechanism:
      'Vách nguyên phát bị tiêu hủy quá mức hoặc lỗ thứ phát có vị trí bất thường; vách thứ phát phát triển không đủ; hoặc bất sản hoàn toàn vách nhĩ (tật tim 3 ngăn).',
    sourcePage: 14,
  },
  {
    group: 'Ngăn tâm nhĩ',
    name: 'Khép lỗ bầu dục trước khi trẻ ra đời',
    mechanism:
      'Dẫn đến phì đại thất phải và teo tim trái; trẻ sơ sinh chết ngay sau khi ra đời.',
    sourcePage: 14,
  },
  {
    group: 'Ống nhĩ thất',
    name: 'Tật còn ống nhĩ thất chung',
    mechanism:
      'Rối loạn phát triển vách nhĩ thất làm các thành phần không sáp nhập, kết hợp dị tật vách tim khiến buồng nhĩ và thất ngăn cách bởi những lá van bất thường.',
    sourcePage: 15,
  },
  {
    group: 'Ống nhĩ thất',
    name: 'Tật còn lỗ nguyên phát',
    mechanism:
      'Vách liên thất được đóng kín nhưng vách nhĩ bị khiếm khuyết do rối loạn phát triển vách nhĩ thất.',
    sourcePage: 15,
  },
  {
    group: 'Ống nhĩ thất',
    name: 'Tịt van 3 lá',
    mechanism:
      'Lỗ nhĩ thất bị bịt kín sớm dẫn đến thiếu hoặc sáp nhập các lá van 3 lá; thường kết hợp thông liên nhĩ, thông liên thất, teo thất phải, phì đại thất trái.',
    sourcePage: 15,
  },
  {
    group: 'Vách liên thất',
    name: 'Bất sản toàn bộ vách liên thất / đoạn màng',
    mechanism:
      'Bất sản toàn bộ gây tật tim 3 ngăn (chỉ có 1 thất). Bất sản đoạn màng do rối loạn phát triển vách xoắn ngăn thân – nón động mạch và vách ngăn ống nhĩ thất.',
    sourcePage: 15,
  },
  {
    group: 'Thân – nón động mạch',
    name: 'Tứ chứng Fallot',
    mechanism:
      'Gồm 4 dị tật: hẹp động mạch phổi, động mạch chủ mở vào cả 2 thất, thông liên thất, phì đại tâm thất phải. Là dị tật thường gặp nhất trong nhóm ngăn thân – nón động mạch.',
    sourcePage: 15,
  },
  {
    group: 'Thân – nón động mạch',
    name: 'Tam chứng Fallot',
    mechanism:
      'Gồm 3 dị tật: hẹp thân chung của các động mạch phổi, thông liên nhĩ, phì đại thất phải.',
    sourcePage: 15,
  },
  {
    group: 'Thân – nón động mạch',
    name: 'Tật còn thân động mạch chung',
    mechanism:
      'Rối loạn phát triển vách ngăn thân – nón động mạch gây còn sót lối thông giữa động mạch phổi và động mạch chủ.',
    sourcePage: 15,
  },
  {
    group: 'Thân – nón động mạch',
    name: 'Tật chuyển chỗ các mạch máu lớn',
    mechanism:
      'Vách ngăn thân nón đứng thẳng làm tâm thất phải thông với động mạch chủ và tâm thất trái thông với động mạch phổi; thường kèm thông liên thất đoạn màng và còn ống động mạch.',
    sourcePage: 16,
  },
  {
    group: 'Thân – nón động mạch',
    name: 'Phức hợp Eisenmenger (thân – nón lệch phải)',
    mechanism:
      'Gồm 3 khuyết tật: động mạch chủ lệch phải so với vị trí bình thường, thông liên thất, phì đại thất phải.',
    sourcePage: 16,
  },
  {
    group: 'Van ĐM chủ & phổi',
    name: 'Tịt van ĐM phổi / Hẹp & Tịt van ĐM chủ',
    mechanism:
      'Do rối loạn ngăn thân – nón động mạch hoặc khuyết tật bản thân lá van: bất sản van, chỉ tạo van 1 lá, hoặc lá van dày/sáp nhập hoàn toàn.',
    sourcePage: 16,
  },
  {
    group: 'Vị trí tim',
    name: 'Tim lệch phải',
    mechanism:
      'Tim nằm trong trung thất phải do ống tim nguyên thủy gấp khúc theo hướng ngược với hướng bình thường.',
    sourcePage: 17,
  },
  {
    group: 'Vị trí tim',
    name: 'Tim lạc chỗ',
    mechanism:
      'Tim nằm trên bề mặt lồng ngực do thiếu hụt trong quá trình khép mình của phôi ở đường giữa (thành ngực không đóng kín).',
    sourcePage: 17,
  },
  {
    group: 'Động mạch & Tĩnh mạch',
    name: 'Tật còn ống động mạch',
    mechanism: 'Bình thường ống động mạch bị bịt lại sau khi trẻ ra đời.',
    sourcePage: 17,
  },
  {
    group: 'Động mạch & Tĩnh mạch',
    name: 'Hẹp động mạch chủ',
    mechanism:
      'Lòng động mạch chủ hẹp trên hoặc dưới lỗ mở ống động mạch do bất thường lớp áo giữa dẫn đến tăng sinh lớp áo trong.',
    sourcePage: 17,
  },
  {
    group: 'Động mạch & Tĩnh mạch',
    name: 'Dị tật cung động mạch chủ & tĩnh mạch lớn',
    mechanism:
      'ĐM dưới đòn phải sau thực quản, quai ĐM chủ kép/bên phải, ĐM cảnh gốc trái bất thường; TM chủ dưới kép đoạn thắt lưng, TM chủ trên kép/bên trái, thiếu TM chủ dưới, bất thường TM phổi.',
    sourcePage: 17,
  },
];

export const EMBRYOLOGY_PLANS: Record<EmbryologySystemId, EmbryologySystemPlan> = {
  'tieu-hoa': {
    id: 'tieu-hoa',
    moduleId: 'tieu-hoa',
    default3DSystem: 'alimentary',
    title: 'Timeline Phôi thai học: Hệ Tiêu hóa',
    subtitle: 'Từ giữa tuần thứ 3 đến cuối tháng thứ 3 (6 buổi + 13 hình phôi thai đối chiếu)',
    sourceFile: 'PHÔI_THAI_HỌC_HỆ_TIÊU_HÓA_1.1.pdf',
    sourceNote:
      'Nội dung bám sát 100% tài liệu PHÔI_THAI_HỌC_HỆ_TIÊU_HÓA_1.1.pdf (9 trang, Hình 1–9), đối chiếu bổ sung hình phúc mạc & nụ tụy từ NQQ Tập 2 và Trịnh Văn Minh Tập 2.',
    quizHref: '#/lesson/tieu-hoa/pt_b1_tieu_hoa?tab=quiz',
    quizLabel: 'Làm Quiz Phôi thai tiêu hóa (15 câu)',
    accent: '#f59e0b',
    allAnomalies: TIEU_HOA_ANOMALIES,
    stages: [
      {
        id: 'th-buoi-1',
        order: 1,
        timeLabel: 'Ngày 28 · Tuần 4',
        shortTitle: 'Ống ruột 3 đoạn',
        title: 'Khép phôi & 3 đoạn ống ruột nguyên thủy',
        sourcePages: 'tr. 1',
        summary:
          'Sự khép phôi chia khoang lợp nội bì thành ống ruột nguyên thủy (trong phôi, kín 2 đầu) và phần ngoài phôi (túi noãn hoàng, niệu nang).',
        bullets: [
          'Ruột trước: gồm ruột họng (màng họng ↔ miệng ống thanh – khí quản) và đoạn sau ruột trước (ống thanh – khí quản ↔ gốc mầm gan & đường dẫn mật).',
          'Ruột giữa: bắt đầu phía dưới mầm gan & đường dẫn mật tới chỗ nối 2/3 phải và 1/3 trái đại tràng ngang.',
          'Ruột sau: đoạn còn lại của ruột nguyên thủy kéo dài tới màng nhớp.',
          'Bổ trợ phúc mạc (Trịnh Văn Minh Tập 2, Hình 16.6): tiến triển lớp trung bì tạng và khái niệm tạng bị thành hóa.',
        ],
        plateIds: ['pt_h1_primitive_gut', 'tvm2_embryo_splanchnic'],
        fmaLinks: [
          { id: 'FMA7131', system: 'alimentary', label: 'Thực quản' },
          { id: 'FMA7148', system: 'alimentary', label: 'Dạ dày' },
          { id: 'FMA7197', system: 'alimentary', label: 'Gan' },
          { id: 'FMA7207', system: 'alimentary', label: 'Hỗng tràng' },
          { id: 'FMA7208', system: 'alimentary', label: 'Hồi tràng' },
          { id: 'FMA14544', system: 'alimentary', label: 'Trực tràng' },
        ],
        anomalies: [],
      },
      {
        id: 'th-buoi-2',
        order: 2,
        timeLabel: 'Tuần 5',
        shortTitle: 'Dạ dày & Tá tràng',
        title: 'Ruột trước I: Thực quản, Dạ dày xoay 2 trục & Tá tràng chữ U',
        sourcePages: 'tr. 1–3',
        summary:
          'Đoạn sau ruột trước được vách khí – thanh quản ngăn đôi thành ống thanh – khí quản (bụng) và thực quản (lưng); dạ dày xuất hiện hình thoi và xoay 2 trục.',
        bullets: [
          'Trục dọc: dạ dày xoay 90º theo chiều kim đồng hồ → mặt trái thành mặt trước, mặt phải thành mặt sau; bờ sau phát triển nhanh thành bờ cong lớn (bờ trái), bờ trước thành bờ cong nhỏ (bờ phải).',
          'Trục trước – sau: môn vị di chuyển lên trên và sang phải, tâm vị sang trái và chếch xuống dưới → trục dạ dày chéo từ trên xuống dưới, trái sang phải.',
          'Tá tràng: tạo từ đoạn cuối ruột trước và đoạn đầu ruột giữa (ranh giới tại nơi phát sinh mầm gan). Do dạ dày xoay nên có hình chữ U cong sang phải.',
          'Túi mạc nối & mạc nối lớn: đối chiếu Hình 16.11 (Trịnh Văn Minh Tập 2).',
        ],
        plateIds: ['pt_h2_stomach_rotation', 'pt_h3_duodenum', 'tvm2_embryo_omental_bursa'],
        fmaLinks: [
          { id: 'FMA7131', system: 'alimentary', label: 'Thực quản' },
          { id: 'FMA7148', system: 'alimentary', label: 'Dạ dày' },
          { id: 'FMA7206', system: 'alimentary', label: 'Tá tràng' },
        ],
        anomalies: TIEU_HOA_ANOMALIES.slice(0, 3),
      },
      {
        id: 'th-buoi-3',
        order: 3,
        timeLabel: 'Tuần 3–4 → Tháng 2',
        shortTitle: 'Gan, Mật & Tụy',
        title: 'Ruột trước II: Gan, Đường dẫn mật & 2 mầm tụy',
        sourcePages: 'tr. 3–5',
        summary:
          'Giữa tuần thứ 3 mầm gan nguyên thủy tiến vào vách ngang; tuần thứ 4 xuất hiện 2 mầm tụy bụng và lưng rồi sáp nhập vào tháng thứ 2.',
        bullets: [
          'Gan (giữa tuần thứ 3): các dây tế bào gan phối hợp xoang máu từ TM noãn hoàng và TM rốn tạo nhu mô gan; mô liên kết từ trung mô vách ngang.',
          'Đường dẫn mật: mầm sau nảy từ cuống mầm gan tạo túi mật và ống túi mật; cuống mầm gan chia 2 nhánh thành ống gan; đoạn dưới chỗ đổ ống túi mật thành ống mật chủ.',
          'Tụy (tuần thứ 4): mầm tụy bụng tạo đầu tụy & ống tụy chính (Wirsung); mầm tụy lưng tạo phần trên đầu tụy, thân, đuôi tụy & ống tụy phụ (Santorini).',
          'Tháng thứ 2: mầm tụy bụng và miệng ống mật chủ di chuyển về phía lưng, nằm dưới/sau mầm tụy lưng rồi sáp nhập nhu mô và ống bài xuất.',
          'Tụy nội tiết: các tiểu đảo tụy tách ra từ nhu mô tụy ngoại tiết, bị xâm nhập bởi mao mạch máu.',
        ],
        plateIds: [
          'pt_h4_gallbladder_pancreas',
          'pt_h5_stomach_liver_pancreas',
          'nqq2_pancreas_embryo',
          'tvm2_embryo_pancreas_buds',
        ],
        fmaLinks: [
          { id: 'FMA7197', system: 'alimentary', label: 'Gan' },
          { id: 'FMA7202', system: 'alimentary', label: 'Túi mật' },
          { id: 'FMA14668', system: 'alimentary', label: 'Ống gan chung' },
          { id: 'FMA63120', system: 'alimentary', label: 'Nhu mô tụy' },
          { id: 'FMA10419', system: 'alimentary', label: 'Ống tụy chính (Wirsung)' },
        ],
        anomalies: TIEU_HOA_ANOMALIES.slice(3, 6),
      },
      {
        id: 'th-buoi-4',
        order: 4,
        timeLabel: 'Tuần 6 → Cuối tháng 3',
        shortTitle: 'Ruột giữa & Xoay 270°',
        title: 'Ruột giữa: Quai ruột nguyên thủy, Thoát vị sinh lý & Xoay 270°',
        sourcePages: 'tr. 5–6',
        summary:
          'Ruột giữa dài nhanh tạo quai ruột nguyên thủy, thoát vị sinh lý vào dây rốn (tuần 6), xoay 270° ngược chiều kim đồng hồ quanh ĐM mạc treo tràng trên rồi thụt về ổ bụng (cuối tháng 3).',
        bullets: [
          'Ở phôi khoảng 5 mm, ruột giữa thông túi noãn hoàng bằng cuống noãn hoàng.',
          'Đoạn trên quai ruột: đoạn xa tá tràng, hỗng tràng và một phần hồi tràng.',
          'Đoạn dưới quai ruột: phần dưới hồi tràng, manh tràng, ruột thừa, đại tràng lên và 2/3 đại tràng ngang.',
          'Tuần thứ 6: khoang bụng chật hẹp → các quai ruột giữa tiến vào khoang ngoài phôi trong dây rốn (thoát vị sinh lý).',
          'Xoay trục: xoay 270° ngược chiều kim đồng hồ (bản in OCR PDF ghi 2700) quanh trục động mạch mạc treo ruột trên; cuối tháng thứ 3 thụt trở lại khoang màng bụng.',
        ],
        plateIds: ['pt_h6_midgut_dev', 'pt_h7_midgut_rotation', 'pt_h8_midgut_return'],
        fmaLinks: [
          { id: 'FMA7206', system: 'alimentary', label: 'Tá tràng' },
          { id: 'FMA7207', system: 'alimentary', label: 'Hỗng tràng' },
          { id: 'FMA7208', system: 'alimentary', label: 'Hồi tràng' },
          { id: 'FMA14541', system: 'alimentary', label: 'Manh tràng' },
          { id: 'FMA14542', system: 'alimentary', label: 'Ruột thừa' },
          { id: 'FMA14545', system: 'alimentary', label: 'Đại tràng lên' },
          { id: 'FMA14546', system: 'alimentary', label: 'Đại tràng ngang' },
          { id: 'FMA14749', system: 'alimentary', label: 'ĐM mạc treo tràng trên' },
        ],
        anomalies: TIEU_HOA_ANOMALIES.slice(6, 13),
        sourceNote: 'Bản OCR trong PDF tr. 6 ghi "2700" (thực tế là 270°).',
      },
      {
        id: 'th-buoi-5',
        order: 5,
        timeLabel: 'Tuần 7 → Tuần 9',
        shortTitle: 'Ruột sau & Ổ nhớp',
        title: 'Ruột sau: Vách niệu – trực tràng & Ống hậu môn',
        sourcePages: 'tr. 6–7',
        summary:
          'Vách niệu – trực tràng chia ổ nhớp thành xoang niệu – sinh dục nguyên thủy (trước) và ống hậu môn – trực tràng (sau), dính màng nhớp tuần 7 và rách màng hậu môn tuần 9.',
        bullets: [
          'Tạo 1/3 xa đại tràng ngang, đại tràng xuống, đại tràng xích-ma, trực tràng và đoạn trên ống hậu môn.',
          'Vách niệu – trực tràng phát triển từ góc giữa niệu nang và ruột sau về phía đuôi phôi.',
          'Tuần thứ 7: dính vào màng nhớp tạo đáy chậu; chia thành màng niệu – sinh dục (trước) và màng hậu môn (sau).',
          'Tuần thứ 9: màng hậu môn ở đáy lõm hậu môn ngoại bì rồi rách → phần trên ống hậu môn lợp biểu mô nội bì, phần dưới lợp biểu mô ngoại bì.',
        ],
        plateIds: ['pt_h9_hindgut'],
        fmaLinks: [
          { id: 'FMA14547', system: 'alimentary', label: 'Đại tràng xuống' },
          { id: 'FMA14544', system: 'alimentary', label: 'Trực tràng' },
          { id: 'FMA15900', system: 'urinary', label: 'Bàng quang (hệ tiết niệu)' },
        ],
        anomalies: TIEU_HOA_ANOMALIES.slice(13),
      },
      {
        id: 'th-buoi-6',
        order: 6,
        timeLabel: 'Tổng kết',
        shortTitle: 'Dị tật & Ôn tập',
        title: 'Bảng tổng hợp dị tật bẩm sinh & Active Recall',
        sourcePages: 'tr. 7–8',
        summary:
          'Tổng hợp đầy đủ 16 dị tật bẩm sinh thuộc 3 tầng ruột (trước / giữa / sau) đúng nguyên văn PDF gốc, kèm liên kết làm 15 câu trắc nghiệm Zero-Hint.',
        bullets: [
          'Lưu ý chính tả nguyên bản PDF: "túi thừa Merkel" (tr. 7–8) tương ứng thuật ngữ thường viết là túi thừa Meckel.',
          'Mỗi dị tật đều liên hệ trực tiếp với mốc thời gian và cơ chế phôi thai ở các buổi 1–5.',
          'Bấm nút "Làm Quiz Phôi thai tiêu hóa (15 câu)" để kiểm tra nhanh theo chuẩn Zero-Hint.',
        ],
        plateIds: ['pt_h1_primitive_gut', 'pt_h7_midgut_rotation', 'pt_h9_hindgut'],
        fmaLinks: [
          { id: 'FMA7148', system: 'alimentary', label: 'Dạ dày' },
          { id: 'FMA7197', system: 'alimentary', label: 'Gan' },
          { id: 'FMA14749', system: 'alimentary', label: 'ĐM mạc treo tràng trên' },
          { id: 'FMA14544', system: 'alimentary', label: 'Trực tràng' },
        ],
        anomalies: TIEU_HOA_ANOMALIES,
      },
    ],
  },

  'tim-mach': {
    id: 'tim-mach',
    moduleId: 'tim-mach',
    default3DSystem: 'cardiac',
    title: 'Timeline Phôi thai học: Hệ Tim mạch',
    subtitle: 'Từ tuần thứ 3 đến biến đổi tuần hoàn sau sinh (6 giai đoạn + 17 hình phôi thai)',
    sourceFile: '1.Phôi thai học hệ tim mạch mới.pdf',
    sourceNote:
      'Nội dung bám sát 100% tài liệu 1.Phôi thai học hệ tim mạch mới.pdf (18 trang, Hình H.1–H.12).',
    quizHref: '#/hub/tim-mach',
    quizLabel: 'Mở Module Tim mạch',
    accent: '#ef4444',
    allAnomalies: TIM_MACH_ANOMALIES,
    stages: [
      {
        id: 'tm-stage-1',
        order: 1,
        timeLabel: 'Tuần 3 (ngày 17–22)',
        shortTitle: 'Ống tim nguyên thủy',
        title: 'Sự tạo ống tim nguyên thủy & 5 đoạn ban đầu',
        sourcePages: 'tr. 1–2',
        summary:
          'Hệ tim mạch hoạt động sớm nhất (máu lưu thông cuối tuần 3). Trung bì lá tạng vùng tạo tim tạo 2 ống tim nội mô rồi sáp nhập thành 1 ống tim nguyên thủy duy nhất.',
        bullets: [
          'Nguồn gốc từ trung mô; lớp áo cơ – màng ngoài tim tách khỏi ống tim nội mô nhờ chất keo tim → nội tâm mạc, cơ tim và thượng tâm mạc.',
          'Thứ tự 5 đoạn đầu → đuôi (tuần 4): hành động mạch chủ, hành tim, tâm thất nguyên thủy, tâm nhĩ nguyên thủy, xoang tĩnh mạch.',
          'Phân cách bởi 4 rãnh: rãnh liên hành, rãnh hành thất, rãnh nhĩ thất, rãnh nhĩ xoang.',
          '3 hiện tượng đồng thời tạo tim vĩnh viễn: dài ra và gấp khúc · bành trướng không đều · tạo vách ngăn.',
        ],
        plateIds: ['pt_tm_h1_embryo_1_4mm', 'pt_tm_h2_endocardial_tube'],
        fmaLinks: [
          { id: 'FMA7088', system: 'cardiac', label: 'Tim' },
          { id: 'FMA7096', system: 'cardiac', label: 'Tâm nhĩ phải' },
          { id: 'FMA7098', system: 'cardiac', label: 'Tâm thất phải' },
        ],
        anomalies: [],
      },
      {
        id: 'tm-stage-2',
        order: 2,
        timeLabel: 'Tuần 4 (~ngày 28)',
        shortTitle: 'Gấp khúc & Buồng tim',
        title: 'Gấp khúc ống tim & bành trướng không đều các buồng',
        sourcePages: 'tr. 3–5',
        summary:
          'Ống tim dài nhanh hơn khoang màng ngoài tim nên gấp khúc ở rãnh nhĩ thất phải và hành thất trái, đưa các buồng về đúng vị trí giải phẫu.',
        bullets: [
          'Hành tim & tâm thất nguyên thủy di chuyển về phía bụng – đuôi phôi, lệch phải; tâm nhĩ & xoang tĩnh mạch về phía lưng – đầu phôi, lệch trái.',
          'Hành động mạch → thân động mạch (rễ & đoạn gần ĐM chủ, ĐM phổi) và nón động mạch (phần phễu 2 tâm thất).',
          'Hành tim → tâm thất phải vĩnh viễn; tâm thất nguyên thủy → phần lớn tâm thất trái vĩnh viễn.',
          'Xoang tĩnh mạch (2 sừng trái/phải nhận TM noãn hoàng, TM rốn, TM tim chung): sừng trái + phần ngang → xoang vành; sừng phải sáp nhập vào tâm nhĩ phải.',
        ],
        plateIds: ['pt_tm_tube_folding_ab_cd', 'pt_tm_h3_cardiac_loop'],
        fmaLinks: [
          { id: 'FMA7088', system: 'cardiac', label: 'Tim' },
          { id: 'FMA7096', system: 'cardiac', label: 'Tâm nhĩ phải' },
          { id: 'FMA7098', system: 'cardiac', label: 'Tâm thất phải' },
          { id: 'FMA4706', system: 'venous', label: 'Xoang vành' },
        ],
        anomalies: TIM_MACH_ANOMALIES.slice(13, 15),
      },
      {
        id: 'tm-stage-3',
        order: 3,
        timeLabel: 'Ngày 27–37 · Tuần 5–7',
        shortTitle: 'Vách ngăn & Van tim',
        title: 'Ngăn ống nhĩ thất, vách liên nhĩ, vách liên thất & thân – nón',
        sourcePages: 'tr. 5–8',
        summary:
          'Từ ngày 27 đến ngày 37 (phôi 5 → 16–17 mm) hình thành các vách ngăn chính của tim: vách trung gian (nhĩ thất), vách nguyên phát – thứ phát (nhĩ), vách liên thất và vách xoắn thân – nón.',
        bullets: [
          'Ống nhĩ thất (tuần 4): gờ nội tâm mạc trước – sau sáp nhập thành vách trung gian, tạo lỗ phải (van ba lá) và lỗ trái (van hai lá).',
          'Vách liên nhĩ: vách nguyên phát mọc xuống (lỗ nguyên phát → bít lại sau khi xuất hiện lỗ thứ phát); cuối tuần 5 vách thứ phát mọc bên phải để lại lỗ bầu dục (phần dưới vách nguyên phát thành van lỗ bầu dục).',
          'Vách liên thất: phần cơ mọc từ sàn tâm thất; cuối tuần 7 lỗ liên thất bít lại nhờ mào hành tim phải, trái và gờ nội tâm mạc (tạo phần màng).',
          'Thân – nón động mạch (tuần 5): mào hành tim & thân động mạch sáp nhập thành vách xoắn ốc chia ĐM chủ và thân ĐM phổi.',
        ],
        plateIds: [
          'pt_tm_av_canal',
          'pt_tm_septum_primum',
          'pt_tm_septum_secundum',
          'pt_tm_ventricular_septum',
        ],
        fmaLinks: [
          { id: 'FMA7234', system: 'cardiac', label: 'Van ba lá' },
          { id: 'FMA7246', system: 'cardiac', label: 'Van động mạch phổi' },
          { id: 'FMA8612', system: 'arterial', label: 'Thân động mạch phổi' },
          { id: 'FMA3736', system: 'arterial', label: 'Động mạch chủ lên' },
        ],
        anomalies: TIM_MACH_ANOMALIES.slice(0, 13),
      },
      {
        id: 'tm-stage-4',
        order: 4,
        timeLabel: 'Tuần 4 · Phôi 4 mm',
        shortTitle: 'Cung ĐM & 3 cặp TM',
        title: 'Các cung động mạch chủ, động mạch gian đốt & 3 cặp tĩnh mạch',
        sourcePages: 'tr. 8–11',
        summary:
          'Phôi người có 5 cung động mạch chủ nối ĐM chủ bụng – lưng, cùng 3 nhóm nhánh ĐM gian đốt và 3 cặp tĩnh mạch nguyên thủy (noãn hoàng, rốn, chính).',
        bullets: [
          'Cung 1: biến sớm, sót đoạn thành ĐM hàm trong. Cung 2: sót đoạn thành ĐM xương móng & xương bàn đạp.',
          'Cung 3: đoạn gần ĐM cảnh trong; ĐM chủ bụng phía đầu tạo ĐM cảnh ngoài; giữa cung 3–4 tạo ĐM cảnh gốc.',
          'Cung 4: trái góp phần tạo quai ĐM chủ; phải tạo đoạn gần ĐM dưới đòn phải. Giữa cung 4–6 tạo thân ĐM cánh tay đầu (phải) và đoạn lên quai ĐM chủ (trái).',
          'Cung 6: đoạn gần tạo ĐM phổi; đoạn xa tạo ống động mạch (phải biến sớm; trái thoái triển thành dây chằng động mạch sau sinh).',
          '3 cặp tĩnh mạch (phôi 4 mm, tuần 4): TM noãn hoàng (2), TM rốn (2), TM chính trước & sau (mỗi loại 2).',
        ],
        plateIds: [
          'pt_tm_aortic_arches',
          'pt_tm_venous_3pairs',
          'pt_tm_venous_system',
        ],
        fmaLinks: [
          { id: 'FMA3768', system: 'arterial', label: 'Quai động mạch chủ' },
          { id: 'FMA3932', system: 'arterial', label: 'ĐM cánh tay đầu' },
          { id: 'FMA4058', system: 'arterial', label: 'ĐM cảnh chung trái' },
          { id: 'FMA4694', system: 'arterial', label: 'ĐM dưới đòn trái' },
          { id: 'FMA50872', system: 'arterial', label: 'ĐM phổi phải' },
          { id: 'FMA4720', system: 'venous', label: 'TM chủ trên' },
          { id: 'FMA10951', system: 'venous', label: 'TM chủ dưới' },
        ],
        anomalies: TIM_MACH_ANOMALIES.slice(15),
      },
      {
        id: 'tm-stage-5',
        order: 5,
        timeLabel: 'Trước & sau sinh',
        shortTitle: 'Biến đổi sau sinh',
        title: 'Tuần hoàn phôi thai & Biến đổi tuần hoàn sau sinh',
        sourcePages: 'tr. 12',
        summary:
          'Trước sinh máu oxy hóa ở rau thai và trộn lẫn ở 4 vị trí (gan, TM chủ dưới, nhĩ trái, ĐM chủ); sau sinh phổi hoạt động làm bít các lỗ/ống thông phôi thai.',
        bullets: [
          '4 nơi trộn máu giàu oxy từ TM rốn với máu giảm bão hòa oxy: gan, tĩnh mạch chủ dưới, nhĩ trái, động mạch chủ.',
          'Sau sinh, phổi giãn → sức cản ĐM phổi giảm → áp lực nhĩ trái > nhĩ phải → vách nguyên phát áp sát vách thứ phát, khép lỗ bầu dục.',
          'ĐM rốn bịt sau vài phút: đoạn xa → dây chằng rốn bên; đoạn gần → ĐM bàng quang trên.',
          'TM rốn → dây chằng tròn; ống tĩnh mạch → dây chằng của tĩnh mạch gan; ống động mạch → dây chằng động mạch.',
        ],
        plateIds: ['pt_tm_septum_secundum', 'pt_tm_aortic_arches'],
        fmaLinks: [
          { id: 'FMA66645', system: 'venous', label: 'Tĩnh mạch cửa' },
          { id: 'FMA10951', system: 'venous', label: 'Tĩnh mạch chủ dưới' },
          { id: 'FMA8612', system: 'arterial', label: 'Thân động mạch phổi' },
          { id: 'FMA3768', system: 'arterial', label: 'Quai động mạch chủ' },
        ],
        anomalies: [],
      },
      {
        id: 'tm-stage-6',
        order: 6,
        timeLabel: 'Tổng kết',
        shortTitle: 'Dị tật tim mạch',
        title: 'Tổng hợp dị tật tim & mạch máu bẩm sinh (H.7–H.12)',
        sourcePages: 'tr. 13–18',
        summary:
          'Đầy đủ 18 nhóm dị tật tim – mạch lớn kèm 6 hình minh họa gốc (H.7 → H.12) trích nguyên văn từ tài liệu.',
        bullets: [
          'Nhóm vách liên nhĩ & ống nhĩ thất: còn lỗ bầu dục (~20%), thông liên nhĩ (H.7), còn ống nhĩ thất chung (H.8), tịt van 3 lá (H.9A).',
          'Nhóm vách liên thất & thân – nón: bất sản đoạn màng (H.9B), tứ chứng Fallot & còn thân ĐM chung (H.10), chuyển chỗ mạch máu lớn (H.11A).',
          'Nhóm van & vị trí tim: tịt van ĐM phổi (H.11B), hẹp/tịt van ĐM chủ (H.12), tim lệch phải, tim lạc chỗ.',
          'Nhóm mạch lớn: còn ống ĐM, hẹp ĐM chủ, quai ĐM chủ kép/phải, TM chủ trên/dưới kép.',
        ],
        plateIds: [
          'pt_tm_h7_asd',
          'pt_tm_h8_avsd',
          'pt_tm_h9_tricuspid_vsd',
          'pt_tm_h10_fallot_truncus',
          'pt_tm_h11_tga_pulm',
          'pt_tm_h12_aortic_valve',
        ],
        fmaLinks: [
          { id: 'FMA7088', system: 'cardiac', label: 'Tim' },
          { id: 'FMA7234', system: 'cardiac', label: 'Van ba lá' },
          { id: 'FMA7246', system: 'cardiac', label: 'Van động mạch phổi' },
          { id: 'FMA8612', system: 'arterial', label: 'Thân động mạch phổi' },
        ],
        anomalies: TIM_MACH_ANOMALIES,
      },
    ],
  },
};
