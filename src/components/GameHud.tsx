import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  GraduationCap,
  Heart,
  Home,
  Magnet,
  Map,
  Star,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { MAGNETIC_OBJECTS, MISSION_STAGES } from '../data/magnetCurriculum';
import { MagneticObjectData, MissionId, PlayerSaveData } from '../types/game';

interface GameHudProps {
  saveData: PlayerSaveData;
  nearZone: MissionId | null;
  nearObject: MagneticObjectData | null;
  toastFeedback: {
    title: string;
    detail: string;
    positive: boolean;
  } | null;
  stage2MovablePole: 'N' | 'S';
  stage2BoulderPole: 'N' | 'S';
  stage3MagnetPower: number;
  stage3ShowFieldLines: boolean;
  compassAngleDeg: number;
  onDpadChange: (x: number, z: number) => void;
  onTriggerPulse: () => void;
  onToggleStage2BridgePole: () => void;
  onToggleStage2BoulderPole: () => void;
  onChangeStage3Power: (val: number) => void;
  onToggleStage3FieldLines: () => void;
  onChangeCompassAngle: (deg: number) => void;
  onOpenQuiz: (stageId: MissionId) => void;
  onOpenMap: () => void;
  onOpenEncyclopedia: () => void;
  onOpenRewards: () => void;
  onToggleSound: () => void;
  onBackToStart: () => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  saveData,
  nearZone,
  nearObject,
  toastFeedback,
  stage2MovablePole,
  stage2BoulderPole,
  stage3MagnetPower,
  stage3ShowFieldLines,
  compassAngleDeg,
  onDpadChange,
  onTriggerPulse,
  onToggleStage2BridgePole,
  onToggleStage2BoulderPole,
  onChangeStage3Power,
  onToggleStage3FieldLines,
  onChangeCompassAngle,
  onOpenQuiz,
  onOpenMap,
  onOpenEncyclopedia,
  onOpenRewards,
  onToggleSound,
  onBackToStart,
}) => {
  const [dockCollapsed, setDockCollapsed] = useState(false);

  const activeZoneId: MissionId = nearZone ?? saveData.currentStage;
  const activeStage = MISSION_STAGES.find((s) => s.id === activeZoneId) ?? MISSION_STAGES[0];
  const totalStars = Object.values(saveData.starsByStage).reduce((a, b) => a + b, 0);

  const stage2BridgeSolved = stage2MovablePole === 'S';
  const stage2BoulderSolved = stage2BoulderPole === 'N';
  const compassAligned =
    Math.abs(((compassAngleDeg % 360) + 360) % 360) <= 12 ||
    Math.abs((((compassAngleDeg % 360) + 360) % 360) - 360) <= 12;

  const canTakeQuiz = (() => {
    if (activeZoneId === 1) return saveData.discoveredObjectIds.length >= 3;
    if (activeZoneId === 2) return stage2BridgeSolved && stage2BoulderSolved;
    if (activeZoneId === 3) return saveData.stage3CoreRescued || stage3MagnetPower >= 80;
    if (activeZoneId === 4) return compassAligned;
    return false;
  })();

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-4">
      {/* Top Bar: Vibrant Status Left + Chunky Action Buttons Right */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        {/* Top-Left Player, Score, Stars & Hearts */}
        <div className="pointer-events-auto rounded-2xl bg-indigo-950/95 border-2 border-sky-400/60 px-4 py-3 shadow-xl max-w-lg">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-display font-bold text-sm text-white">
              {saveData.playerName || 'นักสำรวจ'}
            </span>

            {/* Explorer Energy Hearts */}
            <div className="flex items-center gap-0.5" aria-label="พลังหัวใจนักสำรวจ 3 ดวง">
              {[1, 2, 3].map((h) => (
                <Heart key={h} className="w-4 h-4 text-pink-400 fill-pink-500" />
              ))}
            </div>

            <span className="inline-flex items-center gap-1 font-mono-tabular font-bold text-amber-300">
              <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
              {totalStars}/12 ดาว
            </span>

            <span className="font-mono-tabular font-bold text-emerald-300">
              {saveData.totalScore.toLocaleString()} คะแนน
            </span>
          </div>

          <div className="mt-1.5 font-display text-sm sm:text-base font-bold text-sky-200">
            {nearZone ? activeStage.title : 'ลานกลางเกาะแม่เหล็ก — เดินตามทางไปยังด่านภารกิจ'}
          </div>
          <div className="mt-0.5 text-xs text-slate-200">
            {nearZone
              ? activeStage.objectiveSummary
              : 'คลิกบนพื้น 3 มิติ ใช้ปุ่มลูกศร หรือเปิดแผนที่ด่านเพื่อเดินทางทันที'}
          </div>
        </div>

        {/* Top-Right Bright Adventure Action Buttons */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenMap}
            className="btn-3d inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs sm:text-sm font-display font-semibold rounded-xl bg-sky-500 hover:bg-sky-400 border-b-4 border-sky-700 text-slate-950 shadow-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Map className="w-4 h-4" />
            <span>แผนที่ด่าน</span>
          </button>

          <button
            type="button"
            onClick={onOpenEncyclopedia}
            className="btn-3d inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs sm:text-sm font-display font-semibold rounded-xl bg-emerald-400 hover:bg-emerald-300 border-b-4 border-emerald-700 text-slate-950 shadow-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BookOpen className="w-4 h-4" />
            <span className="hidden sm:inline">สมุดบันทึก</span>
            <span className="font-mono-tabular">
              {saveData.discoveredObjectIds.length}/{MAGNETIC_OBJECTS.length}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenRewards}
            className="btn-3d inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs sm:text-sm font-display font-semibold rounded-xl bg-violet-500 hover:bg-violet-400 border-b-4 border-violet-800 text-white shadow-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Award className="w-4 h-4 text-amber-300" />
            <span className="hidden md:inline">รางวัล</span>
          </button>

          <button
            type="button"
            onClick={onToggleSound}
            aria-label={saveData.soundEnabled ? 'ปิดเสียงเอฟเฟกต์' : 'เปิดเสียงเอฟเฟกต์'}
            title={saveData.soundEnabled ? 'ปิดเสียง' : 'เปิดเสียง'}
            className="btn-3d p-2.5 rounded-xl bg-indigo-900/95 hover:bg-indigo-800 border-2 border-indigo-600 text-white shadow-lg cursor-pointer"
          >
            {saveData.soundEnabled ? (
              <Volume2 className="w-4 h-4 text-sky-300" />
            ) : (
              <VolumeX className="w-4 h-4 text-slate-400" />
            )}
          </button>

          <button
            type="button"
            onClick={onBackToStart}
            aria-label="กลับหน้าแรก"
            title="กลับหน้าแรก"
            className="btn-3d p-2.5 rounded-xl bg-indigo-900/95 hover:bg-indigo-800 border-2 border-indigo-600 text-white shadow-lg cursor-pointer"
          >
            <Home className="w-4 h-4 text-amber-300" />
          </button>
        </div>
      </div>

      {/* Bottom Area: Discovery Toast + Collapsible Control Dock */}
      <div className="flex flex-col items-center gap-2.5">
        {toastFeedback && (
          <div
            className={`pointer-events-auto max-w-lg w-full px-4 py-3.5 rounded-2xl border-2 shadow-2xl flex items-start gap-3 ${
              toastFeedback.positive
                ? 'bg-emerald-950/95 border-emerald-400 text-emerald-50'
                : 'bg-indigo-950/95 border-amber-400 text-white'
            }`}
          >
            {toastFeedback.positive ? (
              <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" />
            )}
            <div className="text-xs sm:text-sm leading-relaxed">
              <div className="font-display font-bold text-sm sm:text-base">{toastFeedback.title}</div>
              <div className="mt-0.5 opacity-95">{toastFeedback.detail}</div>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setDockCollapsed((c) => !c)}
          className="pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-1 text-xs font-medium rounded-xl bg-indigo-950/95 border border-sky-400/50 text-sky-200 hover:text-white shadow cursor-pointer"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              แสดงแผงควบคุม
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              ซ่อนแผงควบคุม
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto w-full max-w-[960px] rounded-2xl bg-indigo-950/95 border-2 border-sky-400/60 shadow-2xl p-3 sm:p-4 flex flex-col md:flex-row items-center justify-between gap-4">
            {/* Colorful Tactile D-Pad */}
            <div className="flex items-center gap-3 shrink-0">
              <div className="grid grid-cols-3 gap-1.5 w-32">
                <div />
                <button
                  type="button"
                  aria-label="เดินขึ้น"
                  onPointerDown={() => onDpadChange(0, -1)}
                  onPointerUp={() => onDpadChange(0, 0)}
                  onPointerLeave={() => onDpadChange(0, 0)}
                  className="btn-3d h-9 rounded-xl bg-sky-600 hover:bg-sky-500 border-b-2 border-sky-800 text-white flex items-center justify-center cursor-pointer"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <div />
                <button
                  type="button"
                  aria-label="เดินซ้าย"
                  onPointerDown={() => onDpadChange(-1, 0)}
                  onPointerUp={() => onDpadChange(0, 0)}
                  onPointerLeave={() => onDpadChange(0, 0)}
                  className="btn-3d h-9 rounded-xl bg-sky-600 hover:bg-sky-500 border-b-2 border-sky-800 text-white flex items-center justify-center cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="เดินลง"
                  onPointerDown={() => onDpadChange(0, 1)}
                  onPointerUp={() => onDpadChange(0, 0)}
                  onPointerLeave={() => onDpadChange(0, 0)}
                  className="btn-3d h-9 rounded-xl bg-sky-600 hover:bg-sky-500 border-b-2 border-sky-800 text-white flex items-center justify-center cursor-pointer"
                >
                  <ArrowDown className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="เดินขวา"
                  onPointerDown={() => onDpadChange(1, 0)}
                  onPointerUp={() => onDpadChange(0, 0)}
                  onPointerLeave={() => onDpadChange(0, 0)}
                  className="btn-3d h-9 rounded-xl bg-sky-600 hover:bg-sky-500 border-b-2 border-sky-800 text-white flex items-center justify-center cursor-pointer"
                >
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
              <div className="hidden lg:block text-xs text-sky-200/90 leading-snug max-w-[145px]">
                เดินด้วย WASD / ลูกศร หรือคลิกบนพื้น · กด Space ดูดวัตถุ
              </div>
            </div>

            {/* Stage-Specific Interactive Controls */}
            <div className="flex-1 flex flex-wrap items-center justify-center gap-2.5">
              {activeZoneId === 1 && (
                <>
                  <div className="text-xs sm:text-sm text-slate-200 text-center sm:text-left">
                    {nearObject ? (
                      <span>
                        อยู่ใกล้วัตถุ:{' '}
                        <strong className="text-amber-300 font-display">{nearObject.name}</strong>
                      </span>
                    ) : (
                      <span>เดินเข้าใกล้หรือคลิกวัตถุรอบลาน แล้วกดปล่อยพลังแม่เหล็ก</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={onTriggerPulse}
                    className="btn-3d inline-flex items-center gap-2 px-5 py-3 text-sm font-display font-bold rounded-xl bg-pink-500 hover:bg-pink-400 border-b-4 border-pink-700 text-white shadow-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Magnet className="w-5 h-5" />
                    ปล่อยพลังแม่เหล็ก
                  </button>
                </>
              )}

              {activeZoneId === 2 && (
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={onToggleStage2BridgePole}
                    className={`btn-3d px-4 py-2.5 text-xs sm:text-sm font-display font-semibold rounded-xl border-b-4 transition-colors whitespace-nowrap cursor-pointer ${
                      stage2BridgeSolved
                        ? 'bg-emerald-400 border-emerald-700 text-slate-950'
                        : 'bg-orange-400 hover:bg-orange-300 border-orange-700 text-slate-950'
                    }`}
                  >
                    สลักสะพาน (ฐาน N) · รถขั้ว {stage2MovablePole}{' '}
                    {stage2BridgeSolved ? '— ดึงดูดแล้ว!' : '— คลิกสลับขั้ว'}
                  </button>

                  <button
                    type="button"
                    onClick={onToggleStage2BoulderPole}
                    className={`btn-3d px-4 py-2.5 text-xs sm:text-sm font-display font-semibold rounded-xl border-b-4 transition-colors whitespace-nowrap cursor-pointer ${
                      stage2BoulderSolved
                        ? 'bg-emerald-400 border-emerald-700 text-slate-950'
                        : 'bg-violet-500 hover:bg-violet-400 border-violet-800 text-white'
                    }`}
                  >
                    ก้อนหิน (ฐาน N) · หินขั้ว {stage2BoulderPole}{' '}
                    {stage2BoulderSolved ? '— ผลักพ้นทางแล้ว!' : '— คลิกสลับขั้ว'}
                  </button>
                </div>
              )}

              {activeZoneId === 3 && (
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={onToggleStage3FieldLines}
                    className={`btn-3d inline-flex items-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-display font-semibold rounded-xl border-b-4 transition-colors whitespace-nowrap cursor-pointer ${
                      stage3ShowFieldLines
                        ? 'bg-emerald-400 border-emerald-700 text-slate-950'
                        : 'bg-violet-500 hover:bg-violet-400 border-violet-800 text-white'
                    }`}
                  >
                    <Eye className="w-4 h-4" />
                    {stage3ShowFieldLines ? 'ซ่อนเส้นสนามแม่เหล็ก' : 'ดูเส้นสนามแม่เหล็ก 3 มิติ'}
                  </button>

                  <div className="flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-indigo-900 border-2 border-emerald-400/60">
                    <label
                      htmlFor="stage3-power"
                      className="text-xs sm:text-sm font-medium text-white whitespace-nowrap"
                    >
                      กำลังแม่เหล็ก:{' '}
                      <span className="font-mono-tabular font-bold text-emerald-300">
                        {stage3MagnetPower}%
                      </span>
                    </label>
                    <input
                      id="stage3-power"
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={stage3MagnetPower}
                      onChange={(e) => onChangeStage3Power(Number(e.target.value))}
                      className="w-24 sm:w-32 accent-emerald-400 cursor-pointer"
                    />
                  </div>
                </div>
              )}

              {activeZoneId === 4 && (
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <div className="flex items-center gap-2.5 px-4 py-2 rounded-xl bg-indigo-900 border-2 border-amber-400/70">
                    <Compass className="w-5 h-5 text-amber-300 shrink-0" />
                    <label
                      htmlFor="compass-angle"
                      className="text-xs sm:text-sm font-medium text-white whitespace-nowrap"
                    >
                      มุมเข็มทิศ:{' '}
                      <span className="font-mono-tabular font-bold text-amber-300">
                        {compassAngleDeg}° {compassAligned ? '(ตรงทิศเหนือ N!)' : '(ปรับให้ใกล้ 0°)'}
                      </span>
                    </label>
                    <input
                      id="compass-angle"
                      type="range"
                      min={-180}
                      max={180}
                      step={2}
                      value={compassAngleDeg}
                      onChange={(e) => onChangeCompassAngle(Number(e.target.value))}
                      className="w-28 sm:w-36 accent-amber-400 cursor-pointer"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Big Tactile Quiz Trigger */}
            <div className="shrink-0">
              <button
                type="button"
                onClick={() => onOpenQuiz(activeZoneId)}
                className={`btn-3d inline-flex items-center gap-2 px-5 py-3 text-sm font-display font-bold rounded-xl border-b-4 transition-colors whitespace-nowrap cursor-pointer ${
                  canTakeQuiz
                    ? 'bg-amber-400 hover:bg-amber-300 border-amber-600 text-slate-950 shadow-lg'
                    : 'bg-indigo-700 hover:bg-indigo-600 border-indigo-900 text-white'
                }`}
              >
                <GraduationCap className="w-5 h-5" />
                ตอบคำถามด่าน {activeZoneId}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
