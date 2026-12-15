import { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  db,
  ensureStudentAnonymousAuth,
  firebaseProjectId,
  firestoreDatabaseId,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {
  ClassroomRoom,
  MissionId,
  StageAttemptDetail,
  StudentPlayRecord,
} from '../types/game';
import { getLocalDateKey } from './gameStorage';

const COLLECTION_SESSIONS = 'student_sessions';
const COLLECTION_CLASSROOMS = 'classrooms';
const COLLECTION_TEACHERS = 'teachers';

const SAFE_ID_REGEX = /^[a-zA-Z0-9_\-:]+$/;
const DATE_KEY_REGEX = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const CLASS_CODE_REGEX = /^[A-Z0-9_-]{3,20}$/;

function clampInt(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.round(val)));
}

export function normalizeClassCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 20);
}

export function isValidClassCodeFormat(raw?: string): boolean {
  if (!raw) return false;
  return CLASS_CODE_REGEX.test(normalizeClassCode(raw));
}

function sanitizeSessionId(rawId: string): string {
  const cleaned = rawId.trim().replace(/[^a-zA-Z0-9_\-:]/g, '-').slice(0, 128);
  return cleaned && SAFE_ID_REGEX.test(cleaned) ? cleaned : `sess-${Date.now()}`;
}

function sanitizeStageDetails(
  details: Partial<Record<MissionId, StageAttemptDetail>>
): Record<string, StageAttemptDetail> {
  const out: Record<string, StageAttemptDetail> = {};
  ([1, 2, 3, 4] as MissionId[]).forEach((sid) => {
    const d = details[sid];
    if (!d || !d.passed) return;
    const total = 3;
    const correct = clampInt(d.correct ?? 1, 0, total);
    const wrong = total - correct;
    const stars = correct >= 3 ? 3 : correct >= 2 ? 2 : 1;
    const score = correct * 100 + stars * 50;
    const completedAt =
      typeof d.completedAt === 'string' && d.completedAt.length >= 10
        ? d.completedAt.slice(0, 40)
        : new Date().toISOString();
    out[String(sid)] = {
      stageId: sid,
      score,
      correct,
      wrong,
      total,
      stars,
      passed: true,
      completedAt,
    };
  });
  return out;
}

function buildValidatedPayload(
  record: StudentPlayRecord,
  ownerUid: string,
  classCode: string
) {
  const studentName =
    (record.studentName || 'นักเรียนไม่ระบุชื่อ').trim().slice(0, 60) ||
    'นักเรียนไม่ระบุชื่อ';
  const playedAt =
    typeof record.playedAt === 'string' && record.playedAt.length >= 10
      ? record.playedAt.slice(0, 40)
      : new Date().toISOString();
  const dateKey = DATE_KEY_REGEX.test(record.dateKey)
    ? record.dateKey
    : getLocalDateKey(new Date(playedAt));

  const stageDetails = sanitizeStageDetails(record.stageDetails ?? {});
  let stageScoreSum = 0;
  let totalStars = 0;
  let totalCorrect = 0;
  let totalWrong = 0;
  let totalQuestions = 0;
  let completedStagesCount = 0;

  for (const key of Object.keys(stageDetails)) {
    const d = stageDetails[key];
    stageScoreSum += d.score ?? 0;
    totalStars += d.stars;
    totalCorrect += d.correct ?? 0;
    totalWrong += d.wrong ?? 0;
    totalQuestions += d.total;
    if (d.passed) completedStagesCount += 1;
  }

  const discoveredCount = clampInt(record.discoveredCount, 0, 8);
  const minAllowedTotal = stageScoreSum + discoveredCount * 50;
  const maxAllowedTotal = Math.min(2400, minAllowedTotal + 200);
  const totalScore = clampInt(record.totalScore, minAllowedTotal, maxAllowedTotal);
  const accuracyPercent =
    totalQuestions > 0
      ? Math.round((totalCorrect / totalQuestions) * 1000) / 10
      : null;

  return {
    ownerUid: ownerUid.slice(0, 128),
    classCode,
    studentName,
    dateKey,
    playedAt,
    totalScore,
    totalStars,
    totalCorrect,
    totalWrong,
    totalQuestions,
    accuracyPercent,
    discoveredCount,
    completedStagesCount,
    isLegacyRecord: false,
    stageDetails,
  };
}

