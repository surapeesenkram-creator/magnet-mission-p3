import React from 'react';
import { Award, CheckCircle2, ClipboardList, Compass, Magnet, Sparkles, Star, Trophy, X } from 'lucide-react';
import { MAGNETIC_OBJECTS, MISSION_STAGES } from '../data/magnetCurriculum';
import { PlayerSaveData } from '../types/game';

interface RewardsModalProps {
  saveData: PlayerSaveData;
  onClose: () => void;
  onOpenTeacherDashboard: () => void;
}

export const RewardsModal: React.FC<RewardsModalProps> = ({
  saveData,
  onClose,
  onOpenTeacherDashboard,
}) => {
  const totalStars = Object.values(saveData.starsByStage).reduce((a, b) => a + b, 0);

  const badges = [
    {
      id: 'badge-1',
      title: 'นักแยกสารแม่เหล็ก',
      desc: 'ทดสอบวัตถุครบ 4 ชิ้นในหุบเขาสารแม่เหล็ก',
      unlocked: saveData.discoveredObjectIds.length >= 4,
      icon: Magnet,
      color: 'text-pink-300 border-pink-400/60 bg-pink-950/50',
    },
    {
      id: 'badge-2',
      title: 'ผู้พิชิตขั้ว N-S',
      desc: 'ผ่านด่านที่ 2 สะพานสองขั้ว N-S',
      unlocked: saveData.completedStages.includes(2),
      icon: Sparkles,
      color: 'text-sky-300 border-sky-400/60 bg-sky-950/50',
    },
    {
      id: 'badge-3',
      title: 'เจ้าแห่งสนามแม่เหล็ก',
      desc: 'ผ่านด่านที่ 3 ถ้ำสนามแม่เหล็ก',
      unlocked: saveData.completedStages.includes(3),
      icon: Award,
      color: 'text-emerald-300 border-emerald-400/60 bg-emerald-950/50',
    },
    {
      id: 'badge-4',
      title: 'อัจฉริยะเข็มทิศโลก',
      desc: 'ผ่านครบทั้ง 4 ด่านในโลกแม่เหล็ก',
      unlocked: saveData.completedStages.includes(4),
      icon: Compass,
      color: 'text-amber-300 border-amber-400/60 bg-amber-950/50',
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rewards-modal-title"
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-slate-950/75"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-3xl bg-indigo-950 border-2 border-violet-400/70 shadow-2xl p-6 text-slate-100 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-indigo-800">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-400/20 border border-amber-400 flex items-center justify-center">
              <Trophy className="w-6 h-6 text-amber-300" />
            </div>
            <div>
              <h2 id="rewards-modal-title" className="font-display text-xl font-bold text-white">
                สรุปคะแนนและรางวัลของ {saveData.playerName || 'นักสำรวจ'}
              </h2>
              <p className="text-xs text-sky-200">
                ความสำเร็จจากการผจญภัยวิทยาศาสตร์โลกแม่เหล็ก ป.3
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้ารางวัล"
            className="btn-3d p-2.5 rounded-xl bg-indigo-900 hover:bg-indigo-800 border border-indigo-700 text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary KPIs */}
        <div className="mt-5 grid grid-cols-3 gap-3">
          <div className="p-4 rounded-2xl bg-indigo-900/75 border border-indigo-700 text-center">
            <div className="text-xs text-sky-200">คะแนนรวม</div>
            <div className="mt-1 font-mono-tabular text-2xl font-bold text-amber-300">
              {saveData.totalScore.toLocaleString()}
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-indigo-900/75 border border-indigo-700 text-center">
            <div className="text-xs text-sky-200">ดาวสะสม</div>
            <div className="mt-1 font-mono-tabular text-2xl font-bold text-yellow-300 flex items-center justify-center gap-1">
              <Star className="w-5 h-5 fill-amber-400 text-amber-400" />
              {totalStars}/12
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-indigo-900/75 border border-indigo-700 text-center">
            <div className="text-xs text-sky-200">วัตถุที่สำรวจ</div>
            <div className="mt-1 font-mono-tabular text-2xl font-bold text-emerald-300">
              {saveData.discoveredObjectIds.length}/{MAGNETIC_OBJECTS.length}
            </div>
          </div>
        </div>

        {/* Stage Stars */}
        <div className="mt-5 space-y-2">
          <div className="text-xs font-semibold text-sky-200">ดาวประจำแต่ละด่าน</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {MISSION_STAGES.map((st) => {
              const stars = saveData.starsByStage[st.id] ?? 0;
              return (
                <div
                  key={st.id}
                  className="px-4 py-3 rounded-xl bg-indigo-900/60 border border-indigo-800 flex items-center justify-between gap-2"
                >
                  <span className="text-xs font-medium text-white truncate">{st.title}</span>
                  <div className="flex items-center gap-0.5 shrink-0">
                    {[1, 2, 3].map((s) => (
                      <Star
                        key={s}
                        className={`w-4 h-4 ${
                          s <= stars
                            ? 'text-amber-400 fill-amber-400'
                            : 'text-indigo-800'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Badges */}
        <div className="mt-5 space-y-2.5">
          <div className="text-xs font-semibold text-sky-200">เหรียญเกียรติยศนักสำรวจ</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {badges.map((b) => {
              const Icon = b.icon;
              return (
                <div
                  key={b.id}
                  className={`p-3.5 rounded-2xl border-2 flex items-start gap-3 ${
                    b.unlocked
                      ? b.color
                      : 'bg-slate-900/60 border-indigo-900 text-slate-500 opacity-65'
                  }`}
                >
                  <Icon className="w-6 h-6 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-sm font-display font-bold text-white">
                      <span className="truncate">{b.title}</span>
                      {b.unlocked && <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />}
                    </div>
                    <p className="mt-0.5 text-xs opacity-90">{b.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Teacher Report Footer */}
        <div className="mt-6 pt-4 border-t border-indigo-800 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-xs text-sky-200 text-center sm:text-left">
            {saveData.completedStages.includes(4)
              ? 'นักเรียนทำภารกิจครบทั้ง 4 ด่านแล้ว สามารถเปิดดูรายงานคะแนนสำหรับครูได้ทันที'
              : 'ผลการทำแบบทดสอบทุกด่านจะถูกบันทึกไว้ในหน้ารายงานผลสำหรับครู'}
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenTeacherDashboard();
            }}
            className="btn-3d w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-display font-bold rounded-xl bg-sky-400 hover:bg-sky-300 border-b-4 border-sky-700 text-slate-950 shadow-lg cursor-pointer whitespace-nowrap shrink-0"
          >
            <ClipboardList className="w-4 h-4" />
            ดูรายงานผลสำหรับครู
          </button>
        </div>
      </div>
    </div>
  );
};
