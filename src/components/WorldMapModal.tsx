import React from 'react';
import { CheckCircle2, Compass, Lock, MapPin, Star, X } from 'lucide-react';
import { MISSION_STAGES } from '../data/magnetCurriculum';
import { MissionId, PlayerSaveData } from '../types/game';

interface WorldMapModalProps {
  saveData: PlayerSaveData;
  currentZone: MissionId | null;
  onTravelToStage: (stageId: MissionId) => void;
  onClose: () => void;
}

const STAGE_COLOR_STYLES: Record<
  MissionId,
  { border: string; badge: string; btn: string }
> = {
  1: {
    border: 'border-pink-400/70',
    badge: 'text-pink-300',
    btn: 'bg-pink-500 hover:bg-pink-400 border-pink-700 text-white',
  },
  2: {
    border: 'border-sky-400/70',
    badge: 'text-sky-300',
    btn: 'bg-sky-400 hover:bg-sky-300 border-sky-700 text-slate-950',
  },
  3: {
    border: 'border-emerald-400/70',
    badge: 'text-emerald-300',
    btn: 'bg-emerald-400 hover:bg-emerald-300 border-emerald-700 text-slate-950',
  },
  4: {
    border: 'border-amber-400/70',
    badge: 'text-amber-300',
    btn: 'bg-amber-400 hover:bg-amber-300 border-amber-700 text-slate-950',
  },
};

export const WorldMapModal: React.FC<WorldMapModalProps> = ({
  saveData,
  currentZone,
  onTravelToStage,
  onClose,
}) => {
  const totalStars = Object.values(saveData.starsByStage).reduce((a, b) => a + b, 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="world-map-title"
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-slate-950/75"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl rounded-3xl bg-indigo-950 border-2 border-sky-400/70 shadow-2xl p-6 text-slate-100 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-indigo-800">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-300">
              <Compass className="w-4 h-4" />
              <span>แผนที่ผจญภัย · สะสมแล้ว {totalStars}/12 ดาว</span>
            </div>
            <h2 id="world-map-title" className="mt-1 font-display text-2xl font-bold text-white">
              แผนที่เกาะโลกแม่เหล็ก (4 ด่านภารกิจ)
            </h2>
            <p className="mt-1 text-xs text-sky-200">
              เลือกด่านที่ปลดล็อกแล้วเพื่อเดินทางไปยังพื้นที่ภารกิจบนเกาะ 3 มิติทันที
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดแผนที่"
            className="btn-3d p-2.5 rounded-xl bg-indigo-900 hover:bg-indigo-800 border border-indigo-700 text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          {MISSION_STAGES.map((stage) => {
            const isUnlocked = stage.id <= saveData.unlockedStage;
            const isCompleted = saveData.completedStages.includes(stage.id);
            const isHere = currentZone === stage.id;
            const stars = saveData.starsByStage[stage.id] ?? 0;
            const theme = STAGE_COLOR_STYLES[stage.id];

            return (
              <div
                key={stage.id}
                className={`p-5 rounded-2xl border-2 flex flex-col justify-between gap-4 ${
                  isHere
                    ? `bg-indigo-900/95 ${theme.border} shadow-lg`
                    : isUnlocked
                    ? 'bg-indigo-900/60 border-indigo-700'
                    : 'bg-slate-900/70 border-slate-800 opacity-70'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className={`font-semibold ${theme.badge}`}>
                      0{stage.id}. {stage.zoneName}
                    </span>
                    {isCompleted ? (
                      <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
                        <CheckCircle2 className="w-4 h-4" />
                        ผ่านแล้ว
                      </span>
                    ) : isUnlocked ? (
                      <span className="text-amber-300 font-semibold">พร้อมสำรวจ</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-slate-400">
                        <Lock className="w-3.5 h-3.5" />
                        ล็อกอยู่
                      </span>
                    )}
                  </div>

                  <h3 className="mt-2 font-display text-lg font-bold text-white">
                    {stage.title}
                  </h3>
                  <p className="mt-1 text-xs font-medium text-sky-200 leading-relaxed">
                    หลักการ: {stage.scienceConcept}
                  </p>
                  <p className="mt-1.5 text-xs text-slate-300 leading-relaxed">
                    {stage.objectiveSummary}
                  </p>
                </div>

                <div className="pt-3 border-t border-indigo-800/80 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-1" aria-label={`ได้ ${stars} จาก 3 ดาว`}>
                    {[1, 2, 3].map((s) => (
                      <Star
                        key={s}
                        className={`w-5 h-5 ${
                          s <= stars
                            ? 'text-amber-400 fill-amber-400'
                            : 'text-indigo-800'
                        }`}
                      />
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={!isUnlocked}
                    onClick={() => {
                      onTravelToStage(stage.id);
                      onClose();
                    }}
                    className={`btn-3d inline-flex items-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-display font-bold rounded-xl border-b-4 transition-colors whitespace-nowrap ${
                      isUnlocked
                        ? `${theme.btn} cursor-pointer`
                        : 'bg-slate-800 border-slate-900 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <MapPin className="w-4 h-4" />
                    {isHere ? 'อยู่ที่นี่แล้ว' : 'เดินทางไปด่านนี้'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
