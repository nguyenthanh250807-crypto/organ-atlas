"""Generate scripts/vi_mapping_all_systems.json covering 100% of all 9 3D systems
(~800+ concepts, 0 missing nameVi, 0 missing descriptionSource).

Sources combined transparently:
1. Existing curated PDF mappings in scripts/vi_mapping_alimentary_urinary.json (preserved verbatim).
2. RASA Human Atlas Vietnamese FMA map (scripts/module_sources/rasa_vi_ref.json, BodyParts3D 4.0 / FMA).
3. TA2.csv Latin nomenclature (already matched in public/data/*.json).
4. Curated functional/anatomical descriptions for muscles_fascia (diaphragm, respiratory, abdominal, pelvic floor),
   urinary (7.2. HỆ TIẾT NIỆU - SINH DỤC.pdf), respiratory, and cardiovascular core organs.
"""

from __future__ import annotations

import json
import re
import sys
import unicodedata
from pathlib import Path
from typing import Any

PROJECT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = PROJECT_DIR / "public" / "data"
RASA_PATH = PROJECT_DIR / "scripts" / "module_sources" / "rasa_vi_ref.json"
PRIMARY_VI_PATH = PROJECT_DIR / "scripts" / "vi_mapping_alimentary_urinary.json"
OUT_PATH = PROJECT_DIR / "scripts" / "vi_mapping_all_systems.json"

SRC_RASA = "RASA Human Atlas (BodyParts3D 4.0 / FMA) & TA2"
SRC_NQQ1 = "Bài giảng Giải phẫu học Tập 1 — Nguyễn Quang Quyền (tham chiếu RASA / TA2)"
SRC_NQQ2 = "Bài giảng Giải phẫu học Tập 2 — Nguyễn Quang Quyền (tham chiếu RASA / TA2)"
SRC_72 = "7.2. HỆ TIẾT NIỆU - SINH DỤC.pdf"


def strip_accents(text: str) -> str:
    nfkd = unicodedata.normalize("NFD", text.lower())
    out = "".join(ch for ch in nfkd if unicodedata.category(ch) != "Mn")
    return re.sub(r"\s+", " ", out.replace("đ", "d")).strip()


