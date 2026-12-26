import { User } from 'firebase/auth';
import {
  collection,
  doc,
  DocumentData,
  DocumentSnapshot,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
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

export type SyncDiagnosticCode =
  | 'SYNCED'
  | 'AUTH_MISSING'
  | 'LEGACY_RECORD'
  | 'CLASS_CODE_MISSING'
  | 'GET_PERMISSION_DENIED'
  | 'CREATE_PERMISSION_DENIED'
  | 'UPDATE_PERMISSION_DENIED'
  | 'OWNER_MISMATCH'
  | 'PAYLOAD_VALIDATION_FAILED'
  | 'CLASSROOM_INACTIVE'
  | 'CLASSROOM_MISSING'
  | 'CLASSROOM_CHECK_PERMISSION_DENIED'
  | 'AUTH_UID_CHANGED'
  | 'UNKNOWN_ERROR';

export interface SyncDiagnosticDetails {
  code: SyncDiagnosticCode;
  operation: 'preflight' | 'get' | 'create' | 'update';
  projectId: string;
  firestoreDatabaseId: string;
  classCode?: string;
  authMode?: 'Anonymous' | 'Google';
  classroomExists?: boolean;
  classroomActive?: boolean;
  classroomCheckError?: string;
  payloadValid?: boolean;
  failedChecks?: string[];
  checks?: Record<string, boolean | string | number>;
  serverError?: string;
}

export interface SyncSessionResult {
  synced: boolean;
  reason?: string;
  diagnosticCode: SyncDiagnosticCode;
  diagnostics?: SyncDiagnosticDetails;
}

const inFlightSessionSyncs = new Map<string, Promise<SyncSessionResult>>();
const confirmedCompletedSessions = new Set<string>();

function toValidIsoTimestamp(raw: unknown, fallbackIso: string): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.length >= 10) {
      const parsed = new Date(trimmed);
      if (!Number.isNaN(parsed.getTime())) {
        return trimmed.slice(0, 40);
      }
    }
  }
  return fallbackIso;
}