export function formatCloudSyncError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (
    raw.includes('operation-not-allowed') ||
    raw.includes('admin-restricted-operation')
  ) {
    return 'กรุณาให้ครูเปิดใช้งาน Anonymous Sign-In ใน Firebase Console → Authentication → Sign-in method (ฟรีบน Spark Plan) ก่อนส่งคะแนนโดยไม่ใช้อีเมล';
  }
  if (raw.includes('Quota exceeded')) {
    return `ใช้งานเกินโควตาฟรีรายวันของ Firebase Spark Plan (รีเซ็ตอัตโนมัติวันถัดไปโดยไม่เสียค่าใช้จ่าย) — ข้อมูลถูกสำรองไว้ในเครื่องเรียบร้อยแล้ว (${firebaseProjectId}/${firestoreDatabaseId})`;
  }
  if (
    raw.includes('permission-denied') ||
    raw.includes('Missing or insufficient permissions')
  ) {
    return 'สิทธิ์การเข้าถึงถูกจำกัดตาม Security Rules (กรุณาตรวจสอบรหัสห้องเรียน หรือให้ครูตรวจสถานะกฎความปลอดภัยล่าสุด)';
  }
  if (
    raw.includes('popup-closed-by-user') ||
    raw.includes('cancelled-popup-request')
  ) {
    return 'ยกเลิกการเข้าสู่ระบบ Google แล้ว (ข้อมูลยังคงบันทึกในเครื่องตามปกติ)';
  }
  if (raw.includes('popup-blocked')) {
    return 'หน้าต่างเข้าสู่ระบบ Google ถูกเบราว์เซอร์บล็อก กรุณาอนุญาต Pop-up หรือเปิดแอปในแท็บใหม่';
  }
  return 'ไม่สามารถเชื่อมต่อฐานข้อมูลกลางชั่วคราว ระบบได้บันทึกคะแนนสำรองในเครื่องเรียบร้อยแล้ว';
}

export async function verifyClassroomCode(rawCode: string): Promise<{
  valid: boolean;
  code: string;
  title?: string;
  message: string;
}> {
  const code = normalizeClassCode(rawCode);
  if (!isValidClassCodeFormat(code)) {
    return {
      valid: false,
      code,
      message: 'รหัสห้องเรียนต้องเป็นตัวอักษรภาษาอังกฤษพิมพ์ใหญ่หรือตัวเลข 3–20 ตัว (เช่น P3-1)',
    };
  }

  let user: User;
  try {
    user = await ensureStudentAnonymousAuth();
  } catch (err) {
    return {
      valid: false,
      code,
      message: formatCloudSyncError(err),
    };
  }

  if (!user.uid) {
    return {
      valid: false,
      code,
      message: 'ไม่สามารถสร้างรหัสผู้เล่นชั่วคราวได้',
    };
  }

  const path = `${COLLECTION_CLASSROOMS}/${code}`;
  try {
    const snap = await getDoc(doc(db, COLLECTION_CLASSROOMS, code));
    if (!snap.exists()) {
      return {
        valid: false,
        code,
        message: `ไม่พบรหัสห้องเรียน "${code}" กรุณาตรวจสอบกับครูผู้สอน`,
      };
    }
    const data = snap.data();
    if (data.active !== true) {
      return {
        valid: false,
        code,
        message: `ห้องเรียน "${code}" ปิดรับคะแนนชั่วคราวแล้ว`,
      };
    }
    return {
      valid: true,
      code,
      title: typeof data.title === 'string' ? data.title : code,
      message: `เชื่อมต่อห้องเรียน "${typeof data.title === 'string' ? data.title : code}" สำเร็จ`,
    };
  } catch (err) {
    return {
      valid: false,
      code,
      message: formatCloudSyncError(err),
    };
  }
}

export async function listTeacherClassrooms(user: User): Promise<ClassroomRoom[]> {
  const isTeacher = await isAuthorizedTeacherUser(user);
  if (!isTeacher) return [];

  try {
    const snap = await getDocs(
      query(collection(db, COLLECTION_CLASSROOMS), limit(50))
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        code: typeof data.code === 'string' ? data.code : d.id,
        title: typeof data.title === 'string' ? data.title : d.id,
        teacherUid: typeof data.teacherUid === 'string' ? data.teacherUid : '',
        active: Boolean(data.active),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, COLLECTION_CLASSROOMS);
  }
}