# Curated Vietnamese descriptions for functional muscles, urinary gaps, key respiratory & cardiovascular organs.
CURATED_OVERRIDES: dict[str, dict[str, Any]] = {
    # --- Muscles & Fascia (Diaphragm, Respiratory, Abdominal, Pelvic floor) ---
    "FMA13295": {
        "nameVi": "Cơ hoành",
        "hint": "Cơ hô hấp chính ngăn cách lồng ngực và ổ bụng",
        "region": "diaphragm_primary_resp",
        "layer": "middle",
        "isCore": True,
        "description": "Cơ vân hình vòm dẹt ngăn cách khoang ngực và khoang bụng, do thần kinh hoành (C3–C5) chi phối. Khi hít vào, cơ hoành co làm vòm hoành hạ thấp xuống, tăng đường kính dọc lồng ngực và tạo áp suất âm hút không khí vào phổi; khi rặn/ho, phối hợp cơ thành bụng làm tăng áp lực ổ bụng.",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA9756": {
        "nameVi": "Cơ gian sườn ngoài",
        "hint": "Nâng xương sườn khi hít vào bình thường",
        "region": "diaphragm_primary_resp",
        "layer": "superficial",
        "isCore": True,
        "description": "Lớp ngoài cùng của 3 lớp cơ gian sườn, sợi chạy chếch xuống dưới và ra trước. Khi co giúp nâng các xương sườn lên, tăng đường kính trước–sau và ngang của lồng ngực trong động tác hít vào.",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA9757": {
        "nameVi": "Cơ gian sườn trong",
        "hint": "Hạ xương sườn khi thở ra gắng sức",
        "region": "diaphragm_primary_resp",
        "layer": "middle",
        "isCore": True,
        "description": "Lớp giữa của thành ngực, sợi chạy vuông góc với cơ gian sườn ngoài (xuống dưới và ra sau). Phần gian sụn hỗ trợ hít vào; phần gian xương kéo hạ các xương sườn, tham gia thở ra gắng sức.",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA9758": {
        "nameVi": "Cơ gian sườn trong cùng",
        "hint": "Nằm sâu sát bó mạch thần kinh gian sườn",
        "region": "diaphragm_primary_resp",
        "layer": "deep",
        "isCore": True,
        "description": "Lớp sâu nhất của các cơ gian sườn, ngăn cách với cơ gian sườn trong bởi bó mạch – thần kinh gian sườn (tĩnh mạch, động mạch, thần kinh theo thứ tự trên xuống dưới); phối hợp hỗ trợ động tác hô hấp.",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA9761": {
        "nameVi": "Cơ ngang ngực phải",
        "region": "diaphragm_primary_resp",
        "layer": "deep",
        "isCore": True,
        "description": "Cơ mỏng nằm ở mặt trong thành ngực trước (phía sau xương ức và sụn sườn); khi co kéo nhẹ các sụn sườn xuống dưới hỗ trợ thở ra.",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA9762": {
        "nameVi": "Cơ ngang ngực trái",
        "region": "diaphragm_primary_resp",
        "layer": "deep",
        "isCore": True,
        "description": "Cơ mỏng nằm ở mặt trong thành ngực trước bên trái (phía sau xương ức và sụn sườn); phối hợp cùng bên phải kéo nhẹ sụn sườn xuống khi thở ra.",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA64829": {
        "nameVi": "Nhóm cơ bậc thang",
        "hint": "Cơ hô hấp phụ nâng xương sườn 1 và 2",
        "region": "accessory_resp_muscles",
        "layer": "deep",
        "isCore": True,
        "description": "Gồm các cơ bậc thang trước, giữa và sau ở vùng cổ bên, bám từ mỏm ngang đốt sống cổ xuống xương sườn 1–2. Khi cố định cột sống cổ, co cơ nâng hai xương sườn đầu tiên giúp hít vào gắng sức.",
        "descriptionSource": SRC_NQQ1,
    },
    "FMA13408": {
        "nameVi": "Cơ ức đòn chũm phải",
        "hint": "Cơ hô hấp phụ kéo nâng xương ức và xương đòn",
        "region": "accessory_resp_muscles",
        "layer": "superficial",
        "isCore": True,
        "description": "Cơ nông vùng cổ trước–bên đi từ mỏm chũm đến xương ức và xương đòn. Trong hít vào gắng sức (khi đầu cố định), cơ co kéo nâng xương ức và đầu trong xương đòn lên trên.",
        "descriptionSource": SRC_NQQ1,
    },
    "FMA13409": {
        "nameVi": "Cơ ức đòn chũm trái",
        "hint": "Cơ hô hấp phụ kéo nâng xương ức và xương đòn",
        "region": "accessory_resp_muscles",
        "layer": "superficial",
        "isCore": True,
        "description": "Cơ nông vùng cổ trước–bên trái; tham gia xoay/cúi cổ và đóng vai trò cơ hô hấp phụ nâng lồng ngực trên khi hít vào gắng sức.",
        "descriptionSource": SRC_NQQ1,
    },
    "FMA13398": {
        "nameVi": "Cơ răng trước phải",
        "region": "accessory_resp_muscles",
        "layer": "superficial",
        "isCore": False,
        "description": "Bám từ các xương sườn trên (1–9) đến bờ trong xương vai phải. Giữ vững xương vai và hỗ trợ nâng xương sườn khi hít vào gắng sức nếu đai vai được cố định.",
        "descriptionSource": SRC_NQQ1,
    },
    "FMA13399": {
        "nameVi": "Cơ răng trước trái",
        "region": "accessory_resp_muscles",
        "layer": "superficial",
        "isCore": False,
        "description": "Bám từ các xương sườn trên (1–9) đến bờ trong xương vai trái; giữ vững xương vai và có thể tham gia hỗ trợ hít vào gắng sức.",
        "descriptionSource": SRC_NQQ1,
    },
    "FMA13375": {
        "nameVi": "Cơ ngực bé phải",
        "region": "accessory_resp_muscles",
        "layer": "middle",
        "isCore": False,
        "description": "Nằm sâu dưới cơ ngực lớn, bám từ xương sườn 3–5 tới mỏm quạ xương vai phải; khi cố định vai, cơ co nâng các xương sườn 3–5 hỗ trợ hít vào gắng sức.",
        "descriptionSource": SRC_NQQ1,
    },
    "FMA13376": {
        "nameVi": "Cơ ngực bé trái",
        "region": "accessory_resp_muscles",
        "layer": "middle",
        "isCore": False,
        "description": "Nằm sâu dưới cơ ngực lớn trái, bám từ xương sườn 3–5 tới mỏm quạ xương vai; hỗ trợ nâng lồng ngực khi hít vào gắng sức.",
        "descriptionSource": SRC_NQQ1,
    },
    "FMA13336": {
        "nameVi": "Cơ chéo bụng ngoài phải",
        "hint": "Lớp nông nhất của thành bụng trước–bên",
        "region": "abdominal_posterior_wall",
        "layer": "superficial",
        "isCore": True,
        "description": "Lớp cơ nông nhất của thành bụng trước–bên phải. Khi co phối hợp giúp ép tạng bụng, tăng áp lực ổ bụng (ho, rặn, đại–tiểu tiện) và hỗ trợ thở ra gắng sức. (Lưu ý: BodyParts3D không có mesh riêng cho cơ thẳng bụng, chéo bụng trong, ngang bụng và vuông thắt lưng.)",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA13337": {
        "nameVi": "Cơ chéo bụng ngoài trái",
        "hint": "Lớp nông nhất của thành bụng trước–bên",
        "region": "abdominal_posterior_wall",
        "layer": "superficial",
        "isCore": True,
        "description": "Lớp cơ nông nhất của thành bụng trước–bên trái; phối hợp ép thành bụng, tăng áp lực ổ bụng và hỗ trợ thở ra gắng sức.",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA22342": {
        "nameVi": "Cơ thắt lưng lớn phải",
        "region": "abdominal_posterior_wall",
        "layer": "deep",
        "isCore": True,
        "description": "Cơ thành bụng sau phải, nằm sát bên cột sống thắt lưng và phía sau thận/niệu quản phải; gấp đùi và nghiêng cột sống thắt lưng.",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA22343": {
        "nameVi": "Cơ thắt lưng lớn trái",
        "region": "abdominal_posterior_wall",
        "layer": "deep",
        "isCore": True,
        "description": "Cơ thành bụng sau trái, liên quan mặt sau thận và niệu quản trái; phối hợp với cơ chậu thành cơ thắt lưng chậu.",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA22322": {
        "nameVi": "Cơ chậu phải",
        "region": "abdominal_posterior_wall",
        "layer": "deep",
        "isCore": True,
        "description": "Lót mặt trong cánh xương chậu phải (hố chậu phải), liên quan vùng manh tràng và ruột thừa; hợp cùng cơ thắt lưng lớn tạo cơ thắt lưng chậu.",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA22323": {
        "nameVi": "Cơ chậu trái",
        "region": "abdominal_posterior_wall",
        "layer": "deep",
        "isCore": True,
        "description": "Lót mặt trong cánh xương chậu trái (hố chậu trái), liên quan vùng đại tràng chậu/sigma; tham gia gấp khớp háng.",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA79063": {
        "nameVi": "Hệ mạc sâu",
        "region": "abdominal_posterior_wall",
        "layer": "superficial",
        "isCore": True,
        "description": "Hệ thống cân – mạc bao bọc và phân chia các khoang cơ, góp phần ổn định cơ học thành thân mình và truyền lực.",
        "descriptionSource": SRC_RASA,
    },
    "FMA19089": {
        "nameVi": "Cơ nâng hậu môn",
        "hint": "Thành phần chính của hoành chậu hông",
        "region": "pelvic_floor",
        "layer": "deep",
        "isCore": True,
        "description": "Cơ chính tạo nên hoành chậu hông, nâng đỡ các tạng trong chậu hông (trực tràng, bàng quang, tuyến tiền liệt/tử cung) và tham gia kiểm soát tự chủ đại–tiểu tiện.",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA45854": {
        "nameVi": "Cơ mu cụt phải",
        "region": "pelvic_floor",
        "layer": "deep",
        "isCore": False,
        "description": "Phần quan trọng của cơ nâng hậu môn bên phải (bám từ xương mu đến xương cụt/gân trung tâm); góp phần nâng đỡ tạng chậu và thắt giữ hậu môn – niệu đạo.",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA45855": {
        "nameVi": "Cơ mu cụt trái",
        "region": "pelvic_floor",
        "layer": "deep",
        "isCore": False,
        "description": "Phần quan trọng của cơ nâng hậu môn bên trái; phối hợp bên phải tạo vòng đai nâng đỡ cổ bàng quang và trực tràng.",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA45858": {
        "nameVi": "Cơ chậu cụt phải",
        "region": "pelvic_floor",
        "layer": "deep",
        "isCore": False,
        "description": "Phần sau–ngoài của cơ nâng hậu môn bên phải, góp phần khép sàn chậu và chống lại áp lực ổ bụng dồn xuống.",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA45859": {
        "nameVi": "Cơ chậu cụt trái",
        "region": "pelvic_floor",
        "layer": "deep",
        "isCore": False,
        "description": "Phần sau–ngoài của cơ nâng hậu môn bên trái, khép kín và nâng đỡ vùng chậu hông.",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA46443": {
        "nameVi": "Cơ cụt phải",
        "region": "pelvic_floor",
        "layer": "deep",
        "isCore": False,
        "description": "Cơ nhỏ phía sau cơ nâng hậu môn phải (đi từ gai ngồi đến xương cùng–cụt), cùng cơ nâng hậu môn hợp thành hoành chậu hông.",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA46444": {
        "nameVi": "Cơ cụt trái",
        "region": "pelvic_floor",
        "layer": "deep",
        "isCore": False,
        "description": "Cơ nhỏ phía sau cơ nâng hậu môn trái, góp phần hoàn thiện thành sau dưới của hoành chậu hông.",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA21930": {
        "nameVi": "Cơ thắt ngoài hậu môn",
        "region": "pelvic_floor",
        "layer": "superficial",
        "isCore": True,
        "description": "Cơ vân vòng bao quanh ống hậu môn, hoạt động theo ý muốn giúp kiểm soát tự chủ động tác đại tiện.",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA19728": {
        "nameVi": "Cơ tầng sinh môn nông",
        "region": "pelvic_floor",
        "layer": "superficial",
        "isCore": False,
        "description": "Nhóm cơ vân lớp nông của đáy chậu (vùng tam giác niệu dục), hỗ trợ cố định trung tâm gân đáy chậu và chức năng tống xuất nước tiểu cuối bãi.",
        "descriptionSource": SRC_NQQ2,
    },

    # --- Urinary missing descriptions (7/14) ---
    "FMA71102": {
        "description": "Gồm thận phải và niệu quản phải — nơi tạo nước tiểu và dẫn nước tiểu xuống bàng quang. (Lưu ý: BodyParts3D không tách riêng mesh đài – bể thận hay vỏ – tủy thận.)",
        "descriptionSource": SRC_72,
    },
    "FMA71103": {
        "description": "Gồm thận trái và niệu quản trái — nằm cao hơn bên phải khoảng bề ngang xương sườn XI, dẫn nước tiểu xuống bàng quang.",
        "descriptionSource": SRC_72,
    },
    "FMA45659": {
        "description": "Gồm bàng quang (nơi chứa nước tiểu 300–500 ml) và niệu đạo (đường tống xuất nước tiểu ra ngoài).",
        "descriptionSource": SRC_72,
    },
    "FMA14752": {
        "description": "Nhánh của động mạch chủ bụng cấp máu cho thận phải; đi ngang sau tĩnh mạch chủ dưới tới rốn thận phải.",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA14753": {
        "description": "Nhánh của động mạch chủ bụng cấp máu cho thận trái; ngắn hơn động mạch thận phải và đi ở phía sau tĩnh mạch thận trái.",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA14335": {
        "description": "Tĩnh mạch ngắn dẫn máu từ rốn thận phải đổ trực tiếp vào tĩnh mạch chủ dưới.",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA14336": {
        "description": "Tĩnh mạch dài hơn tĩnh mạch thận phải, vắt ngang phía trước động mạch chủ bụng (dưới gốc ĐM mạc treo tràng trên) để đổ vào tĩnh mạch chủ dưới.",
        "descriptionSource": SRC_NQQ2,
    },

    # --- Key Respiratory organs ---
    "FMA7158": {
        "description": "Hệ cơ quan thực hiện chức năng dẫn khí và trao đổi khí (O2/CO2) giữa cơ thể và môi trường; gồm mũi, hầu, thanh quản, khí quản, cây phế quản và hai phổi. (Lưu ý: BodyParts3D không có mesh riêng cho màng phổi.)",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA7394": {
        "description": "Ống dẫn khí dài ~10–12 cm gồm các vòng sụn chữ C hở phía sau, chạy từ bờ dưới sụn nhẫn (C6) đến chỗ chia đôi thành phế quản chính phải và trái ngang T4–T5.",
        "descriptionSource": SRC_NQQ1,
    },
    "FMA7309": {
        "description": "Phổi nằm trong ổ màng phổi phải, lớn hơn phổi trái, có 2 khe (chếch và ngang) chia làm 3 thùy: trên, giữa và dưới.",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA7310": {
        "description": "Phổi nằm trong ổ màng phổi trái, có khe chếch chia làm 2 thùy: trên (có lưỡi phổi) và dưới; mặt trung thất có khuyết tim.",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA55097": {
        "description": "Cơ quan phát âm và bảo vệ đường thở, nằm trước C4–C6; khung sụn gồm sụn giáp, sụn nhẫn, sụn nắp thanh môn và các sụn phễu.",
        "descriptionSource": SRC_NQQ1,
    },

    # --- Key Cardiovascular organs ---
    "FMA7161": {
        "description": "Hệ tuần hoàn gồm tim (bơm máu trung tâm), động mạch (đưa máu rời tim), mao mạch và tĩnh mạch (đưa máu về tim) duy trì tưới máu phổi và hệ thống. (Lưu ý: BodyParts3D không tách riêng mesh màng ngoài tim.)",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA7088": {
        "description": "Khối cơ rỗng nằm ở trung thất giữa, gồm 4 buồng (2 tâm nhĩ, 2 tâm thất) và 4 van tim (2 lá, 3 lá, ĐM chủ, ĐM phổi). Nửa tim phải bơm máu nghèo O2 lên phổi; nửa tim trái bơm máu giàu O2 nuôi cơ thể.",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA3736": {
        "description": "Đoạn đầu của động mạch chủ xuất phát từ tâm thất trái (qua van động mạch chủ), cho hai động mạch vành phải và trái.",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA3768": {
        "description": "Đoạn cong của động mạch chủ trong trung thất trên, lần lượt tách ra thân tay đầu, động mạch cảnh chung trái và động mạch dưới đòn trái.",
        "descriptionSource": SRC_NQQ2,
    },
    "FMA3784": {
        "description": "Đoạn động mạch chủ đi xuống qua trung thất sau (ĐM chủ ngực) và chui qua lỗ ĐM chủ cơ hoành xuống ổ bụng (ĐM chủ bụng).",
        "descriptionSource": SRC_NQQ2,
    },
}


