import { User } from 'firebase/auth';
import React from 'react';
import {
  ClipboardList,
  Cloud,
  Compass,
  Heart,
  LogIn,
  LogOut,
  Magnet,
  Map,
  Play,
  RotateCcw,
  Sparkles,
  Star,
} from 'lucide-react';
import { ExplorerAvatarId, PlayerSaveData } from '../types/game';
import { HomeHeroCanvas3D } from './HomeHeroCanvas3D';

interface StartScreenProps {
  saveData: PlayerSaveData;
  hasSaved: boolean;
  firebaseUser: User | null;
  cloudSyncBusy: boolean;
  cloudSyncStatus: string | null;
  classroomCheck: {
    valid: boolean;
    code: string;
    message: string;
  } | null;
  onVerifyClassroomCode: (code: string) => void;
  onChangeClassCode: (code: string) => void;
  onSignInCloud: () => void;
  onSignOutCloud: () => void;
  onChangeName: (name: string) => void;
  onChangeAvatar: (avatar: ExplorerAvatarId) => void;
  onStartGame: () => void;
  onResetAndStart: () => void;
  onOpenTeacherDashboard: () => void;
}

export const StartScreen: React.FC<StartScreenProps> = ({
  saveData,
  hasSaved,
  firebaseUser,
  cloudSyncBusy,
  cloudSyncStatus,
  classroomCheck,
  onVerifyClassroomCode,
  onChangeClassCode,
  onSignInCloud,
  onSignOutCloud,
  onChangeName,
  onChangeAvatar,
  onStartGame,
  onResetAndStart,
  onOpenTeacherDashboard,
}) => {
  const totalStars = Object.values(saveData.starsByStage).reduce((a, b) => a + b, 0);

  return (
    <div className="absolute inset-0 z-20 overflow-y-auto overflow-x-hidden bg-gradient-to-b from-blue-950/32 via-transparent to-fuchsia-950/35">
      {/* Vivid Neon Sparkle & Shooting Star Layer (compositor-only, non-interactive) */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div
          className="animate-shooting-star absolute top-10 left-[12%] h-1.5 w-32 rounded-full bg-gradient-to-r from-transparent via-cyan-300 to-yellow-200 opacity-0"
          style={{ transformOrigin: 'left center', rotate: '24deg' }}
        />
        <div
          className="animate-shooting-star absolute top-24 right-[18%] h-1.5 w-28 rounded-full bg-gradient-to-r from-transparent via-fuchsia-400 to-white opacity-0"
          style={{ animationDelay: '3.1s', rotate: '22deg' }}
        />

        <svg
          viewBox="0 0 24 24"
          className="animate-twinkle absolute top-14 left-[7%] w-7 h-7 text-yellow-300 drop-shadow-[0_0_10px_rgba(250,204,21,0.9)]"
        >
          <path
            fill="currentColor"
            d="M12 1L14.6 9.4L23 12L14.6 14.6L12 23L9.4 14.6L1 12L9.4 9.4Z"
          />
        </svg>
        <svg
          viewBox="0 0 24 24"
          className="animate-twinkle absolute top-20 right-[9%] w-7 h-7 text-pink-400 drop-shadow-[0_0_10px_rgba(236,72,153,0.9)]"
          style={{ animationDelay: '1.1s' }}
        >
          <path
            fill="currentColor"
            d="M12 1L14.6 9.4L23 12L14.6 14.6L12 23L9.4 14.6L1 12L9.4 9.4Z"
          />
        </svg>
        <svg
          viewBox="0 0 24 24"
          className="animate-twinkle absolute bottom-20 left-[15%] w-6 h-6 text-cyan-300 drop-shadow-[0_0_10px_rgba(34,211,238,0.9)]"
          style={{ animationDelay: '2.0s' }}
        >
          <path
            fill="currentColor"
            d="M12 1L14.6 9.4L23 12L14.6 14.6L12 23L9.4 14.6L1 12L9.4 9.4Z"
          />
        </svg>
        <svg
          viewBox="0 0 24 24"
          className="animate-twinkle absolute bottom-16 right-[12%] w-6 h-6 text-green-400 drop-shadow-[0_0_10px_rgba(74,222,128,0.9)]"
          style={{ animationDelay: '0.6s' }}
        >
          <path
            fill="currentColor"
            d="M12 1L14.6 9.4L23 12L14.6 14.6L12 23L9.4 14.6L1 12L9.4 9.4Z"
          />
        </svg>
      </div>

      {/* Main Responsive Container */}
      <div className="relative min-h-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 flex flex-col justify-center">
        {/* Top Glowing Neon Pop Title Zone */}
        <header className="text-center max-w-3xl mx-auto">
          <div className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-cyan-200 drop-shadow-[0_2px_8px_rgba(15,23,42,0.95)]">
            <Sparkles className="w-4 h-4 text-yellow-300 shrink-0" />
            <span>เกมผจญภัยวิทยาศาสตร์ 3 มิติ</span>
            <span aria-hidden="true">·</span>
            <span>ชั้นประถมศึกษาปีที่ 3</span>
          </div>

          <h1 className="mt-2 font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight home-title-3d leading-tight">
            ภารกิจพิชิตโลกแม่เหล็ก
          </h1>

          <p className="mt-2.5 text-sm sm:text-base font-semibold text-white max-w-2xl mx-auto leading-relaxed drop-shadow-[0_2px_10px_rgba(15,23,42,0.95)]">
            ทะยานสู่เกาะพลังงานแม่เหล็ก 3 มิติสุดล้ำ ทดลองดูดวัตถุปริศนา ไขรหัสขั้ว N–S
            และพิชิตภารกิจวิทยาศาสตร์ทั้ง 4 ด่าน
          </p>
        </header>

        {/* Main 2-Column Interactive Neon Showcase + Control Deck */}
        <div className="mt-5 lg:mt-6 grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-7 items-center">
          {/* Left Column: Vivid Neon 3D Explorer & Energy Lab Stage */}
          <div className="lg:col-span-5 relative flex flex-col items-center">
            <div className="relative w-full rounded-[32px] bg-gradient-to-b from-blue-900/82 via-violet-900/82 to-fuchsia-900/82 border-2 border-cyan-400 shadow-[0_0_40px_rgba(34,211,238,0.45)] p-3 sm:p-4 overflow-hidden">
              {/* Floating Saturated N-S Magnet & Molecule Decor */}
              <div
                className="animate-float-gentle pointer-events-none absolute top-3 left-3 z-10 flex items-center gap-1.5 rounded-xl bg-slate-950/90 px-3 py-1.5 shadow-[0_0_14px_rgba(236,72,153,0.5)] border border-pink-400"
                aria-hidden="true"
              >
                <span className="inline-flex items-center overflow-hidden rounded-md text-[11px] font-bold text-white">
                  <span className="bg-rose-500 px-1.5 py-0.5">N</span>
                  <span className="bg-cyan-500 px-1.5 py-0.5">S</span>
                </span>
                <span className="text-xs font-display font-bold text-yellow-300">พลังแม่เหล็ก</span>
              </div>

              <div
                className="animate-float-gentle pointer-events-none absolute top-3 right-3 z-10 flex items-center gap-1.5 rounded-xl bg-slate-950/90 px-3 py-1.5 shadow-[0_0_14px_rgba(74,222,128,0.45)] border border-green-400"
                style={{ animationDelay: '1.2s' }}
                aria-hidden="true"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4 text-green-400">
                  <circle cx="12" cy="12" r="3.2" fill="#facc15" />
                  <circle cx="5" cy="7" r="2.2" fill="#22d3ee" />
                  <circle cx="19" cy="7" r="2.2" fill="#ec4899" />
                  <circle cx="12" cy="20" r="2.2" fill="#4ade80" />
                  <path
                    stroke="currentColor"
                    strokeWidth="1.6"
                    d="M9.5 10.2L6.8 8.3M14.5 10.2L17.2 8.3M12 15.2V17.8"
                  />
                </svg>
                <span className="text-xs font-display font-bold text-cyan-300">แล็บ 3 มิติ</span>
              </div>

              {/* Live 3D Explorer Character + Neon Rings + Orbs + Props */}
              <HomeHeroCanvas3D avatar={saveData.avatar} />

              {/* Explorer Character Bar */}
              <div className="mt-1 flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-slate-950/90 border border-cyan-400/70 text-xs sm:text-sm text-white">
                <span className="font-display font-bold truncate text-yellow-300">
                  {saveData.avatar === 'nat'
                    ? 'นักสำรวจพลังฟ้า'
                    : 'นักสำรวจพลังชมพู'}
                </span>
                <span className="text-xs font-bold text-green-400 whitespace-nowrap shrink-0">
                  พร้อมลุย!
                </span>
              </div>
            </div>
          </div>

          {/* Right Column: High-Contrast Electric Blue & Vivid Purple Setup Card */}
          <div className="lg:col-span-7 rounded-[32px] bg-gradient-to-br from-blue-950/95 via-indigo-950/95 to-purple-950/95 border-2 border-cyan-400 shadow-[0_0_45px_rgba(236,72,153,0.38)] p-5 sm:p-7 text-white">
            {/* 3 Highly Saturated Science Feature Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
              <div className="p-3.5 rounded-2xl bg-gradient-to-br from-pink-600 to-fuchsia-700 border-2 border-pink-300 shadow-lg flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-yellow-300 text-slate-950 flex items-center justify-center shrink-0 shadow">
                  <Magnet className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-display text-sm font-bold text-white">สารแม่เหล็ก</div>
                  <div className="mt-0.5 text-xs text-pink-50 leading-snug">
                    ดูดแยกวัตถุปริศนาในหุบเขามหัศจรรย์
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-gradient-to-br from-cyan-500 to-blue-700 border-2 border-cyan-300 shadow-lg flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-white text-blue-700 flex items-center justify-center shrink-0 shadow">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-display text-sm font-bold text-white">ขั้ว N และ S</div>
                  <div className="mt-0.5 text-xs text-cyan-50 leading-snug">
                    ขั้วต่างกันดูดกัน ขั้วเหมือนกันผลักกัน
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-gradient-to-br from-emerald-500 to-green-700 border-2 border-green-300 shadow-lg flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-yellow-300 text-emerald-950 flex items-center justify-center shrink-0 shadow">
                  <Compass className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-display text-sm font-bold text-white">สนามแม่เหล็ก</div>
                  <div className="mt-0.5 text-xs text-emerald-50 leading-snug">
                    แรงไม่สัมผัสและเข็มทิศแม่เหล็กโลก
                  </div>
                </div>
              </div>
            </div>

            {/* Student Name, Classroom Code & Saturated Neon Character Picker */}
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 sm:p-5 rounded-2xl bg-indigo-950/90 border-2 border-violet-500/80">
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="player-name-input"
                    className="block font-display text-sm font-bold text-yellow-300 mb-1.5"
                  >
                    ชื่อนักวิทยาศาสตร์น้อย
                  </label>
                  <input
                    id="player-name-input"
                    type="text"
                    maxLength={40}
                    value={saveData.playerName}
                    onChange={(e) => onChangeName(e.target.value)}
                    placeholder="กรอกชื่อเล่น เช่น ด.ช.ณัฐ ป.3/1"
                    className="w-full px-4 py-2.5 text-sm sm:text-base font-semibold rounded-xl bg-slate-950 border-2 border-cyan-400 text-white placeholder:text-slate-400 shadow-inner focus:outline-none focus:border-yellow-300 focus:ring-2 focus:ring-yellow-300/40"
                  />
                </div>

                <div>
                  <label
                    htmlFor="class-code-input"
                    className="block font-display text-xs sm:text-sm font-bold text-cyan-300 mb-1"
                  >
                    รหัสห้องเรียนจากครู (สำหรับส่งคะแนนกลาง)
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="class-code-input"
                      type="text"
                      maxLength={20}
                      value={saveData.classCode ?? ''}
                      onChange={(e) => onChangeClassCode(e.target.value)}
                      placeholder="เช่น P3-1"
                      className="flex-1 min-w-0 px-3 py-2 text-sm font-mono-tabular font-bold uppercase rounded-xl bg-slate-950 border-2 border-violet-400 text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-300"
                    />
                    <button
                      type="button"
                      disabled={cloudSyncBusy || !(saveData.classCode ?? '').trim()}
                      onClick={() => onVerifyClassroomCode(saveData.classCode ?? '')}
                      className="px-3 py-2 text-xs font-display font-bold rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      ตรวจรหัส
                    </button>
                  </div>
                  {classroomCheck && (
                    <p
                      className={`mt-1 text-[11px] font-medium ${
                        classroomCheck.valid ? 'text-green-300' : 'text-amber-300'
                      }`}
                    >
                      {classroomCheck.message}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <div className="font-display text-sm font-bold text-yellow-300 mb-2">
                  เลือกตัวละครนักสำรวจ 3 มิติ
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => onChangeAvatar('nat')}
                    aria-pressed={saveData.avatar === 'nat'}
                    className={`btn-3d px-3 py-3 text-xs sm:text-sm font-display font-bold rounded-xl border-b-4 transition-all cursor-pointer whitespace-nowrap ${
                      saveData.avatar === 'nat'
                        ? 'bg-gradient-to-b from-cyan-400 to-blue-600 border-blue-900 text-white shadow-[0_0_20px_rgba(34,211,238,0.65)] ring-2 ring-cyan-200'
                        : 'bg-violet-900 hover:bg-violet-800 border-violet-950 text-cyan-100'
                    }`}
                  >
                    นักสำรวจพลังฟ้า
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeAvatar('minnie')}
                    aria-pressed={saveData.avatar === 'minnie'}
                    className={`btn-3d px-3 py-3 text-xs sm:text-sm font-display font-bold rounded-xl border-b-4 transition-all cursor-pointer whitespace-nowrap ${
                      saveData.avatar === 'minnie'
                        ? 'bg-gradient-to-b from-pink-500 to-fuchsia-600 border-fuchsia-950 text-white shadow-[0_0_20px_rgba(236,72,153,0.65)] ring-2 ring-pink-200'
                        : 'bg-violet-900 hover:bg-violet-800 border-violet-950 text-pink-100'
                    }`}
                  >
                    นักสำรวจพลังชมพู
                  </button>
                </div>
              </div>
            </div>

            {/* Saved Progress Summary */}
            {hasSaved && (
              <div className="mt-4 px-4 py-3 rounded-2xl bg-emerald-950/95 border-2 border-green-400 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-green-100">
                <span className="flex items-center gap-2 font-bold">
                  <Map className="w-4 h-4 text-green-400 shrink-0" />
                  บันทึกเดิมในเครื่อง: ผ่านแล้ว {saveData.completedStages.length}/4 ด่าน
                </span>
                <div className="flex items-center gap-3 font-mono-tabular font-bold">
                  <span className="inline-flex items-center gap-1 text-pink-400">
                    <Heart className="w-4 h-4 fill-pink-500 text-pink-400" /> 3
                  </span>
                  <span className="inline-flex items-center gap-1 text-yellow-300">
                    <Star className="w-4 h-4 fill-yellow-300 text-yellow-300" />
                    {totalStars}/12 ดาว
                  </span>
                  <span className="text-cyan-300">
                    {saveData.totalScore.toLocaleString()} คะแนน
                  </span>
                </div>
              </div>
            )}

            {/* Giant Lemon-Yellow / Bright-Orange Play CTA & Secondary Buttons */}
            <div className="mt-5 space-y-3">
              <button
                type="button"
                onClick={onStartGame}
                className="btn-3d group relative w-full inline-flex items-center justify-center gap-3 px-8 py-4 sm:py-5 text-xl sm:text-2xl font-display font-bold rounded-2xl bg-gradient-to-r from-yellow-300 via-amber-400 to-orange-500 hover:brightness-110 hover:-translate-y-0.5 border-b-[6px] border-orange-700 text-slate-950 shadow-[0_0_32px_rgba(250,204,21,0.65)] cursor-pointer whitespace-nowrap transition-all"
              >
                <span className="w-10 h-10 rounded-xl bg-white/80 flex items-center justify-center shadow transition-transform group-hover:scale-110">
                  <Play className="w-6 h-6 fill-orange-600 text-orange-600 ml-0.5" />
                </span>
                <span>{hasSaved ? 'เล่นต่อจากเดิม' : 'เริ่มเล่นภารกิจโลกแม่เหล็ก'}</span>
              </button>

              <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5">
                {hasSaved && (
                  <button
                    type="button"
                    onClick={onResetAndStart}
                    className="btn-3d w-full sm:flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-display font-bold rounded-xl bg-gradient-to-b from-purple-600 to-violet-800 hover:from-purple-500 hover:to-violet-700 border-b-4 border-purple-950 text-white shadow-lg cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-4 h-4" />
                    เริ่มใหม่ตั้งแต่ด่าน 1
                  </button>
                )}

                <button
                  type="button"
                  onClick={onOpenTeacherDashboard}
                  className="btn-3d w-full sm:flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-display font-bold rounded-xl bg-gradient-to-b from-cyan-400 to-emerald-400 hover:brightness-110 border-b-4 border-teal-800 text-slate-950 shadow-[0_0_18px_rgba(34,211,238,0.45)] cursor-pointer whitespace-nowrap"
                >
                  <ClipboardList className="w-4 h-4" />
                  รายงานผลสำหรับครู
                </button>
              </div>

              {/* Compact Firebase Cloud Sync Bar (Anonymous Student UID ready without Gmail) */}
              <div className="px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-cyan-400/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0 text-cyan-100">
                  <Cloud className="w-4 h-4 text-cyan-300 shrink-0" />
                  <span className="truncate">
                    {firebaseUser
                      ? firebaseUser.isAnonymous
                        ? `ผู้เล่นพร้อมส่งคะแนน (รหัสเครื่อง: ${firebaseUser.uid.slice(0, 8)} · ไม่ต้องใช้ Gmail)`
                        : `เชื่อมต่อบัญชี Google แล้ว (${firebaseUser.email || firebaseUser.displayName})`
                      : 'นักเรียนเล่นได้ทันทีโดยไม่ต้องมี Gmail · บันทึกสำรองในเครื่องอัตโนมัติ'}
                  </span>
                </div>
                {firebaseUser && !firebaseUser.isAnonymous ? (
                  <button
                    type="button"
                    disabled={cloudSyncBusy}
                    onClick={onSignOutCloud}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    ออกจากระบบครู
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={cloudSyncBusy}
                    onClick={onSignInCloud}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    {cloudSyncBusy ? 'กำลังเชื่อมต่อ...' : 'เข้าสู่ระบบครู (Google)'}
                  </button>
                )}
              </div>
              {cloudSyncStatus && (
                <p className="text-[11px] text-cyan-200 px-1">{cloudSyncStatus}</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
