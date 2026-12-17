import { User } from 'firebase/auth';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Cloud,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  KeyRound,
  LogIn,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { MISSION_STAGES } from '../data/magnetCurriculum';
import { ClassroomRoom, MissionId, StudentPlayRecord } from '../types/game';
import {
  ensureTeacherProfileDocument,
  fetchCloudRecords,
  formatCloudSyncError,
  getTeacherProfileStatus,
  listTeacherClassrooms,
  mergeLocalAndCloudRecords,
  normalizeClassCode,
  saveTeacherClassroom,
  TeacherProfileStatus,
} from '../utils/cloudScoreSync';
import { exportTeacherRecordsCsv, formatThaiDateTime, loadTeacherRecords } from '../utils/gameStorage';
import {
  buildPrintableA4Html,
  ClassReportSummary,
  downloadPrintableA4Html,
} from '../utils/printReportHtml';

interface TeacherDashboardProps {
  records: StudentPlayRecord[];
  firebaseUser: User | null;
  cloudSyncBusy: boolean;
  cloudSyncRevision?: number;
  cloudSyncStatus?: string | null;
  onSyncLocalToCloud?: () => Promise<void> | void;
  onSignInCloud: () => void;
  onSignOutCloud: () => void;
  onClose: () => void;
}

function getMasteryLevel(accuracy: number): { label: string; tone: string } {
  if (accuracy >= 80) {
    return { label: 'ดีเยี่ยม (ผ่านเกณฑ์ระดับสูง)', tone: 'text-emerald-700' };
  }
  if (accuracy >= 60) {
    return { label: 'ผ่านเกณฑ์ (ระดับดี)', tone: 'text-blue-700' };
  }
  return { label: 'ควรเสริมเพิ่มเติม', tone: 'text-amber-700' };
}