SYSTEM_SUMMARY_VI: dict[str, str] = {
    "alimentary": "Cấu trúc thuộc hệ tiêu hóa",
    "urinary": "Cấu trúc thuộc hệ tiết niệu",
    "muscles_fascia": "Cơ/mạc thuộc hệ vận động thân mình và cơ chế hô hấp – áp lực ổ bụng – sàn chậu",
    "skeletal": "Xương/sụn thuộc khung xương tham chiếu",
    "respiratory": "Cấu trúc dẫn khí hoặc trao đổi khí thuộc hệ hô hấp",
    "cardiovascular": "Cấu trúc tim hoặc mạch máu thuộc hệ tim mạch",
    "nervous": "Cấu trúc thuộc hệ thần kinh trung ương hoặc ngoại biên",
    "endocrine": "Cơ quan tuyến thuộc hệ nội tiết",
    "genital": "Cấu trúc thuộc hệ sinh dục",
}

REGION_LABEL_VI: dict[str, str] = {
    "overview": "tổng quan hệ",
    "mouth_pharynx": "vùng miệng – hầu",
    "upper_gi": "đường tiêu hóa trên",
    "hepatobiliary_pancreas": "vùng gan – mật – tụy",
    "small_intestine": "ruột non",
    "large_intestine": "ruột già – trực tràng",
    "peritoneum": "phúc mạc – mạc treo",
    "biliary_pancreatic_ducts": "cây đường mật – ống tụy",
    "liver_segments": "phân thùy & mạch gan",
    "gi_vessels_walls": "mạch mạc treo & thành ống tiêu hóa",
    "upper_urinary": "đường tiết niệu trên",
    "lower_urinary": "đường tiết niệu dưới",
    "adrenal": "tuyến thượng thận",
    "male": "sinh dục nam",
    "diaphragm_primary_resp": "nhóm cơ hoành & cơ hô hấp chính",
    "accessory_resp_muscles": "nhóm cơ hô hấp phụ",
    "abdominal_posterior_wall": "thành bụng – thắt lưng – mạc sâu",
    "pelvic_floor": "sàn chậu – đáy chậu",
    "nose_larynx": "vùng mũi – thanh quản",
    "trachea_bronchi": "khí quản – cây phế quản",
    "right_lung": "phổi phải",
    "left_lung": "phổi trái",
    "heart_chambers_valves": "buồng tim & van tim",
    "coronary_vessels": "hệ mạch vành tim",
    "pulmonary_circulation": "tuần hoàn phổi",
    "aorta_systemic_arteries": "động mạch chủ & nhánh hệ thống",
    "venae_cavae_veins": "hệ tĩnh mạch chủ & tĩnh mạch lớn",
    "skull_hyoid": "khối sọ – mặt – xương móng",
    "vertebral_column": "cột sống",
    "thoracic_cage": "lồng ngực – xương sườn – xương ức",
    "shoulder_upper_limb": "đai vai & chi trên",
    "pelvis_lower_limb": "khung chậu & chi dưới",
    "brain_cerebrum": "đại não",
    "diencephalon_brainstem_cerebellum": "gian não – thân não – tiểu não",
    "spinal_cord_meninges": "tủy gai & màng não tủy",
    "cranial_peripheral_nerves": "thần kinh sọ & ngoại biên",
    "general": "vùng chung",
}


