import React, { useState, useRef, useMemo, useEffect } from 'react';
import { RedditAccount, AccountStatus, Employee, ShiftLog, ModelProfile, StateProfile } from './types';
import { AdminSidebar } from './components/AdminSidebar';
import { ErpDashboard } from './components/ErpDashboard';
import { TeamRoster } from './components/TeamRoster';
import { AccountTable } from './components/AccountTable';
import { ScraperControl } from './components/ScraperControl';
import { AiModal } from './components/AiModal';
import { AddAccountModal } from './components/AddAccountModal';
import { MassUploadModal } from './components/MassUploadModal';
import { SettingsModal } from './components/SettingsModal';
import { ModelSelector } from './components/ModelSelector';
import { AuthScreen } from './components/AuthScreen';
import { Logo } from './components/Logo';
import { ReportsView } from './components/ReportsView';
import { EmployeeView } from './components/EmployeeView';
import { EmployeeInsightModal } from './components/EmployeeInsightModal';
import { EmployeeDetailModal } from './components/EmployeeDetailModal';
import { BannedBinView } from './components/BannedBinView';
import { StrategyView } from './components/StrategyView';
import { Toast, ToastType } from './components/Toast';
import { generateWarmupStrategy, checkAccountHealth, generateShiftInsight } from './services/gemini';
import {
  subscribeToAccounts,
  subscribeToEmployees,
  subscribeToShifts,
  subscribeToModels,
  subscribeToStateProfiles,
  addAccount,
  updateAccount,
  deleteAccount,
  addEmployee,
  addShift,
  addModel,
  deleteModel,
  purgeAllAccounts,
  hashPassword,
  addAuditLog,
  bulkUpdateAccounts,
  updateEmployee
} from './services/storage';
import { sendTelegramMessage } from './services/telegram';
import { FileSpreadsheet, X, User, Bell, Search, ChevronDown, Moon, Sun, AlertTriangle, LogOut, Trash2, ShieldAlert, Lock, LayoutGrid, RefreshCw, CheckSquare } from 'lucide-react';
import { firebaseConfig } from './services/firebaseConfig';

