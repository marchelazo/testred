
export enum AccountStatus {
  ACTIVE = 'ACTIVE',
  BANNED = 'BANNED',
  SHADOWBANNED = 'SHADOWBANNED',
  WARMUP_NEEDED = 'WARMUP_NEEDED'
}

export enum PostingGroup {
  D1 = 'D1',
  D2 = 'D2'
}

export type PostType = 'TEXT' | 'PIC' | 'NUDE' | 'ANY';
export type BatchType = 'D1' | 'D2' | 'BOTH';

export interface SubredditTarget {
  id: string;
  name: string; // e.g. "alabamar4r"
  postType: PostType;
  notes: string;
  batch: BatchType;
  isBanned: boolean; // If the sub bans us, we mark it here
}

export interface StateProfile {
  id: string; // e.g. "alabama"
  name: string; // e.g. "Alabama"
  subreddits: SubredditTarget[];
}

export interface ModelProfile {
  id: string;
  name: string;
  createdAt: string;
}

export interface Employee {
  id: string;
  username: string; // Used for login (e.g., 'marcelo')
  name: string; // Display name (e.g., 'Marcelo Admin')
  password: string; // The password used to login
  role: 'admin' | 'employee';
  assignedModels?: string[]; // List of models this employee is responsible for
  createdAt: string;
  nextShiftNotes?: string; // Admin notes for the employee
  isActive?: boolean; // True if currently employed, False if deactivated (history kept)
}

export interface AuditLog {
  id: string;
  action: string;      // e.g., "USER_LOGIN", "BULK_ASSIGN", "PURGE_DATA"
  performedBy: string; // Username or ID
  details: string;     // Description of the action
  timestamp: string;   // ISO Date
  metadata?: any;      // Extra data
}

export interface ShiftLog {
  id: string;
  employeeId: string;
  employeeName: string;
  model: string;
  clockIn: string; // ISO String
  clockOut: string; // ISO String
  durationMinutes: number;
  stats: {
    total: number;
    posted: number;
    banned: number;
    binned?: number;
  };
  notes?: string;
}

export interface RedditAccount {
  id: string;
  username: string;
  model: string; // The model profile this account belongs to (e.g., "Mia Model")
  adPowerProfileId: string; // References the browser profile
  assignedTo: string; // Employee Name (e.g., Sheila)
  status: AccountStatus;
  lastChecked: string; // ISO Date
  lastPostDate: string | null; // ISO Date
  lastPostTitle?: string; // The title of the last post found (for verification)
  confidence?: number; // 0-100 score of AI certainty
  postsLast24h: number;
  karma: number; // Total Karma count
  comments: string; // Human Context/Comments for AI Interpretation
  postingGroup: PostingGroup;
  targetState?: string; // e.g., "Alaska"
  isBinned?: boolean; // If true, moved to Banned Bin
  binnedDate?: string; // ISO Date when it was moved to bin
}

export interface DashboardStats {
  totalAccounts: number;
  activeAccounts: number;
  bannedAccounts: number;
  postsLast24h: number;
  accountsCheckedToday: number;
}
