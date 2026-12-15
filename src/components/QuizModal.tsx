import React, { useState } from 'react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  ClipboardList,
  Heart,
  Sparkles,
  Star,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';
import { MISSION_STAGES, STAGE_QUIZZES } from '../data/magnetCurriculum';
import { MissionId } from '../types/game';
import { gameAudio } from '../utils/soundEffects';
import { QuizVisual3D } from './QuizVisual3D';

export interface QuizCompletionResult {
  stageId: MissionId;
  stars: number;
  scoreEarned: number;
  correctCount: number;
  wrongCount: number;
  totalQuestions: number;
}

interface QuizModalProps {
  stageId: MissionId;
  soundEnabled: boolean;
  onComplete: (result: QuizCompletionResult) => void;
  onOpenTeacherDashboardAfterComplete?: (result: QuizCompletionResult) => void;
  onClose: () => void;
}

const OPTION_LETTERS = ['ก', 'ข', 'ค', 'ง'];

export const QuizModal: React.FC<QuizModalProps> = ({
  stageId,
  soundEnabled,
  onComplete,
  onOpenTeacherDashboardAfterComplete,
  onClose,
}) => {
  const stage = MISSION_STAGES.find((s) => s.id === stageId)!;
  const questions = STAGE_QUIZZES[stageId] ?? [];

  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [hearts, setHearts] = useState(3);
  const [finished, setFinished] = useState(false);

  const currentQ = questions[currentIdx];

  const handleSelectOption = (optIdx: number) => {
    if (selectedOption !== null) return;
    setSelectedOption(optIdx);
    if (optIdx === currentQ.correctIndex) {
      setCorrectCount((c) => c + 1);
      gameAudio.correct(soundEnabled);
    } else {
      setHearts((h) => Math.max(1, h - 1));
      gameAudio.wrong(soundEnabled);
    }
  };

  const handleNext = () => {
    if (currentIdx + 1 < questions.length) {
      setCurrentIdx((i) => i + 1);
      setSelectedOption(null);
    } else {
      setFinished(true);
      gameAudio.victory(soundEnabled);
    }
  };

  const starsEarned =
    correctCount >= questions.length ? 3 : correctCount >= 2 ? 2 : 1;
  const scoreEarned = correctCount * 100 + starsEarned * 50;
  const wrongCount = Math.max(0, questions.length - correctCount);
  const completionResult: QuizCompletionResult = {
    stageId,
    stars: starsEarned,
    scoreEarned,
    correctCount,
    wrongCount,
    totalQuestions: questions.length,
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quiz-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 overflow-y-auto"
    >
      <div className="w-full max-w-2xl rounded-3xl bg-indigo-950 border-2 border-amber-400/70 shadow-2xl p-5 sm:p-7 text-slate-100">
        {!finished ? (
          <>
            {/* Science Game Show Header */}
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-indigo-800">
              <div>
                <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
                  <span className="text-sky-300">{stage.title}</span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-pink-300">
                    {[1, 2, 3].map((h) => (
                      <Heart
                        key={h}
                        className={`w-4 h-4 ${
                          h <= hearts
                            ? 'fill-pink-500 text-pink-400'
                            : 'text-indigo-800'
                        }`}
                      />
                    ))}
                  </span>
                </div>
                <h2
                  id="quiz-modal-title"
                  className="mt-1 font-display text-xl sm:text-2xl font-bold text-white"
                >
                  เกมตอบปัญหาวิทยาศาสตร์ · ข้อที่ {currentIdx + 1} / {questions.length}
                </h2>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="ปิดแบบทดสอบ"
                className="btn-3d p-2.5 rounded-xl bg-indigo-900 hover:bg-indigo-800 border border-indigo-700 text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Live 3D Science Illustration */}
            <div className="mt-4">
              <QuizVisual3D stageId={stageId} />
            </div>

            {/* Question & Game-Show Options */}
            <div className="mt-4">
              <p className="font-display text-base sm:text-lg font-semibold text-white leading-relaxed">
                {currentQ.question}
              </p>

              <div className="mt-4 grid grid-cols-1 gap-2.5">
                {currentQ.options.map((opt, idx) => {
                  const isPicked = selectedOption === idx;
                  const isCorrect = idx === currentQ.correctIndex;
                  const revealed = selectedOption !== null;

                  let styleClass =
                    'bg-indigo-900/80 border-indigo-700 border-b-4 text-white hover:bg-indigo-800 hover:border-sky-400';
                  if (revealed) {
                    if (isCorrect) {
                      styleClass =
                        'bg-emerald-900/90 border-emerald-400 border-b-4 text-emerald-50';
                    } else if (isPicked && !isCorrect) {
                      styleClass =
                        'bg-rose-900/90 border-rose-400 border-b-4 text-rose-50';
                    } else {
                      styleClass =
                        'bg-indigo-950/70 border-indigo-900 border-b-2 text-slate-400';
                    }
                  }

                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={revealed}
                      onClick={() => handleSelectOption(idx)}
                      className={`btn-3d w-full text-left px-4 py-3.5 rounded-2xl border-2 text-sm sm:text-base font-medium transition-colors flex items-center justify-between gap-3 ${
                        revealed ? 'cursor-default' : 'cursor-pointer'
                      } ${styleClass}`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="w-8 h-8 rounded-xl bg-indigo-950/80 border border-indigo-600 flex items-center justify-center font-display font-bold text-amber-300 shrink-0">
                          {OPTION_LETTERS[idx]}
                        </span>
                        <span>{opt}</span>
                      </div>
                      {revealed && isCorrect && (
                        <CheckCircle2 className="w-6 h-6 text-emerald-300 shrink-0" />
                      )}
                      {revealed && isPicked && !isCorrect && (
                        <XCircle className="w-6 h-6 text-rose-300 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              {selectedOption !== null && (
                <div className="mt-4 p-4 rounded-2xl bg-indigo-900 border-2 border-sky-400/60 space-y-3">
                  <div className="flex items-center gap-2 text-sm font-display font-bold text-amber-300">
                    <Sparkles className="w-4 h-4" />
                    {selectedOption === currentQ.correctIndex
                      ? 'ถูกต้อง! เยี่ยมมากเลยนักวิทยาศาสตร์น้อย'
                      : 'ไม่เป็นไรนะ มาดูคำอธิบายวิทยาศาสตร์กัน'}
                  </div>
                  <p className="text-xs sm:text-sm text-sky-100 leading-relaxed">
                    {currentQ.explanation}
                  </p>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleNext}
                      className="btn-3d inline-flex items-center gap-2 px-6 py-3 text-sm sm:text-base font-display font-bold rounded-xl bg-amber-400 hover:bg-amber-300 border-b-4 border-amber-600 text-slate-950 cursor-pointer"
                    >
                      {currentIdx + 1 < questions.length ? 'ข้อถัดไป' : 'ดูรางวัลและสรุปคะแนน'}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          /* Celebratory Reward & Score Summary Screen */
          <div className="py-5 text-center space-y-5">
            <div className="mx-auto w-20 h-20 rounded-3xl bg-amber-400/20 border-2 border-amber-400 flex items-center justify-center shadow-lg">
              <Trophy className="w-10 h-10 text-amber-300" />
            </div>

            <div>
              <div className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-emerald-300">
                <Award className="w-4 h-4" />
                <span>ภารกิจสำเร็จ! ปลดล็อกรางวัลประจำด่านแล้ว</span>
              </div>
              <h2 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-white">
                ยินดีด้วย! ผ่าน{stage.title}
              </h2>
            </div>

            <div className="flex items-center justify-center gap-3">
              {[1, 2, 3].map((s) => (
                <Star
                  key={s}
                  className={`w-11 h-11 ${
                    s <= starsEarned
                      ? 'text-amber-400 fill-amber-400'
                      : 'text-indigo-800'
                  }`}
                />
              ))}
            </div>

            <div className="grid grid-cols-3 gap-3 max-w-md mx-auto">
              <div className="p-3 rounded-2xl bg-indigo-900/90 border border-indigo-700">
                <div className="text-xs text-sky-200">ตอบถูก</div>
                <div className="mt-1 font-mono-tabular text-lg font-bold text-emerald-300">
                  {correctCount}/{questions.length} ข้อ
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-indigo-900/90 border border-indigo-700">
                <div className="text-xs text-sky-200">หัวใจคงเหลือ</div>
                <div className="mt-1 font-mono-tabular text-lg font-bold text-pink-300">
                  {hearts}/3 ดวง
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-indigo-900/90 border border-indigo-700">
                <div className="text-xs text-sky-200">คะแนนที่ได้</div>
                <div className="mt-1 font-mono-tabular text-lg font-bold text-amber-300">
                  +{scoreEarned}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => onComplete(completionResult)}
                className="btn-3d w-full sm:w-auto px-8 py-3.5 text-base font-display font-bold rounded-2xl bg-emerald-400 hover:bg-emerald-300 border-b-4 border-emerald-700 text-slate-950 shadow-xl cursor-pointer"
              >
                {stageId === 4 ? 'รับรางวัลและดูสรุปคะแนน' : 'รับรางวัลและไปด่านถัดไป'}
              </button>

              {stageId === 4 && onOpenTeacherDashboardAfterComplete && (
                <button
                  type="button"
                  onClick={() => onOpenTeacherDashboardAfterComplete(completionResult)}
                  className="btn-3d w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm font-display font-bold rounded-2xl bg-sky-400 hover:bg-sky-300 border-b-4 border-sky-700 text-slate-950 shadow-xl cursor-pointer"
                >
                  <ClipboardList className="w-4 h-4" />
                  ดูรายงานผลสำหรับครู
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
