export interface LabChecklistItem {
  id: string;
  text: string;
  sourceGroup: string;
  inFivePdf: boolean;
  previouslyMissing2D?: boolean;
  synonyms?: string[];
  note?: string;
}

/**
 * Curated digestive-focused checklist extracted from the 24-page lab model PDF
 * and cross-checked honestly against the 5-PDF master list & existing Atlas 2D plates.
 * Non-digestive respiratory/urinary/reproductive labels are intentionally excluded.
 */
export const LAB_MODEL_DIGESTIVE_CHECKLIST: ReadonlyArray<LabChecklistItem> = [
  // Miệng - Tuyến nước bọt - Hầu - Thực quản
  { id: 'c_parotid', text: 'Tuyến mang tai', sourceGroup: 'Miệng – Tuyến nước bọt', inFivePdf: true, synonyms: ['Tuyến nước bọt mang tai'] },
  { id: 'c_submand', text: 'Tuyến dưới hàm', sourceGroup: 'Miệng – Tuyến nước bọt', inFivePdf: true, synonyms: ['Tuyến nước bọt dưới hàm'] },
  { id: 'c_masseter', text: 'Cơ cắn', sourceGroup: 'Miệng – Tuyến nước bọt', inFivePdf: true },
  { id: 'c_digastric_ant', text: 'Cơ nhị thân (bụng trước)', sourceGroup: 'Miệng – Tuyến nước bọt', inFivePdf: true, synonyms: ['Bụng trước cơ hai thân'] },
  { id: 'c_mid_constr', text: 'Cơ khít hầu giữa', sourceGroup: 'Hầu', inFivePdf: true },
  { id: 'c_inf_constr', text: 'Cơ khít hầu dưới', sourceGroup: 'Hầu', inFivePdf: false, note: 'Có trên mô hình thực hành, ngoài 5 PDF tiêu hóa.' },
  { id: 'c_soft_palate', text: 'Khẩu cái mềm', sourceGroup: 'Miệng', inFivePdf: true, synonyms: ['Màng khẩu cái'] },
  { id: 'c_palatine_proc', text: 'Mỏm khẩu cái xương hàm trên', sourceGroup: 'Miệng', inFivePdf: true },
  { id: 'c_horiz_plate', text: 'Mảnh ngang xương khẩu cái', sourceGroup: 'Miệng', inFivePdf: true },
  { id: 'c_tongue_body', text: 'Thân lưỡi', sourceGroup: 'Lưỡi', inFivePdf: true, synonyms: ['Lưỡi'] },
  { id: 'c_foramen_cecum', text: 'Lỗ tịt', sourceGroup: 'Lưỡi', inFivePdf: false, synonyms: ['Lỗ tịt lưỡi'] },
  { id: 'c_genioglossus', text: 'Cơ cằm lưỡi', sourceGroup: 'Lưỡi', inFivePdf: true },
  { id: 'c_geniohyoid', text: 'Cơ cằm móng', sourceGroup: 'Lưỡi', inFivePdf: false },
  { id: 'c_mylohyoid', text: 'Cơ hàm móng', sourceGroup: 'Miệng', inFivePdf: true },
  { id: 'c_hyoid', text: 'Xương móng', sourceGroup: 'Lưỡi', inFivePdf: true },
  { id: 'c_mandible', text: 'Xương hàm dưới', sourceGroup: 'Miệng', inFivePdf: true },
  { id: 'c_pharyng_tonsil', text: 'Hạnh nhân hầu', sourceGroup: 'Hầu', inFivePdf: true, synonyms: ['VA'] },
  { id: 'c_palat_tonsil', text: 'Hạnh nhân khẩu cái', sourceGroup: 'Hầu', inFivePdf: true, synonyms: ['Amidan'] },
  { id: 'c_lingual_tonsil', text: 'Hạnh nhân lưỡi', sourceGroup: 'Lưỡi', inFivePdf: true },
  { id: 'c_tubal_ostium', text: 'Lỗ hầu vòi tai', sourceGroup: 'Hầu', inFivePdf: true, synonyms: ['Lỗ vòi tai'] },
  { id: 'c_torus_tubarius', text: 'Gờ vòi', sourceGroup: 'Hầu', inFivePdf: true },
  { id: 'c_laryngopharynx', text: 'Hạ hầu', sourceGroup: 'Hầu', inFivePdf: true, synonyms: ['Thanh hầu'] },
  { id: 'c_pharyng_recess', text: 'Ngách hầu', sourceGroup: 'Hầu', inFivePdf: false },
  { id: 'c_epiglottis', text: 'Nắp thanh môn', sourceGroup: 'Hầu', inFivePdf: true, synonyms: ['Sụn nắp thanh môn'] },
  { id: 'c_esoph_long', text: 'Cơ dọc thực quản', sourceGroup: 'Thực quản', inFivePdf: true, previouslyMissing2D: true, synonyms: ['Lớp cơ dọc thực quản'] },
  { id: 'c_esoph_abd', text: 'Thực quản (đoạn bụng)', sourceGroup: 'Thực quản', inFivePdf: true, synonyms: ['Đoạn bụng thực quản'] },

  // Răng
  { id: 'c_enamel', text: 'Men răng', sourceGroup: 'Răng', inFivePdf: true, note: 'Số 4 trên mô hình răng cắt dọc.' },
  { id: 'c_cementum', text: 'Xương răng', sourceGroup: 'Răng', inFivePdf: true, note: 'Số 5 trên mô hình răng cắt dọc.' },
  { id: 'c_dentin', text: 'Ngà răng', sourceGroup: 'Răng', inFivePdf: true, note: 'Số 6 trên mô hình răng cắt dọc.' },
  { id: 'c_pulp', text: 'Buồng tủy (Tủy răng)', sourceGroup: 'Răng', inFivePdf: true, synonyms: ['Tủy răng', 'Buồng tủy'], note: 'Số 7 trên mô hình răng cắt dọc.' },
  { id: 'c_root_canal', text: 'Ống chân răng', sourceGroup: 'Răng', inFivePdf: true },
  { id: 'c_apical_foramen', text: 'Lỗ đỉnh chân răng', sourceGroup: 'Răng', inFivePdf: true },
  { id: 'c_crown', text: 'Thân răng', sourceGroup: 'Răng', inFivePdf: true },
  { id: 'c_neck', text: 'Cổ răng', sourceGroup: 'Răng', inFivePdf: true },
  { id: 'c_root', text: 'Chân răng', sourceGroup: 'Răng', inFivePdf: true },

  // Dạ dày
  { id: 'c_cardia', text: 'Lỗ tâm vị', sourceGroup: 'Dạ dày', inFivePdf: true, synonyms: ['Tâm vị'] },
  { id: 'c_fundus', text: 'Đáy vị', sourceGroup: 'Dạ dày', inFivePdf: true },
  { id: 'c_body_stomach', text: 'Thân vị', sourceGroup: 'Dạ dày', inFivePdf: true },
  { id: 'c_antrum', text: 'Hang môn vị', sourceGroup: 'Dạ dày', inFivePdf: true },
  { id: 'c_pyloric_canal', text: 'Ống môn vị', sourceGroup: 'Dạ dày', inFivePdf: true },
  { id: 'c_pyloric_sph', text: 'Cơ thắt môn vị', sourceGroup: 'Dạ dày', inFivePdf: true, synonyms: ['Lỗ môn vị'] },
  { id: 'c_lesser_curv', text: 'Bờ cong vị nhỏ', sourceGroup: 'Dạ dày', inFivePdf: true },
  { id: 'c_greater_curv', text: 'Bờ cong vị lớn', sourceGroup: 'Dạ dày', inFivePdf: true },
  { id: 'c_rugae', text: 'Nếp niêm mạc dạ dày', sourceGroup: 'Dạ dày', inFivePdf: true },

  // Gan - Túi mật - Đường mật - Tụy - Tá tràng - Lách
  { id: 'c_liver_r', text: 'Thùy gan phải', sourceGroup: 'Gan – Mật', inFivePdf: true },
  { id: 'c_liver_l', text: 'Thùy gan trái', sourceGroup: 'Gan – Mật', inFivePdf: true },
  { id: 'c_caudate', text: 'Thùy đuôi', sourceGroup: 'Gan – Mật', inFivePdf: true },
  { id: 'c_quadrate', text: 'Thùy vuông', sourceGroup: 'Gan – Mật', inFivePdf: true },
  { id: 'c_falciform', text: 'Dây chằng liềm', sourceGroup: 'Gan – Mật', inFivePdf: true },
  { id: 'c_bare_area', text: 'Vùng trần của gan', sourceGroup: 'Gan – Mật', inFivePdf: false, synonyms: ['Vùng trần'] },
  { id: 'c_coronary_lig', text: 'Dây chằng vành', sourceGroup: 'Gan – Mật', inFivePdf: true },
  { id: 'c_round_lig', text: 'Dây chằng tròn', sourceGroup: 'Gan – Mật', inFivePdf: true },
  { id: 'c_venosum_lig', text: 'Dây chằng tĩnh mạch', sourceGroup: 'Gan – Mật', inFivePdf: true },
  { id: 'c_ivc', text: 'Tĩnh mạch chủ dưới', sourceGroup: 'Mạch máu tiêu hóa', inFivePdf: true, synonyms: ['IVC', 'TM chủ dưới'] },
  { id: 'c_gallbladder', text: 'Túi mật', sourceGroup: 'Gan – Mật', inFivePdf: true },
  { id: 'c_cystic_duct', text: 'Ống túi mật', sourceGroup: 'Gan – Mật', inFivePdf: true },
  { id: 'c_rh_duct', text: 'Ống gan phải', sourceGroup: 'Gan – Mật', inFivePdf: true },
  { id: 'c_lh_duct', text: 'Ống gan trái', sourceGroup: 'Gan – Mật', inFivePdf: true },
  { id: 'c_cbd', text: 'Ống mật chủ', sourceGroup: 'Gan – Mật', inFivePdf: true },
  { id: 'c_portal_vein', text: 'Tĩnh mạch cửa', sourceGroup: 'Mạch máu tiêu hóa', inFivePdf: true },
  { id: 'c_duod_d1', text: 'Phần trên tá tràng (D1)', sourceGroup: 'Tá tụy', inFivePdf: true, synonyms: ['Hành tá tràng'] },
  { id: 'c_duod_d2', text: 'Phần xuống tá tràng (D2)', sourceGroup: 'Tá tụy', inFivePdf: true },
  { id: 'c_duod_d3', text: 'Phần ngang tá tràng (D3)', sourceGroup: 'Tá tụy', inFivePdf: true },
  { id: 'c_duod_d4', text: 'Phần lên tá tràng (D4)', sourceGroup: 'Tá tụy', inFivePdf: true },
  { id: 'c_major_papilla', text: 'Nhú tá lớn', sourceGroup: 'Tá tụy', inFivePdf: true },
  { id: 'c_panc_head', text: 'Đầu tụy', sourceGroup: 'Tá tụy', inFivePdf: true, note: 'Số 14 trên mô hình TTG1.' },
  { id: 'c_panc_uncinate', text: 'Mỏm móc tụy', sourceGroup: 'Tá tụy', inFivePdf: true },
  { id: 'c_panc_body', text: 'Thân tụy', sourceGroup: 'Tá tụy', inFivePdf: true, note: 'Số 15 trên mô hình TTG1.' },
  { id: 'c_panc_tail', text: 'Đuôi tụy', sourceGroup: 'Tá tụy', inFivePdf: true, note: 'Số 16 trên mô hình TTG1.' },
  { id: 'c_wirsung', text: 'Ống tụy chính (Wirsung)', sourceGroup: 'Tá tụy', inFivePdf: true },
  { id: 'c_santorini', text: 'Ống tụy phụ (Santorini)', sourceGroup: 'Tá tụy', inFivePdf: true },
  { id: 'c_spleen', text: 'Lách', sourceGroup: 'Gan – Mật', inFivePdf: true },
  { id: 'c_sma', text: 'ĐM mạc treo tràng trên (SMA)', sourceGroup: 'Mạch máu tiêu hóa', inFivePdf: true },
  { id: 'c_smv', text: 'TM mạc treo tràng trên (SMV)', sourceGroup: 'Mạch máu tiêu hóa', inFivePdf: true },
  { id: 'c_aorta', text: 'Động mạch chủ bụng', sourceGroup: 'Mạch máu tiêu hóa', inFivePdf: true, note: 'Số 29 trên mô hình TTG1.' },

  // Ruột non - Ruột già - Trực tràng - Hậu môn
  { id: 'c_jejunum', text: 'Hỗng tràng', sourceGroup: 'Ruột non', inFivePdf: true },
  { id: 'c_ileum', text: 'Hồi tràng', sourceGroup: 'Ruột non', inFivePdf: true },
  { id: 'c_cecum', text: 'Manh tràng', sourceGroup: 'Ruột già', inFivePdf: true },
  { id: 'c_appendix', text: 'Ruột thừa', sourceGroup: 'Ruột già', inFivePdf: true },
  { id: 'c_ic_valve', text: 'Van hồi manh tràng (Bauhin)', sourceGroup: 'Ruột già', inFivePdf: true },
  { id: 'c_colon_asc', text: 'Kết tràng lên', sourceGroup: 'Ruột già', inFivePdf: true, synonyms: ['Đại tràng lên'] },
  { id: 'c_colon_trans', text: 'Kết tràng ngang', sourceGroup: 'Ruột già', inFivePdf: true, synonyms: ['Đại tràng ngang'] },
  { id: 'c_colon_desc', text: 'Kết tràng xuống', sourceGroup: 'Ruột già', inFivePdf: true, synonyms: ['Đại tràng xuống'] },
  { id: 'c_taenia', text: 'Dải cơ dọc', sourceGroup: 'Ruột già', inFivePdf: true, synonyms: ['3 dải cơ dọc', 'Taenia coli'] },
  { id: 'c_epiploic', text: 'Túi thừa mạc nối', sourceGroup: 'Ruột già', inFivePdf: true },
  { id: 'c_ileocolic_a', text: 'Động mạch hồi kết tràng', sourceGroup: 'Mạch máu tiêu hóa', inFivePdf: true, synonyms: ['ĐM hồi kết tràng'] },
  { id: 'c_rectum', text: 'Trực tràng', sourceGroup: 'Trực tràng – Hậu môn', inFivePdf: true },
  { id: 'c_houston', text: '3 nếp ngang trực tràng (nếp Houston)', sourceGroup: 'Trực tràng – Hậu môn', inFivePdf: true, previouslyMissing2D: true, synonyms: ['Nếp ngang trực tràng', 'Van Houston'] },
  { id: 'c_anal_canal', text: 'Ống hậu môn', sourceGroup: 'Trực tràng – Hậu môn', inFivePdf: true, synonyms: ['Hậu môn'] },
  { id: 'c_pectinate', text: 'Đường lược', sourceGroup: 'Trực tràng – Hậu môn', inFivePdf: true },
  { id: 'c_anal_col', text: 'Cột hậu môn (Morgagni)', sourceGroup: 'Trực tràng – Hậu môn', inFivePdf: true },
  { id: 'c_anal_valve', text: 'Van hậu môn', sourceGroup: 'Trực tràng – Hậu môn', inFivePdf: true },
  { id: 'c_anal_sinus', text: 'Xoang hậu môn', sourceGroup: 'Trực tràng – Hậu môn', inFivePdf: true },
  { id: 'c_int_sph', text: 'Cơ thắt trong hậu môn', sourceGroup: 'Trực tràng – Hậu môn', inFivePdf: true, previouslyMissing2D: true, synonyms: ['Cơ thắt hậu môn trong'] },
  { id: 'c_ext_sph', text: 'Cơ thắt ngoài hậu môn', sourceGroup: 'Trực tràng – Hậu môn', inFivePdf: false },
  { id: 'c_levator_ani', text: 'Cơ nâng hậu môn', sourceGroup: 'Trực tràng – Hậu môn', inFivePdf: true },
  { id: 'c_hem_plexus', text: 'Đám rối tĩnh mạch hậu môn', sourceGroup: 'Trực tràng – Hậu môn', inFivePdf: true },
];
