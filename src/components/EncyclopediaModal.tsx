import React from 'react';
import { BookOpen, CheckCircle2, HelpCircle, Magnet, X, XCircle } from 'lucide-react';
import { MAGNETIC_OBJECTS } from '../data/magnetCurriculum';

interface EncyclopediaModalProps {
  discoveredIds: string[];
  onClose: () => void;
}

export const EncyclopediaModal: React.FC<EncyclopediaModalProps> = ({
  discoveredIds,
  onClose,
}) => {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ency-modal-title"
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-slate-950/75"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl rounded-3xl bg-indigo-950 border-2 border-emerald-400/70 shadow-2xl p-6 text-slate-100 max-h-[88vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-indigo-800">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-300">
              <BookOpen className="w-4 h-4" />
              <span>คลังความรู้วิทยาศาสตร์ ป.3</span>
            </div>
            <h2 id="ency-modal-title" className="mt-1 font-display text-2xl font-bold text-white">
              สมุดบันทึกนักสำรวจ ({discoveredIds.length}/{MAGNETIC_OBJECTS.length} ชิ้น)
            </h2>
            <p className="mt-1 text-xs text-sky-200">
              วัตถุที่คุณทดลองใช้พลังแม่เหล็กในโลก 3 มิติจะถูกบันทึกไว้ที่นี่โดยอัตโนมัติ
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดสมุดบันทึก"
            className="btn-3d p-2.5 rounded-xl bg-indigo-900 hover:bg-indigo-800 border border-indigo-700 text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {MAGNETIC_OBJECTS.map((item) => {
            const found = discoveredIds.includes(item.id);
            return (
              <div
                key={item.id}
                className={`p-4 rounded-2xl border-2 ${
                  found
                    ? item.isMagnetic
                      ? 'bg-emerald-950/60 border-emerald-400/60'
                      : 'bg-indigo-900/70 border-pink-400/50'
                    : 'bg-slate-900/60 border-indigo-900 opacity-70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Magnet
                      className={`w-4 h-4 ${
                        found
                          ? item.isMagnetic
                            ? 'text-emerald-300'
                            : 'text-pink-300'
                          : 'text-slate-500'
                      }`}
                    />
                    <h3 className="font-display text-sm sm:text-base font-bold text-white">
                      {found ? item.name : 'วัตถุปริศนา (ยังไม่พบ)'}
                    </h3>
                  </div>

                  {found ? (
                    item.isMagnetic ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300">
                        <CheckCircle2 className="w-4 h-4" />
                        สารแม่เหล็ก
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-pink-300">
                        <XCircle className="w-4 h-4" />
                        ไม่ใช่สารแม่เหล็ก
                      </span>
                    )
                  ) : (
                    <HelpCircle className="w-4 h-4 text-slate-500" />
                  )}
                </div>

                {found ? (
                  <>
                    <div className="mt-1.5 text-xs font-medium text-amber-300">
                      {item.materialLabel}
                    </div>
                    <p className="mt-1.5 text-xs sm:text-sm text-sky-100 leading-relaxed">
                      {item.fact}
                    </p>
                  </>
                ) : (
                  <p className="mt-2 text-xs text-slate-400">
                    เดินสำรวจที่ด่าน 1 (หุบเขาสารแม่เหล็ก) แล้วคลิกหรือกดปล่อยพลังแม่เหล็กเพื่อทดสอบ
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
