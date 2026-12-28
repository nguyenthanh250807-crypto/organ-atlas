"""Extract digestive-focused Netter Vietnamese plates, SlideShare histology slides,
and populate verbatim Vietnamese caption labels for existing mh1_*/mh2_* plates.

Strictly follows user_global fidelity:
- No fabricated labels, box coords, pin coords, or descriptions.
- All extracted images go to public/sections/images/ per user's explicit confirmation
  ("có quyền đăng tải" / Option B) with exact sourceFile, sourcePage, and attribution.
- Skips non-digestive Netter pages (paranasal sinuses, posterior wall muscles/nerves,
  blurry angiogram, general reflex schematics, renal-only sections, pelvic fascia/bladder).

Usage:
  python scripts/extract_netter_and_slideshare.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pymupdf

PROJECT_DIR = Path(__file__).resolve().parent.parent
SECTIONS_DIR = PROJECT_DIR / "public" / "sections"
IMAGES_DIR = SECTIONS_DIR / "images"
PLATES_DIR = SECTIONS_DIR / "plates"
INDEX_PATH = SECTIONS_DIR / "index.json"

NETTER_PDF = Path(r"C:\Users\LENOVO\Downloads\atlas giai phau nguoi netter tieng viet_hinhanhykh_202612282201_33110.pdf")
NETTER_SOURCE = "atlas giai phau nguoi netter tieng viet_hinhanhykh_202612282201_33110.pdf"

SLIDESHARE_PDF = Path(r"C:\Users\LENOVO\Downloads\SlideShare-Presentation.pdf")
SLIDESHARE_SOURCE = "SlideShare-Presentation.pdf (Mô học Ống tiêu hóa — ThS. BS. Huỳnh Ngọc Linh, ĐHYK PNT)"

# (page_1idx, plate_id, title_vi, atlasGroup, category, system, fmaIds)
NETTER_SPECS: list[tuple[int, str, str, str, str, str, list[str]]] = [
    # Oral, salivary, pharynx, esophagus, peritoneum (p.1, p.4-20, p.27-33)
    (1, "netter_p01_facial_nerve_parotid", "Các nhánh thần kinh mặt và tuyến mang tai", "glands_hepatobiliary", "anatomy", "alimentary", ["FMA49184"]),
    (4, "netter_p04_oral_exam", "Thăm khám ổ miệng", "oral_pharynx_peritoneum", "anatomy", "alimentary", ["FMA49184", "FMA54640", "FMA55021"]),
    (5, "netter_p05_roof_of_mouth", "Trần miệng (khẩu cái cứng & mềm)", "oral_pharynx_peritoneum", "anatomy", "alimentary", ["FMA49184", "FMA55021", "FMA52746"]),
    (6, "netter_p06_floor_of_mouth", "Sàn miệng", "oral_pharynx_peritoneum", "anatomy", "alimentary", ["FMA49184", "FMA54640", "FMA55093"]),
    (7, "netter_p07_teeth", "Răng (cấu tạo và cung răng)", "oral_pharynx_peritoneum", "anatomy", "alimentary", ["FMA12516", "FMA49184"]),
    (8, "netter_p08_tongue_1", "Lưỡi — hình thể và cơ", "oral_pharynx_peritoneum", "anatomy", "alimentary", ["FMA54640", "FMA46689"]),
    (9, "netter_p09_tongue_2", "Lưỡi — nhú lưỡi và thần kinh", "oral_pharynx_peritoneum", "anatomy", "alimentary", ["FMA54640", "FMA46689"]),
    (10, "netter_p10_tongue_salivary_sections", "Lưỡi và tuyến nước bọt: các thiết đồ", "glands_hepatobiliary", "anatomy", "alimentary", ["FMA54640", "FMA55093", "FMA59791"]),
    (11, "netter_p11_salivary_glands", "Các tuyến nước bọt", "glands_hepatobiliary", "anatomy", "alimentary", ["FMA55093", "FMA59791", "FMA49184"]),
    (12, "netter_p12_oral_pharynx_innervation", "Chi phối thần kinh hướng vào miệng và hầu", "oral_pharynx_peritoneum", "anatomy", "alimentary", ["FMA49184", "FMA54877"]),
    (13, "netter_p13_pharynx_sagittal", "Hầu — thiết đồ đứng dọc", "oral_pharynx_peritoneum", "anatomy", "alimentary", ["FMA54877", "FMA49184"]),
    (14, "netter_p14_pharynx_interior_fauces", "Họng và eo họng", "oral_pharynx_peritoneum", "anatomy", "alimentary", ["FMA54877", "FMA59992", "FMA55021"]),
    (15, "netter_p15_pharynx_muscles_sagittal", "Các cơ của hầu: thiết đồ đứng dọc", "oral_pharynx_peritoneum", "anatomy", "alimentary", ["FMA54877"]),
    (16, "netter_p16_pharynx_opened_post", "Hầu: mở ra nhìn từ sau", "oral_pharynx_peritoneum", "anatomy", "alimentary", ["FMA54877"]),
    (17, "netter_p17_pharynx_muscles_post", "Các cơ của hầu: mở một phần nhìn từ sau", "oral_pharynx_peritoneum", "anatomy", "alimentary", ["FMA54877"]),
    (18, "netter_p18_esophagus_in_situ", "Thực quản ở tại chỗ", "oral_pharynx_peritoneum", "anatomy", "alimentary", ["FMA7131"]),
    (19, "netter_p19_esophagus_constrictions", "Định khu và các chỗ hẹp của thực quản", "oral_pharynx_peritoneum", "anatomy", "alimentary", ["FMA7131", "FMA13295"]),
    (20, "netter_p20_esophagogastric_junction", "Chỗ nối thực quản – dạ dày", "oral_pharynx_peritoneum", "anatomy", "alimentary", ["FMA7131", "FMA7148", "FMA13295"]),
    (21, "netter_p21_esophageal_arteries", "Động mạch của thực quản", "vascular", "anatomy", "arterial", ["FMA7131", "FMA14812"]),
    (22, "netter_p22_esophageal_veins", "Tĩnh mạch của thực quản", "vascular", "anatomy", "venous", ["FMA7131", "FMA14329"]),
    (24, "netter_p24_post_abdomen_arteries", "Các động mạch của thành bụng sau", "vascular", "anatomy", "arterial", ["FMA14812", "FMA14749", "FMA14750"]),
    (25, "netter_p25_post_abdomen_veins", "Các tĩnh mạch của thành bụng sau", "vascular", "anatomy", "venous", ["FMA10951", "FMA14332", "FMA15391"]),
    (27, "netter_p27_abdomen_regions", "Các vùng và các mặt phẳng của bụng", "oral_pharynx_peritoneum", "anatomy", "alimentary", ["FMA9584"]),
    (28, "netter_p28_greater_omentum", "Các mạc nối lớn và tạng bụng", "oral_pharynx_peritoneum", "anatomy", "alimentary", ["FMA9584", "FMA7148", "FMA14546"]),
    (29, "netter_p29_mesentery_relations_1", "Các liên quan mạc treo ruột", "oral_pharynx_peritoneum", "anatomy", "alimentary", ["FMA9584", "FMA14647", "FMA7200"]),
    (30, "netter_p30_mesentery_relations_2", "Các liên quan mạc treo ruột (tiếp theo)", "oral_pharynx_peritoneum", "anatomy", "alimentary", ["FMA9584", "FMA14647"]),
    (31, "netter_p31_omental_bursa_stomach_reflected", "Túi mạc nối: dạ dày được lật lên", "oral_pharynx_peritoneum", "anatomy", "alimentary", ["FMA9584", "FMA7148", "FMA7198"]),
    (32, "netter_p32_omental_bursa_cross_section", "Túi mạc nối: thiết đồ ngang", "oral_pharynx_peritoneum", "anatomy", "alimentary", ["FMA9584", "FMA7148", "FMA7197", "FMA7196"]),
    (33, "netter_p33_peritoneum_post_wall", "Phúc mạc của thành bụng sau", "oral_pharynx_peritoneum", "anatomy", "alimentary", ["FMA9584", "FMA14647"]),

    # GI Organs (p.34-44)
    (34, "netter_p34_stomach_in_situ", "Dạ dày ở tại chỗ", "gi_organs", "anatomy", "alimentary", ["FMA7148", "FMA7197", "FMA7202"]),
    (35, "netter_p35_stomach_mucosa", "Niêm mạc dạ dày", "gi_organs", "anatomy", "alimentary", ["FMA7148"]),
    (36, "netter_p36_stomach_musculature", "Cơ dạ dày", "gi_organs", "anatomy", "alimentary", ["FMA7148"]),
    (37, "netter_p37_duodenum_in_situ", "Tá tràng ở tại chỗ", "gi_organs", "anatomy", "alimentary", ["FMA7206", "FMA7198"]),
    (38, "netter_p38_duodenum_mucosa_muscle", "Niêm mạc và cơ tá tràng", "gi_organs", "anatomy", "alimentary", ["FMA7206"]),
    (39, "netter_p39_small_intestine_mucosa_muscle", "Niêm mạc và cơ ruột non", "gi_organs", "anatomy", "alimentary", ["FMA7200", "FMA7207", "FMA7208"]),
    (40, "netter_p40_ileocecal_region_1", "Vùng hồi – manh tràng", "gi_organs", "anatomy", "alimentary", ["FMA7208", "FMA14541", "FMA14542"]),
    (41, "netter_p41_ileocecal_region_2", "Vùng hồi – manh tràng (tiếp theo)", "gi_organs", "anatomy", "alimentary", ["FMA7208", "FMA14541", "FMA14542"]),
    (42, "netter_p42_appendix", "Ruột thừa (vị trí và cấu tạo)", "gi_organs", "anatomy", "alimentary", ["FMA14542", "FMA14541"]),
    (43, "netter_p43_large_intestine_mucosa_muscle", "Niêm mạc và cơ ruột già", "gi_organs", "anatomy", "alimentary", ["FMA14545", "FMA14546", "FMA14547"]),
    (44, "netter_p44_sigmoid_variations", "Kết tràng xích-ma: những dạng thay đổi về vị trí", "gi_organs", "anatomy", "alimentary", ["FMA14547", "FMA14544"]),

    # Liver, Biliary, Pancreas, Spleen (p.45-51, p.53-55, p.57-58)
    (45, "netter_p45_liver_topography", "Định khu gan", "glands_hepatobiliary", "anatomy", "alimentary", ["FMA7197"]),
    (46, "netter_p46_liver_surfaces_bed", "Các mặt và giường của gan", "glands_hepatobiliary", "anatomy", "alimentary", ["FMA7197", "FMA13362", "FMA13363", "FMA13365"]),
    (47, "netter_p47_liver_in_situ_variations", "Gan ở tại chỗ và những dạng hình thái", "glands_hepatobiliary", "anatomy", "alimentary", ["FMA7197", "FMA7202"]),
    (48, "netter_p48_liver_segments_biliary", "Các phân thùy và hạ phân thùy gan — sự phân bố mạch và đường mật", "glands_hepatobiliary", "anatomy", "alimentary", ["FMA7197", "FMA15739", "FMA13365", "FMA14665"]),
    (49, "netter_p49_liver_intrahepatic_vessels", "Hệ thống mạch và mật trong gan", "glands_hepatobiliary", "anatomy", "alimentary", ["FMA7197", "FMA14329", "FMA14338", "FMA14339", "FMA14340"]),
    (50, "netter_p50_liver_structure_schema", "Cấu trúc gan: sơ đồ", "histology", "histology", "alimentary", ["FMA7197"]),
    (51, "netter_p51_liver_biliary_schema", "Hệ thống đường mật trong gan: sơ đồ", "histology", "histology", "alimentary", ["FMA7197", "FMA14665"]),
    (52, "netter_p52_cross_section_t10", "Thiết đồ ngang bụng ở T10", "radiology", "radiology", "alimentary", ["FMA7197", "FMA7148", "FMA7196"]),
    (53, "netter_p53_gallbladder_extrahepatic_ducts", "Túi mật và ống dẫn mật ngoài gan", "glands_hepatobiliary", "anatomy", "alimentary", ["FMA7202", "FMA14539", "FMA14665"]),
    (54, "netter_p54_choledochoduodenal_junction", "Chỗ nối ống mật chủ – tá tràng", "glands_hepatobiliary", "anatomy", "alimentary", ["FMA14665", "FMA7206", "FMA10419"]),
    (55, "netter_p55_cystic_hepatic_duct_variations", "Các dạng của ống túi mật và ống gan", "glands_hepatobiliary", "anatomy", "alimentary", ["FMA14539", "FMA14665"]),
    (56, "netter_p56_cross_section_t12", "Thiết đồ ngang bụng ở T12", "radiology", "radiology", "alimentary", ["FMA7197", "FMA7148", "FMA7196", "FMA7198"]),
    (57, "netter_p57_pancreas_in_situ", "Tụy ở tại chỗ", "glands_hepatobiliary", "anatomy", "alimentary", ["FMA7198", "FMA10419", "FMA7206"]),
    (58, "netter_p58_spleen", "Lách", "glands_hepatobiliary", "anatomy", "alimentary", ["FMA7196"]),

    # Vessels & Lymphatics (p.59-61, p.63-76)
    (59, "netter_p59_arteries_stomach_liver_spleen", "Các động mạch của dạ dày, gan và lá lách", "vascular", "anatomy", "arterial", ["FMA14812", "FMA14771", "FMA14772", "FMA14773"]),
    (60, "netter_p60_arteries_liver_pancreas_spleen", "Các động mạch của gan, tụy, tá tràng và lá lách", "vascular", "anatomy", "arterial", ["FMA14812", "FMA14772", "FMA14773"]),
    (61, "netter_p61_celiac_trunk_variations", "Những dạng thay đổi của thân động mạch tạng", "vascular", "anatomy", "arterial", ["FMA14812"]),
    (63, "netter_p63_arteries_duodenum_pancreas", "Các động mạch của tá tràng và đầu tụy", "vascular", "anatomy", "arterial", ["FMA7206", "FMA7198", "FMA14749"]),
    (64, "netter_p64_hepatic_artery_variations", "Các dạng động mạch và tuần hoàn phụ cung cấp cho gan và túi mật", "vascular", "anatomy", "arterial", ["FMA14778", "FMA14779", "FMA7202"]),
    (65, "netter_p65_arteries_small_intestine", "Các động mạch của ruột non", "vascular", "anatomy", "arterial", ["FMA14749", "FMA7200"]),
    (66, "netter_p66_arteries_large_intestine", "Các động mạch của ruột già", "vascular", "anatomy", "arterial", ["FMA14749", "FMA14750", "FMA14810", "FMA14811", "FMA14826"]),
    (67, "netter_p67_colic_artery_variations", "Các dạng động mạch của kết tràng", "vascular", "anatomy", "arterial", ["FMA14810", "FMA14811", "FMA14826", "FMA14830"]),
    (68, "netter_p68_veins_stomach_duod_pancreas_spleen", "Các tĩnh mạch của dạ dày, tụy, tá tràng và lá lách", "vascular", "anatomy", "venous", ["FMA14329", "FMA14331", "FMA7148"]),
    (69, "netter_p69_veins_small_intestine", "Các tĩnh mạch của ruột non", "vascular", "anatomy", "venous", ["FMA14332", "FMA7200"]),
    (70, "netter_p70_veins_large_intestine", "Các tĩnh mạch ruột già", "vascular", "anatomy", "venous", ["FMA14332", "FMA15391"]),
    (71, "netter_p71_portal_vein_anastomoses", "Các nhánh tĩnh mạch cửa gan: các vòng nối cửa – chủ", "vascular", "anatomy", "venous", ["FMA14329", "FMA50735", "FMA10951"]),
    (72, "netter_p72_portal_vein_variations", "Các dạng tĩnh mạch cửa gan", "vascular", "anatomy", "venous", ["FMA14329", "FMA50735"]),
    (73, "netter_p73_lymphatics_stomach", "Các mạch và hạch bạch huyết của dạ dày", "vascular", "anatomy", "alimentary", ["FMA7148"]),
    (74, "netter_p74_lymphatics_pancreas", "Các mạch và hạch bạch huyết của tụy", "vascular", "anatomy", "alimentary", ["FMA7198"]),
    (75, "netter_p75_lymphatics_small_intestine", "Các mạch và hạch bạch huyết của ruột non", "vascular", "anatomy", "alimentary", ["FMA7200"]),
    (76, "netter_p76_lymphatics_large_intestine", "Các mạch và hạch bạch huyết của ruột già", "vascular", "anatomy", "alimentary", ["FMA14545", "FMA14546", "FMA14547"]),

    # GI Autonomic Nerves (p.77-82, p.86-87)
    (77, "netter_p77_abdomen_autonomic_nerves", "Các thần kinh và hạch tự chủ của bụng", "other_systems", "anatomy", "alimentary", ["FMA14812", "FMA14749"]),
    (78, "netter_p78_nerves_stomach_duodenum_1", "Các thần kinh của dạ dày và tá tràng", "other_systems", "anatomy", "alimentary", ["FMA7148", "FMA7206"]),
    (79, "netter_p79_nerves_stomach_duodenum_2", "Các thần kinh của dạ dày và tá tràng (tiếp theo)", "other_systems", "anatomy", "alimentary", ["FMA7148", "FMA7206"]),
    (80, "netter_p80_nerves_stomach_duodenum_schema", "Chi phối thần kinh của dạ dày và tá tràng: sơ đồ", "other_systems", "anatomy", "alimentary", ["FMA7148", "FMA7206"]),
    (81, "netter_p81_nerves_small_intestine", "Các thần kinh của ruột non", "other_systems", "anatomy", "alimentary", ["FMA7200"]),
    (82, "netter_p82_nerves_large_intestine", "Các thần kinh của ruột già", "other_systems", "anatomy", "alimentary", ["FMA14545", "FMA14546", "FMA14547"]),
    (86, "netter_p86_nerves_liver_biliary", "Chi phối thần kinh gan và đường mật: sơ đồ", "other_systems", "anatomy", "alimentary", ["FMA7197", "FMA7202"]),
    (87, "netter_p87_nerves_pancreas", "Chi phối thần kinh tuyến tụy: sơ đồ", "other_systems", "anatomy", "alimentary", ["FMA7198"]),

    # Key digestive cross-sections, CT, and rectum/pelvis (p.92, p.94, p.95, p.96)
    (92, "netter_p92_abdomen_sagittal_section", "Thành bụng và tạng: thiết đồ đứng dọc giữa", "radiology", "radiology", "alimentary", ["FMA7148", "FMA7197", "FMA9584", "FMA14544"]),
    (94, "netter_p94_abdomen_ct_series", "Cắt lớp bụng: các hình ảnh cắt lớp điện toán theo mặt phẳng ngang", "radiology", "radiology", "alimentary", ["FMA7197", "FMA7148", "FMA7196", "FMA7198"]),
    (95, "netter_p95_pelvic_organs_female", "Tạng chậu hông và đáy chậu: nữ (liên quan trực tràng)", "gi_organs", "anatomy", "alimentary", ["FMA14544"]),
    (96, "netter_p96_pelvic_organs_male", "Tạng chậu hông và đáy chậu: nam (liên quan trực tràng)", "gi_organs", "anatomy", "alimentary", ["FMA14544"]),
]

# SlideShare-Presentation.pdf (29 pure visual diagram/histology micrograph slides)
SLIDESHARE_SPECS: list[tuple[int, str, str, str, str, list[str]]] = [
    (3, "mh_ss_s03_gi_overview", "Sơ đồ tổng quan hệ tiêu hóa", "oral_pharynx_peritoneum", "anatomy", ["FMA7131", "FMA7148", "FMA7197", "FMA7200"]),
    (7, "mh_ss_s07_tooth_section", "Hình vẽ cắt dọc một răng hàm dưới", "oral_pharynx_peritoneum", "anatomy", ["FMA12516"]),
    (8, "mh_ss_s08_tongue_overview", "Lưỡi — hình thể ngoài và các nhú", "oral_pharynx_peritoneum", "anatomy", ["FMA54640"]),
    (9, "mh_ss_s09_tongue_papillae", "Vi thể các nhú lưỡi (dạng chỉ, dạng đài, nụ vị giác)", "histology", "histology", ["FMA54640"]),
    (10, "mh_ss_s10_tongue_mucosa_3d", "Sơ đồ cấu tạo mô học bề mặt lưỡi", "histology", "histology", ["FMA54640"]),
    (11, "mh_ss_s11_taste_bud", "Sơ đồ cấu tạo nụ vị giác", "histology", "histology", ["FMA54640"]),
    (12, "mh_ss_s12_gi_wall_general", "Sơ đồ cấu tạo chung 4 tầng ống tiêu hóa", "histology", "histology", ["FMA7200"]),
    (13, "mh_ss_s13_gi_wall_layers_3d", "Minh họa các tầng thành ống tiêu hóa", "histology", "histology", ["FMA7200"]),
    (21, "mh_ss_s21_esophagus_xs_schema", "Sơ đồ cấu tạo cắt ngang thực quản", "histology", "histology", ["FMA7131"]),
    (22, "mh_ss_s22_esophagus_micro", "Vi thể thành thực quản (biểu mô lát tầng, tuyến thực quản, cơ vân)", "histology", "histology", ["FMA7131"]),
    (23, "mh_ss_s23_esophagus_epithelium", "Vi thể biểu mô lát tầng không sừng hóa thực quản", "histology", "histology", ["FMA7131"]),
    (24, "mh_ss_s24_stomach_regions", "Các vùng giải phẫu của dạ dày", "gi_organs", "anatomy", ["FMA7148"]),
    (26, "mh_ss_s26_gej_comparison", "So sánh vi thể thực quản – dạ dày – tá tràng", "histology", "histology", ["FMA7131", "FMA7148", "FMA7206"]),
    (27, "mh_ss_s27_stomach_mucus_epi", "Vi thể biểu mô trụ đơn chế tiết nhầy dạ dày", "histology", "histology", ["FMA7148"]),
    (29, "mh_ss_s29_fundic_gland_schema", "Tuyến đáy vị — sơ đồ và hình ảnh vi thể", "histology", "histology", ["FMA7148"]),
    (30, "mh_ss_s30_parietal_chief_1", "Vi thể tuyến đáy vị: tế bào thành và tế bào chính (1)", "histology", "histology", ["FMA7148"]),
    (31, "mh_ss_s31_parietal_chief_2", "Vi thể tuyến đáy vị: tế bào thành và tế bào chính (2)", "histology", "histology", ["FMA7148"]),
    (34, "mh_ss_s34_stomach_full_wall", "Vi thể toàn thể thành dạ dày", "histology", "histology", ["FMA7148"]),
    (35, "mh_ss_s35_pylorus_duodenum", "Chuyển tiếp môn vị – tá tràng và tuyến Brunner", "histology", "histology", ["FMA7148", "FMA7206"]),
    (38, "mh_ss_s38_villi_folds_micro", "Vi thể nhung mao và van ruột non", "histology", "histology", ["FMA7200"]),
    (39, "mh_ss_s39_villus_crypt_schema", "Sơ đồ nhung mao và tuyến Lieberkuhn ruột non", "histology", "histology", ["FMA7200"]),
    (41, "mh_ss_s41_small_int_epithelium", "Vi thể biểu mô trụ đơn ruột non", "histology", "histology", ["FMA7200"]),
    (43, "mh_ss_s43_lieberkuhn_micro", "Vi thể tuyến Lieberkuhn ruột non", "histology", "histology", ["FMA7200"]),
    (44, "mh_ss_s44_paneth_cells", "Đáy tuyến Lieberkuhn và tế bào Paneth", "histology", "histology", ["FMA7200"]),
    (46, "mh_ss_s46_colon_micro_1", "Vi thể niêm mạc ruột già (1)", "histology", "histology", ["FMA14545", "FMA14546"]),
    (47, "mh_ss_s47_colon_micro_2", "Vi thể niêm mạc ruột già (2)", "histology", "histology", ["FMA14545", "FMA14546"]),
    (48, "mh_ss_s48_auerbach_plexus", "Đám rối thần kinh Auerbach", "histology", "histology", ["FMA7200"]),
    (50, "mh_ss_s50_appendix_schema", "Sơ đồ cấu tạo ruột thừa cắt ngang", "histology", "histology", ["FMA14542"]),
    (51, "mh_ss_s51_appendix_micro", "Vi thể ruột thừa cắt ngang", "histology", "histology", ["FMA14542"]),
]

# Verbatim caption labels from PDF 2 & PDF 5 to populate existing empty mh1_*/mh2_* plates
MH_EXISTING_LABELS: dict[str, list[str]] = {
    "mh1_gi_wall": [
        "Mạc treo",
        "Tuyến dưới niêm mạc",
        "Tuyến Lieberkuhn",
        "Tầng vỏ ngoài",
        "Đường bài xuất của các tuyến tiêu hoá lớn",
        "Lớp cơ dọc",
        "Lớp cơ vòng",
        "Tầng dưới niêm mạc",
        "Tầng niêm mạc",
        "Nhung mao ruột",
        "Biểu mô lợp niêm mạc ruột",
        "Cơ niêm",
        "Đám rối thần kinh Auerbach",
        "Nang bạch huyết",
        "Đám rối thần kinh Meissner",
    ],
    "mh1_stomach_mucosa": [
        "Biểu mô lợp",
        "Lớp đệm",
        "Tuyến đáy vị",
        "Phễu dạ dày",
        "Cơ niêm",
    ],
    "mh1_villus": [
        "Nhung mao",
        "Biểu mô",
        "Trục liên kết",
        "Tuyến Lieberkuhn",
    ],
    "mh1_duodenum_mucosa": [
        "Nhung mao",
        "Biểu mô",
        "Lớp đệm",
        "Tuyến Lieberkuhn",
        "Cơ niêm",
        "Tuyến Brunner",
        "Đám TB lympho",
        "Cơ Brucke",
    ],
    "mh1_colon_mucosa": [
        "Tầng niêm mạc",
        "Tầng dưới niêm mạc",
        "Tầng cơ",
        "Tầng vỏ ngoài",
        "Tuyến Lieberkuhn",
        "Lớp biểu mô",
        "Lớp đệm",
        "Lớp cơ niêm",
        "Nang bạch huyết",
        "Lớp cơ vòng",
        "Lớp cơ dọc",
    ],
    "mh1_appendix_mucosa": [
        "Tuyến Lieberkuhn",
        "Nang bạch huyết",
        "Tầng cơ",
    ],
    "mh2_liver_sinusoid": [
        "Tế bào Kupffer",
        "Hồng cầu",
        "Khoảng Disse",
        "Vi quản mật",
    ],
    "mh2_pancreas_acinus": [
        "Tế bào chế tiết",
        "Tế bào trung tâm tuyến nang",
    ],
}


def load_valid_fmas() -> set[str]:
    data_dir = PROJECT_DIR / "public" / "data"
    systems = json.loads((data_dir / "systems.json").read_text(encoding="utf-8"))
    fmas: set[str] = set()
    for s in systems:
        payload = json.loads((data_dir / f"{s['id']}.json").read_text(encoding="utf-8"))
        for it in payload["items"]:
            fmas.add(it["id"])
    return fmas


def render_page_jpg(doc: pymupdf.Document, page_1idx: int, out_path: Path, target_width: int, quality: int) -> tuple[int, int]:
    pg = doc[page_1idx - 1]
    scale = float(target_width) / float(pg.rect.width)
    pix = pg.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=False)
    pix.save(str(out_path), jpg_quality=quality)
    return pix.width, pix.height


def main() -> int:
    IMAGES_DIR.mkdir(parents=True, exist_ok=True)
    PLATES_DIR.mkdir(parents=True, exist_ok=True)

    valid_fmas = load_valid_fmas()
    index_data = json.loads(INDEX_PATH.read_text(encoding="utf-8"))
    existing_by_id = {p["plateId"]: p for p in index_data["plates"]}

    # 1) Populate verbatim labels into empty mh1_*/mh2_* plates (never overwrite if already filled)
    mh_updated = 0
    for pid, label_texts in MH_EXISTING_LABELS.items():
        pfile = PLATES_DIR / f"{pid}.json"
        if not pfile.exists():
            print(f"SKIP missing mh plate: {pid}")
            continue
        plate = json.loads(pfile.read_text(encoding="utf-8"))
        if plate.get("labels"):
            print(f"SKIP mh plate already has {len(plate['labels'])} labels: {pid}")
            continue
        plate["labels"] = [
            {
                "id": f"{pid}_l{i}",
                "text": txt,
                "box": None,
                "pin": None,
                "core": True,
                "source": f"{plate.get('sourceFile', '')}, tr. {plate.get('sourcePage', '')}".strip(", "),
            }
            for i, txt in enumerate(label_texts, 1)
        ]
        plate["atlasGroup"] = "histology"
        pfile.write_text(json.dumps(plate, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        mh_updated += 1
    print(f"Populated verbatim labels on {mh_updated} existing histology plates.")

    # 2) Extract digestive-focused Netter plates
    if not NETTER_PDF.exists():
        print(f"ERROR: Missing {NETTER_PDF}")
        return 1
    netter_doc = pymupdf.open(str(NETTER_PDF))
    netter_added = 0
    netter_bytes = 0
    for pno, pid, title, group, cat, sys_id, fmas in NETTER_SPECS:
        bad = [f for f in fmas if f not in valid_fmas]
        if bad:
            raise ValueError(f"{pid} has invalid FMA IDs: {bad}")
        img_path = IMAGES_DIR / f"{pid}.jpg"
        if not img_path.exists():
            w, h = render_page_jpg(netter_doc, pno, img_path, target_width=1050, quality=78)
        else:
            pg = netter_doc[pno - 1]
            scale = 1050.0 / float(pg.rect.width)
            w, h = int(round(pg.rect.width * scale)), int(round(pg.rect.height * scale))
        netter_bytes += img_path.stat().st_size

        pfile = PLATES_DIR / f"{pid}.json"
        if pfile.exists():
            # Keep user-edited labels if already present
            plate = json.loads(pfile.read_text(encoding="utf-8"))
            plate["atlasGroup"] = group
            plate["width"] = w
            plate["height"] = h
        else:
            plate = {
                "plateId": pid,
                "title": title,
                "image": f"sections/images/{pid}.jpg",
                "width": w,
                "height": h,
                "fmaIds": fmas,
                "system": sys_id,
                "category": cat,
                "atlasGroup": group,
                "localOnly": False,
                "license": "user-provided",
                "attribution": f"Atlas Giải phẫu Người Netter Tiếng Việt (hinhanhykhoa.com), tr. {pno}",
                "sourceFile": NETTER_SOURCE,
                "sourcePage": pno,
                "labels": [],
            }
            netter_added += 1
        pfile.write_text(json.dumps(plate, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

        summary = {
            "plateId": pid,
            "title": title,
            "fmaIds": fmas,
            "system": sys_id,
            "category": cat,
            "atlasGroup": group,
            "sourceFile": NETTER_SOURCE,
            "localOnly": False,
            "license": "user-provided",
        }
        if pid in existing_by_id:
            existing_by_id[pid].update(summary)
        else:
            existing_by_id[pid] = summary
            index_data["plates"].append(summary)
    netter_doc.close()
    print(f"Netter plates processed: {len(NETTER_SPECS)} ({netter_added} new) | {netter_bytes / 1024 / 1024:.2f} MB")

    # 3) Extract SlideShare visual histology slides
    if not SLIDESHARE_PDF.exists():
        print(f"ERROR: Missing {SLIDESHARE_PDF}")
        return 1
    ss_doc = pymupdf.open(str(SLIDESHARE_PDF))
    ss_added = 0
    ss_bytes = 0
    for s_no, pid, title, group, cat, fmas in SLIDESHARE_SPECS:
        bad = [f for f in fmas if f not in valid_fmas]
        if bad:
            raise ValueError(f"{pid} has invalid FMA IDs: {bad}")
        img_path = IMAGES_DIR / f"{pid}.jpg"
        if not img_path.exists():
            w, h = render_page_jpg(ss_doc, s_no, img_path, target_width=1120, quality=80)
        else:
            pg = ss_doc[s_no - 1]
            scale = 1120.0 / float(pg.rect.width)
            w, h = int(round(pg.rect.width * scale)), int(round(pg.rect.height * scale))
        ss_bytes += img_path.stat().st_size

        pfile = PLATES_DIR / f"{pid}.json"
        if pfile.exists():
            plate = json.loads(pfile.read_text(encoding="utf-8"))
            plate["atlasGroup"] = group
            plate["width"] = w
            plate["height"] = h
        else:
            plate = {
                "plateId": pid,
                "title": title,
                "image": f"sections/images/{pid}.jpg",
                "width": w,
                "height": h,
                "fmaIds": fmas,
                "system": "alimentary",
                "category": cat,
                "atlasGroup": group,
                "localOnly": False,
                "license": "user-provided",
                "attribution": f"Mô học Ống tiêu hóa — ThS. BS. Huỳnh Ngọc Linh (ĐHYK PNT, 2013), slide {s_no}",
                "sourceFile": SLIDESHARE_SOURCE,
                "sourcePage": s_no,
                "labels": [],
            }
            ss_added += 1
        pfile.write_text(json.dumps(plate, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

        summary = {
            "plateId": pid,
            "title": title,
            "fmaIds": fmas,
            "system": "alimentary",
            "category": cat,
            "atlasGroup": group,
            "sourceFile": SLIDESHARE_SOURCE,
            "localOnly": False,
            "license": "user-provided",
        }
        if pid in existing_by_id:
            existing_by_id[pid].update(summary)
        else:
            existing_by_id[pid] = summary
            index_data["plates"].append(summary)
    ss_doc.close()
    print(f"SlideShare slides processed: {len(SLIDESHARE_SPECS)} ({ss_added} new) | {ss_bytes / 1024 / 1024:.2f} MB")

    INDEX_PATH.write_text(json.dumps(index_data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Updated {INDEX_PATH} -> total plates: {len(index_data['plates'])}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