export default function App() {
  const [accounts, setAccounts] = useState<RedditAccount[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [shifts, setShifts] = useState<ShiftLog[]>([]);
  const [storedModels, setStoredModels] = useState<ModelProfile[]>([]);
  const [stateProfiles, setStateProfiles] = useState<StateProfile[]>([]);

  // Loading States
  const [employeesLoaded, setEmployeesLoaded] = useState(false);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [strategiesLoaded, setStrategiesLoaded] = useState(false);

  const [configError, setConfigError] = useState(false);

  // Auth State
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [sessionRole, setSessionRole] = useState<'admin' | 'employee' | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);

  // App State
  const [currentModel, setCurrentModel] = useState<string | 'ALL' | null>(null);
  const [isDarkMode, setIsDarkMode] = useState(false);

  // Navigation
  const [viewMode, setViewMode] = useState<'admin' | 'employee'>('admin');
  const [activeModule, setActiveModule] = useState<'dashboard' | 'hrm' | 'inventory' | 'reports' | 'archive' | 'settings' | 'strategy'>('dashboard');

  // Filters & Selection
  const [statusFilter, setStatusFilter] = useState<AccountStatus | 'ALL'>('ALL');
  const [employeeFilter, setEmployeeFilter] = useState<string | 'ALL'>('ALL');
  const [selectedAccountIds, setSelectedAccountIds] = useState<Set<string>>(new Set());
  const [bulkAssignEmployee, setBulkAssignEmployee] = useState('');
  const [bulkAssignModel, setBulkAssignModel] = useState(''); // New State for Model Reassignment

  // Checking State
  const [checkingIds, setCheckingIds] = useState<Set<string>>(new Set());
  const [lastCheckTime, setLastCheckTime] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [progressPercentage, setProgressPercentage] = useState(0);

  // UI States
  const [toastVisible, setToastVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [toastType, setToastType] = useState<ToastType>('success');
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  // Modals state
  const [insightModalOpen, setInsightModalOpen] = useState(false);
  const [insightEmployee, setInsightEmployee] = useState('');
  const [insightShiftData, setInsightShiftData] = useState<any>(null);
  const [insightContent, setInsightContent] = useState<string | null>(null);
  const [insightLoading, setInsightLoading] = useState(false);

  const [employeeDetailModalOpen, setEmployeeDetailModalOpen] = useState(false);
  const [selectedEmployeeForDetail, setSelectedEmployeeForDetail] = useState<Employee | null>(null);

  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [logoutWithNotesOpen, setLogoutWithNotesOpen] = useState(false);
  const [logoutNotes, setLogoutNotes] = useState('');
  const [logoutNotesError, setLogoutNotesError] = useState('');
  const [isSubmittingLogout, setIsSubmittingLogout] = useState(false);

  // PURGE MODAL STATE
  const [purgeModalOpen, setPurgeModalOpen] = useState(false);
  const [purgePasswordInput, setPurgePasswordInput] = useState('');
  const [isPurging, setIsPurging] = useState(false);

  const stopRef = useRef(false);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [aiModal, setAiModal] = useState({ isOpen: false, title: '', content: '', isLoading: false });
  const [addAccountOpen, setAddAccountOpen] = useState(false);
  const [massUploadOpen, setMassUploadOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'telegram' | 'users'>('telegram');

  // 1. Initialize Real-Time Data Connection
  useEffect(() => {
    if (firebaseConfig.apiKey.includes('REPLACE')) {
      setConfigError(true);
      return;
    }

    const unsubAccounts = subscribeToAccounts((data) => {
      setAccounts(data);
    });

    const unsubModels = subscribeToModels((data) => {
      setStoredModels(data);
      setModelsLoaded(true);
    });

    const unsubEmployees = subscribeToEmployees((data) => {
      setEmployees(data);
      setEmployeesLoaded(true);

      const savedRole = localStorage.getItem('acta_session_role');
      const savedUserId = localStorage.getItem('acta_session_user_id');

      if (savedRole && savedUserId && !isAuthenticated) {
        const validUser = data.find(e => e.id === savedUserId);
        if (validUser) {
          if (validUser.isActive === false) {
            localStorage.removeItem('acta_session_role');
            localStorage.removeItem('acta_session_user_id');
            return;
          }

          setSessionRole(validUser.role);
          setCurrentUserId(validUser.id);
          setIsAuthenticated(true);
          if (validUser.role === 'employee') setViewMode('employee');
          else setViewMode('admin');
        } else {
          localStorage.removeItem('acta_session_role');
          localStorage.removeItem('acta_session_user_id');
        }
      }
    });

    const unsubShifts = subscribeToShifts((data) => {
      setShifts(data);
    });

    // Subscribe to Strategy Profiles
    const unsubStrategy = subscribeToStateProfiles((data) => {
      setStateProfiles(data);
      setStrategiesLoaded(true);
    });

    const savedTheme = localStorage.getItem('acta_theme');
    if (savedTheme === 'dark') {
      setIsDarkMode(true);
      document.documentElement.classList.add('dark');
    }

    return () => {
      unsubAccounts();
      unsubEmployees();
      unsubShifts();
      unsubModels();
      unsubStrategy();
    };
  }, []);

  // --- SECURITY: IDLE TIMER ---
  useEffect(() => {
    if (!isAuthenticated) return;

    const resetIdleTimer = () => {
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current);
      }
      // Set to 30 minutes
      idleTimerRef.current = setTimeout(() => {
        handleLogout();
        alert("Security Alert: You have been logged out due to inactivity (30m).");
      }, 30 * 60 * 1000);
    };

    const events = ['mousedown', 'mousemove', 'keypress', 'scroll', 'touchstart'];
    events.forEach(event => {
      window.addEventListener(event, resetIdleTimer);
    });

    resetIdleTimer();

    return () => {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      events.forEach(event => {
        window.removeEventListener(event, resetIdleTimer);
      });
    };
  }, [isAuthenticated]);



  // Close profile menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const toggleTheme = () => {
    if (isDarkMode) {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('acta_theme', 'light');
      setIsDarkMode(false);
    } else {
      document.documentElement.classList.add('dark');
      localStorage.setItem('acta_theme', 'dark');
      setIsDarkMode(true);
    }
  };

  // Scheduled check logic...
  useEffect(() => {
    const checkInterval = setInterval(() => {
      const now = new Date();
      const options: Intl.DateTimeFormatOptions = {
        timeZone: 'America/Guatemala',
        hour: 'numeric',
        minute: 'numeric',
        hour12: false
      };
      const formatter = new Intl.DateTimeFormat('en-US', options);
      const parts = formatter.formatToParts(now);
      const hour = parseInt(parts.find(p => p.type === 'hour')?.value || '0');
      const minute = parseInt(parts.find(p => p.type === 'minute')?.value || '0');

      if (hour === 18 && minute === 0) {
        const todayStr = new Date().toLocaleDateString('en-US', { timeZone: 'America/Guatemala' });
        const lastAutoRun = localStorage.getItem('acta_last_auto_run');

        if (lastAutoRun !== todayStr && !isChecking && currentModel && currentModel !== 'ALL') {
          localStorage.setItem('acta_last_auto_run', todayStr);
          const targets = accounts.filter(acc => acc.model === currentModel && !acc.isBinned);
          performBatchCheck(targets, true);
        }
      }
    }, 60000);

    return () => clearInterval(checkInterval);
  }, [accounts, isChecking, currentModel]);

  const handleLoginAttempt = async (username: string, password: string) => {
    // 1. Find user by username
    const found = employees.find(e =>
      e.username.toLowerCase() === username.toLowerCase()
    );

    if (found) {
      // 2. Hash input password to compare
      const hashedInput = await hashPassword(password);

      // 3. Compare with stored password (supports legacy plain-text OR new hash)
      const isMatch = (found.password === password) || (found.password === hashedInput);

      if (isMatch) {
        if (found.isActive === false) {
          return { success: false, error: 'Account is deactivated. Contact Admin.' };
        }

        setSessionRole(found.role);
        setCurrentUserId(found.id);
        setIsAuthenticated(true);

        // Log Login
        await addAuditLog('USER_LOGIN', found.name, `Logged in successfully via ${found.role} portal.`);

        localStorage.setItem('acta_session_role', found.role);
        localStorage.setItem('acta_session_user_id', found.id);

        if (found.role === 'employee') {
          setViewMode('employee');
        } else {
          setViewMode('admin');
        }
        return { success: true, role: found.role, name: found.name };
      }
    }

    // Log Failed Attempt
    if (username) {
      await addAuditLog('LOGIN_FAILED', 'System', `Failed login attempt for username: ${username}`);
    }
    return { success: false, error: 'Invalid Username or Password' };
  };

  const handleLogout = async () => {
    setLogoutConfirmOpen(false);
    setLogoutWithNotesOpen(false);
    setIsAuthenticated(false);
    setSessionRole(null);
    setCurrentUserId(null);
    setCurrentModel(null);
    setIsSubmittingLogout(false);
    // Reset view state to prevent stuck UI
    setActiveModule('dashboard');
    setProfileMenuOpen(false);
    localStorage.removeItem('acta_session_role');
    localStorage.removeItem('acta_session_user_id');
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
  };

  const handleLogoutRequest = () => {
    if (currentUserObj && sessionRole === 'employee') {
      const startStr = localStorage.getItem(`acta_shift_start_${currentUserObj.name}`);
      if (startStr) {
        // Active shift detected: Force shift notes
        setLogoutNotes('');
        setLogoutNotesError('');
        setLogoutWithNotesOpen(true);
      } else {
        // No active shift: Normal confirmation
        setLogoutConfirmOpen(true);
      }
    } else {
      setLogoutConfirmOpen(true);
    }
  };

  const handleLogoutWithNotesSubmit = async () => {
    if (isSubmittingLogout) return;

    if (!logoutNotes.trim()) {
      setLogoutNotesError('Shift notes are required to sign out.');
      return;
    }

    if (currentUserObj) {
      try {
        setIsSubmittingLogout(true);
        const myAccounts = accounts.filter(acc => acc.assignedTo === currentUserObj.name);

        const startStr = localStorage.getItem(`acta_shift_start_${currentUserObj.name}`);
        const stats = {
          total: myAccounts.filter(a => !a.isBinned).length,
          posted: myAccounts.filter(a => !a.isBinned && a.postsLast24h > 0).length,
          banned: myAccounts.filter(a => !a.isBinned && (a.status === AccountStatus.BANNED || a.status === AccountStatus.SHADOWBANNED)).length,
          binned: myAccounts.filter(a => a.isBinned && a.binnedDate && startStr && new Date(a.binnedDate) > new Date(startStr)).length
        };

        await handleEmployeeClockOut(currentUserObj.name, stats, logoutNotes);
      } catch (e) {
        console.error("Logout failed", e);
        setIsSubmittingLogout(false);
        showToast("Logout failed. Please try again.", 'error');
      }
    }
  };

  const handleSwitchModel = () => {
    setCurrentModel(null);
    setProfileMenuOpen(false);
  };

  const showToast = (message: string, type: ToastType) => {
    setToastMessage(message);
    setToastType(type);
    setToastVisible(true);
  };

  const handleUpdateEmployeeNote = async (employeeId: string, note: string) => {
    await updateEmployee(employeeId, { nextShiftNotes: note });
    showToast('Note saved for next shift', 'success');
  };

  const handleAcknowledgeNote = async () => {
    if (currentUserObj) {
      await updateEmployee(currentUserObj.id, { nextShiftNotes: '' });
      showToast('Instruction acknowledged', 'success');
    }
  };

  const handleEmployeeDetailRequest = (employeeId: string) => {
    const emp = employees.find(e => e.id === employeeId);
    if (emp) {
      setSelectedEmployeeForDetail(emp);
      setEmployeeDetailModalOpen(true);
    }
  };

  // --- PURGE LOGIC ---
  const handlePurgeRequest = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation(); // Stop bubbling

    const user = employees.find(e => e.id === currentUserId);
    if (!user || !user.name.toLowerCase().includes('marcelo')) {
      showToast("Access Denied: Restricted to Marcelo.", 'error');
      return;
    }

    setPurgePasswordInput('');
    setPurgeModalOpen(true);
  };

  const executePurge = async () => {
    if (purgePasswordInput !== 'acta2024') {
      showToast('Incorrect Password. Access Denied.', 'error');
      setPurgeModalOpen(false);
      return;
    }

    setIsPurging(true);

    // Clear local state immediately for UX
    setAccounts([]);
    setSelectedAccountIds(new Set());

    try {
      const success = await purgeAllAccounts();
      if (success) {
        await addAuditLog('PURGE_DATA', currentUserObj?.name || 'Admin', 'Initiated full account inventory wipe.');
        showToast('Inventory successfully cleared.', 'success');
      } else {
        showToast('Purge partially failed. Check console.', 'error');
      }
    } catch (e) {
      showToast('System Error during purge.', 'error');
    } finally {
      setIsPurging(false);
      setPurgeModalOpen(false);
    }
  };

  const filteredAccounts = useMemo(() => {
    if (!currentModel) return [];

    let result = accounts.filter(acc => !acc.isBinned);
    if (currentModel !== 'ALL') {
      result = result.filter(acc => acc.model === currentModel);
    }

    if (statusFilter !== 'ALL') {
      if (statusFilter === AccountStatus.BANNED) {
        result = result.filter(acc => acc.status === AccountStatus.BANNED || acc.status === AccountStatus.SHADOWBANNED);
      } else {
        result = result.filter(acc => acc.status === statusFilter);
      }
    }

    if (employeeFilter !== 'ALL') {
      result = result.filter(acc => acc.assignedTo === employeeFilter);
    }

    return result;
  }, [accounts, currentModel, statusFilter, employeeFilter]);

  const binnedAccounts = useMemo(() => {
    if (!currentModel) return [];
    if (currentModel === 'ALL') {
      return accounts.filter(acc => acc.isBinned);
    }
    return accounts.filter(acc => acc.model === currentModel && acc.isBinned);
  }, [accounts, currentModel]);

  const allModelAccounts = useMemo(() => {
    if (!currentModel) return [];
    let base = accounts.filter(acc => !acc.isBinned);
    if (currentModel !== 'ALL') {
      base = base.filter(acc => acc.model === currentModel);
    }
    if (employeeFilter !== 'ALL') {
      return base.filter(acc => acc.assignedTo === employeeFilter);
    }
    return base;
  }, [accounts, currentModel, employeeFilter]);

  // For Analytics: We need ALL accounts including binned ones to calculate history correctly if needed,
  // but predominantly we want the current valid accounts for "Today".
  // Let's pass the raw filtered list by model for reports to process fully.
  const rawModelAccounts = useMemo(() => {
    if (!currentModel) return [];
    if (currentModel === 'ALL') return accounts;
    return accounts.filter(acc => acc.model === currentModel);
  }, [accounts, currentModel]);

  const globalModelAccounts = useMemo(() => {
    if (!currentModel) return [];
    if (currentModel === 'ALL') return accounts;
    return accounts.filter(acc => acc.model === currentModel);
  }, [accounts, currentModel]);

  const activeEmployees = useMemo(() => {
    return employees.filter(e => e.isActive !== false);
  }, [employees]);

  // Merge explicitly stored models with derived ones for backward compatibility
  const availableModels = useMemo(() => {
    const derived = new Set(accounts.map(a => a.model));
    storedModels.forEach(m => derived.add(m.name));
    return Array.from(derived).sort();
  }, [accounts, storedModels]);

  const currentUserObj = employees.find(e => e.id === currentUserId);

  // --- GUARD: PREVENT RELOAD DURING ACTIVE SHIFT ---
  // Use ref to track state for event listener stability
  const shiftGuardRef = useRef<{
    isAuthenticated: boolean;
    role: string | null;
    username: string | undefined;
  }>({ isAuthenticated: false, role: null, username: undefined });

  useEffect(() => {
    shiftGuardRef.current = {
      isAuthenticated,
      role: sessionRole,
      username: currentUserObj?.name
    };
  }, [isAuthenticated, sessionRole, currentUserObj]);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const { isAuthenticated, role, username } = shiftGuardRef.current;

      // Only protect if authenticated employee has an active shift
      if (isAuthenticated && role === 'employee' && username) {
        const startStr = localStorage.getItem(`acta_shift_start_${username}`);
        if (startStr) {
          e.preventDefault();
          e.returnValue = ''; // Chrome requirement
        }
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []); // Run ONCE for stability

  // Filter models for employees
  const visibleModels = useMemo(() => {
    if (!currentUserObj) return [];
    if (currentUserObj.role === 'admin') return availableModels;

    // Strict filtering for employees based on assignments
    return availableModels.filter(m => currentUserObj.assignedModels?.includes(m));
  }, [availableModels, currentUserObj]);

  const handleCreateModel = async (modelName: string) => {
    if (availableModels.includes(modelName)) {
      setCurrentModel(modelName);
      return;
    }

    try {
      // Using a random ID ensures that special characters in model name don't break Firestore paths
      const safeId = `model_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
      await addModel({
        id: safeId,
        name: modelName,
        createdAt: new Date().toISOString()
      });
      await addAuditLog('MODEL_CREATED', currentUserObj?.name || 'Admin', `Created new model workspace: ${modelName}`);
      setCurrentModel(modelName);
      showToast(`Model '${modelName}' created successfully.`, 'success');
    } catch (e) {
      console.error("Error creating model", e);
      showToast("Failed to create model profile.", 'error');
    }
  };

  const handleDeleteModel = async (modelName: string) => {
    if (!window.confirm(`Are you sure you want to delete the model profile "${modelName}"? This will NOT delete the accounts, but will remove it from the list if empty.`)) {
      return;
    }

    // Find the model doc ID. Best guess logic since we store it.
    const modelDoc = storedModels.find(m => m.name === modelName);
    if (modelDoc) {
      try {
        await deleteModel(modelDoc.id);
        await addAuditLog('MODEL_DELETED', currentUserObj?.name || 'Admin', `Deleted model workspace: ${modelName}`);
        showToast("Model profile deleted.", 'success');
      } catch (e) {
        showToast("Failed to delete model.", 'error');
      }
    } else {
      // If it was a legacy derived model only, nothing to delete in 'models' collection
      showToast("Legacy model cleared from list (refresh to see update).", 'success');
    }
  };

  const performBatchCheck = async (targets: RedditAccount[], updateLastCheckTime: boolean) => {
    if (targets.length === 0) {
      // FIX: If no targets, mark as complete immediately to prevent UI hanging
      setProgressPercentage(100);
      showToast("No accounts assigned to check. Proceeding...", 'success');
      return;
    }

    setIsChecking(true);
    setProgressPercentage(0);
    stopRef.current = false;

    const totalToProcess = targets.length;
    let processedCount = 0;
    let activeCount = 0;
    let bannedCount = 0;
    let postedCount = 0;
    const CONCURRENT_LIMIT = 5;
    const queue = targets.map((_, idx) => idx);

    const processItem = async (targetIndexInTargetsArray: number) => {
      if (stopRef.current) return;
      const targetAccount = targets[targetIndexInTargetsArray];
      setCheckingIds(prev => new Set(prev).add(targetAccount.id));

      try {
        const health = await checkAccountHealth(targetAccount.username);

        if (health.status === AccountStatus.ACTIVE) activeCount++;
        if (health.status === AccountStatus.BANNED || health.status === AccountStatus.SHADOWBANNED) bannedCount++;
        if (health.postsLast24h > 0) postedCount++;

        if (!stopRef.current) {
          await updateAccount(targetAccount.id, {
            status: health.status,
            postsLast24h: health.postsLast24h,
            karma: health.karma,
            lastPostDate: health.lastPostDate,
            lastPostTitle: health.lastPostTitle,
            confidence: health.confidence,
            lastChecked: new Date().toISOString(),
            comments: health.details ? `AI Status: ${health.details} | Context: ${targetAccount.comments.split('|')[0]}` : targetAccount.comments
          });
        }
      } catch (e) {
        console.error(`Failed to check ${targetAccount.username}`, e);
      } finally {
        setCheckingIds(prev => {
          const next = new Set(prev);
          next.delete(targetAccount.id);
          return next;
        });
        processedCount++;
        setProgressPercentage((processedCount / totalToProcess) * 100);
      }
    };

    const worker = async () => {
      while (queue.length > 0 && !stopRef.current) {
        const idx = queue.shift();
        if (idx !== undefined) {
          await processItem(idx);
        }
      }
    };

    const workers = Array(Math.min(CONCURRENT_LIMIT, totalToProcess))
      .fill(null)
      .map(() => worker());

    await Promise.all(workers);

    if (updateLastCheckTime && !stopRef.current) {
      setLastCheckTime(new Date().toISOString());
    }

    setIsChecking(false);

    if (stopRef.current) {
      setProgressPercentage(0);
    } else {
      setProgressPercentage(100);
      if (updateLastCheckTime) {
        const report = `📢 Daily Report: ${totalToProcess} Checked. ${activeCount} Active, ${bannedCount} Banned.`;
        await sendTelegramMessage(report);
      }
    }
    setCheckingIds(new Set());
  };

  const handleRunAdminCheck = async (onlySelected: boolean = false) => {
    let targets = [...filteredAccounts];
    if (onlySelected && selectedAccountIds.size > 0) {
      targets = targets.filter(acc => selectedAccountIds.has(acc.id));
    }
    await performBatchCheck(targets, !onlySelected);
  };

  const handleVerifyEmployeeWork = async (accountIds: string[]) => {
    const targets = accounts.filter(acc => accountIds.includes(acc.id));
    await performBatchCheck(targets, false);
  };

  const handleEmployeeStartupCheck = async (employeeName: string) => {
    let targets = accounts.filter(acc => acc.assignedTo === employeeName && !acc.isBinned);
    if (currentModel !== 'ALL') {
      targets = targets.filter(acc => acc.model === currentModel);
    }
    await performBatchCheck(targets, false);
  };

  const handleManualTaskCompletion = async (accountId: string) => {
    const acc = accounts.find(a => a.id === accountId);
    if (!acc) return;
    try {
      const health = await checkAccountHealth(acc.username);
      // Update regardless of result to reflect latest check time and status
      await updateAccount(accountId, {
        status: health.status,
        postsLast24h: health.postsLast24h,
        karma: health.karma,
        lastPostDate: health.lastPostDate,
        lastPostTitle: health.lastPostTitle,
        confidence: health.confidence,
        lastChecked: new Date().toISOString(),
      });

      if (health.postsLast24h > 0) {
        showToast('Verified Post!', 'success');
      } else {
        showToast('No recent post found.', 'error');
      }
    } catch (e) {
      console.error(e);
      showToast('Error verifying.', 'error');
    }
  };

  const handleBinAccount = async (id: string) => {
    await updateAccount(id, {
      isBinned: true,
      binnedDate: new Date().toISOString()
    });
    showToast("Moved to Bin.", 'success');
  };

  const handleRestoreFromBin = async (id: string) => {
    await updateAccount(id, {
      isBinned: false,
      binnedDate: undefined
    });
    showToast("Restored from Bin.", 'success');
  };

  const handlePermanentDelete = async (id: string) => {
    if (window.confirm('Delete permanently? This cannot be undone.')) {
      await deleteAccount(id);
      showToast("Deleted.", 'success');
    }
  };

  const handleEmployeeClockIn = async (employeeName: string) => {
    const now = new Date();
    localStorage.setItem(`acta_shift_start_${employeeName}`, now.toISOString());
    await sendTelegramMessage(`🕒 *CLOCK IN*: ${employeeName}`);
  };

  const handleEmployeeClockOut = async (employeeName: string, stats: { total: number, posted: number, banned: number }, notes: string) => {
    const now = new Date();
    const startStr = localStorage.getItem(`acta_shift_start_${employeeName}`);
    let durationMinutes = 0;
    let startTime = now.toISOString();
    let binnedCount = 0;

    if (startStr) {
      startTime = startStr;
      const diffMs = now.getTime() - new Date(startStr).getTime();
      durationMinutes = Math.floor(diffMs / (1000 * 60));
      binnedCount = accounts.filter(acc => acc.assignedTo === employeeName && acc.isBinned && acc.binnedDate && new Date(acc.binnedDate) > new Date(startStr)).length;
    }

    const employeeObj = employees.find(e => e.name === employeeName);
    if (employeeObj) {
      const shiftLog: ShiftLog = {
        id: Date.now().toString(),
        employeeId: employeeObj.id,
        employeeName: employeeName,
        model: currentModel || 'Unknown',
        clockIn: startTime,
        clockOut: now.toISOString(),
        durationMinutes: durationMinutes,
        stats: { ...stats, binned: binnedCount },
        notes: notes
      };
      await addShift(shiftLog);
    }

    localStorage.setItem(`acta_last_shift_${employeeName}`, JSON.stringify({
      clockIn: startTime,
      clockOut: now.toISOString(),
      duration: `${Math.floor(durationMinutes / 60)}h ${durationMinutes % 60}m`,
      stats: { ...stats, binned: binnedCount },
      notes
    }));

    // Format Detailed Notification
    const clockInTime = new Date(startTime).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', timeZone: 'America/New_York' });
    const clockOutTime = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', timeZone: 'America/New_York' });
    const hours = Math.floor(durationMinutes / 60);
    const mins = durationMinutes % 60;
    const durationStr = `${hours}h ${mins}m`;

    const message = `
🛑 *SHIFT ENDED*
👤 *Employee:* ${employeeName}
------------
⏳ *Duration:* ${durationStr}
⏰ *Time:* ${clockInTime} - ${clockOutTime} (EST)
------------
📊 *Performance:*
✅ Posted: ${stats.posted}
⚠️ Issues: ${stats.banned}
🗑️ Binned: ${binnedCount}
------------
📝 *Notes:*
_${notes || "No notes provided"}_
    `.trim();

    await sendTelegramMessage(message);
    localStorage.removeItem(`acta_shift_start_${employeeName}`);
    handleLogout();
  };

  const handleAnalyzeEmployee = async (employeeName: string) => {
    const stored = localStorage.getItem(`acta_last_shift_${employeeName}`);
    if (!stored) {
      showToast('No shift data found.', 'error');
      return;
    }
    const shiftData = JSON.parse(stored);
    setInsightEmployee(employeeName);
    setInsightShiftData(shiftData);
    setInsightContent(null);
    setInsightModalOpen(true);
    setInsightLoading(true);
    const insight = await generateShiftInsight(employeeName, shiftData.stats, shiftData.notes, shiftData.duration);
    setInsightContent(insight);
    setInsightLoading(false);
  };

  const handleStopCheck = () => {
    stopRef.current = true;
    setIsChecking(false);
    setCheckingIds(new Set());
  };

  const handleToggleSelect = (id: string) => {
    setSelectedAccountIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleAll = (selectAll: boolean) => {
    if (selectAll) {
      setSelectedAccountIds(new Set(filteredAccounts.map(a => a.id)));
    } else {
      setSelectedAccountIds(new Set());
    }
  };

  // --- BULK ASSIGN LOGIC ---
  const handleBulkAssignAction = async () => {
    if (selectedAccountIds.size === 0) return;

    // Explicitly cast to string[] to avoid 'unknown[]' error
    const ids = Array.from(selectedAccountIds) as string[];
    let updates: Partial<RedditAccount> = {};

    if (bulkAssignEmployee === 'BIN_ALL') {
      if (!confirm(`Are you sure you want to move ${ids.length} accounts to the Banned Bin?`)) return;
      updates = { isBinned: true, binnedDate: new Date().toISOString() };
      await addAuditLog('BULK_BIN', currentUserObj?.name || 'Admin', `Binned ${ids.length} accounts.`);
    } else if (bulkAssignEmployee) {
      updates.assignedTo = bulkAssignEmployee;
      await addAuditLog('BULK_ASSIGN', currentUserObj?.name || 'Admin', `Assigned ${ids.length} accounts to ${bulkAssignEmployee}.`);
    }

    if (bulkAssignModel) {
      updates.model = bulkAssignModel;
      await addAuditLog('BULK_MODEL', currentUserObj?.name || 'Admin', `Moved ${ids.length} accounts to model: ${bulkAssignModel}.`);
    }

    if (!updates.assignedTo && !updates.model && !updates.isBinned) return;

    const success = await bulkUpdateAccounts(ids, updates);
    if (success) {
      showToast(`Successfully updated ${ids.length} accounts.`, 'success');
      setSelectedAccountIds(new Set());
      setBulkAssignEmployee('');
      setBulkAssignModel('');
    } else {
      showToast('Bulk update failed. Check console.', 'error');
    }
  };

  const handleAiStrategy = async (account: RedditAccount) => {
    setAiModal({
      isOpen: true,
      title: `AI Strategy for u/${account.username}`,
      content: '',
      isLoading: true
    });

    try {
      const strategy = await generateWarmupStrategy(account);
      setAiModal(prev => ({ ...prev, content: strategy, isLoading: false }));
    } catch (error) {
      setAiModal(prev => ({ ...prev, content: "Error generating strategy.", isLoading: false }));
    }
  };

  const handleUpdateAccount = async (id: string, updates: Partial<RedditAccount>) => {
    await updateAccount(id, updates);
    showToast('Account updated successfully', 'success');
    await addAuditLog('ACCOUNT_UPDATE', currentUserObj?.name || 'Admin', `Updated account ${id}`);
  };

  const handleSaveNewAccount = async (newAccountData: any) => {
    // NOTE: Model is now guaranteed to be set by AddAccountModal even in ALL mode

    const accId = Date.now().toString() + Math.random();
    await addAccount({
      ...newAccountData,
      id: accId,
      lastChecked: new Date().toISOString(),
      lastPostDate: null,
      postsLast24h: 0,
      confidence: 0,
      isBinned: false
    });

    await addAuditLog('ACCOUNT_ADDED', currentUserObj?.name || 'Admin', `Added single account: u/${newAccountData.username}`);
  };

  const handleMassUpload = async (newAccountsData: any[]) => {
    // MassUploadModal now handles model assignment internally per item
    const promises = newAccountsData.map((data, idx) => {
      const acc: RedditAccount = {
        ...data,
        id: Date.now().toString() + idx + Math.random(),
        lastChecked: new Date().toISOString(),
        lastPostDate: null,
        postsLast24h: 0,
        confidence: 0,
        isBinned: false
      };
      return addAccount(acc);
    });
    await Promise.all(promises);
    await addAuditLog('MASS_IMPORT', currentUserObj?.name || 'Admin', `Imported ${newAccountsData.length} accounts.`);
  };

  const handleEmployeeSelect = (name: string) => {
    setEmployeeFilter(name);
  };

  const handleModuleChange = (module: any) => {
    setActiveModule(module);
    if (module === 'dashboard') {
      setStatusFilter('ALL');
      setEmployeeFilter('ALL');
    }
    if (module === 'settings') {
      setSettingsTab('telegram');
      setSettingsOpen(true);
    }
  };

  if (configError) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-8 text-white text-center">
        <AlertTriangle size={64} className="text-yellow-500 mb-6" />
        <h1 className="text-3xl font-bold mb-4">Database Configuration Missing</h1>
      </div>
    );
  }

  // Ensure BOTH employees and models are loaded before showing main app
  if (!employeesLoaded || !modelsLoaded) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4">
        <div className="flex flex-col items-center gap-4 animate-pulse">
          <Logo size={64} className="text-[#bd4207]" />
          <p className="text-slate-500 text-sm font-medium tracking-widest uppercase">Connecting to Database...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <AuthScreen onLoginAttempt={handleLoginAttempt} />;
  }

  if (!currentModel) {
    return (
      <ModelSelector
        availableModels={visibleModels}
        storedModels={storedModels}
        onSelect={setCurrentModel}
        onCreate={handleCreateModel}
        userRole={sessionRole || 'employee'}
        onLogout={handleLogout}
      />
    );
  }

  // --- EMPLOYEE VIEW (Locked) ---
  if (viewMode === 'employee') {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 transition-colors duration-300">
        <Toast message={toastMessage} type={toastType} isVisible={toastVisible} onClose={() => setToastVisible(false)} />
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between px-6 z-20 relative">
          <div className="flex items-center gap-3">
            <Logo size={24} className="text-[#bd4207]" />
            <span className="font-bold text-slate-700 dark:text-slate-200">Employee Portal <span className="text-[10px] text-slate-400 ml-1">v2.2.1</span></span>
          </div>
          <div className="flex items-center gap-4">
            <button onClick={toggleTheme} className="p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition-colors mr-2">
              {isDarkMode ? <Moon size={20} /> : <Sun size={20} />}
            </button>
            <span className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide">{currentModel}</span>

            {/* Employee Profile / Logout Button */}
            <button
              onClick={handleLogoutRequest}
              className="p-2 hover:bg-red-50 dark:hover:bg-red-900/10 rounded-full text-slate-500 hover:text-red-600 transition-colors"
              title="Sign Out"
            >
              <LogOut size={20} />
            </button>
          </div>
        </header>
        <main className="p-6 max-w-7xl mx-auto relative z-10">
          <EmployeeView
            accounts={globalModelAccounts}
            modelName={currentModel === 'ALL' ? 'All Models' : currentModel}
            onVerify={handleVerifyEmployeeWork}
            onClockIn={handleEmployeeClockIn}
            onClockOut={handleEmployeeClockOut}
            onManualComplete={handleManualTaskCompletion}
            onVerifyStart={handleEmployeeStartupCheck}
            onBinAccount={handleBinAccount}
            isChecking={isChecking}
            progressPercentage={progressPercentage}
            employees={activeEmployees}
            currentUser={employees.find(e => e.id === currentUserId)}
            shifts={shifts}
            stateProfiles={stateProfiles}
            onAcknowledgeNote={handleAcknowledgeNote} // Pass handler for note acknowledgment
          />
        </main>

        {logoutConfirmOpen && (
          <div className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4 backdrop-blur-sm">
            <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl max-w-sm w-full p-6 animate-fade-in-up border-t-4 border-[#bd4207]">
              <div className="flex items-center gap-3 text-[#bd4207] mb-4">
                <div className="bg-orange-100 dark:bg-orange-900/30 p-3 rounded-full"><LogOut size={24} /></div>
                <h3 className="text-lg font-bold">Sign Out?</h3>
              </div>
              <p className="text-slate-600 dark:text-slate-300 mb-6 text-sm">
                Are you sure you want to sign out?
              </p>
              <div className="flex justify-end gap-3">
                <button
                  onClick={() => setLogoutConfirmOpen(false)}
                  className="px-4 py-2 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors font-medium text-sm"
                >
                  Cancel
                </button>
                <button
                  onClick={handleLogout}
                  className="px-4 py-2 bg-[#bd4207] hover:bg-[#a33604] text-white font-bold rounded-lg shadow-md transition-colors text-sm"
                >
                  Sign Out
                </button>
              </div>
            </div>
          </div>
        )}

        {logoutWithNotesOpen && (
          <div className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4 backdrop-blur-sm">
            <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl max-w-md w-full p-6 animate-fade-in-up border-t-4 border-[#bd4207]">
              <div className="flex items-center gap-3 text-[#bd4207] mb-4">
                <div className="bg-orange-100 dark:bg-orange-900/30 p-3 rounded-full"><AlertTriangle size={24} /></div>
                <div>
                  <h3 className="text-lg font-bold">Active Shift Detected</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">You must clock out to sign out.</p>
                </div>
              </div>

              <div className="mb-6">
                <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">
                  Shift Notes <span className="text-red-500">*</span>
                </label>
                <textarea
                  className={`w-full p-3 border rounded-lg text-sm focus:ring-2 outline-none resize-none h-24 dark:text-white dark:bg-slate-800 ${logoutNotesError ? 'border-red-500 ring-1 ring-red-500' : 'border-slate-300 dark:border-slate-700 focus:ring-[#bd4207]'}`}
                  placeholder="Briefly summary your shift..."
                  value={logoutNotes}
                  onChange={e => setLogoutNotes(e.target.value)}
                />
                {logoutNotesError && <p className="text-red-500 text-xs mt-1 font-bold">{logoutNotesError}</p>}
              </div>

              <div className="flex justify-end gap-3">
                <button
                  onClick={() => setLogoutWithNotesOpen(false)}
                  className="px-4 py-2 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors font-medium text-sm"
                >
                  Cancel
                </button>
                <button
                  onClick={handleLogoutWithNotesSubmit}
                  className="px-4 py-2 bg-[#bd4207] hover:bg-[#a33604] text-white font-bold rounded-lg shadow-md transition-colors text-sm"
                >
                  Clock Out & Sign Out
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Reuse standard modals */}
        <AiModal
          isOpen={aiModal.isOpen}
          onClose={() => setAiModal(prev => ({ ...prev, isOpen: false }))}
          title={aiModal.title}
          content={aiModal.content}
          isLoading={aiModal.isLoading}
        />
      </div>
    );
  }

  // --- ADMIN ERP VIEW ---
  return (
    <div className="flex h-screen bg-slate-50 dark:bg-slate-950 font-sans text-slate-900 dark:text-slate-100 overflow-hidden">
      <Toast message={toastMessage} type={toastType} isVisible={toastVisible} onClose={() => setToastVisible(false)} />

      {/* 1. Sidebar */}
      <div className="z-30 relative h-full">
        <AdminSidebar
          activeModule={activeModule}
          onChangeModule={handleModuleChange}
          onLogout={handleLogoutRequest}
          currentModel={currentModel}
          availableModels={availableModels} // Admins always see all available models for switching
          onModelSelect={setCurrentModel}
          userRole={sessionRole || 'employee'}
        />
      </div>

      {/* 2. Main Layout */}
      <div className="flex-1 flex flex-col h-screen relative z-10">

        {/* Top Bar */}
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between px-8 shrink-0 z-20">
          <h2 className="text-xl font-bold text-slate-800 dark:text-white capitalize">
            {activeModule === 'hrm' ? 'HRM System' : activeModule === 'strategy' ? 'Targeting & Strategy' : activeModule}
          </h2>

          <div className="flex items-center gap-6">
            <div className="relative hidden md:block">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search..."
                className="pl-9 pr-4 py-2 rounded-full bg-slate-100 dark:bg-slate-800 border-none text-sm focus:ring-2 focus:ring-[#bd4207] outline-none w-64 transition-all"
              />
            </div>

            <div className="flex items-center gap-3 border-l border-slate-200 dark:border-slate-700 pl-6 relative" ref={profileMenuRef}>
              <button onClick={toggleTheme} className="p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition-colors">
                {isDarkMode ? <Moon size={18} /> : <Sun size={18} />}
              </button>

              <button
                onClick={() => setProfileMenuOpen(!profileMenuOpen)}
                className="flex items-center gap-3 ml-2 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 p-2 rounded-lg transition-all group focus:outline-none"
              >
                <div className="text-right hidden md:block">
                  <p className="text-sm font-bold text-slate-800 dark:text-white">{currentUserObj?.name || 'Admin'}</p>
                  <p className="text-xs text-slate-500 capitalize">{currentUserObj?.role === 'admin' ? 'Manager' : 'Staff'}</p>
                </div>
                <div className="w-10 h-10 rounded-full bg-slate-200 dark:bg-slate-700 flex items-center justify-center overflow-hidden border-2 border-white dark:border-slate-800 shadow-sm group-hover:border-[#bd4207] transition-colors">
                  <User size={20} className="text-slate-400 group-hover:text-[#bd4207]" />
                </div>
                <ChevronDown size={16} className={`text-slate-400 transition-transform ${profileMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-64 bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 py-2 z-50 animate-fade-in-up origin-top-right ring-1 ring-black/5">
                  <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-700">
                    <p className="text-sm font-bold text-slate-800 dark:text-white truncate">{currentUserObj?.name}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">{currentUserObj?.role === 'admin' ? 'Administrator' : 'Team Member'}</p>
                  </div>

                  {/* Admin Action: Switch Workspace */}
                  {currentUserObj?.role === 'admin' && (
                    <button
                      onClick={handleSwitchModel}
                      className="w-full text-left px-4 py-2.5 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-[#bd4207] transition-colors flex items-center gap-3"
                    >
                      <RefreshCw size={16} />
                      Switch Workspace
                    </button>
                  )}

                  <button
                    onClick={handleLogoutRequest}
                    className="w-full text-left px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-900/10 transition-colors flex items-center gap-3 border-t border-slate-100 dark:border-slate-700"
                  >
                    <LogOut size={16} />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Content Area */}
        <main className="flex-1 overflow-y-auto p-8 custom-scrollbar relative bg-slate-50/50 dark:bg-slate-950/50 z-0">

          {/* Module: Dashboard */}
          {activeModule === 'dashboard' && (
            <ErpDashboard
              accounts={allModelAccounts}
              employees={activeEmployees}
              shifts={shifts}
              onNavigate={handleModuleChange}
            />
          )}

          {/* Module: HRM System */}
          {activeModule === 'hrm' && (
            <div className="space-y-6 animate-fade-in-up">
              <TeamRoster
                accounts={globalModelAccounts}
                employees={employees}
                onEmployeeSelect={handleEmployeeSelect}
                onAddMember={() => {
                  setSettingsTab('users');
                  setSettingsOpen(true);
                }}
                onAnalyzeEmployee={handleAnalyzeEmployee}
                onUpdateEmployeeNote={handleUpdateEmployeeNote}
                onEmployeeDoubleClick={handleEmployeeDetailRequest}
                selectedEmployee={employeeFilter}
              />
            </div>
          )}

          {/* Module: Strategy / Targeting */}
          {activeModule === 'strategy' && (
            <div className="h-full">
              <StrategyView
                stateProfiles={stateProfiles}
                currentUser={currentUserObj?.name || 'Admin'}
              />
            </div>
          )}

          {/* Module: Inventory */}
          {activeModule === 'inventory' && (
            <div className="space-y-6 animate-fade-in-up">
              {/* Operations Toolbar */}
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white dark:bg-slate-900 p-4 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700">
                <div>
                  <h3 className="font-bold text-lg text-slate-800 dark:text-white">Account Operations</h3>
                  <p className="text-slate-500 text-sm">Manage inventory, import data, and run diagnostics.</p>
                </div>
                <div className="flex flex-wrap gap-3">

                  {/* --- BULK ACTIONS --- */}
                  {selectedAccountIds.size > 0 && (
                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 bg-blue-50 dark:bg-blue-900/20 px-3 py-1.5 rounded-lg border border-blue-100 dark:border-blue-800 animate-fade-in w-full sm:w-auto">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-blue-400 whitespace-nowrap">
                        <CheckSquare size={14} />
                        {selectedAccountIds.size} Selected
                      </div>

                      <div className="flex gap-2 w-full sm:w-auto">
                        <select
                          className="bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 text-xs rounded px-2 py-1 outline-none cursor-pointer flex-1"
                          value={bulkAssignEmployee}
                          onChange={(e) => setBulkAssignEmployee(e.target.value)}
                        >
                          <option value="">Assign Employee...</option>
                          <option value="BIN_ALL">🗑️ Move to Banned Bin</option>
                          {activeEmployees.map(emp => (
                            <option key={emp.id} value={emp.name}>{emp.name}</option>
                          ))}
                        </select>

                        {/* Bulk Model Assign (Admin Only) */}
                        {currentModel === 'ALL' && (
                          <select
                            className="bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 text-xs rounded px-2 py-1 outline-none cursor-pointer flex-1"
                            value={bulkAssignModel}
                            onChange={(e) => setBulkAssignModel(e.target.value)}
                          >
                            <option value="">Move to Model...</option>
                            {storedModels.map(m => (
                              <option key={m.id} value={m.name}>{m.name}</option>
                            ))}
                          </select>
                        )}

                        <button
                          onClick={handleBulkAssignAction}
                          disabled={!bulkAssignEmployee && !bulkAssignModel}
                          className="text-xs bg-blue-600 hover:bg-blue-700 text-white px-3 py-1 rounded font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          Apply
                        </button>
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handlePurgeRequest}
                    className="bg-white dark:bg-slate-800 border border-red-200 dark:border-red-900/50 hover:bg-red-50 dark:hover:bg-red-900/20 text-red-600 dark:text-red-400 px-4 py-2 rounded-lg text-sm font-medium transition-colors shadow-sm flex items-center gap-2 cursor-pointer z-10"
                  >
                    <Trash2 size={16} />
                    Clear Inventory
                  </button>
                  <button
                    onClick={() => setMassUploadOpen(true)}
                    className="bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 px-4 py-2 rounded-lg text-sm font-medium transition-colors shadow-sm flex items-center gap-2 z-10"
                  >
                    <FileSpreadsheet size={16} />
                    Mass Import
                  </button>
                  <button
                    onClick={() => setAddAccountOpen(true)}
                    className="bg-[#bd4207] hover:bg-[#a33604] text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors shadow-sm flex items-center gap-2 z-10"
                  >
                    + Add Account
                  </button>
                </div>
              </div>

              <ScraperControl
                lastCheckTime={lastCheckTime}
                onRunCheck={handleRunAdminCheck}
                onStopCheck={handleStopCheck}
                isChecking={isChecking}
                progressPercentage={progressPercentage}
                selectedCount={selectedAccountIds.size}
              />

              <AccountTable
                accounts={filteredAccounts}
                selectedAccountIds={selectedAccountIds}
                checkingIds={checkingIds}
                onBin={handleBinAccount}
                onRunAiStrategy={handleAiStrategy}
                onToggleSelect={handleToggleSelect}
                onToggleAll={handleToggleAll}
                onUpdateAccount={handleUpdateAccount}
                stateProfiles={stateProfiles}
                employees={activeEmployees}
                showModelColumn={currentModel === 'ALL'}
              />
            </div>
          )}

          {/* Module: Reports */}
          {activeModule === 'reports' && (
            <ReportsView
              accounts={rawModelAccounts}
              shifts={shifts}
              viewerRole="admin"
              onBack={() => handleModuleChange('dashboard')}
            />
          )}

          {/* Module: Archive */}
          {activeModule === 'archive' && (
            <BannedBinView
              accounts={binnedAccounts}
              onRestore={handleRestoreFromBin}
              onDeletePermanently={handlePermanentDelete}
            />
          )}

        </main>
      </div>

      {/* --- PURGE SECURITY MODAL --- */}
      {purgeModalOpen && (
        <div className="fixed inset-0 bg-black/80 z-[100] flex items-center justify-center p-4 backdrop-blur-md">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl max-w-sm w-full p-6 animate-fade-in-up border-t-4 border-red-600">
            <div className="flex items-center gap-3 text-red-600 mb-6">
              <div className="bg-red-100 dark:bg-red-900/30 p-3 rounded-full"><ShieldAlert size={32} /></div>
              <div>
                <h3 className="text-xl font-bold text-slate-900 dark:text-white">Security Clearance</h3>
                <p className="text-xs font-bold uppercase tracking-wider">Level 5 Access Required</p>
              </div>
            </div>

            <p className="text-slate-600 dark:text-slate-300 text-sm mb-6 leading-relaxed">
              You are attempting to <strong className="text-red-600">PERMANENTLY DELETE</strong> the entire account inventory.
              <br /><br />
              This action cannot be undone. Enter the Master Password to proceed.
            </p>

            <div className="space-y-4">
              <div className="relative">
                <Lock size={16} className="absolute left-3 top-3 text-slate-400" />
                <input
                  autoFocus
                  type="password"
                  placeholder="Enter Master Password"
                  className="w-full pl-10 pr-4 py-2.5 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-red-500 outline-none bg-slate-50 dark:bg-slate-800 dark:text-white font-mono"
                  value={purgePasswordInput}
                  onChange={(e) => setPurgePasswordInput(e.target.value)}
                />
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => setPurgeModalOpen(false)}
                  className="flex-1 py-2.5 text-slate-500 dark:text-slate-400 font-bold hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={executePurge}
                  disabled={isPurging}
                  className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 text-white font-bold rounded-lg shadow-lg transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isPurging ? 'Purging...' : 'CONFIRM PURGE'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Global Modals */}
      <AiModal
        isOpen={aiModal.isOpen}
        onClose={() => setAiModal(prev => ({ ...prev, isOpen: false }))}
        title={aiModal.title}
        content={aiModal.content}
        isLoading={aiModal.isLoading}
      />

      <EmployeeInsightModal
        isOpen={insightModalOpen}
        onClose={() => setInsightModalOpen(false)}
        employeeName={insightEmployee}
        shiftData={insightShiftData}
        aiInsight={insightContent}
        isLoading={insightLoading}
      />

      <EmployeeDetailModal
        isOpen={employeeDetailModalOpen}
        onClose={() => setEmployeeDetailModalOpen(false)}
        employee={selectedEmployeeForDetail}
        shifts={shifts}
        accounts={globalModelAccounts}
        onUpdateNote={handleUpdateEmployeeNote}
      />

      <AddAccountModal
        isOpen={addAccountOpen}
        onClose={() => setAddAccountOpen(false)}
        onSave={handleSaveNewAccount}
        currentModel={currentModel}
        availableModels={storedModels}
        defaultEmployee={employeeFilter !== 'ALL' ? employeeFilter : undefined}
      />

      <MassUploadModal
        isOpen={massUploadOpen}
        onClose={() => setMassUploadOpen(false)}
        onSave={handleMassUpload}
        currentModel={currentModel}
        defaultEmployee={employeeFilter !== 'ALL' ? employeeFilter : undefined}
        employees={activeEmployees}
        stateProfiles={stateProfiles}
        availableModels={storedModels}
      />

      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => { setSettingsOpen(false); if (activeModule === 'settings') setActiveModule('dashboard'); }}
        employees={employees}
        onUpdateEmployees={setEmployees}
        currentUserId={currentUserId}
        initialTab={settingsTab}
        availableModels={availableModels}
      />

      {/* Logout Confirmation Modal */}
      {logoutConfirmOpen && (
        <div className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl max-w-sm w-full p-6 animate-fade-in-up border-t-4 border-[#bd4207]">
            <div className="flex items-center gap-3 text-[#bd4207] mb-4">
              <div className="bg-orange-100 dark:bg-orange-900/30 p-3 rounded-full"><LogOut size={24} /></div>
              <h3 className="text-lg font-bold">Sign Out?</h3>
            </div>
            <p className="text-slate-600 dark:text-slate-300 mb-6 text-sm">
              Are you sure you want to sign out?
            </p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setLogoutConfirmOpen(false)}
                className="px-4 py-2 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors font-medium text-sm"
              >
                Cancel
              </button>
              <button
                onClick={handleLogout}
                className="px-4 py-2 bg-[#bd4207] hover:bg-[#a33604] text-white font-bold rounded-lg shadow-md transition-colors text-sm"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}