import { describe, expect, it } from 'vitest';
import { getAcceptedAnswers, isCorrectAnswer, normalizeAnswer } from '../matching';

describe('matching utilities', () => {
  it('normalizes Vietnamese diacritics, đ, case, and punctuation', () => {
    expect(normalizeAnswer('  Dạ dày (Bao tử)  ')).toBe('da day bao tu');
    expect(normalizeAnswer('Đại tràng lên')).toBe('dai trang len');
  });

  it('matches Vietnamese with/without diacritics, English, Latin, and aliases', () => {
    const stomach = {
      nameVi: 'Dạ dày',
      nameEn: 'stomach',
      nameLatin: 'Gaster',
      aliases: ['da day', 'bao tu', 'stomach', 'gaster'],
    };
    expect(isCorrectAnswer('Dạ dày', stomach)).toBe(true);
    expect(isCorrectAnswer('da day', stomach)).toBe(true);
    expect(isCorrectAnswer('  BAO   TU ', stomach)).toBe(true);
    expect(isCorrectAnswer('stomach', stomach)).toBe(true);
    expect(isCorrectAnswer('Gaster', stomach)).toBe(true);
    expect(isCorrectAnswer('', stomach)).toBe(false);
    expect(isCorrectAnswer('   ', stomach)).toBe(false);
    expect(isCorrectAnswer('gan', stomach)).toBe(false);
  });

  it('accepts both outside and inside parenthetical Vietnamese names', () => {
    const ascendingColon = {
      nameVi: 'Kết tràng lên (Đại tràng lên)',
      nameEn: 'ascending colon',
      nameLatin: null,
      aliases: [],
    };
    const accepted = getAcceptedAnswers(ascendingColon);
    expect(accepted).toContain('ket trang len');
    expect(accepted).toContain('dai trang len');
    expect(isCorrectAnswer('Kết tràng lên', ascendingColon)).toBe(true);
    expect(isCorrectAnswer('đại tràng lên', ascendingColon)).toBe(true);
    expect(isCorrectAnswer('dai trang len', ascendingColon)).toBe(true);
  });

  it('matches urinary Latin names and Vietnamese diacritics', () => {
    const bladder = {
      nameVi: 'Bàng quang',
      nameEn: 'urinary bladder',
      nameLatin: 'Vesica urinaria',
      aliases: ['bang quang'],
    };
    expect(isCorrectAnswer('Vesica urinaria', bladder)).toBe(true);
    expect(isCorrectAnswer('Bàng quang', bladder)).toBe(true);
    expect(isCorrectAnswer('bang quang', bladder)).toBe(true);

    const rightKidney = {
      nameVi: 'Thận phải',
      nameEn: 'right kidney',
      nameLatin: null,
      aliases: ['than phai', 'ren dexter'],
    };
    expect(isCorrectAnswer('thận phải', rightKidney)).toBe(true);
    expect(isCorrectAnswer('than phai', rightKidney)).toBe(true);
  });

  it('normalizes ASCII hyphens, en-dashes, and em-dashes as spaces', () => {
    expect(normalizeAnswer('Cơ khẩu cái - hầu')).toBe('co khau cai hau');
    expect(normalizeAnswer('Đại tràng xích-ma')).toBe('dai trang xich ma');
    expect(normalizeAnswer('Động mạch vị – mạc nối phải')).toBe('dong mach vi mac noi phai');
    const palato = {
      nameVi: 'Cơ khẩu cái - hầu',
      nameEn: 'palatopharyngeus',
      nameLatin: null,
      aliases: [],
    };
    expect(isCorrectAnswer('co khau cai hau', palato)).toBe(true);
  });
});