function sanitizeStageDetails(
  details: Partial<Record<MissionId, StageAttemptDetail>>
): Record<string, StageAttemptDetail> {
  const out: Record<string, StageAttemptDetail> = {};
  const fallbackIso = new Date().toISOString();
  ([1, 2, 3, 4] as MissionId[]).forEach((sid) => {
    const d = details[sid];
    if (!d || !d.passed) return;
    const total = 3;
    const correct = clampInt(d.correct ?? 1, 0, total);
    const wrong = total - correct;
    const stars = correct >= 3 ? 3 : correct >= 2 ? 2 : 1;
    const score = correct * 100 + stars * 50;
    const completedAt = toValidIsoTimestamp(d.completedAt, fallbackIso);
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
  const rawName = typeof record.studentName === 'string' ? record.studentName : '';
  const studentName =
    (rawName || 'นักเรียนไม่ระบุชื่อ').trim().slice(0, 60).trim() ||
    'นักเรียนไม่ระบุชื่อ';
  const fallbackIso = new Date().toISOString();
  const playedAt = toValidIsoTimestamp(record.playedAt, fallbackIso);
  const rawDateKey = typeof record.dateKey === 'string' ? record.dateKey.trim() : '';
  const computedDateKey = getLocalDateKey(new Date(playedAt));
  const dateKey = DATE_KEY_REGEX.test(rawDateKey)
    ? rawDateKey
    : DATE_KEY_REGEX.test(computedDateKey)
      ? computedDateKey
      : getLocalDateKey(new Date());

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

type StudentSessionPayload = ReturnType<typeof buildValidatedPayload>;

const REQUIRED_SESSION_FIELDS = [
  'ownerUid',
  'classCode',
  'studentName',
  'dateKey',
  'playedAt',
  'totalScore',
  'totalStars',
  'totalCorrect',
  'totalWrong',
  'totalQuestions',
  'accuracyPercent',
  'discoveredCount',
  'completedStagesCount',
  'isLegacyRecord',
  'stageDetails',
  'createdAt',
  'updatedAt',
] as const;

function diagnoseCreatePayload(
  docId: string,
  payload: StudentSessionPayload,
  activeUser: User,
  classroomState: { exists: boolean; active: boolean }
): {
  valid: boolean;
  passedChecks: string[];
  failedChecks: string[];
  checkResults: Record<string, 'PASS' | 'FAIL'>;
  checks: Record<string, boolean | string | number>;
} {
  const firestoreRuleSessionFields = [
    'ownerUid',
    'classCode',
    'studentName',
    'dateKey',
    'playedAt',
    'totalScore',
    'totalStars',
    'totalCorrect',
    'totalWrong',
    'totalQuestions',
    'accuracyPercent',
    'discoveredCount',
    'completedStagesCount',
    'isLegacyRecord',
    'stageDetails',
    'createdAt',
    'updatedAt',
  ] as const;

  const expectedStageKeys = ['1', '2', '3', '4'] as const;
  const requiredStageFields = [
    'stageId',
    'score',
    'correct',
    'wrong',
    'total',
    'stars',
    'passed',
    'completedAt',
  ] as const;

  const authMode = activeUser.isAnonymous ? 'anonymous' : 'google';
  const currentAuthUid = auth.currentUser?.uid ?? '';
  const uidMatchesAuth = Boolean(currentAuthUid && currentAuthUid === payload.ownerUid);
  const sessionIdValid =
    typeof docId === 'string' &&
    docId.length >= 1 &&
    docId.length <= 128 &&
    SAFE_ID_REGEX.test(docId);
  const ownerUidValid =
    typeof payload.ownerUid === 'string' &&
    payload.ownerUid.length >= 1 &&
    payload.ownerUid.length <= 128 &&
    SAFE_ID_REGEX.test(payload.ownerUid);
  const classCodeValid =
    typeof payload.classCode === 'string' &&
    payload.classCode.length >= 3 &&
    payload.classCode.length <= 20 &&
    CLASS_CODE_REGEX.test(payload.classCode);
  const studentNameValid =
    typeof payload.studentName === 'string' &&
    payload.studentName.length >= 1 &&
    payload.studentName.length <= 60;
  const dateKeyValid =
    typeof payload.dateKey === 'string' &&
    payload.dateKey.length === 10 &&
    DATE_KEY_REGEX.test(payload.dateKey);
  const playedAtValid =
    typeof payload.playedAt === 'string' &&
    payload.playedAt.length >= 10 &&
    payload.playedAt.length <= 40 &&
    !Number.isNaN(Date.parse(payload.playedAt));
  const discoveredCountValid =
    Number.isInteger(payload.discoveredCount) &&
    payload.discoveredCount >= 0 &&
    payload.discoveredCount <= 8;
  const isLegacyValid =
    typeof payload.isLegacyRecord === 'boolean' && payload.isLegacyRecord === false;

  const required17FieldsMatchRules =
    REQUIRED_SESSION_FIELDS.length === 17 &&
    firestoreRuleSessionFields.length === 17 &&
    firestoreRuleSessionFields.every((f, idx) => REQUIRED_SESSION_FIELDS[idx] === f);

  const payloadKeys = [...Object.keys(payload), 'createdAt', 'updatedAt'];
  const payloadKeySet = new Set(payloadKeys);
  const requiredFieldSet = new Set<string>(REQUIRED_SESSION_FIELDS);
  const all17KeysHasAll = REQUIRED_SESSION_FIELDS.every((k) => payloadKeySet.has(k));
  const all17KeysHasOnly =
    payloadKeys.length === REQUIRED_SESSION_FIELDS.length &&
    payloadKeySet.size === REQUIRED_SESSION_FIELDS.length &&
    payloadKeys.every((k) => requiredFieldSet.has(k));
  const all17KeysExact = required17FieldsMatchRules && all17KeysHasAll && all17KeysHasOnly;

  const stageDetailsIsMap =
    typeof payload.stageDetails === 'object' &&
    payload.stageDetails !== null &&
    !Array.isArray(payload.stageDetails);
  const stageKeys = stageDetailsIsMap ? Object.keys(payload.stageDetails) : [];
  const stageDetailsHasOnly1To4 =
    stageDetailsIsMap &&
    stageKeys.every((k) =>
      expectedStageKeys.includes(k as (typeof expectedStageKeys)[number])
    );
  const stageDetailsAll4Completed =
    stageDetailsIsMap && expectedStageKeys.every((k) => stageKeys.includes(k));
  const stageDetailsNonEmpty = stageDetailsIsMap && stageKeys.length > 0;

  let stageDetailFieldsExact = stageDetailsIsMap && stageDetailsHasOnly1To4;
  let stageCompletedAtValid = stageDetailsIsMap;
  let stageEntriesFormulaValid = stageDetailsIsMap && stageDetailsHasOnly1To4;
  const stageValidMap: Record<'1' | '2' | '3' | '4', boolean> = {
    '1': false,
    '2': false,
    '3': false,
    '4': false,
  };

  let sumScore = 0;
  let sumStars = 0;
  let sumCorrect = 0;
  let sumWrong = 0;
  let sumTotal = 0;
  let sumPassed = 0;

  if (stageDetailsIsMap) {
    for (const k of expectedStageKeys) {
      if (!Object.prototype.hasOwnProperty.call(payload.stageDetails, k)) {
        // Matches firestore.rules: !('k' in m) || isValidStageDetail(m['k'], k)
        stageValidMap[k] = true;
        continue;
      }

      const d = payload.stageDetails[k];
      const isObj = typeof d === 'object' && d !== null && !Array.isArray(d);
      if (!isObj) {
        stageDetailFieldsExact = false;
        stageCompletedAtValid = false;
        stageEntriesFormulaValid = false;
        continue;
      }

      const dRecord = d as unknown as Record<string, unknown>;
      const entryKeys = Object.keys(dRecord);
      const entryKeySet = new Set(entryKeys);
      const hasAll8 = requiredStageFields.every((f) => entryKeySet.has(f));
      const hasOnly8 =
        entryKeys.length === requiredStageFields.length &&
        entryKeys.every((f) =>
          requiredStageFields.includes(f as (typeof requiredStageFields)[number])
        );
      if (!hasAll8 || !hasOnly8) {
        stageDetailFieldsExact = false;
      }

      const stageIdValid = Number.isInteger(d.stageId) && d.stageId === Number(k);
      const totalValid = Number.isInteger(d.total) && d.total === 3;
      const c = d.correct;
      const w = d.wrong;
      const s = d.score;
      const correctValid = typeof c === 'number' && Number.isInteger(c) && c >= 0 && c <= 3;
      const wrongValid = typeof w === 'number' && Number.isInteger(w) && w >= 0 && w <= 3;
      const sumCWValid =
        typeof c === 'number' && typeof w === 'number' && c + w === d.total;
      const expectedStars = typeof c === 'number' ? (c >= 3 ? 3 : c >= 2 ? 2 : 1) : -1;
      const starsValid = Number.isInteger(d.stars) && d.stars === expectedStars;
      const scoreValid =
        typeof c === 'number' &&
        typeof s === 'number' &&
        Number.isInteger(s) &&
        s === c * 100 + d.stars * 50;
      const passedValid = typeof d.passed === 'boolean' && d.passed === true;
      const completedAtFormatValid =
        typeof d.completedAt === 'string' &&
        d.completedAt.length >= 10 &&
        d.completedAt.length <= 40;
      const completedAtRealDateValid =
        completedAtFormatValid && !Number.isNaN(Date.parse(d.completedAt));

      if (!completedAtRealDateValid) {
        stageCompletedAtValid = false;
      }

      const entryFormulaOk =
        stageIdValid &&
        totalValid &&
        correctValid &&
        wrongValid &&
        sumCWValid &&
        starsValid &&
        scoreValid &&
        passedValid;
      if (!entryFormulaOk) {
        stageEntriesFormulaValid = false;
      }

      stageValidMap[k] = hasAll8 && hasOnly8 && entryFormulaOk && completedAtRealDateValid;

      if (typeof s === 'number') sumScore += s;
      if (typeof d.stars === 'number') sumStars += d.stars;
      if (typeof c === 'number') sumCorrect += c;
      if (typeof w === 'number') sumWrong += w;
      if (typeof d.total === 'number') sumTotal += d.total;
      if (d.passed === true) sumPassed += 1;
    }
  }

  const stageDetailsValid =
    stageDetailsIsMap &&
    stageDetailsNonEmpty &&
    stageDetailsHasOnly1To4 &&
    stageDetailFieldsExact &&
    stageEntriesFormulaValid &&
    stageCompletedAtValid;

  const totalStarsValid =
    Number.isInteger(payload.totalStars) && payload.totalStars === sumStars;
  const totalCorrectValid =
    Number.isInteger(payload.totalCorrect) && payload.totalCorrect === sumCorrect;
  const totalWrongValid =
    Number.isInteger(payload.totalWrong) && payload.totalWrong === sumWrong;
  const totalQuestionsValid =
    Number.isInteger(payload.totalQuestions) && payload.totalQuestions === sumTotal;
  const completedStagesCountValid =
    Number.isInteger(payload.completedStagesCount) &&
    payload.completedStagesCount === sumPassed;
  const sumsMatch =
    totalStarsValid &&
    totalCorrectValid &&
    totalWrongValid &&
    totalQuestionsValid &&
    completedStagesCountValid;

  const minScore = sumScore + payload.discoveredCount * 50;
  const totalScoreValid =
    Number.isInteger(payload.totalScore) &&
    payload.totalScore >= minScore &&
    payload.totalScore <= minScore + 200 &&
    payload.totalScore <= 2400;

  const accuracyValid =
    (payload.totalQuestions === 0 && payload.accuracyPercent === null) ||
    (payload.totalQuestions > 0 &&
      typeof payload.accuracyPercent === 'number' &&
      payload.accuracyPercent >= 0 &&
      payload.accuracyPercent <= 100 &&
      Math.abs(
        payload.accuracyPercent - (payload.totalCorrect * 100) / payload.totalQuestions
      ) <= 0.2);

  const orderedChecks: Array<[string, boolean]> = [
    ['ownerUid==auth.currentUser.uid', uidMatchesAuth],
    ['isValidId(sessionId)', sessionIdValid],
    ['isValidId(ownerUid)', ownerUidValid],
    ['isValidClassCode', classCodeValid],
    ['classroomExists', classroomState.exists],
    ['classroomActive', classroomState.active],
    ['REQUIRED_SESSION_FIELDS==17RuleFields', required17FieldsMatchRules],
    ['hasAll17SessionFields', all17KeysHasAll],
    ['hasOnly17SessionFields', all17KeysHasOnly],
    ['studentName(1..60)', studentNameValid],
    ['dateKey(YYYY-MM-DD)', dateKeyValid],
    ['playedAt(validDate 10..40)', playedAtValid],
    ['discoveredCount(0..8)', discoveredCountValid],
    ['isLegacyRecord==false', isLegacyValid],
    ['stageDetailsNonEmpty', stageDetailsNonEmpty],
    ['stageDetailsHasOnly1To4', stageDetailsHasOnly1To4],
    ['stageDetailFieldsExact(8Keys)', stageDetailFieldsExact],
    ['stageEntriesFormulaValid', stageEntriesFormulaValid],
    ['stageCompletedAtValidDate', stageCompletedAtValid],
    ['stage1Valid', stageValidMap['1']],
    ['stage2Valid', stageValidMap['2']],
    ['stage3Valid', stageValidMap['3']],
    ['stage4Valid', stageValidMap['4']],
    ['totalStars==sumStageStars', totalStarsValid],
    ['totalCorrect==sumStageCorrect', totalCorrectValid],
    ['totalWrong==sumStageWrong', totalWrongValid],
    ['totalQuestions==sumStageTotal', totalQuestionsValid],
    ['completedStagesCount==sumStagePassed', completedStagesCountValid],
    ['totalScoreRange(<=2400)', totalScoreValid],
    ['isValidAccuracy', accuracyValid],
  ];

  const passedChecks: string[] = [];
  const failedChecks: string[] = [];
  const checkResults: Record<string, 'PASS' | 'FAIL'> = {};

  for (const [label, ok] of orderedChecks) {
    checkResults[label] = ok ? 'PASS' : 'FAIL';
    if (ok) {
      passedChecks.push(label);
    } else {
      failedChecks.push(label);
    }
  }

  return {
    valid: failedChecks.length === 0,
    passedChecks,
    failedChecks,
    checkResults,
    checks: {
      authMode,
      emailVerified: Boolean(activeUser.emailVerified),
      uidMatchesAuth,
      sessionIdValid,
      ownerUidValid,
      classCodeValid,
      classroomExists: classroomState.exists,
      classroomActive: classroomState.active,
      required17FieldsMatchRules,
      all17KeysHasAll,
      all17KeysHasOnly,
      all17KeysExact,
      studentNameValid,
      dateKeyValid,
      playedAtValid,
      discoveredCountValid,
      isLegacyValid,
      stageDetailsHasOnly1To4,
      stageDetailsAll4Completed,
      stageDetailsNonEmpty,
      stageDetailFieldsExact,
      stageEntriesFormulaValid,
      stageCompletedAtValid,
      stageDetailsValid,
      stage1Valid: stageValidMap['1'],
      stage2Valid: stageValidMap['2'],
      stage3Valid: stageValidMap['3'],
      stage4Valid: stageValidMap['4'],
      totalStarsValid,
      totalCorrectValid,
      totalWrongValid,
      totalQuestionsValid,
      completedStagesCountValid,
      sumsMatch,
      totalScoreValid,
      accuracyValid,
      stageCount: stageKeys.length,
    },
  };
}

function isPermissionDeniedError(err: unknown): boolean {
  if (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 'permission-denied'
  ) {
    return true;
  }
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes('permission-denied') ||
    raw.includes('Missing or insufficient permissions')
  );
}

export function formatCloudSyncError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  for (const tag of ['DIAG_GET', 'DIAG_CREATE', 'DIAG_UPDATE'] as const) {
    const marker = `[${tag}:`;
    if (raw.includes(marker)) {
      const match = raw.match(new RegExp(`\\[${tag}:([^\\]]+)\\]`));
      if (match?.[1]) {
        return match[1];
      }
    }
  }

  let parsedError = raw;
  let parsedOp = '';
  let parsedPath = '';
  if (raw.trim().startsWith('{')) {
    try {
      const info = JSON.parse(raw) as {
        error?: unknown;
        operationType?: unknown;
        path?: unknown;
      };
      if (typeof info.error === 'string' && info.error) parsedError = info.error;
      if (typeof info.operationType === 'string') parsedOp = info.operationType;
      if (typeof info.path === 'string') parsedPath = info.path;
    } catch {
      // Keep raw message
    }
  }

  if (
    parsedError.includes('operation-not-allowed') ||
    parsedError.includes('admin-restricted-operation')
  ) {
    return 'กรุณาให้ครูเปิดใช้งาน Anonymous Sign-In ใน Firebase Console → Authentication → Sign-in method (ฟรีบน Spark Plan) ก่อนส่งคะแนนโดยไม่ใช้อีเมล';
  }
  if (parsedError.includes('Quota exceeded')) {
    return `ใช้งานเกินโควตาฟรีรายวันของ Firebase Spark Plan (รีเซ็ตอัตโนมัติวันถัดไปโดยไม่เสียค่าใช้จ่าย) — ข้อมูลถูกสำรองไว้ในเครื่องเรียบร้อยแล้ว (${firebaseProjectId}/${firestoreDatabaseId})`;
  }
  if (
    parsedError.includes('permission-denied') ||
    parsedError.includes('Missing or insufficient permissions')
  ) {
    const opSuffix = parsedOp ? ` [${parsedOp}${parsedPath ? ` ${parsedPath}` : ''}]` : '';
    return `สิทธิ์การเข้าถึงถูกจำกัดตาม Security Rules${opSuffix} (${firebaseProjectId}/${firestoreDatabaseId}) กรุณาตรวจสอบรหัสห้องเรียน หรือให้ครูตรวจสถานะ Published Rules`;
  }
  if (
    parsedError.includes('unauthenticated') ||
    parsedError.includes('app-check') ||
    parsedError.includes('AppCheck')
  ) {
    return `การยืนยันตัวตนหรือ App Check ไม่ผ่าน (${parsedError.slice(0, 120)}) — กรุณาตรวจสอบ Firebase Auth / App Check บน ${firebaseProjectId}`;
  }
  if (
    parsedError.includes('popup-closed-by-user') ||
    parsedError.includes('cancelled-popup-request')
  ) {
    return 'ยกเลิกการเข้าสู่ระบบ Google แล้ว (ข้อมูลยังคงบันทึกในเครื่องตามปกติ)';
  }
  if (parsedError.includes('popup-blocked')) {
    return 'หน้าต่างเข้าสู่ระบบ Google ถูกเบราว์เซอร์บล็อก กรุณาอนุญาต Pop-up หรือเปิดแอปในแท็บใหม่';
  }
  const detailHint = parsedError && parsedError !== raw ? parsedError : raw;
  const shortDetail = detailHint ? ` (${detailHint.slice(0, 100)})` : '';
  return `ไม่สามารถเชื่อมต่อฐานข้อมูลกลางชั่วคราว${shortDetail} ระบบได้บันทึกคะแนนสำรองในเครื่องเรียบร้อยแล้ว`;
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
  await auth.authStateReady();
  const activeUser = auth.currentUser ?? user;
  const isTeacher = await isAuthorizedTeacherUser(activeUser);
  if (!isTeacher) return [];

  try {
    const snap = await getDocs(
      query(
        collection(db, COLLECTION_CLASSROOMS),
        where('teacherUid', '==', activeUser.uid),
        limit(50)
      )
    );
    return snap.docs.map((d) => {
      const data = d.data();
      // Always use the Firestore document ID (d.id) because Security Rules look up /classrooms/{classCode} by ID
      const docCode = normalizeClassCode(d.id);
      return {
        code: isValidClassCodeFormat(docCode) ? docCode : d.id,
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

interface ClassroomPreflightState {
  exists: boolean;
  active: boolean;
  checkPermissionDenied: boolean;
  checkError?: string;
}

async function inspectClassroomState(classCode: string): Promise<ClassroomPreflightState> {
  try {
    const roomSnap = await getDoc(doc(db, COLLECTION_CLASSROOMS, classCode));
    if (!roomSnap.exists()) {
      return {
        exists: false,
        active: false,
        checkPermissionDenied: false,
      };
    }
    return {
      exists: true,
      active: roomSnap.data().active === true,
      checkPermissionDenied: false,
    };
  } catch (err) {
    const reasonErr = err instanceof Error ? err.message : String(err);
    return {
      exists: false,
      active: false,
      checkPermissionDenied: isPermissionDeniedError(err),
      checkError: reasonErr,
    };
  }
}

function diagnoseUpdatePayload(params: {
  docId: string;
  prev: DocumentData;
  nextPayload: StudentSessionPayload;
  prevStages: Record<string, StageAttemptDetail>;
  mergedStages: Record<string, StageAttemptDetail>;
  nextTotalScore: number;
  mergedCompletedCount: number;
  activeUser: User;
  classroomState: ClassroomPreflightState;
}) {
  const {
    docId,
    prev,
    nextPayload,
    prevStages,
    mergedStages,
    nextTotalScore,
    mergedCompletedCount,
    activeUser,
    classroomState,
  } = params;

  const baseDiag = diagnoseCreatePayload(docId, nextPayload, activeUser, {
    exists: classroomState.exists,
    active: classroomState.active,
  });

  const ownerMatches = prev.ownerUid === activeUser.uid;
  const prevCompletedBelow4 =
    typeof prev.completedStagesCount === 'number' && prev.completedStagesCount < 4;
  const existingClassCodeValid =
    typeof prev.classCode === 'string' && prev.classCode === nextPayload.classCode;
  const prevScore = typeof prev.totalScore === 'number' ? prev.totalScore : 0;
  const prevCompleted =
    typeof prev.completedStagesCount === 'number' ? prev.completedStagesCount : 0;
  const totalScoreMonotonic = nextTotalScore >= prevScore;
  const completedStagesMonotonic = mergedCompletedCount >= prevCompleted;

  let stagesNotTampered = true;
  for (const sid of ['1', '2', '3', '4'] as const) {
    const oldEntry = prevStages[sid];
    if (!oldEntry) continue;
    const newEntry = mergedStages[sid];
    if (
      !newEntry ||
      newEntry.stageId !== oldEntry.stageId ||
      newEntry.score !== oldEntry.score ||
      newEntry.correct !== oldEntry.correct ||
      newEntry.wrong !== oldEntry.wrong ||
      newEntry.total !== oldEntry.total ||
      newEntry.stars !== oldEntry.stars ||
      newEntry.passed !== oldEntry.passed ||
      newEntry.completedAt !== oldEntry.completedAt
    ) {
      stagesNotTampered = false;
      break;
    }
  }

  const extraChecks: Array<[string, boolean]> = [
    ['existing.ownerUid==auth.uid', ownerMatches],
    ['existing.completedStagesCount<4', prevCompletedBelow4],
    ['incoming.classCode==existing.classCode', existingClassCodeValid],
    ['totalScore>=existing.totalScore', totalScoreMonotonic],
    ['completedStagesCount>=existing.completedStagesCount', completedStagesMonotonic],
    ['stagesNotTampered', stagesNotTampered],
  ];

  const failedChecks = [...baseDiag.failedChecks];
  const passedChecks = [...baseDiag.passedChecks];
  const checkResults = { ...baseDiag.checkResults };
  for (const [label, ok] of extraChecks) {
    checkResults[label] = ok ? 'PASS' : 'FAIL';
    if (ok) {
      passedChecks.push(label);
    } else {
      failedChecks.push(label);
    }
  }

  return {
    valid: failedChecks.length === 0,
    passedChecks,
    failedChecks,
    checkResults,
    checks: {
      ...baseDiag.checks,
      ownerMatches,
      prevCompletedBelow4,
      existingClassCodeValid,
      totalScoreMonotonic,
      completedStagesMonotonic,
      stagesNotTampered,
    },
  };
}

export async function syncStudentSessionToCloud(
  record: StudentPlayRecord,
  user: User
): Promise<SyncSessionResult> {
  await auth.authStateReady();
  const activeUser = auth.currentUser ?? user;
  if (!activeUser?.uid) {
    return {
      synced: false,
      diagnosticCode: 'AUTH_MISSING',
      reason: 'ยังไม่มีรหัสผู้เล่น Firebase Auth (isSignedIn = false)',
    };
  }
  if (record.isLegacyRecord) {
    return {
      synced: false,
      diagnosticCode: 'LEGACY_RECORD',
      reason: 'ข้อมูลชุดเก่าจะถูกเก็บรักษาใน LocalStorage ของเครื่อง',
    };
  }
  const classCode = normalizeClassCode(record.classCode ?? '');
  if (!isValidClassCodeFormat(classCode)) {
    return {
      synced: false,
      diagnosticCode: 'CLASS_CODE_MISSING',
      reason: 'กรุณากรอกรหัสห้องเรียนจากครูก่อนส่งคะแนนเข้าสู่ฐานข้อมูลกลาง',
    };
  }

  const docId = sanitizeSessionId(record.id);
  const confirmedKey = `${activeUser.uid}:${docId}`;
  if (record.completedStagesCount >= 4 && confirmedCompletedSessions.has(confirmedKey)) {
    return { synced: true, diagnosticCode: 'SYNCED' };
  }

  const previousSync = inFlightSessionSyncs.get(docId);

  const runSync = async (): Promise<SyncSessionResult> => {
    await auth.authStateReady();
    const currentUser = auth.currentUser ?? activeUser;
    if (!currentUser?.uid) {
      return {
        synced: false,
        diagnosticCode: 'AUTH_MISSING',
        reason: 'สถานะการเข้าสู่ระบบหลุดก่อนส่งข้อมูล (isSignedIn = false)',
      };
    }

    const currentConfirmedKey = `${currentUser.uid}:${docId}`;
    if (record.completedStagesCount >= 4 && confirmedCompletedSessions.has(currentConfirmedKey)) {
      return { synced: true, diagnosticCode: 'SYNCED' };
    }

    try {
      await currentUser.getIdToken();
    } catch (tokenErr) {
      console.warn('Firebase Auth getIdToken warning before sync:', tokenErr);
    }

    const authModeLabel: 'Anonymous' | 'Google' = currentUser.isAnonymous ? 'Anonymous' : 'Google';
    const path = `${COLLECTION_SESSIONS}/${docId}`;
    const docRef = doc(db, COLLECTION_SESSIONS, docId);
    const payload = buildValidatedPayload(record, currentUser.uid, classCode);

    // Step 1: Verify existence & ownership via getDoc.
    // NEVER infer "!exists()" or proceed to setDoc if getDoc fails with permission-denied.
    let existingSnap: DocumentSnapshot<DocumentData>;
    try {
      existingSnap = await getDoc(docRef);
    } catch (err) {
      const rawErr = err instanceof Error ? err.message : String(err);
      if (isPermissionDeniedError(err)) {
        const classroomState = await inspectClassroomState(classCode);
        const diag = diagnoseCreatePayload(docId, payload, currentUser, {
          exists: classroomState.exists,
          active: classroomState.active,
        });
        const diagnostics: SyncDiagnosticDetails = {
          code: 'GET_PERMISSION_DENIED',
          operation: 'get',
          projectId: firebaseProjectId,
          firestoreDatabaseId,
          classCode,
          authMode: authModeLabel,
          classroomExists: classroomState.exists,
          classroomActive: classroomState.active,
          classroomCheckError: classroomState.checkError,
          payloadValid: diag.valid,
          failedChecks: diag.failedChecks,
          checks: diag.checks,
          serverError: rawErr,
        };
        console.error('Firestore Session Get Rejected (GET_PERMISSION_DENIED):', diagnostics);

        const classroomSummary = classroomState.checkError
          ? `ตรวจห้อง=${classCode} ไม่สำเร็จ (${classroomState.checkError.slice(0, 60)})`
          : !classroomState.exists
            ? `ไม่พบห้อง=${classCode}`
            : classroomState.active
              ? `ห้อง=${classCode} (active=true)`
              : `ห้อง=${classCode} (active=false)`;

        return {
          synced: false,
          diagnosticCode: 'GET_PERMISSION_DENIED',
          diagnostics,
          reason: `สิทธิ์อ่านเอกสารถูกปฏิเสธในขั้นตอน getDoc (GET permission-denied) จึงไม่สามารถยืนยันได้ว่าเอกสารไม่มีอยู่จริง และระงับการเรียก setDoc เพื่อป้องกันการทับหรือซ้ำซ้อนข้อมูล · Auth=${authModeLabel} · ${classroomSummary} · Payload=${diag.valid ? 'PASS' : `FAIL(${diag.failedChecks.join(',')})`} (สาเหตุที่เป็นไปได้: sessionId นี้ถูกสร้างไว้ด้วย UID อื่นแล้ว หรือ Published Rules / App Check บน ${firebaseProjectId}/${firestoreDatabaseId} ปฏิเสธการอ่าน)`,
        };
      }
      handleFirestoreError(err, OperationType.GET, path);
    }

    // Step 2: Verified non-existent document -> validate classroom & payload -> create via setDoc.
    if (!existingSnap.exists()) {
      const classroomState = await inspectClassroomState(classCode);
      if (classroomState.checkError) {
        const diagnostics: SyncDiagnosticDetails = {
          code: 'CLASSROOM_CHECK_PERMISSION_DENIED',
          operation: 'preflight',
          projectId: firebaseProjectId,
          firestoreDatabaseId,
          classCode,
          authMode: authModeLabel,
          classroomExists: false,
          classroomActive: false,
          classroomCheckError: classroomState.checkError,
          serverError: classroomState.checkError,
        };
        console.warn(
          'Firestore Pre-flight Classroom Check Failed (CLASSROOM_CHECK_PERMISSION_DENIED):',
          diagnostics
        );
        return {
          synced: false,
          diagnosticCode: 'CLASSROOM_CHECK_PERMISSION_DENIED',
          diagnostics,
          reason: `ไม่สามารถตรวจสิทธิ์ห้องเรียน "${classCode}" (${firebaseProjectId}/${firestoreDatabaseId}) ก่อนสร้างบันทึกได้ (ไม่ผ่าน isActiveClassroom: ${classroomState.checkError.slice(0, 80)})`,
        };
      }

      if (!classroomState.exists) {
        const diagnostics: SyncDiagnosticDetails = {
          code: 'CLASSROOM_MISSING',
          operation: 'preflight',
          projectId: firebaseProjectId,
          firestoreDatabaseId,
          classCode,
          authMode: authModeLabel,
          classroomExists: false,
          classroomActive: false,
        };
        console.warn('Firestore Classroom Missing (CLASSROOM_MISSING):', diagnostics);
        return {
          synced: false,
          diagnosticCode: 'CLASSROOM_MISSING',
          diagnostics,
          reason: `ไม่พบเอกสาร classrooms/${classCode} ใน ${firebaseProjectId}/${firestoreDatabaseId} (ไม่ผ่าน isActiveClassroom)`,
        };
      }

      if (!classroomState.active) {
        const diagnostics: SyncDiagnosticDetails = {
          code: 'CLASSROOM_INACTIVE',
          operation: 'preflight',
          projectId: firebaseProjectId,
          firestoreDatabaseId,
          classCode,
          authMode: authModeLabel,
          classroomExists: true,
          classroomActive: false,
        };
        console.warn('Firestore Classroom Inactive (CLASSROOM_INACTIVE):', diagnostics);
        return {
          synced: false,
          diagnosticCode: 'CLASSROOM_INACTIVE',
          diagnostics,
          reason: `ห้องเรียน ${classCode} ปิดรับคะแนนชั่วคราว (active !== true ไม่ผ่าน isActiveClassroom)`,
        };
      }

      const diag = diagnoseCreatePayload(docId, payload, currentUser, {
        exists: true,
        active: true,
      });
      if (!diag.valid) {
        const diagnostics: SyncDiagnosticDetails = {
          code: 'PAYLOAD_VALIDATION_FAILED',
          operation: 'create',
          projectId: firebaseProjectId,
          firestoreDatabaseId,
          classCode,
          authMode: authModeLabel,
          classroomExists: true,
          classroomActive: true,
          payloadValid: false,
          failedChecks: diag.failedChecks,
          checks: diag.checks,
        };
        console.warn('Firestore Create Pre-flight Payload Failed (PAYLOAD_VALIDATION_FAILED):', diagnostics);
        return {
          synced: false,
          diagnosticCode: 'PAYLOAD_VALIDATION_FAILED',
          diagnostics,
          reason: `ข้อมูลไม่ผ่านเงื่อนไข Rules ก่อนสร้างบันทึก (${diag.failedChecks.join(', ')})`,
        };
      }

      const latestUser = auth.currentUser;
      if (!latestUser?.uid || latestUser.uid !== payload.ownerUid) {
        const diagnostics: SyncDiagnosticDetails = {
          code: 'AUTH_UID_CHANGED',
          operation: 'create',
          projectId: firebaseProjectId,
          firestoreDatabaseId,
          classCode,
          authMode: authModeLabel,
        };
        return {
          synced: false,
          diagnosticCode: 'AUTH_UID_CHANGED',
          diagnostics,
          reason: 'รหัสผู้เล่น Firebase Auth เปลี่ยนแปลงระหว่างกำลังส่งข้อมูล กรุณาลองซิงก์อีกครั้ง',
        };
      }

      try {
        await setDoc(docRef, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (payload.completedStagesCount >= 4) {
          confirmedCompletedSessions.add(currentConfirmedKey);
        }
        return { synced: true, diagnosticCode: 'SYNCED' };
      } catch (err) {
        const rawErr = err instanceof Error ? err.message : String(err);
        if (isPermissionDeniedError(err)) {
          const diagnostics: SyncDiagnosticDetails = {
            code: 'CREATE_PERMISSION_DENIED',
            operation: 'create',
            projectId: firebaseProjectId,
            firestoreDatabaseId,
            classCode,
            authMode: authModeLabel,
            classroomExists: true,
            classroomActive: true,
            payloadValid: diag.valid,
            failedChecks: diag.failedChecks,
            checks: diag.checks,
            serverError: rawErr,
          };
          console.error('Firestore Session Create Rejected (CREATE_PERMISSION_DENIED):', diagnostics);
          return {
            synced: false,
            diagnosticCode: 'CREATE_PERMISSION_DENIED',
            diagnostics,
            reason: `สร้างบันทึกไม่สำเร็จ (CREATE permission-denied) · getDoc ยืนยันว่ายังไม่มีเอกสารเดิม · Auth=${authModeLabel} · ห้อง=${classCode} (active=true) · ตรวจเงื่อนไข 17 ฟิลด์และ serverTimestamp ฝั่งแอปผ่านครบแล้ว → กรุณาตรวจสอบ Published Rules หรือ App Check บน ${firebaseProjectId}/${firestoreDatabaseId}`,
          };
        }
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    }

    // Step 3: Verified existing document -> enforce ownership & monotonicity before updateDoc.
    const prev = existingSnap.data();
    if (prev.ownerUid !== currentUser.uid) {
      const diagnostics: SyncDiagnosticDetails = {
        code: 'OWNER_MISMATCH',
        operation: 'update',
        projectId: firebaseProjectId,
        firestoreDatabaseId,
        classCode: typeof prev.classCode === 'string' ? prev.classCode : classCode,
        authMode: authModeLabel,
      };
      console.warn('Firestore Session Owner Mismatch (OWNER_MISMATCH):', diagnostics);
      return {
        synced: false,
        diagnosticCode: 'OWNER_MISMATCH',
        diagnostics,
        reason: 'เอกสารเดิมในฐานข้อมูลกลางเป็นของ UID อื่น (OWNER_MISMATCH) — ระบบไม่เขียนทับเอกสารเดิมและไม่สร้างคะแนนซ้ำ',
      };
    }

    if (typeof prev.completedStagesCount === 'number' && prev.completedStagesCount >= 4) {
      confirmedCompletedSessions.add(currentConfirmedKey);
      return { synced: true, diagnosticCode: 'SYNCED' };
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
    const mergedAccuracy =
      mergedTotal > 0 ? Math.round((mergedCorrect / mergedTotal) * 1000) / 10 : null;

    const existingClassCode =
      typeof prev.classCode === 'string' && prev.classCode.trim()
        ? normalizeClassCode(prev.classCode)
        : classCode;

    const classroomState = await inspectClassroomState(existingClassCode);
    if (classroomState.checkError) {
      const diagnostics: SyncDiagnosticDetails = {
        code: 'CLASSROOM_CHECK_PERMISSION_DENIED',
        operation: 'update',
        projectId: firebaseProjectId,
        firestoreDatabaseId,
        classCode: existingClassCode,
        authMode: authModeLabel,
        classroomExists: false,
        classroomActive: false,
        classroomCheckError: classroomState.checkError,
        serverError: classroomState.checkError,
      };
      console.warn(
        'Firestore Update Classroom Check Failed (CLASSROOM_CHECK_PERMISSION_DENIED):',
        diagnostics
      );
      return {
        synced: false,
        diagnosticCode: 'CLASSROOM_CHECK_PERMISSION_DENIED',
        diagnostics,
        reason: `ไม่สามารถตรวจสิทธิ์ห้องเรียน "${existingClassCode}" ก่อนอัปเดตคะแนนได้ (ไม่ผ่าน isActiveClassroom: ${classroomState.checkError.slice(0, 80)})`,
      };
    }

    if (!classroomState.exists) {
      const diagnostics: SyncDiagnosticDetails = {
        code: 'CLASSROOM_MISSING',
        operation: 'update',
        projectId: firebaseProjectId,
        firestoreDatabaseId,
        classCode: existingClassCode,
        authMode: authModeLabel,
        classroomExists: false,
        classroomActive: false,
      };
      console.warn('Firestore Update Classroom Missing (CLASSROOM_MISSING):', diagnostics);
      return {
        synced: false,
        diagnosticCode: 'CLASSROOM_MISSING',
        diagnostics,
        reason: `ไม่พบเอกสาร classrooms/${existingClassCode} จึงไม่สามารถอัปเดตคะแนนได้ (ไม่ผ่าน isActiveClassroom)`,
      };
    }

    if (!classroomState.active) {
      const diagnostics: SyncDiagnosticDetails = {
        code: 'CLASSROOM_INACTIVE',
        operation: 'update',
        projectId: firebaseProjectId,
        firestoreDatabaseId,
        classCode: existingClassCode,
        authMode: authModeLabel,
        classroomExists: true,
        classroomActive: false,
      };
      console.warn('Firestore Update Classroom Inactive (CLASSROOM_INACTIVE):', diagnostics);
      return {
        synced: false,
        diagnosticCode: 'CLASSROOM_INACTIVE',
        diagnostics,
        reason: `ห้องเรียน ${existingClassCode} ปิดรับคะแนนชั่วคราว (active !== true ไม่ผ่าน isActiveClassroom)`,
      };
    }

    const mergedPayloadForRuleCheck: StudentSessionPayload = {
      ownerUid: typeof prev.ownerUid === 'string' ? prev.ownerUid : currentUser.uid,
      classCode: existingClassCode,
      studentName: payload.studentName,
      dateKey: payload.dateKey,
      playedAt: payload.playedAt,
      totalScore: nextTotalScore,
      totalStars: mergedStars,
      totalCorrect: mergedCorrect,
      totalWrong: mergedWrong,
      totalQuestions: mergedTotal,
      accuracyPercent: mergedAccuracy,
      discoveredCount,
      completedStagesCount: mergedCompletedCount,
      isLegacyRecord: false,
      stageDetails: mergedStages,
    };

    const updateDiag = diagnoseUpdatePayload({
      docId,
      prev,
      nextPayload: mergedPayloadForRuleCheck,
      prevStages,
      mergedStages,
      nextTotalScore,
      mergedCompletedCount,
      activeUser: currentUser,
      classroomState,
    });
    if (!updateDiag.valid) {
      const diagnostics: SyncDiagnosticDetails = {
        code: 'PAYLOAD_VALIDATION_FAILED',
        operation: 'update',
        projectId: firebaseProjectId,
        firestoreDatabaseId,
        classCode: existingClassCode,
        authMode: authModeLabel,
        classroomExists: true,
        classroomActive: true,
        payloadValid: false,
        failedChecks: updateDiag.failedChecks,
        checks: updateDiag.checks,
      };
      console.warn('Firestore Update Pre-flight Payload Failed (PAYLOAD_VALIDATION_FAILED):', diagnostics);
      return {
        synced: false,
        diagnosticCode: 'PAYLOAD_VALIDATION_FAILED',
        diagnostics,
        reason: `ข้อมูลไม่ผ่านเงื่อนไข Rules ก่อนอัปเดตบันทึก (${updateDiag.failedChecks.join(', ')})`,
      };
    }

    const latestUserForUpdate = auth.currentUser;
    if (!latestUserForUpdate?.uid || latestUserForUpdate.uid !== currentUser.uid) {
      const diagnostics: SyncDiagnosticDetails = {
        code: 'AUTH_UID_CHANGED',
        operation: 'update',
        projectId: firebaseProjectId,
        firestoreDatabaseId,
        classCode: existingClassCode,
        authMode: authModeLabel,
      };
      return {
        synced: false,
        diagnosticCode: 'AUTH_UID_CHANGED',
        diagnostics,
        reason: 'รหัสผู้เล่น Firebase Auth เปลี่ยนแปลงระหว่างอัปเดตข้อมูล กรุณาลองซิงก์อีกครั้ง',
      };
    }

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
        accuracyPercent: mergedAccuracy,
        discoveredCount,
        completedStagesCount: mergedCompletedCount,
        isLegacyRecord: false,
        stageDetails: mergedStages,
        updatedAt: serverTimestamp(),
      });
      if (mergedCompletedCount >= 4) {
        confirmedCompletedSessions.add(currentConfirmedKey);
      }
      return { synced: true, diagnosticCode: 'SYNCED' };
    } catch (err) {
      const rawErr = err instanceof Error ? err.message : String(err);
      if (isPermissionDeniedError(err)) {
        const diagnostics: SyncDiagnosticDetails = {
          code: 'UPDATE_PERMISSION_DENIED',
          operation: 'update',
          projectId: firebaseProjectId,
          firestoreDatabaseId,
          classCode: existingClassCode,
          authMode: authModeLabel,
          classroomExists: true,
          classroomActive: true,
          payloadValid: updateDiag.valid,
          failedChecks: updateDiag.failedChecks,
          checks: updateDiag.checks,
          serverError: rawErr,
        };
        console.error('Firestore Session Update Rejected (UPDATE_PERMISSION_DENIED):', diagnostics);
        return {
          synced: false,
          diagnosticCode: 'UPDATE_PERMISSION_DENIED',
          diagnostics,
          reason: `อัปเดตบันทึกไม่สำเร็จ (UPDATE permission-denied) · Auth=${authModeLabel} · ห้อง=${existingClassCode} (active=true) · ตรวจเงื่อนไข update ฝั่งแอปผ่านครบแล้ว → กรุณาตรวจสอบ Published Rules หรือ App Check บน ${firebaseProjectId}/${firestoreDatabaseId}`,
        };
      }
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const chained = (previousSync ? previousSync.catch(() => undefined) : Promise.resolve()).then(
    runSync
  );
  inFlightSessionSyncs.set(docId, chained);
  try {
    return await chained;
  } finally {
    if (inFlightSessionSyncs.get(docId) === chained) {
      inFlightSessionSyncs.delete(docId);
    }
  }
}

export async function syncAllLocalRecordsToCloud(
  records: StudentPlayRecord[],
  user: User,
  fallbackClassCode?: string
): Promise<{
  syncedCount: number;
  failedCount: number;
  lastSyncedClassCode?: string;
  lastErrorReason?: string;
  lastDiagnosticCode?: SyncDiagnosticCode;
  diagnosticCounts?: Partial<Record<SyncDiagnosticCode, number>>;
}> {
  const normalizedFallback =
    fallbackClassCode && isValidClassCodeFormat(fallbackClassCode)
      ? normalizeClassCode(fallbackClassCode)
      : '';

  let syncedCount = 0;
  let failedCount = 0;
  let lastSyncedClassCode: string | undefined;
  let lastErrorReason: string | undefined;
  let lastDiagnosticCode: SyncDiagnosticCode | undefined;
  const diagnosticCounts: Partial<Record<SyncDiagnosticCode, number>> = {};

  for (const rec of records) {
    if (rec.isLegacyRecord) continue;
    const hasPassedStage =
      rec.completedStagesCount > 0 ||
      ([1, 2, 3, 4] as MissionId[]).some((sid) => Boolean(rec.stageDetails?.[sid]?.passed));
    if (!hasPassedStage) continue;

    const effectiveClassCode = isValidClassCodeFormat(rec.classCode)
      ? normalizeClassCode(rec.classCode ?? '')
      : normalizedFallback;
    if (!effectiveClassCode) continue;

    const recordToSync: StudentPlayRecord =
      rec.classCode === effectiveClassCode ? rec : { ...rec, classCode: effectiveClassCode };

    try {
      const res = await syncStudentSessionToCloud(recordToSync, user);
      if (res.synced) {
        syncedCount += 1;
        lastSyncedClassCode = effectiveClassCode;
      } else if (res.reason) {
        failedCount += 1;
        lastErrorReason = res.reason;
        lastDiagnosticCode = res.diagnosticCode;
        diagnosticCounts[res.diagnosticCode] = (diagnosticCounts[res.diagnosticCode] ?? 0) + 1;
      }
    } catch (err) {
      failedCount += 1;
      lastErrorReason = formatCloudSyncError(err);
      lastDiagnosticCode = 'UNKNOWN_ERROR';
      diagnosticCounts.UNKNOWN_ERROR = (diagnosticCounts.UNKNOWN_ERROR ?? 0) + 1;
    }
  }

  return {
    syncedCount,
    failedCount,
    lastSyncedClassCode,
    lastErrorReason,
    lastDiagnosticCode,
    diagnosticCounts,
  };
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
  await auth.authStateReady();
  const activeUser = auth.currentUser ?? user;
  if (!activeUser?.uid) {
    return { records: [], role: 'student' };
  }

  const isTeacher = await isAuthorizedTeacherUser(activeUser);

  try {
    if (isTeacher) {
      const ownedRooms = await listTeacherClassrooms(activeUser);
      const roomCodes = Array.from(
        new Set(
          ownedRooms
            .filter(
              (room) =>
                room.teacherUid === activeUser.uid &&
                isValidClassCodeFormat(room.code)
            )
            .map((room) => room.code)
        )
      );
      if (roomCodes.length === 0) {
        return { records: [], role: 'teacher' };
      }

      const snapshots = await Promise.all(
        roomCodes.map(async (roomCode) => {
          try {
            return await getDocs(
              query(
                collection(db, COLLECTION_SESSIONS),
                where('classCode', '==', roomCode),
                limit(200)
              )
            );
          } catch (roomErr) {
            handleFirestoreError(
              roomErr,
              OperationType.LIST,
              `${COLLECTION_SESSIONS} (classCode=${roomCode})`
            );
          }
        })
      );

      const byId = new Map<string, StudentPlayRecord>();
      for (const snap of snapshots) {
        for (const d of snap.docs) {
          byId.set(
            d.id,
            docDataToStudentRecord(d.id, d.data() as Record<string, unknown>)
          );
        }
      }

      const records = Array.from(byId.values()).sort(
        (a, b) => b.totalScore - a.totalScore
      );
      return { records, role: 'teacher' };
    }

    const q = query(
      collection(db, COLLECTION_SESSIONS),
      where('ownerUid', '==', activeUser.uid),
      limit(50)
    );
    const snapshot = await getDocs(q);
    const records = snapshot.docs.map((d) =>
      docDataToStudentRecord(d.id, d.data() as Record<string, unknown>)
    );
    return { records, role: 'student' };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : '';
    if (rawMsg.startsWith('{')) {
      throw err;
    }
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
