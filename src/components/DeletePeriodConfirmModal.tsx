import React, { useState, useMemo, useEffect } from 'react';
import {
  AlertTriangle,
  Trash2,
  X,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Calendar,
} from 'lucide-react';
import { StudentScore, PeriodType } from '../types';
import { isRecordInDeleteScope, DeleteScopeCriteria } from '../firebaseService';
import { normalizeAcademicYear, normalizeExamPeriodFields } from '../utils/scoreId';

export interface DeletePeriodPayload {
  academicYear: string;
  semester: 'KS' | 'HK1' | 'HK2';
  periodId: PeriodType;
  label: string;
}

interface DeletePeriodConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirmDeletePeriod: (payload: DeletePeriodPayload) => Promise<void>;
  students: StudentScore[];
  availableYears: string[];
  initialYear: string;
  initialSemester: 'KS' | 'HK1' | 'HK2';
  initialPeriod: PeriodType;
  isDeleting: boolean;
  deleteProgress?: { current: number; total: number } | null;
}

const PERIOD_LABELS: Record<string, string> = {
  KS: 'Khảo sát đầu năm (KS)',
  GKI: 'Giữa học kỳ I (GKI)',
  CKI: 'Cuối học kỳ I (CKI)',
  GKII: 'Giữa học kỳ II (GKII)',
  CKII: 'Cuối học kỳ II (CKII)',
};

const SEMESTER_LABELS: Record<'KS' | 'HK1' | 'HK2', string> = {
  KS: 'KS đầu năm',
  HK1: 'Học kỳ 1 (HK1)',
  HK2: 'Học kỳ 2 (HK2)',
};

const PERIOD_ORDER: Record<string, number> = {
  KS: 1,
  GKI: 2,
  CKI: 3,
  GKII: 4,
  CKII: 5,
};

