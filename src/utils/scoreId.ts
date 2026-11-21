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
  const sem = String(semester || 'HK1').trim();
  let per = String(period || 'GKI').trim();

  if (sem === 'KS' || per === 'KS') {
    return { semester: 'KS', period: 'KS' };
  }

  if (sem === 'HK2') {
    if (per === 'GKI' || per === 'GKI-HK2' || per === 'GK1') {
      per = 'GKII';
    } else if (per === 'CKI' || per === 'CKI-HK2' || per === 'CK1') {
      per = 'CKII';
    }
  }

  return { semester: sem || 'HK1', period: per || 'GKI' };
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
