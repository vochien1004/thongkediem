import { StudentScore } from '../types';

/**
 * Chuẩn hóa chuỗi Năm học về dạng gọn không khoảng trắng (VD: "2025 - 2026" -> "2025-2026")
 */
export function normalizeAcademicYear(academicYear?: string): string {
  const cleaned = String(academicYear || '2025-2026')
    .trim()
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, '');
  return cleaned || '2025-2026';
}

/**
 * Chuẩn hóa cặp (semester, period) thống nhất giữa Excel Parser, UI và Firestore
 */
export function normalizeExamPeriodFields(
  semester?: string,
  period?: string
): { semester: string; period: string } {
  const semRaw = String(semester || 'HK1').trim();
  const perRaw = String(period || 'GKI').trim();
  const semLower = semRaw.toLowerCase();
  const perLower = perRaw.toLowerCase();

  if (
    semRaw === 'KS' ||
    perRaw === 'KS' ||
    semLower.includes('ks') ||
    perLower.includes('ks') ||
    perLower.includes('khảo sát') ||
    perLower.includes('khao sat')
  ) {
    return { semester: 'KS', period: 'KS' };
  }

  // Các mã đợt đã chỉ rõ HK2
  if (perRaw === 'GKII' || perRaw === 'GKI-HK2' || perRaw === 'GK2') {
    return { semester: 'HK2', period: 'GKII' };
  }
  if (perRaw === 'CKII' || perRaw === 'CKI-HK2' || perRaw === 'CK2') {
    return { semester: 'HK2', period: 'CKII' };
  }

  // Các mã đợt thuộc HK2 dùng mã GKI/CKI cũ
  if (semRaw === 'HK2') {
    if (perRaw === 'GKI' || perRaw === 'GK1') {
      return { semester: 'HK2', period: 'GKII' };
    }
    if (perRaw === 'CKI' || perRaw === 'CK1') {
      return { semester: 'HK2', period: 'CKII' };
    }
    return { semester: 'HK2', period: perRaw || 'GKII' };
  }

  // Các mã đợt thuộc HK1
  if (perRaw === 'GKI' || perRaw === 'GKI-HK1' || perRaw === 'GK1') {
    return { semester: 'HK1', period: 'GKI' };
  }
  if (perRaw === 'CKI' || perRaw === 'CKI-HK1' || perRaw === 'CK1') {
    return { semester: 'HK1', period: 'CKI' };
  }

  return { semester: semRaw || 'HK1', period: perRaw || 'GKI' };
}

/**
 * Tạo ID kết hợp (Composite Key) duy nhất, đồng bộ 100% giữa Excel Parser, UI và Firestore:
 * [academicYear + semester + period + subject + studentId]
 */
export function buildCompositeScoreId(
  studentId: string,
  subject: string,
  academicYear: string,
  semester: string,
  period: string
): string {
  const { semester: normalizedSem, period: normalizedPer } = normalizeExamPeriodFields(semester, period);
  const normYear = normalizeAcademicYear(academicYear);
  const normSem = normalizedSem.replace(/\s+/g, '');
  const normPer = normalizedPer.replace(/\s+/g, '');
  const normSub = (subject || 'Toan').replace(/\s+/g, '');
  const normId = (studentId || 'HS').replace(/\s+/g, '');

  return `${normYear}_${normSem}_${normPer}_${normSub}_${normId}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .toLowerCase();
}

/**
 * Lấy khóa định danh chuẩn hóa cho một bản ghi điểm học sinh để chống trùng lặp trong State
 */
export function getStudentCanonicalKey(student: StudentScore): string {
  const studentId = student.studentId || student.soBD || '';
  const subject = student.subject || student.monHoc || '';
  const academicYear = student.academicYear || student.namHoc || '2025-2026';
  const semester = student.semester || student.hocKy || 'HK1';
  const period = student.period || student.dotDiem || 'GKI';

  if (studentId && subject) {
    return buildCompositeScoreId(studentId, subject, academicYear, semester, period);
  }
  return student.id;
}