export const DeletePeriodConfirmModal: React.FC<DeletePeriodConfirmModalProps> = ({
  isOpen,
  onClose,
  onConfirmDeletePeriod,
  students,
  availableYears,
  initialYear,
  initialSemester,
  initialPeriod,
  isDeleting,
  deleteProgress,
}) => {
  const [selectedYear, setSelectedYear] = useState<string>(() => normalizeAcademicYear(initialYear));
  const [selectedSemester, setSelectedSemester] = useState<'KS' | 'HK1' | 'HK2'>(initialSemester);
  const [selectedPeriod, setSelectedPeriod] = useState<PeriodType>(initialPeriod);
  const [confirmCheckbox, setConfirmCheckbox] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Đồng bộ đợt mặc định mỗi khi mở hộp thoại
  useEffect(() => {
    if (isOpen) {
      const normYear = normalizeAcademicYear(initialYear);
      const norm = normalizeExamPeriodFields(initialSemester, initialPeriod);
      const safeSem = (norm.semester === 'KS' || norm.semester === 'HK2' ? norm.semester : 'HK1') as
        | 'KS'
        | 'HK1'
        | 'HK2';
      const safePer = (['KS', 'GKI', 'CKI', 'GKII', 'CKII'].includes(norm.period)
        ? norm.period
        : safeSem === 'KS'
        ? 'KS'
        : safeSem === 'HK2'
        ? 'GKII'
        : 'GKI') as PeriodType;

      setSelectedYear(normYear);
      setSelectedSemester(safeSem);
      setSelectedPeriod(safePer);
      setConfirmCheckbox(false);
      setErrorMsg(null);
    }
  }, [isOpen, initialYear, initialSemester, initialPeriod]);

  // Tổng hợp tất cả các năm học có trong cấu hình và dữ liệu thực tế
  const yearOptions = useMemo(() => {
    const set = new Set<string>(availableYears.map((y) => normalizeAcademicYear(y)));
    students.forEach((s) => {
      const y = normalizeAcademicYear(s.academicYear || s.namHoc || '2025-2026');
      if (y) set.add(y);
    });
    if (selectedYear) set.add(normalizeAcademicYear(selectedYear));
    return Array.from(set).sort().reverse();
  }, [availableYears, students, selectedYear]);

  // Danh sách các đợt kiểm tra hiện thực sự đang có dữ liệu trên Firebase để chọn nhanh
  const existingPeriodBuckets = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        academicYear: string;
        semester: 'KS' | 'HK1' | 'HK2';
        periodId: PeriodType;
        count: number;
      }
    >();

    students.forEach((s) => {
      const academicYear = normalizeAcademicYear(s.academicYear || s.namHoc || '2025-2026');
      const norm = normalizeExamPeriodFields(
        s.semester || s.hocKy || 'HK1',
        s.period || s.dotDiem || 'GKI'
      );
      const semester = (norm.semester === 'KS' || norm.semester === 'HK2' ? norm.semester : 'HK1') as
        | 'KS'
        | 'HK1'
        | 'HK2';
      const periodId = (['KS', 'GKI', 'CKI', 'GKII', 'CKII'].includes(norm.period)
        ? norm.period
        : semester === 'KS'
        ? 'KS'
        : semester === 'HK2'
        ? 'GKII'
        : 'GKI') as PeriodType;

      const key = `${academicYear}__${semester}__${periodId}`;
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, { key, academicYear, semester, periodId, count: 1 });
      }
    });

    return Array.from(map.values()).sort((a, b) => {
      if (a.academicYear !== b.academicYear) return b.academicYear.localeCompare(a.academicYear);
      return (PERIOD_ORDER[a.periodId] || 99) - (PERIOD_ORDER[b.periodId] || 99);
    });
  }, [students]);

  const currentCriteria: DeleteScopeCriteria = useMemo(
    () => ({
      academicYear: normalizeAcademicYear(selectedYear),
      semester: selectedSemester,
      periodId: selectedPeriod,
    }),
    [selectedYear, selectedSemester, selectedPeriod]
  );

  // Phân tách rõ ràng bản ghi SẼ BỊ XÓA và bản ghi ĐƯỢC GIỮ NGUYÊN
  const impactStats = useMemo(() => {
    const targetList: StudentScore[] = [];
    const preservedList: StudentScore[] = [];

    students.forEach((s) => {
      if (isRecordInDeleteScope(s, currentCriteria)) {
        targetList.push(s);
      } else {
        preservedList.push(s);
      }
    });

    const subjects = Array.from(new Set(targetList.map((s) => s.subject || s.monHoc))).filter(Boolean);
    const classes = Array.from(new Set(targetList.map((s) => s.class || s.lop))).filter(Boolean);

    const otherPeriodKeys = new Set<string>();
    preservedList.forEach((s) => {
      const y = normalizeAcademicYear(s.academicYear || s.namHoc || '2025-2026');
      const n = normalizeExamPeriodFields(s.semester || s.hocKy || 'HK1', s.period || s.dotDiem || 'GKI');
      otherPeriodKeys.add(`${y}_${n.semester}_${n.period}`);
    });

    return {
      targetCount: targetList.length,
      preservedCount: preservedList.length,
      otherPeriodsCount: otherPeriodKeys.size,
      subjects,
      classes,
    };
  }, [students, currentCriteria]);

  if (!isOpen) return null;

  const periodDisplayLabel = PERIOD_LABELS[selectedPeriod] || selectedPeriod;
  const fullScopeLabel = `${periodDisplayLabel} • ${SEMESTER_LABELS[selectedSemester]} • Năm học ${selectedYear}`;

  const handleSemesterChange = (val: 'KS' | 'HK1' | 'HK2') => {
    setSelectedSemester(val);
    if (val === 'KS') {
      setSelectedPeriod('KS');
    } else if (val === 'HK2') {
      setSelectedPeriod(selectedPeriod === 'CKI' || selectedPeriod === 'CKII' ? 'CKII' : 'GKII');
    } else {
      setSelectedPeriod(selectedPeriod === 'CKII' || selectedPeriod === 'CKI' ? 'CKI' : 'GKI');
    }
    setConfirmCheckbox(false);
    setErrorMsg(null);
  };

  const handlePeriodChange = (per: PeriodType) => {
    setSelectedPeriod(per);
    if (per === 'KS') {
      setSelectedSemester('KS');
    } else if (per === 'GKII' || per === 'CKII') {
      setSelectedSemester('HK2');
    } else {
      setSelectedSemester('HK1');
    }
    setConfirmCheckbox(false);
    setErrorMsg(null);
  };

  const handleSelectBucket = (bucket: {
    academicYear: string;
    semester: 'KS' | 'HK1' | 'HK2';
    periodId: PeriodType;
  }) => {
    setSelectedYear(bucket.academicYear);
    setSelectedSemester(bucket.semester);
    setSelectedPeriod(bucket.periodId);
    setConfirmCheckbox(false);
    setErrorMsg(null);
  };

  const handleConfirm = async () => {
    if (impactStats.targetCount === 0) {
      setErrorMsg('Không có bản ghi điểm nào thuộc đợt kiểm tra này để xóa.');
      return;
    }
    if (!confirmCheckbox) {
      setErrorMsg('Vui lòng tích chọn xác nhận phạm vi đợt kiểm tra trước khi xóa.');
      return;
    }
    setErrorMsg(null);
    try {
      await onConfirmDeletePeriod({
        academicYear: normalizeAcademicYear(selectedYear),
        semester: selectedSemester,
        periodId: selectedPeriod,
        label: fullScopeLabel,
      });
      setConfirmCheckbox(false);
    } catch (err: any) {
      setErrorMsg(`Lỗi trong quá trình xóa dữ liệu: ${err?.message || err}`);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div
        className="bg-white rounded-2xl max-w-xl w-full border border-rose-100 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-rose-50 border-b border-rose-100 p-5 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0 shadow-xs">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base">
                Xóa dữ liệu điểm theo đợt kiểm tra
              </h3>
              <p className="text-xs text-rose-700 font-medium mt-0.5">
                Chỉ xóa đúng đợt kiểm tra đã chọn trên Firebase Firestore &amp; chương trình
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isDeleting}
            className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-white/60 transition disabled:opacity-50 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Chọn nhanh từ các đợt đang có dữ liệu trên Firebase */}
          {existingPeriodBuckets.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                <span>Các đợt kiểm tra hiện đang có dữ liệu trên Firebase (chọn nhanh):</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {existingPeriodBuckets.map((bucket) => {
                  const isActive =
                    normalizeAcademicYear(selectedYear) === bucket.academicYear &&
                    selectedSemester === bucket.semester &&
                    selectedPeriod === bucket.periodId;
                  return (
                    <button
                      key={bucket.key}
                      type="button"
                      disabled={isDeleting}
                      onClick={() => handleSelectBucket(bucket)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer disabled:opacity-50 ${
                        isActive
                          ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-800'
                      }`}
                    >
                      {bucket.academicYear} • {bucket.periodId} ({bucket.count} bản ghi)
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Bộ chọn Năm học, Học kỳ, Đợt kiểm tra cần xóa */}
          <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-3">
            <div className="text-xs font-bold text-slate-800">
              Chọn chính xác Năm học, Học kỳ &amp; Đợt kiểm tra cần xóa:
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Năm học:</label>
                <select
                  value={selectedYear}
                  disabled={isDeleting}
                  onChange={(e) => {
                    setSelectedYear(e.target.value);
                    setConfirmCheckbox(false);
                    setErrorMsg(null);
                  }}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-800 font-semibold focus:ring-2 focus:ring-rose-500 focus:outline-none disabled:opacity-50"
                >
                  {yearOptions.map((yr) => (
                    <option key={yr} value={yr}>
                      Năm học {yr}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Học kỳ:</label>
                <select
                  value={selectedSemester}
                  disabled={isDeleting}
                  onChange={(e) => handleSemesterChange(e.target.value as 'KS' | 'HK1' | 'HK2')}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-800 font-semibold focus:ring-2 focus:ring-rose-500 focus:outline-none disabled:opacity-50"
                >
                  <option value="KS">KS đầu năm</option>
                  <option value="HK1">Học kỳ 1 (HK1)</option>
                  <option value="HK2">Học kỳ 2 (HK2)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Đợt kiểm tra:</label>
                <select
                  value={selectedPeriod}
                  disabled={isDeleting}
                  onChange={(e) => handlePeriodChange(e.target.value as PeriodType)}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-800 font-semibold focus:ring-2 focus:ring-rose-500 focus:outline-none disabled:opacity-50"
                >
                  {selectedSemester === 'KS' ? (
                    <option value="KS">Khảo sát đầu năm (KS)</option>
                  ) : selectedSemester === 'HK2' ? (
                    <>
                      <option value="GKII">Giữa kỳ II (GKII)</option>
                      <option value="CKII">Cuối kỳ II (CKII)</option>
                    </>
                  ) : (
                    <>
                      <option value="GKI">Giữa kỳ I (GKI)</option>
                      <option value="CKI">Cuối kỳ I (CKI)</option>
                    </>
                  )}
                </select>
              </div>
            </div>
          </div>

          {/* Đối chiếu phạm vi xóa vs phạm vi được bảo toàn */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="bg-rose-50/70 rounded-xl p-3.5 border border-rose-200 space-y-1.5">
              <div className="text-[11px] font-bold text-rose-800 uppercase tracking-wide flex items-center gap-1.5">
                <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                <span>Sẽ bị xóa vĩnh viễn</span>
              </div>
              <div className="text-2xl font-extrabold text-rose-700">
                {impactStats.targetCount}{' '}
                <span className="text-xs font-semibold text-rose-600">bản ghi điểm</span>
              </div>
              <div className="text-[11px] text-rose-800 font-medium leading-relaxed">
                {impactStats.targetCount > 0 ? (
                  <>
                    Gồm <strong>{impactStats.subjects.length} môn</strong> và{' '}
                    <strong>{impactStats.classes.length} lớp</strong> của đợt{' '}
                    <strong>{selectedPeriod}</strong> ({selectedYear}).
                  </>
                ) : (
                  <span className="italic text-slate-500">
                    Không có dữ liệu điểm thuộc đợt này.
                  </span>
                )}
              </div>
            </div>

            <div className="bg-emerald-50/70 rounded-xl p-3.5 border border-emerald-200 space-y-1.5">
              <div className="text-[11px] font-bold text-emerald-800 uppercase tracking-wide flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>Được giữ nguyên an toàn</span>
              </div>
              <div className="text-2xl font-extrabold text-emerald-700">
                {impactStats.preservedCount}{' '}
                <span className="text-xs font-semibold text-emerald-600">bản ghi điểm</span>
              </div>
              <div className="text-[11px] text-emerald-800 font-medium leading-relaxed">
                {impactStats.preservedCount > 0 ? (
                  <>
                    Thuộc <strong>{impactStats.otherPeriodsCount} đợt kiểm tra khác</strong> sẽ
                    không bị ảnh hưởng.
                  </>
                ) : (
                  <span className="text-emerald-700">
                    Hiện chưa có bản ghi nào thuộc các đợt kiểm tra khác.
                  </span>
                )}
              </div>
            </div>
          </div>

          {impactStats.subjects.length > 0 && (
            <div className="text-[11px] text-slate-600 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200">
              <span className="font-semibold text-slate-700">
                Các môn bị xóa ({impactStats.subjects.length}):{' '}
              </span>
              <span>{impactStats.subjects.join(', ')}</span>
            </div>
          )}

          {/* Cảnh báo an toàn */}
          <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <p className="leading-relaxed text-amber-800">
              Dữ liệu điểm của <strong>{fullScopeLabel}</strong> sẽ bị xóa khỏi Cloud Firestore (
              <code>student_scores</code>) và chương trình để bạn nhập lại file Excel mới. Điểm của
              tất cả các đợt kiểm tra và năm học khác <strong>được bảo toàn tuyệt đối</strong>.
            </p>
          </div>

          {/* Tiến trình đang xóa */}
          {isDeleting && (
            <div className="p-3.5 bg-rose-50 rounded-xl border border-rose-200 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-rose-900">
                <span className="flex items-center gap-1.5">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-rose-600" />
                  Đang xóa dữ liệu đợt {selectedPeriod} ({selectedYear}) trên Firebase...
                </span>
                {deleteProgress && (
                  <span>
                    {deleteProgress.current} / {deleteProgress.total}
                  </span>
                )}
              </div>
              <div className="w-full h-2 bg-rose-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-rose-600 transition-all duration-300 rounded-full"
                  style={{
                    width:
                      deleteProgress && deleteProgress.total > 0
                        ? `${Math.min(
                            100,
                            Math.round((deleteProgress.current / deleteProgress.total) * 100)
                          )}%`
                        : '100%',
                  }}
                />
              </div>
            </div>
          )}

          {/* Thông báo lỗi */}
          {errorMsg && (
            <div className="p-3 bg-rose-100 border border-rose-300 rounded-xl text-rose-900 text-xs font-medium">
              {errorMsg}
            </div>
          )}

          {/* Checkbox xác nhận */}
          {impactStats.targetCount > 0 && !isDeleting && (
            <label className="flex items-start gap-2.5 cursor-pointer select-none p-3 bg-slate-50 hover:bg-slate-100 rounded-xl border border-slate-200 transition">
              <input
                type="checkbox"
                checked={confirmCheckbox}
                onChange={(e) => {
                  setConfirmCheckbox(e.target.checked);
                  if (e.target.checked) setErrorMsg(null);
                }}
                className="mt-0.5 w-4 h-4 rounded text-rose-600 focus:ring-rose-500 border-slate-300"
              />
              <span className="text-xs text-slate-700 font-medium leading-relaxed">
                Tôi xác nhận muốn xóa vĩnh viễn{' '}
                <strong>{impactStats.targetCount} bản ghi điểm</strong> thuộc{' '}
                <strong>{fullScopeLabel}</strong> trên Firebase và chương trình.
              </span>
            </label>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isDeleting}
            className="px-4 py-2 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 rounded-xl border border-slate-200 shadow-2xs transition disabled:opacity-50 cursor-pointer"
          >
            Hủy bỏ
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isDeleting || impactStats.targetCount === 0 || !confirmCheckbox}
            className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 active:bg-rose-800 rounded-xl shadow-sm shadow-rose-200 transition inline-flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {isDeleting ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Đang xóa...</span>
              </>
            ) : (
              <>
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  Xác nhận xóa đợt {selectedPeriod} ({impactStats.targetCount})
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