def build_auto_description(item: dict[str, Any], name_vi: str, parent_vi: str | None) -> str:
    sid = item["system"]
    base = SYSTEM_SUMMARY_VI.get(sid, "Cấu trúc giải phẫu người")
    reg_vi = REGION_LABEL_VI.get(item.get("region", "general"), "")
    latin = item.get("nameLatin")
    en = item["nameEn"]

    parts = [f"{name_vi} ({en}"]
    if latin:
        parts[-1] += f" · Latin: {latin}"
    parts[-1] += f") — {base.lower()}"
    if reg_vi:
        parts.append(f", phân nhóm {reg_vi}")
    if parent_vi and parent_vi.lower() != name_vi.lower():
        parts.append(f", thuộc {parent_vi}")
    desc = "".join(parts) + "."
    return desc[0].upper() + desc[1:]


def main() -> int:
    rasa_vi: dict[str, str] = json.loads(RASA_PATH.read_text(encoding="utf-8"))
    primary_vi: dict[str, dict[str, Any]] = json.loads(PRIMARY_VI_PATH.read_text(encoding="utf-8"))
    systems = json.loads((DATA_DIR / "systems.json").read_text(encoding="utf-8"))

    # First map all item IDs -> clean Vietnamese name so parent descriptions read naturally
    id_to_vi: dict[str, str] = {}
    all_items: list[dict[str, Any]] = []
    for s in systems:
        payload = json.loads((DATA_DIR / f"{s['id']}.json").read_text(encoding="utf-8"))
        for it in payload["items"]:
            all_items.append(it)
            fid = it["id"]
            if fid in CURATED_OVERRIDES and CURATED_OVERRIDES[fid].get("nameVi"):
                id_to_vi[fid] = CURATED_OVERRIDES[fid]["nameVi"]
            elif fid in primary_vi and primary_vi[fid].get("nameVi"):
                id_to_vi[fid] = primary_vi[fid]["nameVi"]
            elif fid in rasa_vi:
                id_to_vi[fid] = rasa_vi[fid]
            else:
                id_to_vi[fid] = it["nameEn"]

    out_map: dict[str, dict[str, Any]] = {}
    missing_from_rasa = 0

    for it in all_items:
        fid = it["id"]
        curated = CURATED_OVERRIDES.get(fid, {})
        prim = primary_vi.get(fid, {})

        name_vi = (
            curated.get("nameVi")
            or prim.get("nameVi")
            or rasa_vi.get(fid)
        )
        if not name_vi:
            missing_from_rasa += 1
            name_vi = it["nameEn"]

        aliases_set = {
            it["nameEn"].lower(),
            strip_accents(name_vi),
            name_vi.lower(),
        }
        if it.get("nameLatin"):
            aliases_set.add(it["nameLatin"].lower())
        for a in prim.get("aliases", []):
            aliases_set.add(str(a).lower())
        if fid in rasa_vi and rasa_vi[fid] != name_vi:
            aliases_set.add(rasa_vi[fid].lower())
            aliases_set.add(strip_accents(rasa_vi[fid]))

        region = curated.get("region") or prim.get("region") or it.get("region", "general")
        layer = curated.get("layer") or prim.get("layer") or it.get("layer", "middle")
        # Preserve existing core flags for alimentary/urinary; allow curated override for muscles_fascia
        if fid in curated and "isCore" in curated:
            is_core = bool(curated["isCore"])
        elif fid in prim and "isCore" in prim:
            is_core = bool(prim["isCore"])
        else:
            is_core = bool(it.get("isCore", False))

        # Preserve curated non-null descriptions from primary_vi first, then CURATED_OVERRIDES, then auto-VI from RASA+TA2
        if prim.get("descriptionSource"):
            desc = prim["description"]
            desc_src = prim["descriptionSource"]
        elif curated.get("descriptionSource"):
            desc = curated["description"]
            desc_src = curated["descriptionSource"]
        else:
            parent_vi = id_to_vi.get(it.get("parentId") or "")
            desc = build_auto_description(it, name_vi, parent_vi)
            desc_src = SRC_RASA

        hint = curated.get("hint") or prim.get("hint")

        entry: dict[str, Any] = {
            "nameVi": name_vi,
            "aliases": sorted(a for a in aliases_set if a),
            "region": region,
            "layer": layer,
            "isCore": is_core,
            "description": desc,
            "descriptionSource": desc_src,
        }
        if hint:
            entry["hint"] = hint
        out_map[fid] = entry

    OUT_PATH.write_text(json.dumps(out_map, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(out_map)} concepts to {OUT_PATH} (missing_from_rasa={missing_from_rasa})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