export async function saveTeacherClassroom(params: {
  code: string;
  title: string;
  active: boolean;
  user: User;
}): Promise<void> {
  const code = normalizeClassCode(params.code);
  const title = params.title.trim().slice(0, 60);
  if (!isValidClassCodeFormat(code) || !title) {
    throw new Error('กรุณาระบุรหัสห้องเรียน (A-Z, 0-9, -, _ ยาว 3–20 ตัว) และชื่อห้องเรียน');
  }

  const path = `${COLLECTION_CLASSROOMS}/${code}`;
  const docRef = doc(db, COLLECTION_CLASSROOMS, code);
  let snap;
  try {
    snap = await getDoc(docRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  if (!snap.exists()) {
    try {
      await setDoc(docRef, {
        code,
        title,
        teacherUid: params.user.uid,
        active: params.active,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
    return;
  }

  try {
    await updateDoc(docRef, {
      title,
      active: params.active,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function syncStudentSessionToCloud(
  record: StudentPlayRecord,
  user: User
): Promise<{ synced: boolean; reason?: string }> {
  if (!user.uid) {
    return { synced: false, reason: 'ยังไม่มีรหัสผู้เล่น Firebase Auth' };
  }
  if (record.isLegacyRecord) {
    return { synced: false, reason: 'ข้อมูลชุดเก่าจะถูกเก็บรักษาใน LocalStorage ของเครื่อง' };
  }
  const classCode = normalizeClassCode(record.classCode ?? '');
  if (!isValidClassCodeFormat(classCode)) {
    return {
      synced: false,
      reason: 'กรุณากรอกรหัสห้องเรียนจากครูก่อนส่งคะแนนเข้าสู่ฐานข้อมูลกลาง',
    };
  }

  const docId = sanitizeSessionId(record.id);
  const path = `${COLLECTION_SESSIONS}/${docId}`;
  const docRef = doc(db, COLLECTION_SESSIONS, docId);
  const payload = buildValidatedPayload(record, user.uid, classCode);

  let existingSnap;
  try {
    existingSnap = await getDoc(docRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  if (!existingSnap.exists()) {
    try {
      await setDoc(docRef, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { synced: true };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }

  const prev = existingSnap.data();
  // Never overwrite another player's UID record or frozen 4/4 completed record
  if (prev.ownerUid !== user.uid) {
    return { synced: false, reason: 'บันทึกนี้เป็นของผู้ใช้อื่น ไม่สามารถแก้ไขได้' };
  }
  if (typeof prev.completedStagesCount === 'number' && prev.completedStagesCount >= 4) {
    return { synced: true };
  }

  // Keep already-saved stage entries immutable to satisfy stagesNotTampered rule
  const prevStages = (prev.stageDetails ?? {}) as Record<string, StageAttemptDetail>;
  const mergedStages: Record<string, StageAttemptDetail> = {
    ...payload.stageDetails,
    ...prevStages,
  };

  let mergedStageScoreSum = 0;
  let mergedStars = 0;
  let mergedCorrect = 0;
  let mergedWrong = 0;
  let mergedTotal = 0;
  let mergedCompletedCount = 0;

  for (const k of Object.keys(mergedStages)) {
    const d = mergedStages[k];
    if (!d) continue;
    mergedStageScoreSum += d.score ?? 0;
    mergedStars += d.stars;
    mergedCorrect += d.correct ?? 0;
    mergedWrong += d.wrong ?? 0;
    mergedTotal += d.total;
    if (d.passed) mergedCompletedCount += 1;
  }

  const discoveredCount = Math.max(
    typeof prev.discoveredCount === 'number' ? prev.discoveredCount : 0,
    payload.discoveredCount
  );
  const minAllowed = mergedStageScoreSum + discoveredCount * 50;
  const maxAllowed = Math.min(2400, minAllowed + 200);
  const prevScore = typeof prev.totalScore === 'number' ? prev.totalScore : 0;
  const nextTotalScore = clampInt(
    Math.max(prevScore, payload.totalScore),
    minAllowed,
    maxAllowed
  );

  try {
    await updateDoc(docRef, {
      studentName: payload.studentName,
      dateKey: payload.dateKey,
      playedAt: payload.playedAt,
      totalScore: nextTotalScore,
      totalStars: mergedStars,
      totalCorrect: mergedCorrect,
      totalWrong: mergedWrong,
      totalQuestions: mergedTotal,
      accuracyPercent:
        mergedTotal > 0 ? Math.round((mergedCorrect / mergedTotal) * 1000) / 10 : null,
      discoveredCount,
      completedStagesCount: mergedCompletedCount,
      isLegacyRecord: false,
      stageDetails: mergedStages,
      updatedAt: serverTimestamp(),
    });
    return { synced: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

function docDataToStudentRecord(id: string, data: Record<string, unknown>): StudentPlayRecord {
  const rawStages = (data.stageDetails ?? {}) as Record<string, StageAttemptDetail | undefined>;
  const stageDetails: Partial<Record<MissionId, StageAttemptDetail>> = {};
  ([1, 2, 3, 4] as MissionId[]).forEach((sid) => {
    const det = rawStages[String(sid)];
    if (det) {
      stageDetails[sid] = {
        stageId: sid,
        score: typeof det.score === 'number' ? det.score : null,
        correct: typeof det.correct === 'number' ? det.correct : null,
        wrong: typeof det.wrong === 'number' ? det.wrong : null,
        total: typeof det.total === 'number' ? det.total : 0,
        stars: typeof det.stars === 'number' ? det.stars : 0,
        passed: Boolean(det.passed),
        completedAt: typeof det.completedAt === 'string' ? det.completedAt : '',
      };
    }
  });

  return {
    id,
    classCode:
      typeof data.classCode === 'string' && data.classCode.trim()
        ? data.classCode.trim().toUpperCase()
        : undefined,
    studentName:
      typeof data.studentName === 'string' && data.studentName.trim()
        ? data.studentName
        : 'นักเรียนไม่ระบุชื่อ',
    dateKey: typeof data.dateKey === 'string' ? data.dateKey : getLocalDateKey(),
    playedAt:
      typeof data.playedAt === 'string' ? data.playedAt : new Date().toISOString(),
    totalScore: typeof data.totalScore === 'number' ? data.totalScore : 0,
    totalStars: typeof data.totalStars === 'number' ? data.totalStars : 0,
    totalCorrect: typeof data.totalCorrect === 'number' ? data.totalCorrect : null,
    totalWrong: typeof data.totalWrong === 'number' ? data.totalWrong : null,
    totalQuestions: typeof data.totalQuestions === 'number' ? data.totalQuestions : 0,
    accuracyPercent:
      typeof data.accuracyPercent === 'number' ? data.accuracyPercent : null,
    discoveredCount:
      typeof data.discoveredCount === 'number' ? data.discoveredCount : 0,
    completedStagesCount:
      typeof data.completedStagesCount === 'number' ? data.completedStagesCount : 0,
    isLegacyRecord: Boolean(data.isLegacyRecord),
    stageDetails,
  };
}

export interface TeacherProfileStatus {
  exists: boolean;
  hasCreatedAtTimestamp: boolean;
  uid: string;
  email?: string;
  displayName?: string;
}

function isFirestoreTimestamp(val: unknown): boolean {
  if (!val) return false;
  if (val instanceof Timestamp) return true;
  return (
    typeof val === 'object' &&
    typeof (val as { toDate?: unknown }).toDate === 'function' &&
    typeof (val as { seconds?: unknown }).seconds === 'number'
  );
}

export async function getTeacherProfileStatus(user: User): Promise<TeacherProfileStatus> {
  if (!user.uid || user.isAnonymous || !user.emailVerified) {
    return {
      exists: false,
      hasCreatedAtTimestamp: false,
      uid: user.uid || '',
    };
  }

  const path = `${COLLECTION_TEACHERS}/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, COLLECTION_TEACHERS, user.uid));
    if (!snap.exists()) {
      return {
        exists: false,
        hasCreatedAtTimestamp: false,
        uid: user.uid,
        email: user.email ?? undefined,
      };
    }
    const data = snap.data();
    return {
      exists: true,
      hasCreatedAtTimestamp: isFirestoreTimestamp(data.createdAt),
      uid: user.uid,
      email: typeof data.email === 'string' ? data.email : undefined,
      displayName: typeof data.displayName === 'string' ? data.displayName : undefined,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function ensureTeacherProfileDocument(
  user: User,
  defaultDisplayName = 'ครูสุรภี'
): Promise<{
  status: 'already_complete' | 'updated' | 'created';
  profile: TeacherProfileStatus;
}> {
  if (!user.uid || user.isAnonymous || !user.emailVerified || !user.email) {
    throw new Error('กรุณาเข้าสู่ระบบด้วยบัญชี Google ที่ยืนยันอีเมลแล้วก่อนจัดการเอกสารสิทธิ์ครู');
  }

  const cleanEmail = user.email.trim().slice(0, 120);
  const fallbackName = defaultDisplayName.trim().slice(0, 80) || 'ครูสุรภี';
  const path = `${COLLECTION_TEACHERS}/${user.uid}`;
  const docRef = doc(db, COLLECTION_TEACHERS, user.uid);

  let snap;
  try {
    snap = await getDoc(docRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  if (!snap.exists()) {
    try {
      await setDoc(docRef, {
        uid: user.uid,
        email: cleanEmail,
        displayName: fallbackName,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
    const profile = await getTeacherProfileStatus(user);
    return { status: 'created', profile };
  }

  const data = snap.data();
  if (isFirestoreTimestamp(data.createdAt)) {
    return {
      status: 'already_complete',
      profile: {
        exists: true,
        hasCreatedAtTimestamp: true,
        uid: user.uid,
        email: typeof data.email === 'string' ? data.email : cleanEmail,
        displayName: typeof data.displayName === 'string' ? data.displayName : fallbackName,
      },
    };
  }

  const updatePayload: {
    uid?: string;
    email?: string;
    displayName?: string;
    createdAt: ReturnType<typeof serverTimestamp>;
  } = {
    createdAt: serverTimestamp(),
  };
  if (data.uid !== user.uid) {
    updatePayload.uid = user.uid;
  }
  if (typeof data.email !== 'string' || !data.email.trim()) {
    updatePayload.email = cleanEmail;
  }
  if (typeof data.displayName !== 'string' || !data.displayName.trim()) {
    updatePayload.displayName = fallbackName;
  }

  try {
    await updateDoc(docRef, updatePayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  const profile = await getTeacherProfileStatus(user);
  return { status: 'updated', profile };
}

export async function isAuthorizedTeacherUser(user: User): Promise<boolean> {
  if (user.isAnonymous || !user.emailVerified || !user.uid) return false;
  const path = `${COLLECTION_TEACHERS}/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, COLLECTION_TEACHERS, user.uid));
    return snap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function fetchCloudRecords(user: User): Promise<{
  records: StudentPlayRecord[];
  role: 'teacher' | 'student';
}> {
  if (!user.uid) {
    return { records: [], role: 'student' };
  }

  const isTeacher = await isAuthorizedTeacherUser(user);

  try {
    const q = isTeacher
      ? query(
          collection(db, COLLECTION_SESSIONS),
          orderBy('totalScore', 'desc'),
          limit(200)
        )
      : query(
          collection(db, COLLECTION_SESSIONS),
          where('ownerUid', '==', user.uid),
          limit(50)
        );

    const snapshot = await getDocs(q);
    const records = snapshot.docs.map((d) =>
      docDataToStudentRecord(d.id, d.data() as Record<string, unknown>)
    );
    return { records, role: isTeacher ? 'teacher' : 'student' };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, COLLECTION_SESSIONS);
  }
}

export function mergeLocalAndCloudRecords(
  localRecords: StudentPlayRecord[],
  cloudRecords: StudentPlayRecord[]
): StudentPlayRecord[] {
  const byId = new Map<string, StudentPlayRecord>();
  for (const r of localRecords) {
    byId.set(r.id, r);
  }
  for (const c of cloudRecords) {
    const existing = byId.get(c.id);
    if (!existing) {
      byId.set(c.id, c);
    } else {
      byId.set(c.id, c.totalScore >= existing.totalScore ? c : existing);
    }
  }
  return Array.from(byId.values());
}