export const TeacherDashboard: React.FC<TeacherDashboardProps> = ({
  records,
  firebaseUser,
  cloudSyncBusy,
  cloudSyncRevision = 0,
  cloudSyncStatus = null,
  onSyncLocalToCloud,
  onSignInCloud,
  onSignOutCloud,
  onClose,
}) => {
  const [searchName, setSearchName] = useState('');
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedClassFilter, setSelectedClassFilter] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<StudentPlayRecord | null>(null);
  const [printNotice, setPrintNotice] = useState<string | null>(null);
  const [showA4Preview, setShowA4Preview] = useState(false);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [cloudRecords, setCloudRecords] = useState<StudentPlayRecord[]>([]);
  const [cloudRole, setCloudRole] = useState<'teacher' | 'student' | null>(null);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [classrooms, setClassrooms] = useState<ClassroomRoom[]>([]);
  const [newClassCode, setNewClassCode] = useState('P3-1');
  const [newClassTitle, setNewClassTitle] = useState('ป.3/1 วิทยาศาสตร์');
  const [classroomSaving, setClassroomSaving] = useState(false);
  const [classroomNotice, setClassroomNotice] = useState<string | null>(null);
  const [teacherProfileStatus, setTeacherProfileStatus] = useState<TeacherProfileStatus | null>(
    null
  );
  const [teacherProfileSaving, setTeacherProfileSaving] = useState(false);
  const [teacherProfileNotice, setTeacherProfileNotice] = useState<{
    tone: 'success' | 'warning';
    text: string;
  } | null>(null);
  const printFallbackTimerRef = useRef<number | null>(null);

  const isTeacherVerified = Boolean(
    firebaseUser && !firebaseUser.isAnonymous && cloudRole === 'teacher'
  );

  const refreshCloudRecords = useCallback(async () => {
    if (!firebaseUser) {
      setCloudRecords([]);
      setCloudRole(null);
      setClassrooms([]);
      setTeacherProfileStatus(null);
      setTeacherProfileNotice(null);
      return;
    }
    setCloudLoading(true);
    setCloudError(null);
    try {
      const res = await fetchCloudRecords(firebaseUser);
      setCloudRecords(res.records);
      setCloudRole(res.role);
      if (res.role === 'teacher' && !firebaseUser.isAnonymous) {
        const rooms = await listTeacherClassrooms(firebaseUser);
        setClassrooms(rooms);
        try {
          const profileStatus = await getTeacherProfileStatus(firebaseUser);
          setTeacherProfileStatus(profileStatus);
        } catch {
          setTeacherProfileStatus(null);
        }
      } else {
        setClassrooms([]);
        setTeacherProfileStatus(null);
      }
    } catch (err) {
      setCloudError(formatCloudSyncError(err));
    } finally {
      setCloudLoading(false);
    }
  }, [firebaseUser]);

  const handleManualRefreshAndPush = useCallback(async () => {
    if (onSyncLocalToCloud) {
      try {
        await onSyncLocalToCloud();
      } catch {
        // Error surfaced via cloudSyncStatus
      }
    }
    await refreshCloudRecords();
  }, [onSyncLocalToCloud, refreshCloudRecords]);

  useEffect(() => {
    void refreshCloudRecords();
  }, [refreshCloudRecords, cloudSyncRevision]);

  // Always merge fresh LocalStorage backup + Firestore central records
  const liveRecords = useMemo(() => {
    const freshLocal = loadTeacherRecords();
    const localMerged = mergeLocalAndCloudRecords(records, freshLocal);
    return mergeLocalAndCloudRecords(localMerged, cloudRecords);
  }, [records, cloudRecords]);

  const availableClassCodes = useMemo(() => {
    const set = new Set<string>();
    for (const room of classrooms) {
      if (room.code) set.add(room.code);
    }
    for (const rec of liveRecords) {
      if (rec.classCode) set.add(rec.classCode);
    }
    return Array.from(set).sort();
  }, [classrooms, liveRecords]);

  const filteredAndSorted = useMemo(() => {
    const q = searchName.trim().toLowerCase();
    return liveRecords
      .filter((r) => {
        if (q && !r.studentName.toLowerCase().includes(q)) return false;
        if (selectedDate && r.dateKey !== selectedDate) return false;
        if (selectedClassFilter && (r.classCode ?? '') !== selectedClassFilter) return false;
        return true;
      })
      .sort((a, b) => b.totalScore - a.totalScore);
  }, [liveRecords, searchName, selectedDate, selectedClassFilter]);

  const handleSaveClassroom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isTeacherVerified) return;
    setClassroomSaving(true);
    setClassroomNotice(null);
    setCloudError(null);
    try {
      const normalized = normalizeClassCode(newClassCode);
      await saveTeacherClassroom({
        code: normalized,
        title: newClassTitle,
        active: true,
        user: firebaseUser,
      });
      setNewClassCode(normalized);
      setClassroomNotice(`บันทึกและเปิดรับคะแนนห้องเรียน "${normalized}" เรียบร้อยแล้ว`);
      const rooms = await listTeacherClassrooms(firebaseUser);
      setClassrooms(rooms);
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      setCloudError(
        rawMsg.startsWith('{')
          ? formatCloudSyncError(err)
          : rawMsg || formatCloudSyncError(err)
      );
    } finally {
      setClassroomSaving(false);
    }
  };

  const handleToggleClassroomActive = async (room: ClassroomRoom) => {
    if (!firebaseUser || !isTeacherVerified) return;
    setClassroomSaving(true);
    setClassroomNotice(null);
    setCloudError(null);
    try {
      await saveTeacherClassroom({
        code: room.code,
        title: room.title,
        active: !room.active,
        user: firebaseUser,
      });
      setClassroomNotice(
        `${!room.active ? 'เปิดรับคะแนน' : 'ปิดรับคะแนนชั่วคราว'}ห้องเรียน "${room.code}" แล้ว`
      );
      const rooms = await listTeacherClassrooms(firebaseUser);
      setClassrooms(rooms);
    } catch (err) {
      setCloudError(formatCloudSyncError(err));
    } finally {
      setClassroomSaving(false);
    }
  };

  const handleSyncTeacherProfile = async () => {
    if (!firebaseUser || !isTeacherVerified) return;
    setTeacherProfileSaving(true);
    setTeacherProfileNotice(null);
    try {
      const result = await ensureTeacherProfileDocument(firebaseUser, 'ครูสุรภี');
      setTeacherProfileStatus(result.profile);
      if (result.status === 'already_complete') {
        setTeacherProfileNotice({
          tone: 'success',
          text: `เอกสาร teachers/${result.profile.uid} มีฟิลด์ createdAt (Timestamp) ครบถ้วนอยู่แล้ว ระบบไม่ได้เขียนทับข้อมูลเดิม`,
        });
      } else if (result.status === 'created') {
        setTeacherProfileNotice({
          tone: 'success',
          text: `สร้างเอกสารสิทธิ์ครู teachers/${result.profile.uid} พร้อม createdAt (serverTimestamp) เรียบร้อยแล้ว`,
        });
      } else {
        setTeacherProfileNotice({
          tone: 'success',
          text: `เติมฟิลด์ createdAt (serverTimestamp) ให้เอกสาร teachers/${result.profile.uid} โดยรักษาข้อมูลเดิมเรียบร้อยแล้ว`,
        });
      }
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      const isPermissionDenied =
        rawMsg.includes('permission-denied') ||
        rawMsg.includes('Missing or insufficient permissions');
      setTeacherProfileNotice({
        tone: 'warning',
        text: isPermissionDenied
          ? `ไม่สามารถอัปเดต createdAt ใน teachers/${firebaseUser.uid} ได้ในขณะนี้ เนื่องจาก firestore.rules ปัจจุบันยังไม่อนุญาตให้แก้ไขฟิลด์ createdAt ของเอกสารเดิม (ข้อมูลเดิมทั้ง 3 ฟิลด์ยังปลอดภัย และพร้อมกดดำเนินการอีกครั้งเมื่อ Rules อนุญาต)`
          : rawMsg.startsWith('{')
            ? formatCloudSyncError(err)
            : rawMsg || formatCloudSyncError(err),
      });
    } finally {
      setTeacherProfileSaving(false);
    }
  };

  const summary: ClassReportSummary = useMemo(() => {
    if (filteredAndSorted.length === 0) {
      return {
        count: 0,
        maxScore: 0,
        minScore: 0,
        avgScore: 0,
        avgAccuracy: null as number | null,
        accuracyCount: 0,
        stage1Accuracy: null as number | null,
        stage2Accuracy: null as number | null,
        excellentCount: 0,
        passCount: 0,
        improveCount: 0,
      };
    }

    let maxScore = -Infinity;
    let minScore = Infinity;
    let sumScore = 0;
    let sumAcc = 0;
    let accuracyCount = 0;

    let s1Correct = 0;
    let s1Total = 0;
    let s2Correct = 0;
    let s2Total = 0;

    let excellentCount = 0;
    let passCount = 0;
    let improveCount = 0;

    for (const r of filteredAndSorted) {
      if (r.totalScore > maxScore) maxScore = r.totalScore;
      if (r.totalScore < minScore) minScore = r.totalScore;
      sumScore += r.totalScore;

      if (r.accuracyPercent !== null && r.totalQuestions > 0) {
        sumAcc += r.accuracyPercent;
        accuracyCount += 1;

        if (r.accuracyPercent >= 80) excellentCount += 1;
        else if (r.accuracyPercent >= 60) passCount += 1;
        else improveCount += 1;
      }

      const d1 = r.stageDetails[1];
      if (d1 && d1.total > 0 && d1.correct !== null) {
        s1Correct += d1.correct;
        s1Total += d1.total;
      }
      const d2 = r.stageDetails[2];
      if (d2 && d2.total > 0 && d2.correct !== null) {
        s2Correct += d2.correct;
        s2Total += d2.total;
      }
    }

    const count = filteredAndSorted.length;
    return {
      count,
      maxScore,
      minScore,
      avgScore: Math.round(sumScore / count),
      avgAccuracy:
        accuracyCount > 0 ? Math.round((sumAcc / accuracyCount) * 10) / 10 : null,
      accuracyCount,
      stage1Accuracy: s1Total > 0 ? Math.round((s1Correct / s1Total) * 1000) / 10 : null,
      stage2Accuracy: s2Total > 0 ? Math.round((s2Correct / s2Total) * 1000) / 10 : null,
      excellentCount,
      passCount,
      improveCount,
    };
  }, [filteredAndSorted]);

  const reportGeneratedText = formatThaiDateTime(new Date().toISOString());

  useEffect(() => {
    return () => {
      if (printFallbackTimerRef.current) {
        window.clearTimeout(printFallbackTimerRef.current);
      }
      if (previewBlobUrl) {
        URL.revokeObjectURL(previewBlobUrl);
      }
    };
  }, [previewBlobUrl]);

  const openA4FallbackPreview = () => {
    const html = buildPrintableA4Html({
      records: filteredAndSorted,
      summary,
      reportGeneratedText,
    });
    const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
    const nextUrl = URL.createObjectURL(blob);
    setPreviewBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return nextUrl;
    });
    setShowA4Preview(true);
  };

  const handlePrintA4Report = () => {
    setPrintNotice(null);

    if (filteredAndSorted.length === 0) {
      setPrintNotice(
        liveRecords.length === 0
          ? 'ยังไม่มีข้อมูลผลการเล่นจริงในเครื่อง กรุณาให้นักเรียนเข้าเล่นและทำแบบทดสอบอย่างน้อย 1 ด่านก่อนพิมพ์รายงาน'
          : 'ไม่พบข้อมูลที่ตรงกับตัวกรองปัจจุบัน กรุณาล้างตัวกรองเพื่อพิมพ์รายงาน'
      );
      return;
    }

    // Close detail modal if open so A4 print output stays clean
    if (selectedStudent) {
      setSelectedStudent(null);
    }

    const originalTitle = document.title;
    document.title = 'รายงานผลการเรียนรู้-แรงแม่เหล็ก-ป3';

    let nativePrintStarted = false;
    const cleanupListeners = () => {
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
    };
    const restoreTitle = () => {
      document.title = originalTitle;
    };
    const onBeforePrint = () => {
      nativePrintStarted = true;
      if (printFallbackTimerRef.current) {
        window.clearTimeout(printFallbackTimerRef.current);
        printFallbackTimerRef.current = null;
      }
    };
    const onAfterPrint = () => {
      nativePrintStarted = true;
      if (printFallbackTimerRef.current) {
        window.clearTimeout(printFallbackTimerRef.current);
        printFallbackTimerRef.current = null;
      }
      restoreTitle();
      cleanupListeners();
    };

    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);

    try {
      window.print();
    } catch {
      restoreTitle();
      cleanupListeners();
      openA4FallbackPreview();
      return;
    }

    // If browser/preview iframe blocks window.print() silently, no beforeprint event fires:
    // immediately surface an interactive A4 Print Preview + printable A4 file download.
    if (printFallbackTimerRef.current) {
      window.clearTimeout(printFallbackTimerRef.current);
    }
    printFallbackTimerRef.current = window.setTimeout(() => {
      cleanupListeners();
      restoreTitle();
      if (!nativePrintStarted) {
        openA4FallbackPreview();
      }
    }, 350);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-50 text-slate-900 overflow-y-auto print:static print:inset-auto print:overflow-visible print:bg-white">
      {/* Top Toolbar (Hidden on A4 Print) */}
      <header className="no-print sticky top-0 z-20 bg-white border-b border-slate-200 px-4 sm:px-8 py-3.5">
        <div className="max-w-[1360px] mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              กลับสู่หน้าเกม
            </button>
            <div className="min-w-0">
              <div className="text-xs text-slate-500 truncate">
                {firebaseUser
                  ? isTeacherVerified
                    ? `ฐานข้อมูลกลางสำหรับครู (${firebaseUser.email}) + สำรองในเครื่อง`
                    : firebaseUser.isAnonymous
                      ? 'โหมดผู้เล่นนักเรียน (Anonymous UID) · แสดงเฉพาะข้อมูลในเครื่องนี้'
                      : `บัญชี (${firebaseUser.email || 'Google'}) ไม่มีสิทธิ์ครู · แสดงเฉพาะข้อมูลในเครื่อง`
                  : 'ระบบรายงานผลสำหรับครู · ข้อมูลสำรองในเครื่อง (ยังไม่ได้เข้าสู่ระบบครู)'}
              </div>
              <div className="text-sm font-semibold text-slate-900 truncate">
                Teacher Dashboard — โลกแม่เหล็ก ป.3
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {firebaseUser && !firebaseUser.isAnonymous ? (
              <>
                <button
                  type="button"
                  disabled={cloudLoading}
                  onClick={() => void handleManualRefreshAndPush()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium rounded-lg border border-blue-300 bg-blue-50 hover:bg-blue-100 text-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${cloudLoading ? 'animate-spin' : ''}`} />
                  {cloudLoading ? 'กำลังดึงข้อมูล...' : `ซิงก์ฐานข้อมูลกลาง (${cloudRecords.length})`}
                </button>
                <button
                  type="button"
                  disabled={cloudSyncBusy}
                  onClick={onSignOutCloud}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  ออกจากระบบครู
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={cloudSyncBusy}
                onClick={onSignInCloud}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg border border-blue-700 bg-blue-700 hover:bg-blue-800 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                {cloudSyncBusy ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบครู (Google)'}
              </button>
            )}

            <button
              type="button"
              disabled={filteredAndSorted.length === 0}
              onClick={() => exportTeacherRecordsCsv(filteredAndSorted)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium rounded-lg border border-emerald-700 bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-200 disabled:border-slate-200 disabled:text-slate-400 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              <FileSpreadsheet className="w-4 h-4" />
              ส่งออก CSV (Excel)
            </button>

            <button
              type="button"
              onClick={handlePrintA4Report}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium rounded-lg bg-slate-900 hover:bg-slate-800 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              พิมพ์รายงาน A4
            </button>
          </div>
        </div>

        {(cloudError || cloudSyncStatus) && (
          <div className="max-w-[1360px] mx-auto mt-2.5 flex items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs text-blue-900">
            <div className="flex items-center gap-2">
              <Cloud className="w-4 h-4 text-blue-600 shrink-0" />
              <span>{cloudError || cloudSyncStatus}</span>
            </div>
            {cloudError && (
              <button
                type="button"
                onClick={() => setCloudError(null)}
                className="text-blue-700 hover:text-blue-950 font-medium cursor-pointer"
              >
                ปิด
              </button>
            )}
          </div>
        )}

        {printNotice && (
          <div className="max-w-[1360px] mx-auto mt-2.5 flex items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>{printNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setPrintNotice(null)}
              className="text-amber-700 hover:text-amber-950 font-medium cursor-pointer"
            >
              ปิด
            </button>
          </div>
        )}
      </header>

      {/* Formal Report Container */}
      <main className="max-w-[1360px] mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6 print:p-0 print:m-0 print:max-w-none print:space-y-4">
        {/* Classroom & Role Access Strip (Hidden on A4 Print) */}
        {isTeacherVerified ? (
          <section className="no-print bg-white border border-blue-200 rounded-xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-blue-700 shrink-0" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-950">
                    จัดการรหัสห้องเรียนสำหรับนักเรียน ป.3 (ไม่ต้องใช้ Gmail)
                  </h2>
                  <p className="text-xs text-slate-600">
                    สร้างรหัสห้องเรียนให้นักเรียนกรอกก่อนเริ่มส่งคะแนนเข้าสู่ฐานข้อมูลกลาง และเปิด/ปิดรับคะแนนรายห้องได้ทันที
                  </p>
                </div>
              </div>
              <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                ยืนยันสิทธิ์ครูแล้ว ({firebaseUser?.email})
              </span>
            </div>

            <form onSubmit={handleSaveClassroom} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-3">
                <input
                  type="text"
                  value={newClassCode}
                  onChange={(e) => setNewClassCode(normalizeClassCode(e.target.value))}
                  maxLength={20}
                  placeholder="รหัสห้อง เช่น P3-1"
                  aria-label="รหัสห้องเรียนใหม่"
                  className="w-full px-3 py-2 text-sm font-mono uppercase rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="sm:col-span-6">
                <input
                  type="text"
                  value={newClassTitle}
                  onChange={(e) => setNewClassTitle(e.target.value)}
                  maxLength={60}
                  placeholder="ชื่อห้องเรียน เช่น ป.3/1 วิทยาศาสตร์"
                  aria-label="ชื่อห้องเรียน"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="sm:col-span-3">
                <button
                  type="submit"
                  disabled={classroomSaving}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  {classroomSaving ? 'กำลังบันทึก...' : 'สร้าง / เปิดห้องเรียน'}
                </button>
              </div>
            </form>

            {classroomNotice && (
              <div className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                {classroomNotice}
              </div>
            )}

            {classrooms.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-xs font-medium text-slate-500">ห้องเรียนในระบบ:</span>
                {classrooms.map((room) => (
                  <div
                    key={room.code}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs ${
                      room.active
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-slate-100 border-slate-200 text-slate-600'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedClassFilter((prev) =>
                          prev === room.code ? '' : room.code
                        )
                      }
                      className="font-mono font-bold hover:underline cursor-pointer"
                      title="คลิกเพื่อกรองคะแนนเฉพาะห้องนี้"
                    >
                      {room.code}
                    </button>
                    <span className="text-slate-600">{room.title}</span>
                    <button
                      type="button"
                      disabled={classroomSaving}
                      onClick={() => void handleToggleClassroomActive(room)}
                      className={`px-2 py-0.5 rounded font-medium cursor-pointer ${
                        room.active
                          ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                          : 'bg-slate-600 text-white hover:bg-slate-700'
                      }`}
                    >
                      {room.active ? 'เปิดอยู่' : 'ปิดแล้ว'}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Teacher Allowlist Document Status & Safe createdAt Backfill */}
            <div className="pt-3 border-t border-slate-200 flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-slate-900">
                    สถานะเอกสารสิทธิ์ครูใน Firestore (<span className="font-mono">teachers/{firebaseUser?.uid}</span>)
                  </div>
                  {teacherProfileStatus === null ? (
                    <div className="text-xs text-slate-500">
                      กำลังตรวจสอบข้อมูลเอกสารสิทธิ์ครู...
                    </div>
                  ) : teacherProfileStatus.exists ? (
                    teacherProfileStatus.hasCreatedAtTimestamp ? (
                      <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-800">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>
                          มีฟิลด์ <span className="font-mono font-semibold">createdAt</span> (Timestamp) ครบถ้วนแล้ว — ระบบจะไม่เขียนทับข้อมูลเดิม
                          {teacherProfileStatus.displayName ? ` · ชื่อ: ${teacherProfileStatus.displayName}` : ''}
                        </span>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2 text-xs text-amber-800">
                        <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>
                          พบเอกสารเดิม (
                          <span className="font-mono">
                            uid, email{teacherProfileStatus.displayName ? `, displayName: ${teacherProfileStatus.displayName}` : ''}
                          </span>
                          ) แต่ยังขาด <span className="font-mono font-semibold">createdAt</span> (Timestamp)
                        </span>
                      </div>
                    )
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
                      <AlertCircle className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      <span>
                        ยังไม่มีเอกสารใน <span className="font-mono">teachers/{firebaseUser?.uid}</span>
                      </span>
                    </div>
                  )}
                </div>

                {teacherProfileStatus && !teacherProfileStatus.hasCreatedAtTimestamp && (
                  <button
                    type="button"
                    disabled={teacherProfileSaving}
                    onClick={() => void handleSyncTeacherProfile()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-700 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {teacherProfileSaving
                      ? 'กำลังดำเนินการ...'
                      : teacherProfileStatus.exists
                        ? 'เติม createdAt (serverTimestamp) ให้เอกสารเดิม'
                        : 'สร้างเอกสารสิทธิ์ครู (ครูสุรภี)'}
                  </button>
                )}
              </div>

              {teacherProfileNotice && (
                <div
                  className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-xs ${
                    teacherProfileNotice.tone === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  <span>{teacherProfileNotice.text}</span>
                  <button
                    type="button"
                    onClick={() => setTeacherProfileNotice(null)}
                    className="font-medium hover:underline shrink-0 cursor-pointer"
                  >
                    ปิด
                  </button>
                </div>
              )}
            </div>
          </section>
        ) : (
          <section className="no-print bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs sm:text-sm text-amber-950">
              <KeyRound className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">
                  สิทธิ์ดูคะแนนรวมทุกเครื่องและจัดการรหัสห้องเรียนสงวนไว้เฉพาะบัญชีครูผู้สอน
                </div>
                <p className="text-xs text-amber-900 mt-0.5">
                  ขณะนี้แสดงเฉพาะข้อมูลสำรองในเครื่องนี้ กรุณากด &quot;เข้าสู่ระบบครู (Google)&quot; เพื่อดึงผลคะแนนของนักเรียนทั้งห้องจาก Firestore และสร้างรหัสห้องเรียน
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onSyncLocalToCloud && liveRecords.some((r) => !r.isLegacyRecord && r.completedStagesCount > 0) && (
                <button
                  type="button"
                  disabled={cloudLoading || cloudSyncBusy}
                  onClick={() => void handleManualRefreshAndPush()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-amber-400 bg-white hover:bg-amber-100 text-amber-950 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${cloudLoading ? 'animate-spin' : ''}`} />
                  ส่งคะแนนในเครื่องขึ้นฐานข้อมูลกลาง
                </button>
              )}
              <button
                type="button"
                disabled={cloudSyncBusy}
                onClick={onSignInCloud}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                เข้าสู่ระบบครู (Google)
              </button>
            </div>
          </section>
        )}

        {/* Official Academic Header */}
        <section className="print-avoid-break bg-white border border-slate-200 rounded-xl p-6 print:border-0 print:border-b-2 print:border-slate-800 print:rounded-none print:px-0 print:pt-0 print:pb-3">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-4 print:flex-row print:items-end print:border-b-0 print:pb-0">
            <div>
              <p className="text-xs font-medium text-slate-500 print:text-[11px] print:text-slate-700">
                แบบรายงานสรุปผลการจัดการเรียนรู้วิทยาศาสตร์ · กลุ่มสาระการเรียนรู้วิทยาศาสตร์และเทคโนโลยี
              </p>
              <h1 className="mt-1 font-display text-xl sm:text-2xl font-bold text-slate-950 print:text-lg">
                รายงานผลการเรียนรู้ เรื่อง แรงแม่เหล็กและสารแม่เหล็ก ชั้น ป.3
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-slate-600 print:text-[11px] print:text-slate-700">
                สื่อเกมการเรียนรู้ 3 มิติ &quot;ภารกิจพิชิตโลกแม่เหล็ก&quot; · ระดับชั้นประถมศึกษาปีที่ 3 · ตัวชี้วัด ว 2.2 ป.3/3
              </p>
            </div>
            <div className="text-xs text-slate-600 tabular-nums shrink-0 print:text-right print:text-[11px] print:text-slate-800">
              <div>วันที่ออกรายงาน: {reportGeneratedText}</div>
              <div className="mt-0.5">จำนวนบันทึกที่แสดง: {summary.count} รายการ</div>
            </div>
          </div>

          {/* Filter Bar (Hidden when printing) */}
          <div className="no-print mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 flex-1">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchName}
                  onChange={(e) => setSearchName(e.target.value)}
                  placeholder="ค้นหาชื่อนักเรียน..."
                  aria-label="ค้นหาชื่อนักเรียน"
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {availableClassCodes.length > 0 && (
                <select
                  value={selectedClassFilter}
                  onChange={(e) => setSelectedClassFilter(e.target.value)}
                  aria-label="กรองตามรหัสห้องเรียน"
                  className="px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="">ทุกห้องเรียน</option>
                  {availableClassCodes.map((code) => (
                    <option key={code} value={code}>
                      ห้อง {code}
                    </option>
                  ))}
                </select>
              )}

              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-slate-500 shrink-0" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  aria-label="กรองผลตามวันที่"
                  className="px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                {(selectedDate || selectedClassFilter) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDate('');
                      setSelectedClassFilter('');
                    }}
                    className="px-2.5 py-2 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap cursor-pointer"
                  >
                    ล้างตัวกรองวันที่/ห้อง
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Empty State vs Populated Dashboard */}
        {liveRecords.length === 0 ? (
          <section className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
            <UserCheck className="w-10 h-10 text-slate-400 mx-auto" />
            <h2 className="font-display text-lg font-semibold text-slate-900">
              ยังไม่มีข้อมูลผลการเล่น
            </h2>
            <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
              เมื่อนักเรียนเข้าเล่นเกมและทำแบบทดสอบในด่านต่างๆ คะแนน จำนวนข้อที่ตอบถูก-ผิด ดาว
              และผลการประเมินตามตัวชี้วัดจะถูกบันทึกจากข้อมูลจริงและแสดงที่นี่โดยอัตโนมัติ
            </p>
          </section>
        ) : (
          <>
            {/* 5-Column Summary KPI Strip */}
            <section className="print-avoid-break grid grid-cols-2 md:grid-cols-5 gap-3 print:grid-cols-5 print:gap-2">
              <div className="bg-white border border-slate-200 rounded-xl p-4 print:rounded-md print:border-slate-300 print:p-2.5">
                <div className="text-xs text-slate-500 print:text-[10px]">จำนวนผู้เรียนที่บันทึกผล</div>
                <div className="mt-1.5 font-mono-tabular text-2xl font-bold text-slate-950 print:text-lg print:mt-0.5">
                  {summary.count}
                </div>
                <div className="mt-0.5 text-xs text-slate-500 print:text-[10px]">รายการ</div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4 print:rounded-md print:border-slate-300 print:p-2.5">
                <div className="text-xs text-slate-500 print:text-[10px]">คะแนนสูงสุด</div>
                <div className="mt-1.5 font-mono-tabular text-2xl font-bold text-emerald-700 print:text-lg print:mt-0.5">
                  {summary.maxScore.toLocaleString()}
                </div>
                <div className="mt-0.5 text-xs text-slate-500 print:text-[10px]">คะแนน</div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4 print:rounded-md print:border-slate-300 print:p-2.5">
                <div className="text-xs text-slate-500 print:text-[10px]">คะแนนต่ำสุด</div>
                <div className="mt-1.5 font-mono-tabular text-2xl font-bold text-amber-700 print:text-lg print:mt-0.5">
                  {summary.minScore.toLocaleString()}
                </div>
                <div className="mt-0.5 text-xs text-slate-500 print:text-[10px]">คะแนน</div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4 print:rounded-md print:border-slate-300 print:p-2.5">
                <div className="text-xs text-slate-500 print:text-[10px]">คะแนนเฉลี่ยของชั้นเรียน</div>
                <div className="mt-1.5 font-mono-tabular text-2xl font-bold text-blue-700 print:text-lg print:mt-0.5">
                  {summary.avgScore.toLocaleString()}
                </div>
                <div className="mt-0.5 text-xs text-slate-500 print:text-[10px]">คะแนน</div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4 col-span-2 md:col-span-1 print:col-span-1 print:rounded-md print:border-slate-300 print:p-2.5">
                <div className="text-xs text-slate-500 print:text-[10px]">ร้อยละการตอบถูกเฉลี่ย</div>
                <div className="mt-1.5 font-mono-tabular text-2xl font-bold text-slate-950 print:text-lg print:mt-0.5">
                  {summary.avgAccuracy !== null ? `${summary.avgAccuracy.toFixed(1)}%` : '-'}
                </div>
                <div className="mt-0.5 text-xs text-slate-500 print:text-[10px]">
                  {summary.accuracyCount > 0 ? 'จากแบบทดสอบจริง' : 'ไม่มีข้อมูลรายข้อในชุดเก่า'}
                </div>
              </div>
            </section>

            {/* Individual Score Ranking Table (Highest -> Lowest) */}
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden print:rounded-none print:border-slate-300 print:overflow-visible">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 print:px-3 print:py-2 print:border-slate-300">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-950 print:text-sm">
                    ตารางรายงานคะแนนรายบุคคล (เรียงลำดับคะแนนจากมากไปน้อย)
                  </h2>
                  <p className="text-xs text-slate-500 print:text-[10px]">
                    แสดงคะแนนรวม คะแนนแยกแต่ละด่าน 4 ด่าน จำนวนข้อถูก-ผิด ร้อยละ ดาว และสถานะการผ่านด่าน
                  </p>
                </div>
              </div>

              {filteredAndSorted.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <p className="text-sm font-medium text-slate-700">
                    ไม่พบข้อมูลผลการเล่นที่ตรงกับคำค้นหา ห้องเรียน หรือวันที่ที่เลือก
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchName('');
                      setSelectedDate('');
                      setSelectedClassFilter('');
                    }}
                    className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                  >
                    ล้างตัวกรองทั้งหมด
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto print:overflow-visible">
                  <table className="print-report-table w-full text-left border-collapse text-xs sm:text-sm print:text-[10px] print:leading-tight">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold print:border-slate-300 print:bg-slate-100 print:text-slate-900">
                        <th className="py-3 px-4 whitespace-nowrap print:py-1.5 print:px-1.5 print:text-center">อันดับ</th>
                        <th className="py-3 px-4 whitespace-nowrap print:py-1.5 print:px-1.5">ชื่อนักเรียน</th>
                        <th className="py-3 px-4 whitespace-nowrap print:py-1.5 print:px-1.5">วันที่และเวลาที่เล่น</th>
                        <th className="py-3 px-3 text-right whitespace-nowrap print:py-1.5 print:px-1.5">คะแนนรวม</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap print:py-1.5 print:px-1">ด่าน 1</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap print:py-1.5 print:px-1">ด่าน 2</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap print:py-1.5 print:px-1">ด่าน 3</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap print:py-1.5 print:px-1">ด่าน 4</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap print:py-1.5 print:px-1">ถูก / ผิด</th>
                        <th className="py-3 px-3 text-right whitespace-nowrap print:py-1.5 print:px-1">ร้อยละ</th>
                        <th className="py-3 px-3 text-right whitespace-nowrap print:py-1.5 print:px-1.5">ดาว</th>
                        <th className="no-print py-3 px-4 text-right whitespace-nowrap">
                          รายละเอียด
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 print:divide-slate-200">
                      {filteredAndSorted.map((rec, idx) => (
                        <tr
                          key={rec.id}
                          className="hover:bg-slate-50/90 transition-colors"
                        >
                          <td className="py-3 px-4 font-mono-tabular font-semibold text-slate-700 print:py-1.5 print:px-1.5 print:text-center">
                            {idx + 1}
                          </td>
                          <td className="py-3 px-4 font-medium text-slate-950 whitespace-nowrap print:py-1.5 print:px-1.5 print:whitespace-normal">
                            <div>{rec.studentName}</div>
                            {rec.classCode && (
                              <div className="text-[11px] font-mono text-blue-700 print:text-[9px] print:text-slate-600">
                                ห้อง: {rec.classCode}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 tabular-nums whitespace-nowrap print:py-1.5 print:px-1.5 print:text-[9.5px] print:whitespace-normal">
                            {formatThaiDateTime(rec.playedAt)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono-tabular font-bold text-blue-700 print:py-1.5 print:px-1.5">
                            {rec.totalScore.toLocaleString()}
                          </td>

                          {([1, 2, 3, 4] as MissionId[]).map((sid) => {
                            const det = rec.stageDetails[sid];
                            return (
                              <td key={sid} className="py-3 px-3 text-center whitespace-nowrap print:py-1.5 print:px-1">
                                {det && det.passed ? (
                                  <div>
                                    <div className="font-mono-tabular font-semibold text-slate-900">
                                      {det.score !== null ? det.score : `★ ${det.stars}/3`}
                                    </div>
                                    <div className="text-[11px] font-medium text-emerald-700 print:text-[9px]">
                                      ผ่าน
                                    </div>
                                  </div>
                                ) : (
                                  <span className="text-[11px] text-slate-400 print:text-[9px]">ยังไม่ผ่าน</span>
                                )}
                              </td>
                            );
                          })}

                          <td className="py-3 px-3 text-center font-mono-tabular whitespace-nowrap print:py-1.5 print:px-1">
                            {rec.totalQuestions > 0 &&
                            rec.totalCorrect !== null &&
                            rec.totalWrong !== null ? (
                              <>
                                <span className="text-emerald-700 font-semibold">
                                  {rec.totalCorrect}
                                </span>
                                <span className="text-slate-400"> / </span>
                                <span className="text-red-600 font-semibold">
                                  {rec.totalWrong}
                                </span>
                              </>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>

                          <td className="py-3 px-3 text-right font-mono-tabular font-semibold text-slate-900 print:py-1.5 print:px-1">
                            {rec.accuracyPercent !== null
                              ? `${rec.accuracyPercent.toFixed(1)}%`
                              : '-'}
                          </td>

                          <td className="py-3 px-3 text-right font-mono-tabular whitespace-nowrap text-amber-700 font-semibold print:py-1.5 print:px-1.5">
                            {rec.totalStars}/12
                          </td>

                          <td className="no-print py-3 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setSelectedStudent(rec)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 text-slate-700 hover:bg-slate-100 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              ดูรายบุคคล
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Curriculum Indicator Summary: ว 2.2 ป.3/3 */}
            <section className="print-avoid-break bg-white border border-slate-200 rounded-xl p-6 space-y-4 print:rounded-md print:border-slate-300 print:p-3.5 print:space-y-2.5">
              <div className="border-b border-slate-200 pb-3 print:pb-2">
                <h2 className="font-display text-base font-semibold text-slate-950 print:text-sm">
                  สรุปผลการเรียนรู้ตามตัวชี้วัด ว 2.2 ป.3/3
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-slate-600 leading-relaxed print:text-[10.5px]">
                  ตัวชี้วัด ว 2.2 ป.3/3: จำแนกวัตถุโดยใช้การดึงดูดกับแม่เหล็กเป็นเกณฑ์จากหลักฐานเชิงประจักษ์
                  และระบุขั้วแม่เหล็กและพยากรณ์ผลที่เกิดขึ้นระหว่างขั้วแม่เหล็กเมื่อนำมาเข้าใกล้กันจากหลักฐานเชิงประจักษ์
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 print:grid-cols-3 print:gap-2.5">
                <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/70 print:p-2.5">
                  <div className="text-xs font-medium text-slate-500 print:text-[10px]">
                    ด้านที่ 1: การจำแนกวัตถุด้วยแรงแม่เหล็ก (ด่านที่ 1)
                  </div>
                  <div className="mt-2 font-mono-tabular text-xl font-bold text-slate-950 print:text-base print:mt-1">
                    {summary.stage1Accuracy !== null
                      ? `${summary.stage1Accuracy.toFixed(1)}%`
                      : '-'}
                  </div>
                  <div className="mt-1 text-xs font-medium text-slate-600 print:text-[10px]">
                    {summary.stage1Accuracy !== null
                      ? `ระดับคุณภาพ: ${getMasteryLevel(summary.stage1Accuracy).label}`
                      : 'รอข้อมูลแบบทดสอบรายข้อ'}
                  </div>
                </div>

                <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/70 print:p-2.5">
                  <div className="text-xs font-medium text-slate-500 print:text-[10px]">
                    ด้านที่ 2: ขั้วแม่เหล็กและการพยากรณ์แรงดึงดูด-ผลัก (ด่านที่ 2)
                  </div>
                  <div className="mt-2 font-mono-tabular text-xl font-bold text-slate-950 print:text-base print:mt-1">
                    {summary.stage2Accuracy !== null
                      ? `${summary.stage2Accuracy.toFixed(1)}%`
                      : '-'}
                  </div>
                  <div className="mt-1 text-xs font-medium text-slate-600 print:text-[10px]">
                    {summary.stage2Accuracy !== null
                      ? `ระดับคุณภาพ: ${getMasteryLevel(summary.stage2Accuracy).label}`
                      : 'รอข้อมูลแบบทดสอบรายข้อ'}
                  </div>
                </div>

                <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/70 print:p-2.5">
                  <div className="text-xs font-medium text-slate-500 print:text-[10px]">
                    ภาพรวมระดับความสำเร็จของผู้เรียนตามตัวชี้วัด
                  </div>
                  <div className="mt-2 space-y-1 text-xs text-slate-700 tabular-nums print:mt-1 print:text-[10px]">
                    <div className="flex justify-between">
                      <span>ดีเยี่ยม (ร้อยละ 80 ขึ้นไป)</span>
                      <span className="font-semibold text-emerald-700">
                        {summary.excellentCount} คน
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>ผ่านเกณฑ์ (ร้อยละ 60–79)</span>
                      <span className="font-semibold text-blue-700">
                        {summary.passCount} คน
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>ควรเสริมเพิ่มเติม (ต่ำกว่าร้อยละ 60)</span>
                      <span className="font-semibold text-amber-700">
                        {summary.improveCount} คน
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Formal Teacher Signature Section (Included in Report & A4 Print) */}
            <section className="print-avoid-break bg-white border border-slate-200 rounded-xl p-6 print:rounded-none print:border-0 print:border-t print:border-slate-300 print:px-0 print:pt-4 print:pb-0">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-end print:grid-cols-2 print:gap-6">
                <div className="space-y-3">
                  <div className="text-xs sm:text-sm font-semibold text-slate-800 print:text-xs">
                    ข้อเสนอแนะ / บันทึกเพิ่มเติมของครูผู้สอน
                  </div>
                  <div className="border-b border-dotted border-slate-400 h-6" />
                  <div className="border-b border-dotted border-slate-400 h-6" />
                  <div className="border-b border-dotted border-slate-400 h-6" />
                </div>

                <div className="text-center text-xs sm:text-sm text-slate-800 space-y-2.5 pt-2 print:text-xs">
                  <div>
                    ลงชื่อ ............................................................ ครูผู้สอน
                  </div>
                  <div>
                    ( ............................................................ )
                  </div>
                  <div>
                    ตำแหน่ง ............................................................
                  </div>
                  <div>
                    วันที่ ............ / ............................ / ................
                  </div>
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Individual Student Detail Modal */}
      {selectedStudent && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="student-detail-title"
          className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
          onClick={() => setSelectedStudent(null)}
        >
          <div
            className="w-full max-w-2xl rounded-xl bg-white border border-slate-200 shadow-2xl p-6 text-slate-900 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  รายงานคะแนนรายบุคคล · ตัวชี้วัด ว 2.2 ป.3/3
                </p>
                <h3
                  id="student-detail-title"
                  className="mt-1 font-display text-xl font-bold text-slate-950"
                >
                  {selectedStudent.studentName}
                  {selectedStudent.classCode ? ` (ห้อง ${selectedStudent.classCode})` : ''}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                  เล่นล่าสุด: {formatThaiDateTime(selectedStudent.playedAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedStudent(null)}
                aria-label="ปิดรายละเอียด"
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-xs text-slate-500">คะแนนรวม</div>
                <div className="mt-1 font-mono-tabular text-lg font-bold text-blue-700">
                  {selectedStudent.totalScore.toLocaleString()}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-xs text-slate-500">ถูก / ผิด</div>
                <div className="mt-1 font-mono-tabular text-lg font-bold text-slate-900">
                  {selectedStudent.totalQuestions > 0 &&
                  selectedStudent.totalCorrect !== null &&
                  selectedStudent.totalWrong !== null
                    ? `${selectedStudent.totalCorrect} / ${selectedStudent.totalWrong}`
                    : '-'}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-xs text-slate-500">ร้อยละการตอบถูก</div>
                <div className="mt-1 font-mono-tabular text-lg font-bold text-emerald-700">
                  {selectedStudent.accuracyPercent !== null
                    ? `${selectedStudent.accuracyPercent.toFixed(1)}%`
                    : '-'}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-xs text-slate-500">ดาวที่ได้รับ</div>
                <div className="mt-1 font-mono-tabular text-lg font-bold text-amber-700 inline-flex items-center gap-1">
                  <Star className="w-4 h-4 fill-amber-400 text-amber-500" />
                  {selectedStudent.totalStars}/12
                </div>
              </div>
            </div>

            <div className="mt-5">
              <h4 className="text-sm font-semibold text-slate-900 mb-2.5">
                ผลการประเมินแยกตามด่านภารกิจ
              </h4>
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3">ด่านภารกิจ</th>
                      <th className="py-2.5 px-3 text-right">คะแนน</th>
                      <th className="py-2.5 px-3 text-center">ถูก / ผิด</th>
                      <th className="py-2.5 px-3 text-right">ดาว</th>
                      <th className="py-2.5 px-3 text-right">สถานะ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {MISSION_STAGES.map((st) => {
                      const det = selectedStudent.stageDetails[st.id];
                      return (
                        <tr key={st.id}>
                          <td className="py-2.5 px-3">
                            <div className="font-medium text-slate-900">{st.title}</div>
                            <div className="text-[11px] text-slate-500">{st.scienceConcept}</div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold">
                            {det ? (det.score !== null ? det.score : '-') : 0}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono-tabular">
                            {det && det.total > 0 && det.correct !== null && det.wrong !== null
                              ? `${det.correct} / ${det.wrong}`
                              : '-'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-tabular">
                            {det ? `${det.stars}/3` : '0/3'}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            {det?.passed ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                ผ่านแล้ว
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-slate-400">
                                <XCircle className="w-3.5 h-3.5" />
                                ยังไม่ผ่าน
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="mt-5 p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm space-y-1">
              <div className="font-semibold text-slate-900">
                สรุปผลตามตัวชี้วัด ว 2.2 ป.3/3 (รายบุคคล)
              </div>
              {selectedStudent.accuracyPercent !== null ? (
                <p className="text-slate-700">
                  ผลการประเมิน:{' '}
                  <span
                    className={`font-semibold ${getMasteryLevel(selectedStudent.accuracyPercent).tone}`}
                  >
                    {getMasteryLevel(selectedStudent.accuracyPercent).label}
                  </span>{' '}
                  (ตอบถูก {selectedStudent.totalCorrect} จาก {selectedStudent.totalQuestions} ข้อ ·
                  สำรวจวัตถุ {selectedStudent.discoveredCount}/8 ชิ้น)
                </p>
              ) : (
                <p className="text-slate-700">
                  บันทึกจากข้อมูลการเล่นเดิมในเครื่อง: ผ่านแล้ว {selectedStudent.completedStagesCount}/4 ด่าน · คะแนนรวม{' '}
                  {selectedStudent.totalScore.toLocaleString()} คะแนน · ดาวสะสม {selectedStudent.totalStars}/12 · สำรวจวัตถุ{' '}
                  {selectedStudent.discoveredCount}/8 ชิ้น (ยังไม่มีข้อมูลคะแนนรายข้อจากรอบเดิม)
                </p>
              )}
            </div>

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => exportTeacherRecordsCsv([selectedStudent])}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                ส่งออก CSV คนนี้
              </button>
              <button
                type="button"
                onClick={() => setSelectedStudent(null)}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}

      {/* A4 Print Preview Fallback Sheet (auto-opens if embedded preview iframe restricts window.print()) */}
      {showA4Preview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="a4-preview-title"
          className="no-print fixed inset-0 z-[60] bg-slate-900/80 flex flex-col"
        >
          <div className="bg-slate-950 text-white px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800">
            <div className="min-w-0">
              <h3 id="a4-preview-title" className="text-sm font-semibold">
                ตัวอย่างเอกสารรายงานขนาด A4 แนวตั้ง ({filteredAndSorted.length} รายการ)
              </h3>
              <p className="text-xs text-slate-300">
                หน้าต่างแสดงผลนี้ถูกจำกัดสิทธิ์คำสั่งพิมพ์อัตโนมัติของเบราว์เซอร์ — ท่านสามารถเปิดหน้าพิมพ์ในแท็บใหม่ หรือดาวน์โหลดเอกสาร A4 (.html) เพื่อพิมพ์ได้ทันที
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  try {
                    window.print();
                  } catch {
                    // ignore
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                ลองสั่งพิมพ์อีกครั้ง
              </button>

              {previewBlobUrl && (
                <a
                  href={previewBlobUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  เปิดหน้าพิมพ์ในแท็บใหม่
                </a>
              )}

              <button
                type="button"
                onClick={() =>
                  downloadPrintableA4Html({
                    records: filteredAndSorted,
                    summary,
                    reportGeneratedText,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                ดาวน์โหลดไฟล์พิมพ์ A4 (.html)
              </button>

              <button
                type="button"
                onClick={() => setShowA4Preview(false)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-white text-slate-900 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                ปิดตัวอย่าง
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-auto p-4 sm:p-6 flex justify-center">
            {previewBlobUrl && (
              <iframe
                title="ตัวอย่างเอกสาร A4 สำหรับพิมพ์"
                src={previewBlobUrl}
                className="w-full max-w-[220mm] min-h-[310mm] bg-white rounded-md shadow-2xl border border-slate-300"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
