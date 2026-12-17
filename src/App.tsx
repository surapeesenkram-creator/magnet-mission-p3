import { onAuthStateChanged, User } from 'firebase/auth';
import { useCallback, useEffect, useRef, useState } from 'react';
import { EncyclopediaModal } from './components/EncyclopediaModal';
import { GameHud } from './components/GameHud';
import { QuizCompletionResult, QuizModal } from './components/QuizModal';
import { RewardsModal } from './components/RewardsModal';
import { StartScreen } from './components/StartScreen';
import { TeacherDashboard } from './components/TeacherDashboard';
import { WorldMapModal } from './components/WorldMapModal';
import { MAGNETIC_OBJECTS } from './data/magnetCurriculum';
import {
  auth,
  ensureStudentAnonymousAuth,
  signInWithGoogle,
  signOutFirebase,
} from './firebase';
import { MagnetWorldEngine } from './three/MagnetWorldEngine';
import {
  ExplorerAvatarId,
  GameScreen,
  MagneticObjectData,
  MissionId,
  PlayerSaveData,
  StudentPlayRecord,
} from './types/game';
import {
  formatCloudSyncError,
  isValidClassCodeFormat,
  normalizeClassCode,
  syncAllLocalRecordsToCloud,
  syncStudentSessionToCloud,
  verifyClassroomCode,
} from './utils/cloudScoreSync';
import {
  clearGameProgress,
  createSessionId,
  hasSavedProgress,
  loadSaveData,
  loadTeacherRecords,
  recordStageQuizResult,
  saveGameProgress,
  syncSessionProgressToRecords,
} from './utils/gameStorage';
import { gameAudio } from './utils/soundEffects';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MagnetWorldEngine | null>(null);

  const [screen, setScreen] = useState<GameScreen>('start');
  const [saveData, setSaveData] = useState<PlayerSaveData>(() => loadSaveData());
  const [hasSaved, setHasSaved] = useState<boolean>(() => hasSavedProgress());

  // Live 3D interaction states
  const [nearZone, setNearZone] = useState<MissionId | null>(null);
  const [nearObject, setNearObject] = useState<MagneticObjectData | null>(null);
  const [toastFeedback, setToastFeedback] = useState<{
    title: string;
    detail: string;
    positive: boolean;
  } | null>(null);

  // Stage 2, 3, 4 interactive puzzle states
  const [stage2MovablePole, setStage2MovablePole] = useState<'N' | 'S'>('N');
  const [stage2BoulderPole, setStage2BoulderPole] = useState<'N' | 'S'>('S');
  const [stage3MagnetPower, setStage3MagnetPower] = useState(25);
  const [stage3ShowFieldLines, setStage3ShowFieldLines] = useState(false);
  const [compassAngleDeg, setCompassAngleDeg] = useState(136);

  // Modals
  const [showMapModal, setShowMapModal] = useState(false);
  const [showEncyclopediaModal, setShowEncyclopediaModal] = useState(false);
  const [showRewardsModal, setShowRewardsModal] = useState(false);
  const [showTeacherDashboard, setShowTeacherDashboard] = useState(false);
  const [activeQuizStage, setActiveQuizStage] = useState<MissionId | null>(null);
  const [teacherRecords, setTeacherRecords] = useState<StudentPlayRecord[]>(() =>
    loadTeacherRecords()
  );
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [cloudSyncBusy, setCloudSyncBusy] = useState(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<string | null>(null);
  const [cloudSyncRevision, setCloudSyncRevision] = useState(0);
  const [classroomCheck, setClassroomCheck] = useState<{
    valid: boolean;
    code: string;
    message: string;
  } | null>(null);

  const saveDataRef = useRef(saveData);
  saveDataRef.current = saveData;
  const firebaseUserRef = useRef<User | null>(firebaseUser);
  firebaseUserRef.current = firebaseUser;
  const anonAttemptedRef = useRef(false);

  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((title: string, detail: string, positive: boolean) => {
    setToastFeedback({ title, detail, positive });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastFeedback(null);
    }, 5200);
  }, []);

  // Persist saveData in LocalStorage whenever it changes
  useEffect(() => {
    saveGameProgress(saveData);
  }, [saveData]);

  const syncAllEligibleRecords = useCallback(
    async (explicitClassCode?: string, providedUser?: User) => {
      const allRecords = loadTeacherRecords();
      const activeId = saveDataRef.current.activeSessionId;
      const orderedRecords = [
        ...allRecords.filter((r) => r.id === activeId),
        ...allRecords.filter((r) => r.id !== activeId),
      ];

      const hasEligibleStageRecords = orderedRecords.some(
        (r) =>
          !r.isLegacyRecord &&
          (r.completedStagesCount > 0 ||
            ([1, 2, 3, 4] as MissionId[]).some((sid) => Boolean(r.stageDetails?.[sid]?.passed)))
      );
      if (!hasEligibleStageRecords) return;

      const rawFallback = explicitClassCode ?? saveDataRef.current.classCode ?? '';
      const fallbackCode = isValidClassCodeFormat(rawFallback)
        ? normalizeClassCode(rawFallback)
        : undefined;

      const hasSyncableWithCode = orderedRecords.some(
        (r) =>
          !r.isLegacyRecord &&
          (r.completedStagesCount > 0 ||
            ([1, 2, 3, 4] as MissionId[]).some((sid) => Boolean(r.stageDetails?.[sid]?.passed))) &&
          Boolean(isValidClassCodeFormat(r.classCode) ? r.classCode : fallbackCode)
      );
      if (!hasSyncableWithCode) {
        setCloudSyncStatus(
          'พบคะแนนในเครื่องรอส่ง: กรุณากรอกรหัสห้องเรียนจากครู (เช่น P3-1) เพื่อซิงก์ขึ้นฐานข้อมูลกลาง'
        );
        return;
      }

      try {
        const user =
          providedUser ??
          auth.currentUser ??
          firebaseUserRef.current ??
          (await ensureStudentAnonymousAuth());
        if (!firebaseUserRef.current || firebaseUserRef.current.uid !== user.uid) {
          setFirebaseUser(user);
        }
        const batch = await syncAllLocalRecordsToCloud(orderedRecords, user, fallbackCode);
        if (batch.syncedCount > 0) {
          setCloudSyncRevision((v) => v + 1);
          setCloudSyncStatus(
            batch.failedCount > 0 && batch.lastErrorReason
              ? `ซิงก์สำเร็จ ${batch.syncedCount} รายการ · ไม่สำเร็จ ${batch.failedCount} รายการ: ${batch.lastErrorReason}`
              : `ซิงก์คะแนนขึ้นฐานข้อมูลกลางเรียบร้อยแล้ว (${batch.syncedCount} รายการ)`
          );
        } else if (batch.failedCount > 0 && batch.lastErrorReason) {
          setCloudSyncStatus(batch.lastErrorReason);
        }
      } catch (err) {
        setCloudSyncStatus(formatCloudSyncError(err));
      }
    },
    []
  );

  // Observe Firebase Auth state & auto-issue Anonymous UID for students without Gmail
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user && !anonAttemptedRef.current) {
        anonAttemptedRef.current = true;
        try {
          const anonUser = await ensureStudentAnonymousAuth();
          setFirebaseUser(anonUser);
          return;
        } catch (err) {
          setCloudSyncStatus(formatCloudSyncError(err));
        }
      }
      setFirebaseUser(user);
      if (!user) return;
      await syncAllEligibleRecords(saveDataRef.current.classCode, user);
    });
    return unsub;
  }, [syncAllEligibleRecords]);

  const syncRecordIfReady = useCallback(
    async (recordsList: StudentPlayRecord[], sessionId?: string) => {
      if (!sessionId) return;
      const rec = recordsList.find((r) => r.id === sessionId);
      if (!rec || rec.isLegacyRecord) return;
      const fallbackCode = isValidClassCodeFormat(saveDataRef.current.classCode)
        ? normalizeClassCode(saveDataRef.current.classCode ?? '')
        : undefined;
      const effectiveCode = isValidClassCodeFormat(rec.classCode)
        ? normalizeClassCode(rec.classCode ?? '')
        : fallbackCode;
      if (!effectiveCode) {
        setCloudSyncStatus(
          'ยังไม่ได้กรอกรหัสห้องเรียนจากครู (เช่น P3-1) จึงบันทึกเฉพาะในเครื่องไว้ก่อน'
        );
        return;
      }

      const recordToSync: StudentPlayRecord =
        rec.classCode === effectiveCode ? rec : { ...rec, classCode: effectiveCode };

      try {
        const user =
          auth.currentUser ?? firebaseUserRef.current ?? (await ensureStudentAnonymousAuth());
        if (!firebaseUserRef.current || firebaseUserRef.current.uid !== user.uid) {
          setFirebaseUser(user);
        }
        const res = await syncStudentSessionToCloud(recordToSync, user);
        const otherEligible = recordsList.filter((r) => r.id !== sessionId && !r.isLegacyRecord);
        const otherBatch =
          otherEligible.length > 0
            ? await syncAllLocalRecordsToCloud(otherEligible, user, fallbackCode)
            : { syncedCount: 0, failedCount: 0 };

        if (res.synced || otherBatch.syncedCount > 0) {
          setCloudSyncRevision((v) => v + 1);
        }
        if (res.synced) {
          setCloudSyncStatus(`ซิงก์คะแนนเข้าห้องเรียน ${effectiveCode} เรียบร้อยแล้ว`);
        } else if (res.reason) {
          setCloudSyncStatus(res.reason);
          showToast('บันทึกในเครื่องแล้ว (รอซิงก์ฐานข้อมูลกลาง)', res.reason, false);
        }
      } catch (err) {
        const msg = formatCloudSyncError(err);
        setCloudSyncStatus(msg);
        showToast('บันทึกในเครื่องแล้ว (ซิงก์ฐานข้อมูลกลางไม่สำเร็จ)', msg, false);
      }
    },
    [showToast]
  );

  const handleVerifyClassroomCode = useCallback(async (rawCode: string) => {
    const normalized = normalizeClassCode(rawCode);
    setSaveData((prev) => ({ ...prev, classCode: normalized }));
    if (!normalized) {
      setClassroomCheck(null);
      return;
    }
    setCloudSyncBusy(true);
    try {
      const check = await verifyClassroomCode(normalized);
      setClassroomCheck({
        valid: check.valid,
        code: check.code,
        message: check.message,
      });
      if (check.valid) {
        const activeId = saveDataRef.current.activeSessionId;
        const recs = loadTeacherRecords();
        const orderedRecs = [
          ...recs.filter((r) => r.id === activeId),
          ...recs.filter((r) => r.id !== activeId),
        ];
        if (orderedRecs.some((r) => !r.isLegacyRecord && r.completedStagesCount > 0)) {
          const user =
            auth.currentUser ?? firebaseUserRef.current ?? (await ensureStudentAnonymousAuth());
          setFirebaseUser(user);
          const batch = await syncAllLocalRecordsToCloud(orderedRecs, user, check.code);
          if (batch.syncedCount > 0) {
            setCloudSyncRevision((v) => v + 1);
          }
          if (batch.syncedCount > 0 && batch.failedCount === 0) {
            setCloudSyncStatus(
              `ซิงก์คะแนนเข้าห้องเรียน ${check.code} เรียบร้อยแล้ว (${batch.syncedCount} รายการ)`
            );
          } else if (batch.lastErrorReason) {
            setCloudSyncStatus(batch.lastErrorReason);
          }
        }
      }
    } catch (err) {
      const msg = formatCloudSyncError(err);
      setClassroomCheck({
        valid: false,
        code: normalized,
        message: msg,
      });
      setCloudSyncStatus(msg);
    } finally {
      setCloudSyncBusy(false);
    }
  }, []);

  const handleSignInCloud = useCallback(async () => {
    setCloudSyncBusy(true);
    setCloudSyncStatus(null);
    try {
      const user = await signInWithGoogle();
      setFirebaseUser(user);
      setCloudSyncStatus('เข้าสู่ระบบ Google สำเร็จ');
    } catch (err) {
      setCloudSyncStatus(formatCloudSyncError(err));
    } finally {
      setCloudSyncBusy(false);
    }
  }, []);

  const handleSignOutCloud = useCallback(async () => {
    setCloudSyncBusy(true);
    try {
      await signOutFirebase();
      anonAttemptedRef.current = false;
      setCloudSyncStatus('ออกจากระบบแล้ว (ข้อมูลยังบันทึกในเครื่องตามปกติ)');
    } catch (err) {
      setCloudSyncStatus(formatCloudSyncError(err));
    } finally {
      setCloudSyncBusy(false);
    }
  }, []);

  // Mount Three.js World Engine once
  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const engine = new MagnetWorldEngine(mountEl, {
      onObjectTested: (obj) => {
        const current = saveDataRef.current;
        const alreadyFound = current.discoveredObjectIds.includes(obj.id);
        if (obj.isMagnetic) {
          gameAudio.attract(current.soundEnabled);
          showToast(`ดูดติดแล้ว! "${obj.name}" เป็นสารแม่เหล็ก`, obj.fact, true);
        } else {
          gameAudio.nonMagnetic(current.soundEnabled);
          showToast(`ไม่ดูดติด! "${obj.name}" ไม่ใช่สารแม่เหล็ก`, obj.fact, false);
        }

        if (!alreadyFound) {
          const nextDiscoveredCount = current.discoveredObjectIds.length + 1;
          const nextTotalScore = current.totalScore + 50;
          setSaveData((prev) => {
            if (prev.discoveredObjectIds.includes(obj.id)) return prev;
            return {
              ...prev,
              discoveredObjectIds: [...prev.discoveredObjectIds, obj.id],
              totalScore: prev.totalScore + 50,
            };
          });
          if (current.activeSessionId) {
            const updated = syncSessionProgressToRecords({
              sessionId: current.activeSessionId,
              studentName: current.playerName,
              totalScore: nextTotalScore,
              discoveredCount: nextDiscoveredCount,
            });
            setTeacherRecords(updated);
            void syncRecordIfReady(updated, current.activeSessionId);
          }
        }
      },
      onNearZoneChanged: (zoneId) => {
        setNearZone(zoneId);
        if (zoneId) {
          setSaveData((prev) =>
            prev.currentStage === zoneId ? prev : { ...prev, currentStage: zoneId }
          );
        }
      },
      onNearObjectChanged: (obj) => {
        setNearObject(obj);
      },
    });

    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [showToast]);

  // Sync React state to Three.js engine without tearing down WebGL
  useEffect(() => {
    engineRef.current?.syncState({
      isPlaying: screen === 'playing',
      avatar: saveData.avatar,
      discoveredObjectIds: saveData.discoveredObjectIds,
      stage2MovablePole,
      stage2BoulderPole,
      stage3MagnetPower,
      stage3ShowFieldLines,
      stage3CoreRescued: saveData.stage3CoreRescued,
      compassAngleDeg,
    });
  }, [
    screen,
    saveData.avatar,
    saveData.discoveredObjectIds,
    saveData.stage3CoreRescued,
    stage2MovablePole,
    stage2BoulderPole,
    stage3MagnetPower,
    stage3ShowFieldLines,
    compassAngleDeg,
  ]);

  const handleStartGame = () => {
    gameAudio.pulse(saveData.soundEnabled);
    setScreen('playing');
    engineRef.current?.teleportToStage(saveData.currentStage || 1);
  };

  const handleResetAndStart = () => {
    const fresh = clearGameProgress(
      saveData.playerName,
      saveData.avatar,
      saveData.classCode
    );
    setSaveData(fresh);
    setHasSaved(false);
    setTeacherRecords(loadTeacherRecords());
    setStage2MovablePole('N');
    setStage2BoulderPole('S');
    setStage3MagnetPower(25);
    setStage3ShowFieldLines(false);
    setCompassAngleDeg(136);
    setScreen('playing');
    engineRef.current?.teleportToStage(1);
  };

  const handleToggleStage2BridgePole = () => {
    const next = stage2MovablePole === 'N' ? 'S' : 'N';
    setStage2MovablePole(next);
    if (next === 'S') {
      gameAudio.attract(saveData.soundEnabled);
      showToast(
        'ขั้วต่างกัน (N กับ S) ดูดติดกัน!',
        'สลักสะพานเลื่อนเข้ามาล็อกเรียบร้อยแล้ว',
        true
      );
    } else {
      gameAudio.repel(saveData.soundEnabled);
      showToast(
        'ขั้วเหมือนกัน (N กับ N) ผลักออกจากกัน!',
        'ลองกลับด้านเป็นขั้ว S เพื่อดึงสลักสะพานเข้ามา',
        false
      );
    }
  };

  const handleToggleStage2BoulderPole = () => {
    const next = stage2BoulderPole === 'N' ? 'S' : 'N';
    setStage2BoulderPole(next);
    if (next === 'N') {
      gameAudio.repel(saveData.soundEnabled);
      showToast(
        'ขั้วเหมือนกัน (N กับ N) ผลักก้อนหินออกไปแล้ว!',
        'เส้นทางบนสะพานเปิดโล่งแล้ว ไปตอบคำถามด่านที่ 2 กันเลย',
        true
      );
    } else {
      gameAudio.attract(saveData.soundEnabled);
      showToast(
        'ขั้วต่างกัน (N กับ S) ทำให้ก้อนหินดูดติดอยู่',
        'สลับให้เป็นขั้ว N เหมือนฐานเพื่อใช้แรงผลักก้อนหินออกไป',
        false
      );
    }
  };

  const handleChangeStage3Power = (val: number) => {
    setStage3MagnetPower(val);
    if (val >= 80 && !saveData.stage3CoreRescued) {
      gameAudio.attract(saveData.soundEnabled);
      const nextScore = saveData.totalScore + 100;
      setSaveData((prev) => ({
        ...prev,
        stage3CoreRescued: true,
        totalScore: prev.totalScore + 100,
      }));
      if (saveData.activeSessionId) {
        const updated = syncSessionProgressToRecords({
          sessionId: saveData.activeSessionId,
          studentName: saveData.playerName,
          totalScore: nextScore,
          discoveredCount: saveData.discoveredObjectIds.length,
        });
        setTeacherRecords(updated);
        void syncRecordIfReady(updated, saveData.activeSessionId);
      }
      showToast(
        'ดึงแกนแม่เหล็กผ่านตู้กระจกสำเร็จ!',
        'แรงแม่เหล็กเป็นแรงไม่สัมผัส สามารถออกแรงทะลุผ่านกระจกได้',
        true
      );
    }
  };

  const handleChangeCompassAngle = (deg: number) => {
    setCompassAngleDeg(deg);
    const aligned = Math.abs(deg) <= 12;
    if (aligned && !saveData.compassAligned) {
      gameAudio.correct(saveData.soundEnabled);
      const nextScore = saveData.totalScore + 100;
      setSaveData((prev) => ({
        ...prev,
        compassAligned: true,
        totalScore: prev.totalScore + 100,
      }));
      if (saveData.activeSessionId) {
        const updated = syncSessionProgressToRecords({
          sessionId: saveData.activeSessionId,
          studentName: saveData.playerName,
          totalScore: nextScore,
          discoveredCount: saveData.discoveredObjectIds.length,
        });
        setTeacherRecords(updated);
        void syncRecordIfReady(updated, saveData.activeSessionId);
      }
      showToast(
        'เข็มทิศชี้ตรงทิศเหนือ (N) แล้ว!',
        'พร้อมท้าทายแบบทดสอบด่านสุดท้ายเพื่อพิชิตโลกแม่เหล็ก',
        true
      );
    }
  };

  const saveQuizProgressAndRecord = (result: QuizCompletionResult) => {
    const current = saveDataRef.current;
    const sessionId = current.activeSessionId || createSessionId();
    const nowIso = new Date().toISOString();
    const existingStageAttempt = current.stageDetails?.[result.stageId];
    const alreadyPassedStage = Boolean(existingStageAttempt?.passed);

    // Prevent duplicate score farming if replaying an already-passed stage in the same session
    const stageAttempt = alreadyPassedStage && existingStageAttempt
      ? existingStageAttempt
      : {
          stageId: result.stageId,
          score: result.scoreEarned,
          correct: result.correctCount,
          wrong: result.wrongCount,
          total: result.totalQuestions,
          stars: result.stars,
          passed: true,
          completedAt: nowIso,
        };

    const nextStageDetails = {
      ...(current.stageDetails ?? {}),
      [result.stageId]: stageAttempt,
    };

    const deterministicStageScoreSum = ([1, 2, 3, 4] as MissionId[]).reduce(
      (sum, sid) => sum + Number(nextStageDetails[sid]?.score ?? 0),
      0
    );
    const puzzleBonus =
      (current.stage3CoreRescued ? 100 : 0) + (current.compassAligned ? 100 : 0);
    const deterministicTotalScore = Math.min(
      2400,
      deterministicStageScoreSum +
        current.discoveredObjectIds.length * 50 +
        puzzleBonus
    );
    const finalTotalScore = alreadyPassedStage
      ? current.totalScore
      : Math.min(2400, deterministicTotalScore);

    const nextUnlocked = Math.min(
      4,
      Math.max(current.unlockedStage, result.stageId + 1)
    ) as MissionId;
    const prevStars = current.starsByStage[result.stageId] ?? 0;
    const completed = current.completedStages.includes(result.stageId)
      ? current.completedStages
      : [...current.completedStages, result.stageId];

    const nextSessionState: PlayerSaveData = {
      ...current,
      activeSessionId: sessionId,
      lastPlayedAt: nowIso,
      unlockedStage: nextUnlocked,
      completedStages: completed,
      starsByStage: {
        ...current.starsByStage,
        [result.stageId]: Math.max(prevStars, stageAttempt.stars),
      },
      totalScore: finalTotalScore,
      stageDetails: nextStageDetails,
    };

    setSaveData(nextSessionState);

    const updatedRecords = recordStageQuizResult({
      sessionId,
      studentName: current.playerName,
      totalScore: nextSessionState.totalScore,
      discoveredCount: current.discoveredObjectIds.length,
      stageResult: stageAttempt,
      nextSessionState,
    });
    setTeacherRecords(updatedRecords);
    setHasSaved(true);
    void syncRecordIfReady(updatedRecords, sessionId);
  };

  const openTeacherDashboard = () => {
    saveGameProgress(saveDataRef.current);
    setTeacherRecords(loadTeacherRecords());
    setShowTeacherDashboard(true);
    void syncAllEligibleRecords(saveDataRef.current.classCode);
  };

  const handleQuizComplete = (result: QuizCompletionResult) => {
    setActiveQuizStage(null);
    saveQuizProgressAndRecord(result);

    if (result.stageId < 4) {
      const targetStage = (result.stageId + 1) as MissionId;
      engineRef.current?.teleportToStage(targetStage);
      showToast(
        `ปลดล็อกด่านที่ ${targetStage} แล้ว!`,
        `เดินทางมายังด่านถัดไปเรียบร้อย (+${result.scoreEarned} คะแนน)`,
        true
      );
    } else {
      setShowRewardsModal(true);
      showToast(
        'ยินดีด้วย! คุณพิชิตโลกแม่เหล็กครบทั้ง 4 ด่านแล้ว!',
        `สะสมครบ ${MAGNETIC_OBJECTS.length} วัตถุในสมุดนักสำรวจได้เลย`,
        true
      );
    }
  };

  const handleQuizCompleteAndOpenReport = (result: QuizCompletionResult) => {
    setActiveQuizStage(null);
    saveQuizProgressAndRecord(result);
    setTeacherRecords(loadTeacherRecords());
    setShowTeacherDashboard(true);
  };

  return (
    <div className="relative w-full h-screen overflow-hidden bg-indigo-950 print:h-auto print:min-h-0 print:overflow-visible print:bg-white">
      {/* Dedicated Isolated WebGL Canvas Mount (hidden when printing reports) */}
      <div
        ref={canvasMountRef}
        className="no-print absolute inset-0 w-full h-full"
      />

      <div className="no-print contents">
        {screen === 'start' && (
          <StartScreen
            saveData={saveData}
            hasSaved={hasSaved}
            firebaseUser={firebaseUser}
            cloudSyncBusy={cloudSyncBusy}
            cloudSyncStatus={cloudSyncStatus}
            classroomCheck={classroomCheck}
            onVerifyClassroomCode={handleVerifyClassroomCode}
            onChangeClassCode={(code) => {
              setClassroomCheck(null);
              setSaveData((p) => ({ ...p, classCode: normalizeClassCode(code) }));
            }}
            onSignInCloud={handleSignInCloud}
            onSignOutCloud={handleSignOutCloud}
            onChangeName={(name) => setSaveData((p) => ({ ...p, playerName: name }))}
            onChangeAvatar={(avatar: ExplorerAvatarId) =>
              setSaveData((p) => ({ ...p, avatar }))
            }
            onStartGame={handleStartGame}
            onResetAndStart={handleResetAndStart}
            onOpenTeacherDashboard={openTeacherDashboard}
          />
        )}

        {screen === 'playing' && (
          <GameHud
            saveData={saveData}
            nearZone={nearZone}
            nearObject={nearObject}
            toastFeedback={toastFeedback}
            stage2MovablePole={stage2MovablePole}
            stage2BoulderPole={stage2BoulderPole}
            stage3MagnetPower={stage3MagnetPower}
            stage3ShowFieldLines={stage3ShowFieldLines}
            compassAngleDeg={compassAngleDeg}
            onDpadChange={(x, z) => engineRef.current?.setDpadInput(x, z)}
            onTriggerPulse={() => {
              gameAudio.pulse(saveData.soundEnabled);
              engineRef.current?.triggerMagnetPulse();
            }}
            onToggleStage2BridgePole={handleToggleStage2BridgePole}
            onToggleStage2BoulderPole={handleToggleStage2BoulderPole}
            onChangeStage3Power={handleChangeStage3Power}
            onToggleStage3FieldLines={() => setStage3ShowFieldLines((v) => !v)}
            onChangeCompassAngle={handleChangeCompassAngle}
            onOpenQuiz={(stageId) => setActiveQuizStage(stageId)}
            onOpenMap={() => setShowMapModal(true)}
            onOpenEncyclopedia={() => setShowEncyclopediaModal(true)}
            onOpenRewards={() => setShowRewardsModal(true)}
            onToggleSound={() =>
              setSaveData((p) => ({ ...p, soundEnabled: !p.soundEnabled }))
            }
            onBackToStart={() => {
              setHasSaved(true);
              setScreen('start');
            }}
          />
        )}

        {showMapModal && (
          <WorldMapModal
            saveData={saveData}
            currentZone={nearZone}
            onTravelToStage={(stageId) => {
              setSaveData((p) => ({ ...p, currentStage: stageId }));
              engineRef.current?.teleportToStage(stageId);
            }}
            onClose={() => setShowMapModal(false)}
          />
        )}

        {showEncyclopediaModal && (
          <EncyclopediaModal
            discoveredIds={saveData.discoveredObjectIds}
            onClose={() => setShowEncyclopediaModal(false)}
          />
        )}

        {showRewardsModal && (
          <RewardsModal
            saveData={saveData}
            onClose={() => setShowRewardsModal(false)}
            onOpenTeacherDashboard={openTeacherDashboard}
          />
        )}

        {activeQuizStage !== null && (
          <QuizModal
            stageId={activeQuizStage}
            soundEnabled={saveData.soundEnabled}
            onComplete={handleQuizComplete}
            onOpenTeacherDashboardAfterComplete={handleQuizCompleteAndOpenReport}
            onClose={() => setActiveQuizStage(null)}
          />
        )}
      </div>

      {showTeacherDashboard && (
        <TeacherDashboard
          records={teacherRecords}
          firebaseUser={firebaseUser}
          cloudSyncBusy={cloudSyncBusy}
          cloudSyncRevision={cloudSyncRevision}
          cloudSyncStatus={cloudSyncStatus}
          onSyncLocalToCloud={() => syncAllEligibleRecords(saveDataRef.current.classCode)}
          onSignInCloud={handleSignInCloud}
          onSignOutCloud={handleSignOutCloud}
          onClose={() => setShowTeacherDashboard(false)}
        />
      )}
    </div>
  );
}
