export type GameScreen = 'start' | 'playing';

export type MissionId = 1 | 2 | 3 | 4;

export type ExplorerAvatarId = 'nat' | 'minnie';

export type ObjectShape =
  | 'nail'
  | 'clip'
  | 'coin'
  | 'bolt'
  | 'eraser'
  | 'ruler'
  | 'spoon'
  | 'can';

export interface MagneticObjectData {
  id: string;
  name: string;
  materialLabel: string;
  isMagnetic: boolean;
  stageId: MissionId;
  position: [number, number, number];
  shape: ObjectShape;
  fact: string;
}

export interface MissionStageInfo {
  id: MissionId;
  title: string;
  zoneName: string;
  scienceConcept: string;
  objectiveSummary: string;
  spawnPosition: [number, number, number];
  landmarkPosition: [number, number, number];
  accentHex: string;
}

export interface QuizQuestion {
  id: string;
  stageId: MissionId;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface StageAttemptDetail {
  stageId: MissionId;
  score: number | null;
  correct: number | null;
  wrong: number | null;
  total: number;
  stars: number;
  passed: boolean;
  completedAt: string;
}

export interface ClassroomRoom {
  code: string;
  title: string;
  teacherUid: string;
  active: boolean;
  createdAt?: string;
}

export interface StudentPlayRecord {
  id: string;
  classCode?: string;
  studentName: string;
  dateKey: string; // YYYY-MM-DD
  playedAt: string; // ISO timestamp
  totalScore: number;
  totalStars: number;
  totalCorrect: number | null;
  totalWrong: number | null;
  totalQuestions: number;
  accuracyPercent: number | null;
  discoveredCount: number;
  completedStagesCount: number;
  isLegacyRecord?: boolean;
  stageDetails: Partial<Record<MissionId, StageAttemptDetail>>;
}

export interface PlayerSaveData {
  activeSessionId?: string;
  classCode?: string;
  lastPlayedAt?: string;
  playerName: string;
  avatar: ExplorerAvatarId;
  currentStage: MissionId;
  unlockedStage: MissionId;
  completedStages: MissionId[];
  starsByStage: Record<number, number>;
  discoveredObjectIds: string[];
  solvedPuzzleIds: string[];
  stage3CoreRescued: boolean;
  compassAligned: boolean;
  totalScore: number;
  soundEnabled: boolean;
  stageDetails?: Partial<Record<MissionId, StageAttemptDetail>>;
}

export interface UnifiedMagnetStorage {
  schemaVersion: 2;
  activeSession: PlayerSaveData;
  playHistory: StudentPlayRecord[];
}
