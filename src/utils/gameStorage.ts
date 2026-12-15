import {
  MissionId,
  PlayerSaveData,
  StageAttemptDetail,
  StudentPlayRecord,
  UnifiedMagnetStorage,
} from '../types/game';

export const UNIFIED_STORAGE_KEY = 'magnet_world_adventure_p3_v1';
const LEGACY_TEACHER_RECORDS_KEY = 'magnet_world_teacher_records_v1';

export function createSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `sess-${crypto.randomUUID()}`;
  }
  return `sess-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createDefaultSaveData(sessionId = createSessionId()): PlayerSaveData {
  return {
    activeSessionId: sessionId,
    playerName: 'น้องณัฐ',
    avatar: 'nat',
    currentStage: 1,
    unlockedStage: 1,
    completedStages: [],
    starsByStage: {},
    discoveredObjectIds: [],
    solvedPuzzleIds: [],
    stage3CoreRescued: false,
    compassAligned: false,
    totalScore: 0,
    soundEnabled: true,
    stageDetails: {},
  };
}

export const DEFAULT_SAVE_DATA: PlayerSaveData = createDefaultSaveData();

function sanitizeMissionIds(raw: unknown): MissionId[] {
  if (!Array.isArray(raw)) return [];
  const valid: MissionId[] = [];
  for (const item of raw) {
    const n = Number(item);
    if ((n === 1 || n === 2 || n === 3 || n === 4) && !valid.includes(n)) {
      valid.push(n);
    }
  }
  return valid;
}

function normalizeSaveData(raw: Partial<PlayerSaveData> | null | undefined): PlayerSaveData {
  const defaults = createDefaultSaveData();
  if (!raw || typeof raw !== 'object') return defaults;

  const currentStageNum = Number(raw.currentStage);
  const unlockedStageNum = Number(raw.unlockedStage);

  return {
    ...defaults,
    ...raw,
    activeSessionId:
      typeof raw.activeSessionId === 'string' && raw.activeSessionId.trim()
        ? raw.activeSessionId
        : createSessionId(),
    classCode:
      typeof raw.classCode === 'string' && raw.classCode.trim()
        ? raw.classCode.trim().toUpperCase().slice(0, 20)
        : '',
    playerName: typeof raw.playerName === 'string' ? raw.playerName : defaults.playerName,
    avatar: raw.avatar === 'minnie' ? 'minnie' : 'nat',
    currentStage:
      currentStageNum === 1 || currentStageNum === 2 || currentStageNum === 3 || currentStageNum === 4
        ? currentStageNum
        : 1,
    unlockedStage:
      unlockedStageNum === 1 ||
      unlockedStageNum === 2 ||
      unlockedStageNum === 3 ||
      unlockedStageNum === 4
        ? unlockedStageNum
        : 1,
    completedStages: sanitizeMissionIds(raw.completedStages),
    starsByStage:
      raw.starsByStage && typeof raw.starsByStage === 'object' ? raw.starsByStage : {},
    discoveredObjectIds: Array.isArray(raw.discoveredObjectIds)
      ? raw.discoveredObjectIds.filter((x): x is string => typeof x === 'string')
      : [],
    solvedPuzzleIds: Array.isArray(raw.solvedPuzzleIds)
      ? raw.solvedPuzzleIds.filter((x): x is string => typeof x === 'string')
      : [],
    totalScore: typeof raw.totalScore === 'number' && Number.isFinite(raw.totalScore) ? raw.totalScore : 0,
    soundEnabled: typeof raw.soundEnabled === 'boolean' ? raw.soundEnabled : true,
    stageDetails:
      raw.stageDetails && typeof raw.stageDetails === 'object' ? raw.stageDetails : {},
  };
}

function normalizeStageDetail(
  sid: MissionId,
  raw: Partial<StageAttemptDetail> | null | undefined
): StageAttemptDetail | null {
  if (!raw || typeof raw !== 'object') return null;
  const total = typeof raw.total === 'number' && raw.total > 0 ? raw.total : 0;
  return {
    stageId: sid,
    score: typeof raw.score === 'number' && Number.isFinite(raw.score) ? raw.score : null,
    correct:
      typeof raw.correct === 'number' && Number.isFinite(raw.correct) ? raw.correct : null,
    wrong: typeof raw.wrong === 'number' && Number.isFinite(raw.wrong) ? raw.wrong : null,
    total,
    stars: typeof raw.stars === 'number' && Number.isFinite(raw.stars) ? raw.stars : 0,
    passed: Boolean(raw.passed),
    completedAt:
      typeof raw.completedAt === 'string' && raw.completedAt
        ? raw.completedAt
        : new Date().toISOString(),
  };
}

function buildRecordFromSession(
  session: PlayerSaveData,
  existingRecord?: StudentPlayRecord | null
): StudentPlayRecord | null {
  const completedStages = sanitizeMissionIds(session.completedStages);
  const existingDetails = existingRecord?.stageDetails ?? {};
  const sessionDetails = session.stageDetails ?? {};

  const mergedStageDetails: Partial<Record<MissionId, StageAttemptDetail>> = {};
  let hasAnyStage = completedStages.length > 0;

  ([1, 2, 3, 4] as MissionId[]).forEach((sid) => {
    const fromSession = normalizeStageDetail(sid, sessionDetails[sid]);
    const fromExisting = normalizeStageDetail(sid, existingDetails[sid]);

    // Prefer detailed breakdown (total > 0), then newest detail, then legacy completed stage marker
    const chosen =
      (fromSession && fromSession.total > 0 ? fromSession : null) ??
      (fromExisting && fromExisting.total > 0 ? fromExisting : null) ??
      fromSession ??
      fromExisting;

    if (chosen) {
      mergedStageDetails[sid] = chosen;
      hasAnyStage = true;
    } else if (completedStages.includes(sid)) {
      const realStars = Number(session.starsByStage?.[sid] ?? 0);
      mergedStageDetails[sid] = {
        stageId: sid,
        score: null,
        correct: null,
        wrong: null,
        total: 0,
        stars: Number.isFinite(realStars) ? realStars : 0,
        passed: true,
        completedAt:
          session.lastPlayedAt || existingRecord?.playedAt || new Date().toISOString(),
      };
      hasAnyStage = true;
    }
  });

  if (!hasAnyStage) return null;

  let totalCorrect = 0;
  let totalWrong = 0;
  let totalQuestions = 0;
  let totalStars = 0;
  let completedStagesCount = 0;
  let hasLegacyStage = false;

  ([1, 2, 3, 4] as MissionId[]).forEach((sid) => {
    const det = mergedStageDetails[sid];
    if (det) {
      if (det.passed) completedStagesCount += 1;
      totalStars += det.stars;
      if (det.total > 0 && det.correct !== null && det.wrong !== null) {
        totalCorrect += det.correct;
        totalWrong += det.wrong;
        totalQuestions += det.total;
      } else if (det.passed) {
        hasLegacyStage = true;
      }
    }
  });

  // Fallback to starsByStage sum if higher than detail sum
  const starsFromSave = ([1, 2, 3, 4] as MissionId[]).reduce(
    (sum, sid) => sum + Number(session.starsByStage?.[sid] ?? 0),
    0
  );
  if (starsFromSave > totalStars) totalStars = starsFromSave;

  const playedAt =
    session.lastPlayedAt || existingRecord?.playedAt || new Date().toISOString();
  const dateKey = existingRecord?.dateKey || getLocalDateKey(new Date(playedAt));

  return {
    id: session.activeSessionId || existingRecord?.id || createSessionId(),
    classCode: session.classCode?.trim() || existingRecord?.classCode || undefined,
    studentName: session.playerName.trim() || existingRecord?.studentName || 'นักเรียนไม่ระบุชื่อ',
    dateKey,
    playedAt,
    totalScore: Math.max(session.totalScore, existingRecord?.totalScore ?? 0),
    totalStars,
    totalCorrect: totalQuestions > 0 ? totalCorrect : null,
    totalWrong: totalQuestions > 0 ? totalWrong : null,
    totalQuestions,
    accuracyPercent:
      totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 1000) / 10 : null,
    discoveredCount: Math.max(
      session.discoveredObjectIds.length,
      existingRecord?.discoveredCount ?? 0
    ),
    completedStagesCount,
    isLegacyRecord: hasLegacyStage && totalQuestions === 0,
    stageDetails: mergedStageDetails,
  };
}

function normalizeRecord(raw: Partial<StudentPlayRecord> | null | undefined): StudentPlayRecord | null {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string') return null;

  const stageDetails: Partial<Record<MissionId, StageAttemptDetail>> = {};
  let completedStagesCount = 0;
  let totalCorrect = 0;
  let totalWrong = 0;
  let totalQuestions = 0;
  let totalStars = 0;
  let hasLegacyStage = false;

  ([1, 2, 3, 4] as MissionId[]).forEach((sid) => {
    const det = normalizeStageDetail(sid, raw.stageDetails?.[sid]);
    if (det) {
      stageDetails[sid] = det;
      if (det.passed) completedStagesCount += 1;
      totalStars += det.stars;
      if (det.total > 0 && det.correct !== null && det.wrong !== null) {
        totalCorrect += det.correct;
        totalWrong += det.wrong;
        totalQuestions += det.total;
      } else if (det.passed) {
        hasLegacyStage = true;
      }
    }
  });

  const playedAt =
    typeof raw.playedAt === 'string' && raw.playedAt ? raw.playedAt : new Date().toISOString();
  const dateKey =
    typeof raw.dateKey === 'string' && raw.dateKey
      ? raw.dateKey
      : getLocalDateKey(new Date(playedAt));

  return {
    id: raw.id,
    classCode:
      typeof raw.classCode === 'string' && raw.classCode.trim()
        ? raw.classCode.trim().toUpperCase()
        : undefined,
    studentName:
      typeof raw.studentName === 'string' && raw.studentName.trim()
        ? raw.studentName.trim()
        : 'นักเรียนไม่ระบุชื่อ',
    dateKey,
    playedAt,
    totalScore:
      typeof raw.totalScore === 'number' && Number.isFinite(raw.totalScore) ? raw.totalScore : 0,
    totalStars:
      typeof raw.totalStars === 'number' && Number.isFinite(raw.totalStars)
        ? Math.max(raw.totalStars, totalStars)
        : totalStars,
    totalCorrect: totalQuestions > 0 ? totalCorrect : null,
    totalWrong: totalQuestions > 0 ? totalWrong : null,
    totalQuestions,
    accuracyPercent:
      totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 1000) / 10 : null,
    discoveredCount:
      typeof raw.discoveredCount === 'number' && Number.isFinite(raw.discoveredCount)
        ? raw.discoveredCount
        : 0,
    completedStagesCount:
      typeof raw.completedStagesCount === 'number' && Number.isFinite(raw.completedStagesCount)
        ? Math.max(raw.completedStagesCount, completedStagesCount)
        : completedStagesCount,
    isLegacyRecord: Boolean(raw.isLegacyRecord) || (hasLegacyStage && totalQuestions === 0),
    stageDetails,
  };
}

function writeUnifiedStorage(storage: UnifiedMagnetStorage): void {
  try {
    localStorage.setItem(UNIFIED_STORAGE_KEY, JSON.stringify(storage));
  } catch {
    // Ignore storage quota errors
  }
}

function readLegacyRecordsKey(): StudentPlayRecord[] {
  try {
    const raw = localStorage.getItem(LEGACY_TEACHER_RECORDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => normalizeRecord(item as Partial<StudentPlayRecord>))
      .filter((r): r is StudentPlayRecord => r !== null);
  } catch {
    return [];
  }
}

export function loadUnifiedStorage(): UnifiedMagnetStorage {
  try {
    const rawMain = localStorage.getItem(UNIFIED_STORAGE_KEY);
    const legacySeparateRecords = readLegacyRecordsKey();

    let activeSession: PlayerSaveData;
    let playHistory: StudentPlayRecord[] = [];
    let needsPersist = false;

    if (!rawMain) {
      activeSession = createDefaultSaveData();
      playHistory = legacySeparateRecords;
    } else {
      const parsed = JSON.parse(rawMain) as Record<string, unknown>;

      if (parsed && parsed.schemaVersion === 2 && parsed.activeSession) {
        // Current unified schema
        activeSession = normalizeSaveData(parsed.activeSession as Partial<PlayerSaveData>);
        const rawHistory = Array.isArray(parsed.playHistory) ? parsed.playHistory : [];
        playHistory = rawHistory
          .map((item) => normalizeRecord(item as Partial<StudentPlayRecord>))
          .filter((r): r is StudentPlayRecord => r !== null);
      } else {
        // Old flat PlayerSaveData stored directly under magnet_world_adventure_p3_v1
        activeSession = normalizeSaveData(parsed as Partial<PlayerSaveData>);
        playHistory = [];
        needsPersist = true;
      }

      // Merge any records from legacy separate key without overwriting newer records
      for (const leg of legacySeparateRecords) {
        if (!playHistory.some((r) => r.id === leg.id)) {
          playHistory.push(leg);
          needsPersist = true;
        }
      }
    }

    // Ensure any real completed progress in activeSession is reflected in playHistory
    const sessionId = activeSession.activeSessionId || createSessionId();
    activeSession.activeSessionId = sessionId;

    const existingIdx = playHistory.findIndex((r) => r.id === sessionId);
    const syncedFromSession = buildRecordFromSession(
      activeSession,
      existingIdx >= 0 ? playHistory[existingIdx] : null
    );

    if (syncedFromSession) {
      if (existingIdx >= 0) {
        const prev = playHistory[existingIdx];
        if (
          prev.totalScore !== syncedFromSession.totalScore ||
          prev.completedStagesCount !== syncedFromSession.completedStagesCount ||
          prev.totalStars !== syncedFromSession.totalStars ||
          prev.discoveredCount !== syncedFromSession.discoveredCount
        ) {
          playHistory[existingIdx] = syncedFromSession;
          needsPersist = true;
        }
      } else {
        playHistory = [syncedFromSession, ...playHistory];
        needsPersist = true;
      }
    }

    const storage: UnifiedMagnetStorage = {
      schemaVersion: 2,
      activeSession,
      playHistory,
    };

    if (needsPersist) {
      writeUnifiedStorage(storage);
    }

    return storage;
  } catch {
    return {
      schemaVersion: 2,
      activeSession: createDefaultSaveData(),
      playHistory: [],
    };
  }
}

export function loadSaveData(): PlayerSaveData {
  return loadUnifiedStorage().activeSession;
}

export function saveGameProgress(data: PlayerSaveData): void {
  const current = loadUnifiedStorage();
  const normalizedSession = normalizeSaveData(data);
  const nextHistory = [...current.playHistory];

  const idx = nextHistory.findIndex((r) => r.id === normalizedSession.activeSessionId);
  const syncedRecord = buildRecordFromSession(
    normalizedSession,
    idx >= 0 ? nextHistory[idx] : null
  );

  if (syncedRecord) {
    if (idx >= 0) {
      nextHistory[idx] = {
        ...syncedRecord,
        studentName: nextHistory[idx].studentName,
      };
    } else {
      nextHistory.unshift(syncedRecord);
    }
  }

  writeUnifiedStorage({
    schemaVersion: 2,
    activeSession: normalizedSession,
    playHistory: nextHistory,
  });
}

export function clearGameProgress(
  keepName?: string,
  keepAvatar?: 'nat' | 'minnie',
  keepClassCode?: string
): PlayerSaveData {
  const current = loadUnifiedStorage();
  const fresh = createDefaultSaveData(createSessionId());
  if (keepName && keepName.trim()) {
    fresh.playerName = keepName.trim();
  }
  if (keepAvatar) {
    fresh.avatar = keepAvatar;
  }
  if (keepClassCode && keepClassCode.trim()) {
    fresh.classCode = keepClassCode.trim().toUpperCase().slice(0, 20);
  }

  // Preserve ALL playHistory records in LocalStorage! Only reset activeSession.
  writeUnifiedStorage({
    schemaVersion: 2,
    activeSession: fresh,
    playHistory: current.playHistory,
  });

  return fresh;
}

export function hasSavedProgress(): boolean {
  const session = loadUnifiedStorage().activeSession;
  return (
    session.totalScore > 0 ||
    session.discoveredObjectIds.length > 0 ||
    session.completedStages.length > 0
  );
}

export function loadTeacherRecords(): StudentPlayRecord[] {
  return loadUnifiedStorage().playHistory;
}

export function recordStageQuizResult(params: {
  sessionId: string;
  studentName: string;
  totalScore: number;
  discoveredCount: number;
  stageResult: StageAttemptDetail;
  nextSessionState?: PlayerSaveData;
}): StudentPlayRecord[] {
  const current = loadUnifiedStorage();
  const nowIso = new Date().toISOString();

  const baseSession = normalizeSaveData(params.nextSessionState ?? current.activeSession);
  baseSession.activeSessionId = params.sessionId;
  baseSession.lastPlayedAt = nowIso;
  baseSession.playerName = params.studentName.trim() || baseSession.playerName || 'นักเรียนไม่ระบุชื่อ';
  baseSession.totalScore = Math.max(baseSession.totalScore, params.totalScore);
  if (!baseSession.completedStages.includes(params.stageResult.stageId)) {
    baseSession.completedStages = [...baseSession.completedStages, params.stageResult.stageId];
  }
  baseSession.starsByStage = {
    ...baseSession.starsByStage,
    [params.stageResult.stageId]: Math.max(
      Number(baseSession.starsByStage[params.stageResult.stageId] ?? 0),
      params.stageResult.stars
    ),
  };
  baseSession.stageDetails = {
    ...(baseSession.stageDetails ?? {}),
    [params.stageResult.stageId]: params.stageResult,
  };

  const nextHistory = [...current.playHistory];
  const existingIdx = nextHistory.findIndex((r) => r.id === params.sessionId);
  const updatedRecord = buildRecordFromSession(
    baseSession,
    existingIdx >= 0 ? nextHistory[existingIdx] : null
  );

  if (updatedRecord) {
    updatedRecord.discoveredCount = Math.max(updatedRecord.discoveredCount, params.discoveredCount);
    updatedRecord.totalScore = Math.max(updatedRecord.totalScore, params.totalScore);
    updatedRecord.playedAt = nowIso;
    if (existingIdx >= 0) {
      nextHistory[existingIdx] = updatedRecord;
    } else {
      nextHistory.unshift(updatedRecord);
    }
  }

  writeUnifiedStorage({
    schemaVersion: 2,
    activeSession: baseSession,
    playHistory: nextHistory,
  });

  return nextHistory;
}

export function syncSessionProgressToRecords(params: {
  sessionId: string;
  studentName: string;
  totalScore: number;
  discoveredCount: number;
}): StudentPlayRecord[] {
  const current = loadUnifiedStorage();
  const idx = current.playHistory.findIndex((r) => r.id === params.sessionId);
  if (idx < 0) return current.playHistory;

  const nextHistory = [...current.playHistory];
  nextHistory[idx] = {
    ...nextHistory[idx],
    studentName: params.studentName.trim() || nextHistory[idx].studentName,
    totalScore: Math.max(nextHistory[idx].totalScore, params.totalScore),
    discoveredCount: Math.max(nextHistory[idx].discoveredCount, params.discoveredCount),
    playedAt: new Date().toISOString(),
  };

  writeUnifiedStorage({
    schemaVersion: 2,
    activeSession: current.activeSession,
    playHistory: nextHistory,
  });

  return nextHistory;
}

export function formatThaiDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('th-TH', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function exportTeacherRecordsCsv(records: StudentPlayRecord[]): void {
  const headers = [
    'ลำดับ',
    'ชื่อนักเรียน',
    'วันที่และเวลาที่เล่น',
    'คะแนนรวม',
    'คะแนนด่าน 1',
    'สถานะด่าน 1',
    'คะแนนด่าน 2',
    'สถานะด่าน 2',
    'คะแนนด่าน 3',
    'สถานะด่าน 3',
    'คะแนนด่าน 4',
    'สถานะด่าน 4',
    'ตอบถูก (ข้อ)',
    'ตอบผิด (ข้อ)',
    'ร้อยละการตอบถูก (%)',
    'จำนวนดาว (เต็ม 12)',
    'วัตถุที่สำรวจ (เต็ม 8)',
  ];

  const sorted = [...records].sort((a, b) => b.totalScore - a.totalScore);
  const escapeCell = (val: string | number) => {
    const str = String(val).replace(/"/g, '""');
    return `"${str}"`;
  };

  const formatStageScore = (det?: StageAttemptDetail) => {
    if (!det) return 0;
    return det.score !== null ? det.score : `ผ่าน (★${det.stars}/3)`;
  };

  const rows = sorted.map((rec, idx) => {
    const d1 = rec.stageDetails[1];
    const d2 = rec.stageDetails[2];
    const d3 = rec.stageDetails[3];
    const d4 = rec.stageDetails[4];
    return [
      idx + 1,
      rec.studentName,
      formatThaiDateTime(rec.playedAt),
      rec.totalScore,
      formatStageScore(d1),
      d1?.passed ? 'ผ่าน' : 'ยังไม่ผ่าน',
      formatStageScore(d2),
      d2?.passed ? 'ผ่าน' : 'ยังไม่ผ่าน',
      formatStageScore(d3),
      d3?.passed ? 'ผ่าน' : 'ยังไม่ผ่าน',
      formatStageScore(d4),
      d4?.passed ? 'ผ่าน' : 'ยังไม่ผ่าน',
      rec.totalCorrect !== null ? rec.totalCorrect : '-',
      rec.totalWrong !== null ? rec.totalWrong : '-',
      rec.accuracyPercent !== null ? rec.accuracyPercent.toFixed(1) : '-',
      rec.totalStars,
      rec.discoveredCount,
    ]
      .map(escapeCell)
      .join(',');
  });

  const csvContent = `\uFEFF${headers.map(escapeCell).join(',')}\n${rows.join('\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `รายงานผลการเรียนรู้-โลกแม่เหล็ก-ป3-${getLocalDateKey()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
