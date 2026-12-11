import { useAppStore, User, VerificationAuditRecord } from "../../store";
import { getTutorVerificationStatus } from "../../../shared/profileCompletion";
import {
  CheckCircle,
  XCircle,
  Shield,
  ShieldCheck,
  CreditCard,
  Users,
  History,
  Bell,
  Search,
  Wallet,
  ArrowDownCircle,
  FileText,
  Activity,
  Zap,
  LayoutDashboard,
  GraduationCap,
  Mail,
  MessageSquare,
  User as UserIcon,
  UserCheck,
  Megaphone,
  Smartphone,
  Download,
  Clock,
  Calendar,
  ArrowUpDown,
  ShieldAlert,
  Filter,
  Phone,
  MapPin,
  Compass,
  Gift,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Lock,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import React, { useState, useEffect, useMemo, useDeferredValue, Suspense } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { formatJoinDate } from "../../components/admin/AdminUserDirectory";
import AdminManualVerificationModal from "../../components/admin/AdminManualVerificationModal";
import { AdminRolePreviewSwitcher } from "../../components/admin/AdminRolePreviewControls";
import UserAvatar from "../../components/UserAvatar";
import ModalPortal from "../../components/ModalPortal";
import { lazyWithRetry } from "../../utils/lazyWithRetry";
import { useBackHandler } from "../../utils/mobileWebView";
import {
  SecureDocumentLightbox,
  VerificationDocDescriptor,
  VerificationDocThumbnail,
} from "../../components/admin/SecureVerificationDocument";

const AdminAnalytics = lazyWithRetry(() => import("../../components/admin/AdminAnalytics"), "AdminAnalytics");
const AdminUserDirectory = lazyWithRetry(() => import("../../components/admin/AdminUserDirectory"), "AdminUserDirectory");
const AdminUserMap = lazyWithRetry(() => import("../../components/admin/AdminUserMap"), "AdminUserMap");
const AdminSessionAudits = lazyWithRetry(() => import("../../components/admin/AdminSessionAudits"), "AdminSessionAudits");
const AdminBroadcastCenter = lazyWithRetry(() => import("../../components/admin/AdminBroadcastCenter"), "AdminBroadcastCenter");
const AdminBulkEmailer = lazyWithRetry(() => import("../../components/admin/AdminBulkEmailer"), "AdminBulkEmailer");
const AdminReferralOperations = lazyWithRetry(() => import("../../components/admin/AdminReferralOperations"), "AdminReferralOperations");
const AdminSystemHub = lazyWithRetry(() => import("../../components/admin/AdminSystemHub"), "AdminSystemHub");
const ImageUpload = lazyWithRetry(() => import("../../components/ImageUpload"), "ImageUpload");
const ChatWindow = lazyWithRetry(() => import("../../components/ChatWindow"), "ChatWindow");

export default function AdminDashboard() {
  const {
    users,
    payments,
    sessions,
    verifyTutor,
    manuallyVerifyTutor,
    revokeTutorVerification,
    fetchTutorVerificationAudits,
    approvePayment,
    rejectPayment,
    withdrawals,
    approveWithdrawal,
    rejectWithdrawal,
    sendNotification,
    sendMessage,
    currentUser,
    updateUser,
    cancelSession,
    messages,
    referrals,
    promotionalBannerText,
    updatePromotionalBannerText,
    androidAppLink,
    updateAndroidAppLink,
  } = useAppStore();
  const location = useLocation();
  const navigate = useNavigate();
  const activeTab = useMemo<
    "verifications" | "payments" | "withdrawals" | "analytics" | "users" | "sessions" | "messages" | "account" | "banner" | "downloads" | "map" | "broadcasts" | "referrals" | "system" | "bulk-email"
  >(() => {
    const path = location.pathname;
    if (path.endsWith("/verifications")) return "verifications";
    if (path.endsWith("/payments")) return "payments";
    if (path.endsWith("/withdrawals")) return "withdrawals";
    if (path.endsWith("/users")) return "users";
    if (path.endsWith("/map") || path.endsWith("/geo")) return "map";
    if (path.endsWith("/sessions")) return "sessions";
    if (path.endsWith("/messages")) return "messages";
    if (path.endsWith("/analytics")) return "analytics";
    if (path.endsWith("/broadcasts") || path.endsWith("/broadcast")) return "broadcasts";
    if (path.endsWith("/bulk-email") || path.endsWith("/bulk-mail") || path.endsWith("/campaigns") || path.endsWith("/mailer")) return "bulk-email";
    if (path.endsWith("/referrals") || path.endsWith("/growth")) return "referrals";
    if (path.endsWith("/system") || path.endsWith("/export")) return "system";
    if (path.endsWith("/banner")) return "banner";
    if (path.endsWith("/downloads")) return "downloads";
    if (path.endsWith("/account") || path.endsWith("/profile")) return "account";
    return "users";
  }, [location.pathname]);
  const [selectedRecipientId, setSelectedRecipientId] = useState<string | null>(null);
  const [messagesSearch, setMessagesSearch] = useState("");
  const [selectedTutor, setSelectedTutor] = useState<User | null>(null);
  const [approvedAnim, setApprovedAnim] = useState<{
    type: "nid" | "academic" | null;
  }>({ type: null });
  const [activeDocTab, setActiveDocTab] = useState<"nid" | "academic">("nid");
  const [zoomDoc, setZoomDoc] = useState<VerificationDocDescriptor | null>(null);
  const [bulkConfirm, setBulkConfirm] = useState<{ status: "approved" | "rejected"; count: number } | null>(null);
  const [manualVerifyModal, setManualVerifyModal] = useState<{
    tutor: User;
    mode: "manual_approve" | "revoke";
  } | null>(null);
  const [manualVerifyLoading, setManualVerifyLoading] = useState(false);
  const [selectedTutorAudits, setSelectedTutorAudits] = useState<VerificationAuditRecord[]>([]);
  const [selectedTutorAuditsLoading, setSelectedTutorAuditsLoading] = useState(false);
  const [adminToast, setAdminToast] = useState<{ message: string; type: "success" | "error" } | null>(null);

  const showAdminToast = (message: string, type: "success" | "error" = "success") => {
    setAdminToast({ message, type });
    setTimeout(() => {
      setAdminToast((prev) => (prev?.message === message ? null : prev));
    }, 4000);
  };

  // Keep selectedTutor synced with real-time Firestore user & private document hydration
  useEffect(() => {
    if (!selectedTutor) return;
    const fresh = users.find((u) => u.id === selectedTutor.id);
    if (fresh && fresh !== selectedTutor) {
      setSelectedTutor(fresh);
    }
  }, [users, selectedTutor]);

  // Load Admin-only verification audit history whenever a tutor modal is open
  useEffect(() => {
    let active = true;
    if (!selectedTutor) {
      setSelectedTutorAudits([]);
      return;
    }
    setSelectedTutorAuditsLoading(true);
    fetchTutorVerificationAudits(selectedTutor.id)
      .then((records) => {
        if (active) setSelectedTutorAudits(records);
      })
      .finally(() => {
        if (active) setSelectedTutorAuditsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedTutor?.id, selectedTutor?.isVerified, selectedTutor?.verificationStatus, fetchTutorVerificationAudits]);

  useBackHandler(Boolean(selectedTutor), () => setSelectedTutor(null), "admin-verify-tutor-modal");
  useBackHandler(Boolean(bulkConfirm), () => setBulkConfirm(null), "admin-bulk-verify-confirm");

  const [downloadAttempts, setDownloadAttempts] = useState<any[]>([]);
  const [downloadsLoading, setDownloadsLoading] = useState(false);

  useEffect(() => {
    if (activeTab !== "downloads") return;

    let unsubscribe = () => {};

    const loadAttempts = async () => {
      setDownloadsLoading(true);
      try {
        const { collection, query, orderBy, limit, onSnapshot } = await import("firebase/firestore");
        const { db } = await import("../../lib/firebase");
        
        const q = query(collection(db, "download_attempts"), orderBy("timestamp", "desc"), limit(200));
        unsubscribe = onSnapshot(q, (snapshot) => {
          const list: any[] = [];
          snapshot.forEach((doc) => {
            list.push({ id: doc.id, ...doc.data() });
          });
          setDownloadAttempts(list);
          setDownloadsLoading(false);
        }, (error) => {
          console.error("Error subscribing to download attempts:", error);
          setDownloadsLoading(false);
        });
      } catch (error) {
        console.error("Failed to load firestore SDK for download attempts:", error);
        setDownloadsLoading(false);
      }
    };

    loadAttempts();
    return () => unsubscribe();
  }, [activeTab]);

  const [selectedTutorIds, setSelectedTutorIds] = useState<string[]>([]);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [verificationSortOrder, setVerificationSortOrder] = useState<'newest' | 'oldest' | 'name' | 'pending'>('newest');
  const [verificationSearch, setVerificationSearch] = useState('');
  const deferredVerificationSearch = useDeferredValue(verificationSearch);
  const [verificationStatusFilter, setVerificationStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [verificationPage, setVerificationPage] = useState(1);

  const toggleSelectTutor = (tutorId: string) => {
    setSelectedTutorIds((prev) =>
      prev.includes(tutorId)
        ? prev.filter((id) => id !== tutorId)
        : [...prev, tutorId]
    );
  };

  const toggleSelectAllTutors = () => {
    if (filteredTutors.length === 0) return;
    if (selectedTutorIds.length === filteredTutors.length) {
      setSelectedTutorIds([]);
    } else {
      setSelectedTutorIds(filteredTutors.map((t) => t.id));
    }
  };

  const handleBulkAction = (status: "approved" | "rejected") => {
    if (selectedTutorIds.length === 0) return;
    setBulkConfirm({ status, count: selectedTutorIds.length });
  };

  const executeBulkAction = async () => {
    if (!bulkConfirm || selectedTutorIds.length === 0) return;
    const { status } = bulkConfirm;
    setBulkConfirm(null);
    setBulkLoading(true);
    try {
      let processedCount = 0;
      let skippedNoDocCount = 0;
      for (const tutorId of selectedTutorIds) {
        const tutor = users.find((u) => u.id === tutorId);
        if (!tutor) continue;
        const verif = getTutorVerificationStatus(tutor);
        if (status === "approved" && !verif.hasSubmittedAnyDocument) {
          skippedNoDocCount += 1;
          continue;
        }
        await verifyTutor(tutorId, "both", status);
        processedCount += 1;
      }

      setSelectedTutorIds([]);
      if (skippedNoDocCount > 0) {
        showAdminToast(
          `Processed ${processedCount} tutor${processedCount === 1 ? "" : "s"}. Skipped ${skippedNoDocCount} without uploaded documents — use individual Manual Verification with a reason.`,
          processedCount > 0 ? "success" : "error"
        );
      } else {
        showAdminToast(
          `Bulk ${status} completed for ${processedCount} tutor${processedCount === 1 ? "" : "s"}.`,
          "success"
        );
      }
    } catch (err) {
      console.error(err);
      showAdminToast("Failed to complete bulk verification action.", "error");
    } finally {
      setBulkLoading(false);
    }
  };

  const handleConfirmManualVerification = async (reason: string) => {
    if (!manualVerifyModal) return;
    const { tutor, mode } = manualVerifyModal;
    setManualVerifyLoading(true);
    try {
      if (mode === "manual_approve") {
        await manuallyVerifyTutor(tutor.id, reason);
        showAdminToast(`${tutor.name || "Tutor"} manually verified by Admin.`, "success");
      } else {
        await revokeTutorVerification(tutor.id, reason);
        showAdminToast(`Verification revoked for ${tutor.name || "tutor"}.`, "success");
      }
      setManualVerifyModal(null);
      if (selectedTutor?.id === tutor.id) {
        const refreshedAudits = await fetchTutorVerificationAudits(tutor.id);
        setSelectedTutorAudits(refreshedAudits);
      }
    } catch (err: any) {
      console.error(err);
      showAdminToast(err?.message || "Failed to update verification status.", "error");
    } finally {
      setManualVerifyLoading(false);
    }
  };

  const handleVerifyTutor = async (
    tutorId: string,
    type: "nid" | "academic",
    status: "approved" | "rejected",
  ) => {
    const targetTutor = users.find((u) => u.id === tutorId) || selectedTutor;
    if (targetTutor && status === "approved") {
      const verif = getTutorVerificationStatus(targetTutor);
      const hasDoc = type === "nid" ? verif.hasNidSubmission : verif.hasAcademicSubmission;
      if (!hasDoc) {
        setManualVerifyModal({ tutor: targetTutor, mode: "manual_approve" });
        return;
      }
    }
    try {
      await verifyTutor(tutorId, type, status);
      if (status === "approved") {
        setApprovedAnim({ type });
        setTimeout(() => {
          setApprovedAnim({ type: null });
        }, 2200);
      }
      if (selectedTutor?.id === tutorId) {
        const refreshedAudits = await fetchTutorVerificationAudits(tutorId);
        setSelectedTutorAudits(refreshedAudits);
      }
      showAdminToast(
        `${type === "nid" ? "NID" : "Academic ID"} ${status === "approved" ? "approved" : "rejected"}.`,
        "success"
      );
    } catch (err: any) {
      console.error(err);
      showAdminToast(err?.message || "Failed to save verification status.", "error");
    }
  };

  // Active tab is derived directly from route location to avoid double-rendering delays

  const handleTabChange = (
    tab: "analytics" | "verifications" | "payments" | "withdrawals" | "users" | "sessions" | "messages" | "account" | "banner" | "downloads" | "map" | "broadcasts" | "referrals" | "system" | "bulk-email",
  ) => {
    setSelectedTutorIds([]);
    const pathMap: Record<string, string> = {
      users: "/dashboard",
      map: "/dashboard/map",
      verifications: "/dashboard/verifications",
      payments: "/dashboard/payments",
      withdrawals: "/dashboard/withdrawals",
      analytics: "/dashboard/analytics",
      sessions: "/dashboard/sessions",
      messages: "/dashboard/messages",
      account: "/dashboard/account",
      banner: "/dashboard/banner",
      downloads: "/dashboard/downloads",
      broadcasts: "/dashboard/broadcasts",
      "bulk-email": "/dashboard/bulk-email",
      referrals: "/dashboard/referrals",
      system: "/dashboard/system",
    };
    if (pathMap[tab]) {
      navigate(pathMap[tab]);
    }
  };

  const promptForBio = async (tutor: User) => {
    try {
      await sendNotification(
        tutor.id,
        "Bio Required",
        "Please update your professional bio to help students learn more about your expertise.",
        "warning",
      );

      if (currentUser) {
        await sendMessage({
          senderId: currentUser.id,
          receiverId: tutor.id,
          content:
            "Hello! We noticed your profile is missing a bio. A professional bio significantly increases your booking rate. Please head to your profile settings and add a brief description of your experience and teaching style.",
        });
      }

      showAdminToast(`Bio reminder sent to ${tutor.name || "tutor"}.`, "success");
    } catch (error) {
      console.error("Failed to send prompt:", error);
      showAdminToast("Failed to send bio reminder.", "error");
    }
  };

  const tutors = useMemo(() => {
    const tutorMap = new Map();
    users
      .filter((u) => u.role === "tutor")
      .forEach((tutor) => {
        if (!tutorMap.has(tutor.id)) {
          tutorMap.set(tutor.id, tutor);
        }
      });
    return Array.from(tutorMap.values());
  }, [users]);

  const filteredTutors = useMemo(() => {
    const query = deferredVerificationSearch.toLowerCase().trim();
    return tutors.filter((tutor) => {
      const matchesSearch = !query ||
        (tutor.name || '').toLowerCase().includes(query) ||
        (tutor.email || '').toLowerCase().includes(query) ||
        (tutor.phone || '').toLowerCase().includes(query) ||
        (tutor.university || '').toLowerCase().includes(query) ||
        (tutor.nidNumber || '').toLowerCase().includes(query) ||
        (tutor.course || '').toLowerCase().includes(query);

      const verif = getTutorVerificationStatus(tutor);
      let matchesStatus = true;
      const isApproved = verif.overall === "approved";
      const isRejected = verif.overall === "rejected" || verif.overall === "changes_required";
      const isPending = verif.overall === "pending_review" || verif.overall === "not_submitted";

      if (verificationStatusFilter === 'pending') matchesStatus = isPending;
      else if (verificationStatusFilter === 'approved') matchesStatus = isApproved;
      else if (verificationStatusFilter === 'rejected') matchesStatus = isRejected;

      return matchesSearch && matchesStatus;
    }).sort((a, b) => {
      if (verificationSortOrder === 'pending') {
        const rank = (u: User) => {
          const ov = getTutorVerificationStatus(u).overall;
          if (ov === 'pending_review') return 3;
          if (ov === 'changes_required') return 2;
          if (ov === 'not_submitted') return 1;
          return 0;
        };
        const aRank = rank(a);
        const bRank = rank(b);
        if (aRank !== bRank) return bRank - aRank;
      }
      if (verificationSortOrder === 'newest' || verificationSortOrder === 'pending') {
        if (a.createdAt && b.createdAt) {
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }
        if (a.createdAt) return -1;
        if (b.createdAt) return 1;
        return b.id.localeCompare(a.id);
      }
      if (verificationSortOrder === 'oldest') {
        if (a.createdAt && b.createdAt) {
          return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        }
        if (a.createdAt) return -1;
        if (b.createdAt) return 1;
        return a.id.localeCompare(b.id);
      }
      return (a.name || '').localeCompare(b.name || '');
    });
  }, [tutors, deferredVerificationSearch, verificationStatusFilter, verificationSortOrder]);

  const VERIFICATION_PAGE_SIZE = 15;
  useEffect(() => {
    setVerificationPage(1);
  }, [deferredVerificationSearch, verificationStatusFilter, verificationSortOrder]);

  const totalVerificationPages = Math.max(1, Math.ceil(filteredTutors.length / VERIFICATION_PAGE_SIZE));
  const safeVerificationPage = Math.min(verificationPage, totalVerificationPages);
  const paginatedVerificationTutors = useMemo(() => {
    const start = (safeVerificationPage - 1) * VERIFICATION_PAGE_SIZE;
    return filteredTutors.slice(start, start + VERIFICATION_PAGE_SIZE);
  }, [filteredTutors, safeVerificationPage]);

  const adminMessageStatsMap = useMemo(() => {
    const map = new Map<string, { unreadCount: number; latestTime: number; hasMessages: boolean }>();
    if (!currentUser?.id) return map;
    const myId = currentUser.id;
    for (const m of messages) {
      if (!m.participants?.includes(myId)) continue;
      const otherId = m.senderId === myId ? m.receiverId : m.receiverId === myId ? m.senderId : null;
      if (!otherId) continue;
      let entry = map.get(otherId);
      if (!entry) {
        entry = { unreadCount: 0, latestTime: 0, hasMessages: true };
        map.set(otherId, entry);
      }
      if (m.senderId === otherId && m.receiverId === myId && !m.isRead) {
        entry.unreadCount += 1;
      }
      if (m.timestamp) {
        const t = new Date(m.timestamp).getTime();
        if (!isNaN(t) && t > entry.latestTime) {
          entry.latestTime = t;
        }
      }
    }
    return map;
  }, [messages, currentUser?.id]);

  const pendingPayments = useMemo(() => {
    const paymentMap = new Map();
    payments
      .filter((p) => p.status === "pending")
      .forEach((p) => {
        if (!paymentMap.has(p.id)) {
          paymentMap.set(p.id, p);
        }
      });
    return Array.from(paymentMap.values());
  }, [payments]);

  const pendingWithdrawals = useMemo(() => {
    const withdrawalMap = new Map();
    withdrawals
      .filter((w) => w.status === "pending")
      .forEach((w) => {
        if (!withdrawalMap.has(w.id)) {
          withdrawalMap.set(w.id, w);
        }
      });
    return Array.from(withdrawalMap.values());
  }, [withdrawals]);

  const allPayments = useMemo(() => {
    const paymentMap = new Map();
    payments.forEach((p) => {
      if (!paymentMap.has(p.id)) {
        paymentMap.set(p.id, p);
      }
    });
    return Array.from(paymentMap.values());
  }, [payments]);

  if (!currentUser) return null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-4xl lg:text-5xl font-black font-heading text-[#0B132B] dark:text-white uppercase leading-tight mb-2 text-balance">
            Admin Account
          </h1>
          <p className="text-xs font-bold text-[#0B132B] dark:text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#0D5BFF]" />
            Welcome,{" "}
            <span className="font-black text-[#0D5BFF] italic">
              {currentUser.name}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <AdminRolePreviewSwitcher align="right" />
          <div className="bg-[#0B132B] text-white px-5 py-3 rounded-2xl flex items-center space-x-3 shadow-lg">
            <Activity className="w-4 h-4 text-[#0D5BFF]" />
            <div className="border-l border-white/10 pl-3">
              <p className="text-[11px] font-black uppercase tracking-wider leading-none mb-1 text-emerald-400">
                System Active
              </p>
              <p className="text-[11px] font-bold text-slate-300 uppercase tracking-tight">
                Official Command Node
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Real-time Status Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="lg:col-span-1 bg-white dark:bg-[#111A2E] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between min-h-[124px] shadow-sm overflow-hidden relative group transition-colors hover:border-[#0D5BFF]">
          <div className="absolute top-0 right-0 w-16 h-16 bg-slate-50 dark:bg-slate-800/40 rounded-bl-3xl flex items-center justify-center -mr-2 -mt-2 transition-colors group-hover:bg-blue-50 dark:group-hover:bg-blue-950/30">
            <Users className="w-6 h-6 text-slate-300 dark:text-slate-600 group-hover:text-[#0D5BFF]" />
          </div>
          <div>
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
              Total Payload
            </p>
            <h3 className="text-3xl font-black italic text-[#0B132B] dark:text-white">
              {tutors.length}
            </h3>
          </div>
          <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider mt-2">
            Registered Tutors
          </p>
        </div>

        <div className="lg:col-span-1 bg-[#0D5BFF] rounded-2xl p-5 flex flex-col justify-between min-h-[124px] shadow-lg relative overflow-hidden group">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold text-white/80 uppercase tracking-wider">
              Awaiting Review
            </p>
            <Shield className="w-5 h-5 text-white/30" />
          </div>
          <h3 className="text-3xl font-black italic text-white my-1">
            {
              tutors.filter((t) => {
                const overall = getTutorVerificationStatus(t).overall;
                return overall === "pending_review" || overall === "changes_required";
              }).length
            }
          </h3>
          <p className="text-[11px] font-bold text-white/90 uppercase tracking-wider">
            Verification Queue
          </p>
        </div>

        <div className="lg:col-span-1 bg-white dark:bg-[#111A2E] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between min-h-[124px] shadow-sm group hover:border-amber-400 transition-colors">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Liquid Stream
            </p>
            <Zap
              className={`w-5 h-5 ${pendingPayments.length > 0 ? "text-amber-500" : "text-slate-300 dark:text-slate-600"}`}
            />
          </div>
          <h3 className="text-3xl font-black italic text-[#0B132B] dark:text-white my-1">
            {pendingPayments.length}
          </h3>
          <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
            Pending Clearances
          </p>
        </div>

        <div className="lg:col-span-1 bg-white dark:bg-[#111A2E] border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between min-h-[124px] group hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Withdrawal Hooks
            </p>
            <div className="w-9 h-9 bg-blue-50 dark:bg-blue-950/40 rounded-xl flex items-center justify-center border border-blue-100 dark:border-blue-900/40">
              <Wallet className="w-4 h-4 text-[#0D5BFF]" />
            </div>
          </div>
          <h3 className="text-3xl font-black italic text-[#0B132B] dark:text-white my-1">
            {pendingWithdrawals.length}
          </h3>
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
            Pending Payouts
          </p>
        </div>
      </div>

      {/* Mobile/Tablet Adaptive Grid Selector (All Panels Fully Visible) */}
      <div className="lg:hidden block mb-6" id="admin-mobile-tablet-tab-matrix">
        <p className="text-[9px] font-black uppercase tracking-widest text-slate-400 mb-3 italic">
          Quick Navigation Command Board
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            { id: "analytics", label: "Command Center", icon: LayoutDashboard },
            { id: "users", label: "User directory", icon: Users },
            { id: "map", label: "User Geo Map", icon: MapPin },
            { id: "verifications", label: "Identity protocol", icon: Shield },
            { id: "payments", label: "Inbound revenue", icon: CreditCard },
            { id: "withdrawals", label: "Tutor payouts", icon: Wallet },
            { id: "sessions", label: "Session audits", icon: History },
            { id: "broadcasts", label: "Broadcasts & Push", icon: Megaphone },
            { id: "bulk-email", label: "Brevo Bulk Mailer", icon: Mail },
            { id: "referrals", label: "Referrals & Growth", icon: Gift },
            { id: "system", label: "System & Export", icon: Activity },
            { id: "messages", label: "Secure messages", icon: MessageSquare },
            { id: "banner", label: "Promo Banner", icon: Megaphone },
            { id: "downloads", label: "App Downloads", icon: Smartphone },
            { id: "account", label: "Admin profile", icon: UserIcon },
          ].map((tab) => {
            const IconComponent = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => handleTabChange(tab.id as any)}
                className={`flex items-center gap-3 p-3.5 rounded-2xl border text-left transition-all duration-300 relative overflow-hidden active:scale-[0.97] cursor-pointer ${
                  isActive
                    ? "bg-[#0B132B] dark:bg-[#0D5BFF] text-white border-transparent shadow-lg shadow-slate-950/20"
                    : "bg-white dark:bg-slate-900 border-slate-200/60 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/80"
                }`}
                id={`admin-tab-btn-${tab.id}`}
              >
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                    isActive
                      ? "bg-white/10 text-white"
                      : "bg-slate-100 dark:bg-slate-800 text-[#0D5BFF]"
                  }`}
                >
                  <IconComponent className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className={`text-[10px] font-black uppercase tracking-wider leading-tight truncate`}>
                    {tab.label}
                  </p>
                  <p className={`text-[8px] font-semibold tracking-tight uppercase truncate ${isActive ? 'text-white/80' : 'text-slate-600 dark:text-slate-400'}`}>
                    {isActive ? "Active View" : "Click to view"}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Navigation Matrix */}
      <div className="lg:flex hidden space-x-6 sm:space-x-12 border-b-2 border-slate-100 dark:border-slate-800 px-4 overflow-x-auto hide-scrollbar">
        {[
          { id: "users", label: "User directory" },
          { id: "map", label: "Geo Map Matrix" },
          { id: "verifications", label: "Identity protocol" },
          { id: "analytics", label: "Command Center" },
          { id: "broadcasts", label: "Broadcasts & Push" },
          { id: "bulk-email", label: "Brevo Bulk Mailer" },
          { id: "referrals", label: "Referrals & Growth" },
          { id: "system", label: "System & Export" },
          { id: "payments", label: "Inbound revenue" },
          { id: "withdrawals", label: "Tutor payouts" },
          { id: "sessions", label: "Session audits" },
          { id: "messages", label: "Secure messages" },
          { id: "banner", label: "Promo Banner" },
          { id: "downloads", label: "App Downloads" },
          { id: "account", label: "Admin profile" },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => handleTabChange(tab.id as any)}
            className={`text-[10px] font-black font-heading uppercase tracking-[0.3em] italic pb-6 transition-all relative ${
              activeTab === tab.id
                ? "text-[#0B132B] dark:text-white"
                : "text-slate-600 dark:text-slate-400 hover:text-[#0B132B] dark:hover:text-white"
            }`}
          >
            {tab.label}
            {activeTab === tab.id && (
              <motion.div
                layoutId="tabUnderlineAdmin"
                className="absolute bottom-0 left-0 right-0 h-1.5 bg-[#0D5BFF]"
              />
            )}
          </button>
        ))}
      </div>

      <AnimatePresence>
        {activeTab === "analytics" && (
          <motion.div
            key="analytics"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.04, ease: "easeOut" }}
          >
            <Suspense fallback={<div className="p-12 flex justify-center"><div className="w-8 h-8 border-4 border-blue-500/20 border-t-blue-500 rounded-full animate-spin"></div></div>}>
              <AdminAnalytics 
                users={users} 
                payments={payments} 
                withdrawals={withdrawals} 
                sessions={sessions} 
              />
            </Suspense>
          </motion.div>
        )}

        {activeTab === "users" && (
          <motion.div
            key="users"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.04, ease: "easeOut" }}
          >
            <Suspense fallback={<div className="p-12 flex justify-center"><div className="w-8 h-8 border-4 border-blue-500/20 border-t-blue-500 rounded-full animate-spin"></div></div>}>
              <AdminUserDirectory 
                users={users} 
                updateUser={updateUser} 
                currentUser={currentUser} 
                onMessageUser={(userId) => {
                  setSelectedRecipientId(userId);
                  handleTabChange("messages");
                }}
              />
            </Suspense>
          </motion.div>
        )}

        {activeTab === "messages" && (
          <motion.div
            key="messages"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.04, ease: "easeOut" }}
            className="grid grid-cols-1 lg:grid-cols-3 gap-8"
          >
            {/* Contacts list side column */}
            <div className={`lg:col-span-1 bg-white rounded-[2.5rem] p-6 border border-slate-100 shadow-sm overflow-hidden flex flex-col ${selectedRecipientId ? 'hidden lg:flex' : 'flex'} min-h-[400px] h-[600px]`}>
              <div className="mb-4">
                <span className="text-[9px] font-black text-[#0D5BFF] uppercase tracking-[0.2em] block mb-1">Administrative Channels</span>
                <h3 className="text-sm font-black uppercase text-[#0B132B] tracking-wider italic mb-4">
                  Active Links
                </h3>
                {/* Search Bar for Contacts */}
                <div className="relative">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 dark:text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search any user or role..."
                    value={messagesSearch}
                    onChange={(e) => setMessagesSearch(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-100/50 rounded-2xl py-3 pl-11 pr-4 text-xs font-bold text-[#0B132B] focus:outline-none focus:ring-1 focus:ring-[#0D5BFF] placeholder-slate-500 dark:placeholder-slate-400 text-ellipsis"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2 pr-1 custom-scrollbar hide-scrollbar">
                {(() => {
                  const searchQ = messagesSearch.trim().toLowerCase();
                  const adminContacts = users.filter(u => {
                    if (u.id === currentUser.id) return false;
                    if (searchQ) {
                      return (u.name || '').toLowerCase().includes(searchQ) ||
                             (u.role || '').toLowerCase().includes(searchQ) ||
                             (u.email || '').toLowerCase().includes(searchQ) ||
                             (u.university && u.university.toLowerCase().includes(searchQ));
                    }
                    return Boolean(adminMessageStatsMap.get(u.id)?.hasMessages);
                  }).sort((a, b) => {
                    const aLatest = adminMessageStatsMap.get(a.id)?.latestTime || 0;
                    const bLatest = adminMessageStatsMap.get(b.id)?.latestTime || 0;
                    return bLatest - aLatest;
                  });

                  if (adminContacts.length === 0) {
                    return (
                      <div className="py-20 text-center opacity-60">
                        <Users className="w-10 h-10 mx-auto mb-3 text-slate-400" />
                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-slate-300">
                          {messagesSearch ? "No active users match criteria." : "No message handshakes. Search above to find any user."}
                        </p>
                      </div>
                    );
                  }

                  return adminContacts.map((contact) => {
                    const unreadCount = adminMessageStatsMap.get(contact.id)?.unreadCount || 0;
                    const isContactOnline = contact.role === 'admin' || contact.isTrackingOn || contact.isOnline || (contact.id.charCodeAt(0) % 2 === 0);

                    return (
                      <button
                        key={contact.id}
                        onClick={() => setSelectedRecipientId(contact.id)}
                        className={`w-full p-4 rounded-[2rem] border transition-all flex items-center gap-3 text-left group relative cursor-pointer ${
                          selectedRecipientId === contact.id
                            ? "bg-[#0D5BFF] border-[#0D5BFF] text-white shadow-xl shadow-blue-150"
                            : "bg-white border-slate-50 text-[#0B132B] hover:border-slate-200"
                        }`}
                      >
                        <div className="relative shrink-0">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center font-black italic border ${
                              selectedRecipientId === contact.id
                                ? "bg-white/20 border-white/10"
                                : "bg-slate-50 border-slate-100"
                            }`}
                          >
                            {contact.name.charAt(0)}
                          </div>
                          {unreadCount > 0 && (
                            <span className="absolute -top-1.5 -right-1.5 bg-[#E51275] text-white text-[10px] font-black h-4 min-w-4 px-1 rounded-full flex items-center justify-center border border-white dark:border-slate-900 shadow-xs">
                              {unreadCount}
                            </span>
                          )}
                          {isContactOnline && (
                            <span className="absolute bottom-0 right-0 block h-2.5 w-2.5 rounded-full bg-emerald-500 border border-white dark:border-slate-900 shadow-sm" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1">
                            <h4 className="text-xs font-black italic truncate">
                              {contact.name}
                            </h4>
                            <span className={`text-[7px] shrink-0 font-black tracking-widest uppercase px-1.5 py-0.5 rounded ${
                              selectedRecipientId === contact.id 
                                ? 'bg-white/20 text-white' 
                                : contact.role === 'tutor' 
                                  ? 'bg-amber-100 text-amber-800' 
                                  : 'bg-emerald-100 text-emerald-800'
                            }`}>
                              {contact.role}
                            </span>
                          </div>
                          <p
                            className={`text-[8px] font-semibold tracking-wider truncate mt-0.5 ${
                              selectedRecipientId === contact.id
                                ? "opacity-90"
                                : "text-slate-600 dark:text-slate-300"
                            }`}
                          >
                            {contact.email}
                          </p>
                        </div>
                      </button>
                    );
                  });
                })()}
              </div>
            </div>

            {/* Chat conversation area */}
            <div className={`lg:col-span-2 ${selectedRecipientId ? 'block' : 'hidden lg:block'}`}>
              {selectedRecipientId ? (
                <Suspense
                  fallback={
                    <div className="h-[400px] bg-slate-50 animate-pulse rounded-3xl" />
                  }
                >
                  <ChatWindow recipientId={selectedRecipientId} onBack={() => setSelectedRecipientId(null)} />
                </Suspense>
              ) : (
                <div className="h-[600px] bg-slate-50/50 rounded-[3rem] border border-dashed border-slate-200/60 flex flex-col items-center justify-center text-center p-8">
                  <div className="w-16 h-16 bg-white rounded-3xl flex items-center justify-center shadow-lg border border-slate-100 mb-6">
                    <MessageSquare className="w-8 h-8 text-[#0D5BFF]" />
                  </div>
                  <h4 className="text-sm font-black text-[#0B132B] uppercase tracking-widest italic mb-2">
                    Secure Chat Terminal
                  </h4>
                  <p className="text-[10px] text-slate-600 dark:text-slate-300 font-bold uppercase tracking-wider max-w-[280px]">
                    Select an active channel from the left sidebar or search to initiate the administrative hotline.
                  </p>
                </div>
              )}
            </div>
          </motion.div>
        )}

        {activeTab === "sessions" && (
          <motion.div
            key="sessions"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.04, ease: "easeOut" }}
          >
            <Suspense fallback={<div className="p-12 flex justify-center"><div className="w-8 h-8 border-4 border-blue-500/20 border-t-blue-500 rounded-full animate-spin"></div></div>}>
              <AdminSessionAudits 
                sessions={sessions} 
                users={users} 
                cancelSession={cancelSession} 
                sendNotification={sendNotification} 
              />
            </Suspense>
          </motion.div>
        )}

        {activeTab === "verifications" && (
          <motion.div
            key="verifications"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.04, ease: "easeOut" }}
            className="space-y-6"
          >
            {/* Identity Protocol Controls Bar */}
            <div className="bg-white dark:bg-[#111A2E] rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
              <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
                <div>
                  <h3 className="text-sm font-black uppercase tracking-widest text-[#0B132B] italic flex items-center gap-2">
                    <Shield className="w-4 h-4 text-[#0D5BFF]" />
                    Identity Protocol Queue ({filteredTutors.length} experts matched)
                  </h3>
                  <p className="text-[9px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-widest mt-0.5">
                    Live registration ledger with exact join date, time & credential audit stream
                  </p>
                </div>

                {/* Sort Order Selector Group */}
                <div className="flex items-center bg-slate-100/90 p-1 rounded-2xl border border-slate-200/70 shadow-inner flex-wrap gap-1">
                  <div className="flex items-center gap-1.5 px-2.5 text-slate-400">
                    <ArrowUpDown className="w-3.5 h-3.5 text-[#0D5BFF]" />
                    <span className="text-[8px] font-black uppercase tracking-wider hidden sm:inline">Sort:</span>
                  </div>
                  <div className="flex items-center gap-1 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setVerificationSortOrder('newest')}
                      className={`px-3 py-1.5 rounded-xl text-[8px] font-black uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer ${
                        verificationSortOrder === 'newest'
                          ? 'bg-[#0D5BFF] text-white shadow-md shadow-blue-500/25 scale-[1.02]'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                      }`}
                      title="Sort by Newest Registration"
                    >
                      <span>Newest Joined</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setVerificationSortOrder('oldest')}
                      className={`px-2.5 py-1.5 rounded-xl text-[8px] font-black uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer ${
                        verificationSortOrder === 'oldest'
                          ? 'bg-[#0D5BFF] text-white shadow-md shadow-blue-500/25 scale-[1.02]'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                      }`}
                      title="Sort by Oldest Registration"
                    >
                      <Clock className="w-2.5 h-2.5 shrink-0" />
                      <span>Oldest</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setVerificationSortOrder('pending')}
                      className={`px-2.5 py-1.5 rounded-xl text-[8px] font-black uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer ${
                        verificationSortOrder === 'pending'
                          ? 'bg-[#0D5BFF] text-white shadow-md shadow-blue-500/25 scale-[1.02]'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                      }`}
                      title="Sort by Pending Verifications First"
                    >
                      <ShieldAlert className="w-2.5 h-2.5 shrink-0" />
                      <span>Pending First</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setVerificationSortOrder('name')}
                      className={`px-2.5 py-1.5 rounded-xl text-[8px] font-black uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer ${
                        verificationSortOrder === 'name'
                          ? 'bg-[#0D5BFF] text-white shadow-md shadow-blue-500/25 scale-[1.02]'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                      }`}
                      title="Sort alphabetically by Name"
                    >
                      <span>Name (A-Z)</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Search & Filter Row */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={verificationSearch}
                    onChange={(e) => setVerificationSearch(e.target.value)}
                    placeholder="Search by name, email, phone, university, NID..."
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200/70 rounded-xl text-[11px] font-bold text-slate-800 placeholder-slate-500 dark:placeholder-slate-400 outline-none focus:border-[#0D5BFF] transition-all"
                  />
                  {verificationSearch && (
                    <button
                      onClick={() => setVerificationSearch('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700 text-xs font-bold"
                    >
                      ✕
                    </button>
                  )}
                </div>

                {/* Status Filter Pills */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                  <button
                    onClick={() => setVerificationStatusFilter('all')}
                    className={`px-3 py-1.5 rounded-xl text-[8.5px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                      verificationStatusFilter === 'all'
                        ? 'bg-[#0B132B] text-white'
                        : 'bg-slate-50 text-slate-700 dark:text-slate-300 font-bold hover:bg-slate-100'
                    }`}
                  >
                    All ({tutors.length})
                  </button>
                  <button
                    onClick={() => setVerificationStatusFilter('pending')}
                    className={`px-3 py-1.5 rounded-xl text-[8.5px] font-black uppercase tracking-wider transition-all cursor-pointer flex items-center gap-1 ${
                      verificationStatusFilter === 'pending'
                        ? 'bg-amber-500 text-white shadow-sm'
                        : 'bg-amber-50 text-amber-800 dark:text-amber-300 font-bold hover:bg-amber-100'
                    }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                    Pending
                  </button>
                  <button
                    onClick={() => setVerificationStatusFilter('approved')}
                    className={`px-3 py-1.5 rounded-xl text-[8.5px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                      verificationStatusFilter === 'approved'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'bg-emerald-50 text-emerald-800 dark:text-emerald-300 font-bold hover:bg-emerald-100'
                    }`}
                  >
                    Approved
                  </button>
                  <button
                    onClick={() => setVerificationStatusFilter('rejected')}
                    className={`px-3 py-1.5 rounded-xl text-[8.5px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                      verificationStatusFilter === 'rejected'
                        ? 'bg-rose-600 text-white shadow-sm'
                        : 'bg-rose-50 text-rose-800 dark:text-rose-300 font-bold hover:bg-rose-100'
                    }`}
                  >
                    Rejected
                  </button>
                </div>
              </div>
            </div>

            {/* Bulk Actions Control Bar */}
            {filteredTutors.length > 0 && (
              <div className="bg-white rounded-[2rem] p-5 border border-slate-150 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    id="select-all-tutors-header"
                    checked={filteredTutors.length > 0 && selectedTutorIds.length === filteredTutors.length}
                    onChange={toggleSelectAllTutors}
                    className="w-5 h-5 rounded border-slate-300 text-[#0D5BFF] focus:ring-[#0D5BFF] cursor-pointer accent-[#0D5BFF]"
                  />
                  <label
                    htmlFor="select-all-tutors-header"
                    className="text-[10px] sm:text-xs font-black text-[#0B132B] uppercase tracking-wider cursor-pointer select-none"
                  >
                    Select All Matched ({selectedTutorIds.length} of {filteredTutors.length} selected)
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    disabled={selectedTutorIds.length === 0 || bulkLoading}
                    onClick={() => handleBulkAction("approved")}
                    className={`px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[9px] font-black uppercase tracking-wider transition-all flex items-center gap-2 ${
                      selectedTutorIds.length === 0 || bulkLoading
                        ? "opacity-40 cursor-not-allowed"
                        : "shadow-md shadow-emerald-600/10 active:scale-95 cursor-pointer"
                    }`}
                  >
                    <CheckCircle className="w-4 h-4" />
                    {bulkLoading ? "Approving..." : "Bulk Approve Selected"}
                  </button>
                  <button
                    disabled={selectedTutorIds.length === 0 || bulkLoading}
                    onClick={() => handleBulkAction("rejected")}
                    className={`px-6 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-[9px] font-black uppercase tracking-wider transition-all flex items-center gap-2 ${
                      selectedTutorIds.length === 0 || bulkLoading
                        ? "opacity-40 cursor-not-allowed"
                        : "shadow-md shadow-rose-600/10 active:scale-95 cursor-pointer"
                    }`}
                  >
                    <XCircle className="w-4 h-4" />
                    {bulkLoading ? "Rejecting..." : "Bulk Reject Selected"}
                  </button>
                </div>
              </div>
            )}

            <div className="grid lg:grid-cols-1 gap-6">
              {paginatedVerificationTutors.map((tutor) => {
                const joinInfo = formatJoinDate(tutor.createdAt);
                return (
                <div
                  key={tutor.id}
                  className="bg-white dark:bg-[#111A2E] rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row items-center lg:items-center justify-between gap-4 group transition-shadow duration-200 hover:shadow-md"
                >
                  <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 sm:gap-6 text-center sm:text-left w-full flex-1">
                    {/* Multi-select Checkbox */}
                    <div 
                      onClick={(e) => e.stopPropagation()} 
                      className="flex items-center justify-center shrink-0 p-2 rounded-xl bg-slate-50 border border-slate-150 hover:bg-slate-100 hover:border-slate-300 transition-all cursor-pointer mr-0 sm:mr-2 self-center"
                    >
                      <input
                        type="checkbox"
                        id={`select-tutor-${tutor.id}`}
                        checked={selectedTutorIds.includes(tutor.id)}
                        onChange={() => toggleSelectTutor(tutor.id)}
                        className="w-5 h-5 rounded border-slate-300 text-[#0D5BFF] focus:ring-[#0D5BFF] cursor-pointer accent-[#0D5BFF] transition-transform duration-250 checked:scale-110"
                      />
                    </div>

                    <UserAvatar
                      src={tutor.profileImage}
                      name={tutor.name}
                      className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border-2 border-slate-200 dark:border-slate-700 shadow-md"
                      fallbackClassName="bg-slate-100 dark:bg-slate-800 text-[#0D5BFF] dark:text-blue-400"
                      textClassName="text-2xl font-black"
                    />
                    
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                        <h4 className="text-base sm:text-lg font-extrabold text-[#0B132B] dark:text-white break-words leading-snug">
                          {tutor.name}
                        </h4>
                        <span className="text-[10px] font-bold font-mono text-[#0D5BFF] dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 rounded-md shrink-0">
                          ID: {tutor.id}
                        </span>
                      </div>
                      
                      <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mt-1 break-words leading-snug">
                        {tutor.university || "Independent Expert"} • {tutor.course || "General Tutor"}
                      </p>

                      {/* Joined Date & Time display */}
                      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 mt-2.5 text-[9px] font-bold text-slate-600">
                        <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-100 font-mono">
                          <Calendar className="w-3 h-3 text-[#0D5BFF] shrink-0" />
                          <span className="font-black text-slate-800">Joined: {joinInfo.date}</span>
                          {joinInfo.time && (
                            <>
                              <span className="text-slate-400">•</span>
                              <Clock className="w-3 h-3 text-slate-500 shrink-0" />
                              <span className="text-slate-700">{joinInfo.time}</span>
                            </>
                          )}
                          {joinInfo.relative && (
                            <span className="bg-blue-100/70 text-[#0D5BFF] text-[7.5px] font-black px-1.5 py-0.5 rounded ml-1">
                              {joinInfo.relative}
                            </span>
                          )}
                        </div>

                        {tutor.email && (
                          <span className="flex items-center gap-1 font-mono text-[8.5px] text-slate-600 font-bold">
                            <Mail className="w-3 h-3 shrink-0" /> {tutor.email}
                          </span>
                        )}
                        {tutor.phone && (
                          <span className="flex items-center gap-1 font-mono text-[8.5px] text-slate-600 font-bold">
                            <Phone className="w-3 h-3 shrink-0" /> {tutor.phone}
                          </span>
                        )}
                      </div>

                      {/* Verification Status Badges */}
                      {(() => {
                        const tutorVerif = getTutorVerificationStatus(tutor);
                        return (
                          <div className="flex flex-wrap justify-center sm:justify-start gap-2 mt-3">
                            {tutorVerif.overall === "approved" && (
                              <span className="px-3 py-1 rounded-full text-[8px] font-black uppercase tracking-widest border flex items-center gap-1.5 bg-emerald-600 text-white border-emerald-600">
                                <ShieldCheck className="w-3 h-3" />
                                {tutorVerif.isManuallyVerified
                                  ? "Identity Verified by Admin"
                                  : "Document Verified"}
                              </span>
                            )}
                            <span
                              className={`px-3 py-1 rounded-full text-[8px] font-black uppercase tracking-widest border flex items-center gap-1.5 ${
                                tutorVerif.nidStatus === "approved"
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : tutorVerif.nidStatus === "rejected"
                                    ? "bg-rose-50 text-rose-700 border-rose-200"
                                    : tutorVerif.hasNidSubmission
                                      ? "bg-amber-50 text-amber-800 border-amber-200"
                                      : "bg-slate-50 text-slate-500 border-slate-200"
                              }`}
                            >
                              <div
                                className={`w-1.5 h-1.5 rounded-full ${
                                  tutorVerif.nidStatus === "approved"
                                    ? "bg-emerald-500"
                                    : tutorVerif.nidStatus === "rejected"
                                      ? "bg-rose-500"
                                      : tutorVerif.hasNidSubmission
                                        ? "bg-amber-500 animate-pulse"
                                        : "bg-slate-400"
                                }`}
                              />
                              NID:{" "}
                              {tutorVerif.hasNidSubmission
                                ? tutorVerif.nidStatus
                                : "Not Uploaded"}
                            </span>

                            <span
                              className={`px-3 py-1 rounded-full text-[8px] font-black uppercase tracking-widest border flex items-center gap-1.5 ${
                                tutorVerif.academicStatus === "approved"
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : tutorVerif.academicStatus === "rejected"
                                    ? "bg-rose-50 text-rose-700 border-rose-200"
                                    : tutorVerif.hasAcademicSubmission
                                      ? "bg-amber-50 text-amber-800 border-amber-200"
                                      : "bg-slate-50 text-slate-500 border-slate-200"
                              }`}
                            >
                              <div
                                className={`w-1.5 h-1.5 rounded-full ${
                                  tutorVerif.academicStatus === "approved"
                                    ? "bg-emerald-500"
                                    : tutorVerif.academicStatus === "rejected"
                                      ? "bg-rose-500"
                                      : tutorVerif.hasAcademicSubmission
                                        ? "bg-amber-500 animate-pulse"
                                        : "bg-slate-400"
                                }`}
                              />
                              Acad:{" "}
                              {tutorVerif.hasAcademicSubmission
                                ? tutorVerif.academicStatus
                                : "Not Uploaded"}
                            </span>
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  <div className="w-full lg:w-auto shrink-0">
                    <div className="p-4 bg-slate-50 rounded-[1.8rem] border border-slate-100 space-y-2.5 text-center">
                      <p className="text-[8px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest">
                        Protocol Actions
                      </p>
                      <button
                        onClick={() => setSelectedTutor(tutor)}
                        className="w-full sm:w-auto px-6 py-3 bg-[#0B132B] text-white rounded-xl text-[8.5px] font-black uppercase tracking-widest border border-transparent hover:bg-[#0D5BFF] transition-all whitespace-nowrap shadow-md cursor-pointer"
                      >
                        Audit Credentials
                      </button>
                    </div>
                  </div>
                </div>
              );
              })}

              {filteredTutors.length === 0 && (
                <div className="bg-white rounded-[2.5rem] p-12 text-center border border-slate-100">
                  <ShieldAlert className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                  <p className="text-sm font-black uppercase tracking-widest text-[#0B132B]">
                    No matching expert verification records found
                  </p>
                  <p className="text-[10px] font-bold text-slate-600 dark:text-slate-300 mt-1">
                    Try adjusting your search query or status filter.
                  </p>
                </div>
              )}

              {filteredTutors.length > VERIFICATION_PAGE_SIZE && (
                <div className="bg-white dark:bg-[#111A2E] rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-sm">
                  <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    Showing{" "}
                    <span className="text-[#0B132B] dark:text-white font-black">
                      {(safeVerificationPage - 1) * VERIFICATION_PAGE_SIZE + 1}–{Math.min(safeVerificationPage * VERIFICATION_PAGE_SIZE, filteredTutors.length)}
                    </span>{" "}
                    of <span className="text-[#0B132B] dark:text-white font-black">{filteredTutors.length}</span> experts
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={safeVerificationPage <= 1}
                      onClick={() => setVerificationPage((p) => Math.max(1, p - 1))}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed inline-flex items-center gap-1"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span>Previous</span>
                    </button>
                    <span className="text-xs font-mono font-black text-slate-700 dark:text-slate-200 px-2">
                      Page {safeVerificationPage} / {totalVerificationPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeVerificationPage >= totalVerificationPages}
                      onClick={() => setVerificationPage((p) => Math.min(totalVerificationPages, p + 1))}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed inline-flex items-center gap-1"
                    >
                      <span>Next</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}

        {activeTab === "payments" && (
          <motion.div
            key="payments"
            initial={{ opacity: 0, scale: 0.99 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.99 }}
            transition={{ duration: 0.14, ease: "easeOut" }}
            className="space-y-6"
          >
            <div data-dark-surface="true" className="bg-[#0B132B] rounded-2xl sm:rounded-3xl p-5 sm:p-7 border border-white/10 shadow-xl relative overflow-hidden">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 mb-6">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-white/10 rounded-xl flex items-center justify-center shrink-0">
                    <CreditCard className="w-5 h-5 text-blue-400" />
                  </div>
                  <h3 className="text-lg sm:text-xl font-black text-white uppercase italic">
                    Audit Pending Stream
                  </h3>
                </div>
                <div className="text-left sm:text-right">
                  <p className="text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-0.5">
                    Total Volume Pending
                  </p>
                  <p className="text-2xl font-black text-white italic">
                    ৳
                    {pendingPayments
                      .reduce((acc, curr) => acc + curr.amount, 0)
                      .toLocaleString()}
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                {pendingPayments.map((payment) => (
                  <div
                    key={payment.id}
                    className="bg-white/5 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 border border-white/10 hover:bg-white/[0.08] transition-colors group"
                  >
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-6 flex-1 min-w-0">
                      <div className="flex flex-col gap-1.5 min-w-0">
                        <div className="text-xs font-bold font-mono text-[#60A5FA] bg-blue-500/15 px-3 py-1 rounded-lg border border-blue-500/25 truncate w-fit">
                          TRX: {payment.transactionId}
                        </div>
                        <div className="text-xs font-semibold text-slate-300 truncate">
                          Sender: {payment.bKashNumber}
                        </div>
                      </div>
                      <div className="text-xl sm:text-2xl font-black text-white italic shrink-0 self-start sm:self-center">
                        ৳{payment.amount}
                      </div>
                    </div>
                    <div className="flex gap-2.5 w-full md:w-auto">
                      <button
                        onClick={() => approvePayment(payment.id)}
                        className="flex-grow md:flex-initial min-h-[44px] px-5 py-2.5 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl text-xs font-black uppercase shadow-md active:scale-95 transition-colors transition-transform whitespace-nowrap cursor-pointer"
                      >
                        Authorize
                      </button>
                      <button
                        onClick={() => rejectPayment(payment.id)}
                        className="flex-grow md:flex-initial min-h-[44px] px-5 py-2.5 bg-rose-500/20 text-rose-300 border border-rose-500/30 rounded-xl text-xs font-black uppercase hover:bg-rose-500 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
                {pendingPayments.length === 0 && (
                  <div className="py-12 text-center opacity-70">
                    <Zap className="w-9 h-9 text-white/60 mx-auto mb-3" />
                    <p className="text-xs font-bold text-white/80 uppercase tracking-widest">
                      All inbound signals cleared
                    </p>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}

        {activeTab === "withdrawals" && (
          <motion.div
            key="withdrawals"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14, ease: "easeOut" }}
            className="space-y-6"
          >
            <div data-dark-surface="true" className="bg-[#0B132B] rounded-2xl sm:rounded-3xl p-5 sm:p-7 border border-white/10 shadow-xl relative overflow-hidden">
              <div className="relative z-10 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-xl sm:text-2xl font-black text-white uppercase italic mb-1">
                    Treasury: Outbound Queue
                  </h3>
                  <p className="text-xs font-bold text-slate-300 uppercase tracking-wider font-heading">
                    Awaiting Expert Fund Clearance
                  </p>
                </div>
                <div className="bg-white/5 border border-white/10 px-5 py-4 rounded-2xl text-left sm:text-right">
                  <p className="text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-1 font-heading">
                    Total Withdrawal Exposure
                  </p>
                  <h4 className="text-2xl sm:text-3xl font-black text-white italic">
                    ৳
                    {pendingWithdrawals
                      .reduce((acc, curr) => acc + curr.amount, 0)
                      .toLocaleString()}
                  </h4>
                </div>
              </div>
            </div>

            <div className="grid lg:grid-cols-2 gap-5">
              {pendingWithdrawals.map((req) => {
                const tutor = users.find((u) => u.id === req.tutorId);
                return (
                  <div
                    key={req.id}
                    className="bg-white dark:bg-[#111A2E] rounded-2xl sm:rounded-3xl p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col justify-between transition-shadow hover:shadow-md group relative"
                  >
                    <div className="absolute top-0 right-0 w-32 h-32 bg-blue-500/5 blur-3xl -z-0"></div>
                    <div className="relative z-10">
                      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6 sm:mb-8">
                        <div className="flex items-center gap-4">
                          <div className="w-12 h-12 sm:w-16 sm:h-16 bg-slate-50 rounded-[1.2rem] sm:rounded-[2rem] flex items-center justify-center font-black italic text-[#0D5BFF] border border-slate-100 group-hover:scale-110 transition-transform shrink-0">
                            {tutor?.name?.charAt(0) || "E"}
                          </div>
                          <div>
                            <h4 className="text-lg sm:text-xl font-black text-[#0B132B] dark:text-white uppercase italic leading-none mb-2 break-words max-w-[150px] sm:max-w-[200px]">
                              {tutor?.name || "Expert"}
                            </h4>
                            <div className="flex flex-col gap-1">
                              <p className="text-[9px] sm:text-[10px] font-black text-[#0D5BFF] dark:text-blue-300 uppercase tracking-widest bg-blue-50 dark:bg-blue-950/60 px-2.5 py-1 rounded-lg w-fit">
                                {req.paymentMethod?.toUpperCase()} CHANNEL:{" "}
                                {req.bKashNumber}
                              </p>
                              <p className="text-[8px] sm:text-[9px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-tighter">
                                Requested:{" "}
                                {new Date(req.timestamp).toLocaleString(
                                  undefined,
                                  {
                                    year: "numeric",
                                    month: "short",
                                    day: "numeric",
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  },
                                )}
                              </p>
                            </div>
                          </div>
                        </div>
                        <div className="text-2xl sm:text-3xl md:text-4xl font-black text-[#0B132B] dark:text-white italic shrink-0 self-start sm:self-center">
                          ৳{req.amount}
                        </div>
                      </div>
                      <div className="p-4 sm:p-6 bg-slate-50 dark:bg-slate-900/60 rounded-2xl border border-slate-100 dark:border-slate-800 mb-6 sm:mb-8 italic">
                        <textarea
                          placeholder="ADD AUDIT NOTE (OPTIONAL)..."
                          className="w-full bg-transparent text-[10px] font-bold uppercase tracking-widest border-none focus:outline-none placeholder:text-slate-500 dark:placeholder:text-slate-400 resize-none min-h-[4rem] sm:min-h-[5rem] text-[#0B132B] dark:text-white"
                          id={`note-${req.id}`}
                        />
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-4 relative z-10 mt-auto pt-6 border-t border-slate-100 dark:border-slate-800">
                      <button
                        onClick={() => {
                          const note = (
                            document.getElementById(
                              `note-${req.id}`,
                            ) as HTMLTextAreaElement
                          )?.value;
                          approveWithdrawal(
                            req.id,
                            note || "Transaction verified and approved.",
                          );
                        }}
                        className="flex-1 py-5 bg-[#0D5BFF] text-white rounded-[1.5rem] font-black uppercase italic tracking-widest shadow-2xl shadow-blue-500/20 hover:-translate-y-1 active:scale-95 transition-all flex items-center justify-center gap-3"
                      >
                        <CheckCircle className="w-5 h-5" />
                        Approve Payout
                      </button>
                      <button
                        onClick={() => {
                          const note = (
                            document.getElementById(
                              `note-${req.id}`,
                            ) as HTMLTextAreaElement
                          )?.value;
                          rejectWithdrawal(
                            req.id,
                            note ||
                              "The provided recipient details are invalid or inconsistent.",
                          );
                        }}
                        className="flex-1 py-5 bg-white border-2 border-slate-100 text-rose-500 rounded-[1.5rem] font-black uppercase italic tracking-widest hover:border-rose-500 hover:bg-rose-50 transition-all flex items-center justify-center gap-3"
                      >
                        <XCircle className="w-5 h-5" />
                        Reject
                      </button>
                    </div>
                  </div>
                );
              })}
              {pendingWithdrawals.length === 0 && (
                <div className="lg:col-span-2 py-14 bg-slate-50 dark:bg-[#111A2E] border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl flex flex-col items-center justify-center text-center p-6">
                  <Wallet className="w-10 h-10 text-slate-400 mb-3" />
                  <h4 className="text-lg font-black text-[#0B132B] dark:text-white uppercase italic">
                    Queue Depleted
                  </h4>
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-1">
                    No pending withdrawal hooks detected in sector
                  </p>
                </div>
              )}
            </div>
          </motion.div>
        )}

        {activeTab === "banner" && (
          <motion.div
            key="banner"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14, ease: "easeOut" }}
            className="space-y-6 max-w-4xl mx-auto"
          >
            {/* Promotional Ticker Card */}
            <div className="bg-white dark:bg-[#111A2E] rounded-2xl sm:rounded-3xl p-5 sm:p-7 border border-slate-200/80 dark:border-slate-800 shadow-sm transition-colors">
              <div className="mb-6">
                <div className="w-10 h-10 bg-amber-50 dark:bg-amber-950/20 text-amber-500 rounded-xl flex items-center justify-center mb-4 border border-amber-100 dark:border-amber-900/30">
                  <Megaphone className="w-5 h-5" />
                </div>
                <h2 className="text-xl sm:text-2xl font-black text-[#0B132B] dark:text-white uppercase tracking-wide italic">
                  Promotional Banner Control
                </h2>
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mt-1">
                  Configure live scrolling ticker announcements broadcasted globally to all users.
                </p>
              </div>

              {/* Live Ticker Mock Preview */}
              <div className="mb-6">
                <span className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-300 tracking-wider mb-2">
                  Live Broadcast Ticker Preview
                </span>
                <div className="bg-[#0B132B] dark:bg-slate-950 text-white py-3.5 rounded-2xl overflow-hidden whitespace-nowrap border border-white/5 relative shadow-inner">
                  <div className="flex items-center">
                    <div className="flex items-center space-x-12 px-12 animate-marquee">
                      {[1, 2].map((i) => (
                        <div key={i} className="flex items-center space-x-8 flex-shrink-0">
                          <span className="text-[11px] font-black uppercase tracking-[0.25em] flex items-center gap-3">
                            {promotionalBannerText || "YOUR ANNOUNCEMENT WILL APPEAR HERE..."}
                            <Zap className="w-4 h-4 text-[#0D5BFF] shrink-0" />
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Banner Editor Form */}
              <BannerEditorForm 
                currentText={promotionalBannerText} 
                onSave={updatePromotionalBannerText} 
              />
            </div>

            {/* Android App Link Card */}
            <div className="bg-white dark:bg-[#111A2E] rounded-2xl sm:rounded-3xl p-5 sm:p-7 border border-slate-200/80 dark:border-slate-800 shadow-sm transition-colors">
              <div className="mb-6">
                <div className="w-10 h-10 bg-emerald-50 dark:bg-emerald-950/20 text-emerald-500 rounded-xl flex items-center justify-center mb-4 border border-emerald-100 dark:border-emerald-900/30">
                  <Smartphone className="w-5 h-5" />
                </div>
                <h2 className="text-xl sm:text-2xl font-black text-[#0B132B] dark:text-white uppercase tracking-wide italic">
                  Android Application Control
                </h2>
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mt-1">
                  Update and manage the official Android application package (.apk) link.
                </p>
              </div>

              {/* App Link Editor Form */}
              <AppLinkEditorForm 
                currentLink={androidAppLink} 
                onSave={updateAndroidAppLink} 
              />
            </div>
          </motion.div>
        )}

        {activeTab === "downloads" && (
          <motion.div
            key="downloads"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.04, ease: "easeOut" }}
            className="space-y-8"
          >
            {/* Download Analytics Overview */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-[2rem] p-6 flex flex-col justify-between h-40 shadow-sm relative overflow-hidden transition-all">
                <div className="absolute top-0 right-0 w-16 h-16 bg-emerald-50 dark:bg-emerald-950/20 rounded-bl-[2.5rem] flex items-center justify-center -mr-2 -mt-2">
                  <Download className="w-5 h-5 text-emerald-500" />
                </div>
                <div>
                  <p className="text-[9px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest mb-1">
                    Total Downloads
                  </p>
                  <h3 className="text-3xl font-black italic text-[#0B132B] dark:text-white">
                    {downloadAttempts.length}
                  </h3>
                </div>
                <p className="text-[8px] font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-widest italic">
                  APK Clicks Recorded
                </p>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-[2rem] p-6 flex flex-col justify-between h-40 shadow-sm relative overflow-hidden transition-all">
                <div className="absolute top-0 right-0 w-16 h-16 bg-blue-50 dark:bg-blue-950/20 rounded-bl-[2.5rem] flex items-center justify-center -mr-2 -mt-2">
                  <Smartphone className="w-5 h-5 text-blue-500" />
                </div>
                <div>
                  <p className="text-[9px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest mb-1">
                    Promo Popup Clicks
                  </p>
                  <h3 className="text-3xl font-black italic text-[#0B132B] dark:text-white">
                    {downloadAttempts.filter(d => d.source === 'popup').length}
                  </h3>
                </div>
                <p className="text-[8px] font-black text-blue-600 dark:text-blue-400 uppercase tracking-widest italic">
                  Dismissible Lightbox conversion
                </p>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-[2rem] p-6 flex flex-col justify-between h-40 shadow-sm relative overflow-hidden transition-all">
                <div className="absolute top-0 right-0 w-16 h-16 bg-amber-50 dark:bg-amber-950/20 rounded-bl-[2.5rem] flex items-center justify-center -mr-2 -mt-2">
                  <Zap className="w-5 h-5 text-amber-500" />
                </div>
                <div>
                  <p className="text-[9px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest mb-1">
                    Footer Banner Clicks
                  </p>
                  <h3 className="text-3xl font-black italic text-[#0B132B] dark:text-white">
                    {downloadAttempts.filter(d => d.source === 'footer').length}
                  </h3>
                </div>
                <p className="text-[8px] font-black text-amber-600 dark:text-amber-400 uppercase tracking-widest italic">
                  Static placement interaction
                </p>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-[2rem] p-6 flex flex-col justify-between h-40 shadow-sm relative overflow-hidden transition-all">
                <div className="absolute top-0 right-0 w-16 h-16 bg-purple-50 dark:bg-purple-950/20 rounded-bl-[2.5rem] flex items-center justify-center -mr-2 -mt-2">
                  <Activity className="w-5 h-5 text-purple-500" />
                </div>
                <div>
                  <p className="text-[9px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest mb-1">
                    Footer Hero CTA Clicks
                  </p>
                  <h3 className="text-3xl font-black italic text-[#0B132B] dark:text-white">
                    {downloadAttempts.filter(d => d.source === 'footer_cta').length}
                  </h3>
                </div>
                <p className="text-[8px] font-black text-purple-600 dark:text-purple-400 uppercase tracking-widest italic">
                  Primary layout banner
                </p>
              </div>
            </div>

            {/* Android App Link Card */}
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-[2rem] p-6 sm:p-10 md:p-12 shadow-sm transition-colors">
              <div className="mb-8">
                <div className="w-12 h-12 bg-emerald-50 dark:bg-emerald-950/20 text-emerald-500 rounded-2xl flex items-center justify-center mb-6 border border-emerald-100 dark:border-emerald-900/30">
                  <Smartphone className="w-6 h-6" />
                </div>
                <h2 className="text-2xl sm:text-3xl font-black text-[#0B132B] dark:text-white uppercase tracking-wider italic">
                  Android Application Control
                </h2>
                <p className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest mt-2">
                  Update and manage the official Android application package (.apk) link.
                </p>
              </div>

              {/* App Link Editor Form */}
              <AppLinkEditorForm 
                currentLink={androidAppLink} 
                onSave={updateAndroidAppLink} 
              />
            </div>

            {/* Audit Log Table */}
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-[2.5rem] p-6 sm:p-10 shadow-sm">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-8">
                <div>
                  <span className="text-[9px] font-black text-[#0D5BFF] uppercase tracking-[0.2em] block mb-1">Live Acquisition Channel Logs</span>
                  <h3 className="text-xl font-black text-[#0B132B] dark:text-white uppercase italic tracking-wider">
                    APK Download Ledger
                  </h3>
                </div>
                <div className="text-[10px] text-slate-600 dark:text-slate-300 font-bold uppercase tracking-wider bg-slate-50 dark:bg-slate-950 px-4 py-2 rounded-xl">
                  Real-time Listening Active
                </div>
              </div>

              {downloadsLoading ? (
                <div className="py-20 flex flex-col items-center justify-center space-y-4">
                  <div className="w-10 h-10 border-4 border-emerald-500/10 border-t-emerald-500 rounded-full animate-spin"></div>
                  <p className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest">
                    Synchronizing acquisition database...
                  </p>
                </div>
              ) : downloadAttempts.length === 0 ? (
                <div className="py-20 border-2 border-dashed border-slate-100 dark:border-slate-800 rounded-[2rem] text-center">
                  <div className="w-12 h-12 bg-slate-50 dark:bg-slate-800 rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <Smartphone className="w-6 h-6 text-slate-400 dark:text-slate-500" />
                  </div>
                  <h4 className="text-xs font-black text-slate-700 dark:text-slate-300 uppercase tracking-widest">
                    No Downloads Recorded
                  </h4>
                  <p className="text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide mt-2">
                    App download logs will automatically show up here as clients interact with CTA buttons.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto hide-scrollbar">
                  <table className="min-w-full divide-y divide-slate-100 dark:divide-slate-800">
                    <thead>
                      <tr>
                        <th className="py-4 text-left text-[9px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest">
                          Timestamp
                        </th>
                        <th className="py-4 text-left text-[9px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest">
                          User Ident
                        </th>
                        <th className="py-4 text-left text-[9px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest">
                          Location Hook
                        </th>
                        <th className="py-4 text-left text-[9px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest">
                          Platform / Client
                        </th>
                        <th className="py-4 text-right text-[9px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest">
                          Attempt Identifier
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {downloadAttempts.map((attempt) => (
                        <tr key={attempt.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/20 transition-all">
                          <td className="py-4 text-[10px] font-black text-slate-700 dark:text-slate-300 font-mono">
                            {new Date(attempt.timestamp).toLocaleString()}
                          </td>
                          <td className="py-4">
                            {attempt.userEmail ? (
                              <div className="flex flex-col">
                                <span className="text-[11px] font-black text-[#0B132B] dark:text-white">
                                  {attempt.userEmail}
                                </span>
                                <span className="text-[8px] font-bold text-slate-600 dark:text-slate-400 font-mono">
                                  UID: {attempt.userId}
                                </span>
                              </div>
                            ) : (
                              <span className="px-3 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-850 rounded-full text-[8.5px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                                Anonymous Guest
                              </span>
                            )}
                          </td>
                          <td className="py-4">
                            <span className={`px-3 py-1 rounded-full text-[8.5px] font-black uppercase tracking-widest border shadow-sm ${
                              attempt.source === 'popup' 
                                ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/20 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                                : attempt.source === 'footer_cta'
                                ? 'bg-purple-50 text-purple-700 dark:bg-purple-950/20 dark:text-purple-300 border-purple-200 dark:border-purple-800'
                                : 'bg-slate-50 text-slate-700 dark:bg-slate-950 dark:text-slate-300 border-slate-200 dark:border-slate-800 font-bold'
                            }`}>
                              {attempt.source}
                            </span>
                          </td>
                          <td className="py-4 max-w-[250px]">
                            <div className="flex flex-col">
                              <span className="text-[10px] font-black text-slate-700 dark:text-slate-200 uppercase tracking-wider">
                                {attempt.platform}
                              </span>
                              <span className="text-[8.5px] text-slate-600 dark:text-slate-400 font-semibold truncate hover:text-clip" title={attempt.userAgent}>
                                {attempt.userAgent || 'No Client Agent Header'}
                              </span>
                            </div>
                          </td>
                          <td className="py-4 text-right font-mono text-[9px] text-[#0D5BFF] dark:text-blue-400 font-black">
                            {attempt.id}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </motion.div>
        )}

        {activeTab === "map" && (
          <motion.div
            key="map"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.04, ease: "easeOut" }}
          >
            <Suspense fallback={<div className="p-12 flex justify-center"><div className="w-8 h-8 border-4 border-blue-500/20 border-t-blue-500 rounded-full animate-spin"></div></div>}>
              <AdminUserMap
                users={users}
                onMessageUser={(userId) => {
                  setSelectedRecipientId(userId);
                  handleTabChange("messages");
                }}
              />
            </Suspense>
          </motion.div>
        )}

        {activeTab === "broadcasts" && (
          <motion.div
            key="broadcasts"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.04, ease: "easeOut" }}
          >
            <Suspense fallback={<div className="p-12 flex justify-center"><div className="w-8 h-8 border-4 border-blue-500/20 border-t-blue-500 rounded-full animate-spin"></div></div>}>
              <AdminBroadcastCenter
                users={users}
                currentUser={currentUser!}
                sendNotification={sendNotification}
                promotionalBannerText={promotionalBannerText}
                updatePromotionalBannerText={updatePromotionalBannerText}
              />
            </Suspense>
          </motion.div>
        )}

        {activeTab === "bulk-email" && (
          <motion.div
            key="bulk-email"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.04, ease: "easeOut" }}
          >
            <Suspense fallback={<div className="p-12 flex justify-center"><div className="w-8 h-8 border-4 border-blue-500/20 border-t-blue-500 rounded-full animate-spin"></div></div>}>
              <AdminBulkEmailer
                users={users}
                currentUser={currentUser!}
                sendNotification={sendNotification}
              />
            </Suspense>
          </motion.div>
        )}

        {activeTab === "referrals" && (
          <motion.div
            key="referrals"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.04, ease: "easeOut" }}
          >
            <Suspense fallback={<div className="p-12 flex justify-center"><div className="w-8 h-8 border-4 border-blue-500/20 border-t-blue-500 rounded-full animate-spin"></div></div>}>
              <AdminReferralOperations
                referrals={referrals || []}
                users={users}
                updateUser={updateUser}
                sendNotification={sendNotification}
              />
            </Suspense>
          </motion.div>
        )}

        {activeTab === "system" && (
          <motion.div
            key="system"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.04, ease: "easeOut" }}
          >
            <Suspense fallback={<div className="p-12 flex justify-center"><div className="w-8 h-8 border-4 border-blue-500/20 border-t-blue-500 rounded-full animate-spin"></div></div>}>
              <AdminSystemHub
                users={users}
                payments={payments}
                withdrawals={withdrawals}
                sessions={sessions}
                currentUser={currentUser!}
                sendNotification={sendNotification}
              />
            </Suspense>
          </motion.div>
        )}

        {activeTab === "account" && (
          <motion.div
            key="account"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14, ease: "easeOut" }}
            className="bg-white dark:bg-[#111A2E] rounded-2xl sm:rounded-3xl p-5 sm:p-8 border border-slate-200/80 dark:border-slate-800 shadow-sm max-w-4xl transition-colors mx-auto"
          >
             <div className="flex flex-col sm:flex-row items-center sm:items-stretch justify-between gap-5 mb-8">
                <div className="flex flex-col sm:flex-row items-center gap-5 text-center sm:text-left">
                   <Suspense fallback={<div className="w-28 h-28 rounded-3xl bg-slate-50 animate-pulse" />}>
                     <ImageUpload 
                       currentImageUrl={currentUser.profileImage} 
                       onUpload={(url) => updateUser(currentUser.id, { profileImage: url })}
                       onDelete={() => updateUser(currentUser.id, { profileImage: "/admin_profile.png" })}
                     />
                   </Suspense>
                   <div>
                      <h3 className="text-2xl sm:text-3xl font-heading font-black text-[#0B132B] dark:text-white uppercase italic">Admin Credentials</h3>
                      <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mt-1">{currentUser.email}</p>
                   </div>
                </div>
             </div>

             <div className="space-y-6">
               <div className="grid md:grid-cols-2 gap-5">
                  <div className="space-y-1.5">
                     <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider ml-1">Full Name</label>
                     <input 
                       type="text"
                       defaultValue={currentUser.name}
                       id="admin-settings-name"
                       className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-[#0B132B] dark:text-white uppercase tracking-wider focus:outline-none focus:border-[#0D5BFF]"
                     />
                  </div>
                  <div className="space-y-1.5">
                     <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider ml-1">Role Authorization</label>
                     <input 
                       type="text"
                       value="ADMINISTRATOR"
                       disabled
                       className="w-full px-4 py-3 bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider cursor-not-allowed"
                     />
                  </div>
               </div>

               <div className="flex justify-end pt-2">
                 <button 
                   onClick={async () => {
                     const nameInput = document.getElementById("admin-settings-name") as HTMLInputElement;
                     if (nameInput && nameInput.value.trim()) {
                       await updateUser(currentUser.id, { name: nameInput.value.trim() });
                     }
                   }}
                   className="min-h-[44px] px-6 py-3 bg-[#0D5BFF] text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-md hover:bg-blue-700 transition-colors active:scale-95 cursor-pointer"
                 >
                    Confirm Changes
                 </button>
               </div>
             </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Verification Modal (Viewport-Level Portal) */}
      <ModalPortal
        isOpen={Boolean(selectedTutor)}
        onClose={() => setSelectedTutor(null)}
        level="base"
        labelledBy="admin-verify-tutor-title"
        overlayClassName="bg-[#0B132B]/80 backdrop-blur-md p-2 sm:p-4 lg:p-6"
      >
        {selectedTutor && (
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="relative w-[min(1024px,calc(100vw-16px))] sm:w-[min(1024px,calc(100vw-32px))] bg-white dark:bg-[#111A2E] rounded-2xl md:rounded-3xl shadow-2xl overflow-y-auto md:overflow-hidden flex flex-col md:flex-row max-h-[calc(100dvh-16px)] sm:max-h-[90dvh] my-auto"
          >
              <AnimatePresence>
                {approvedAnim.type && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="absolute inset-0 bg-[#0B132B]/95 z-[110] flex flex-col items-center justify-center p-8 text-center"
                  >
                    <motion.div
                      initial={{ scale: 0, rotate: -180 }}
                      animate={{ scale: 1, rotate: 0 }}
                      className="w-24 h-24 bg-emerald-500 rounded-full flex items-center justify-center text-white mb-6 shadow-2xl shadow-emerald-500/40"
                    >
                      <CheckCircle className="w-12 h-12" />
                    </motion.div>
                    <motion.h4
                      initial={{ y: 20, opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      className="text-xl sm:text-2xl font-black text-white uppercase italic tracking-wider"
                    >
                      {approvedAnim.type === "nid"
                        ? "NID Verification Authorized"
                        : "Academic Credentials Authorized"}
                    </motion.h4>
                    <motion.p
                      initial={{ y: 20, opacity: 0 }}
                      animate={{ y: 0, opacity: 0.9 }}
                      className="text-[10px] text-slate-300 font-bold uppercase tracking-[0.3em] mt-3"
                    >
                      Global ledger & tutor protocols synchronized successfully
                    </motion.p>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Left Column: Info */}
              <div className="md:flex-1 min-w-0 min-h-0 p-5 sm:p-8 lg:p-10 md:overflow-y-auto custom-scrollbar border-b md:border-b-0 md:border-r border-slate-100 dark:border-slate-800">
                <div className="flex items-start sm:items-center gap-4 sm:gap-6 mb-8">
                  <UserAvatar
                    src={selectedTutor.profileImage}
                    name={selectedTutor.name}
                    className="w-20 h-20 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-inner"
                    fallbackClassName="bg-slate-100 dark:bg-slate-800 text-[#0D5BFF] dark:text-blue-400"
                    textClassName="text-2xl font-black"
                  />
                  <div className="min-w-0 flex-1">
                    <h3 id="admin-verify-tutor-title" className="text-2xl sm:text-3xl font-black text-[#0B132B] dark:text-white leading-snug break-words mb-1.5">
                      {selectedTutor.name}
                    </h3>
                    <p className="text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 break-words leading-snug">
                      {selectedTutor.university || "Expert Profile"}
                    </p>
                  </div>
                </div>

                <div className="space-y-8">
                  <div>
                    <p className="text-[9px] font-black text-slate-700 dark:text-slate-300 uppercase tracking-widest mb-3 italic">
                      Professional Bio
                    </p>
                    <div className="relative group">
                      <p className="text-sm font-medium text-slate-700 leading-relaxed italic border-l-4 border-[#0D5BFF] pl-4 bg-slate-50 py-4 rounded-r-2xl">
                        "
                        {selectedTutor.bio ||
                          "This expert has not provided a bio description yet. Verification should proceed based on credentials."}
                        "
                      </p>
                      {!selectedTutor.bio && (
                        <button
                          onClick={() => promptForBio(selectedTutor)}
                          className="mt-4 w-full py-3 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-[9px] font-black uppercase tracking-widest flex items-center justify-center gap-2 transition-all shadow-lg shadow-amber-100"
                        >
                          <Bell className="w-3 h-3" />
                          Prompt for Bio
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="p-5 bg-slate-50 rounded-2xl border border-slate-100">
                      <p className="text-[8px] font-black text-slate-700 dark:text-slate-300 uppercase tracking-widest mb-1">
                        Email Node
                      </p>
                      <p className="text-[10px] font-bold text-[#0B132B] truncate">
                        {selectedTutor.email}
                      </p>
                    </div>
                    <div className="p-5 bg-slate-50 rounded-2xl border border-slate-100">
                      <p className="text-[8px] font-black text-slate-700 dark:text-slate-300 uppercase tracking-widest mb-1">
                        Direct Phone Contact
                      </p>
                      <p className="text-[10px] font-bold text-[#0B132B] font-mono">
                        {selectedTutor.phone || "Not Set"}
                      </p>
                    </div>
                    <div className="p-5 bg-slate-50 rounded-2xl border border-slate-100">
                      <p className="text-[8px] font-black text-slate-700 dark:text-slate-300 uppercase tracking-widest mb-1">
                        Expertise
                      </p>
                      <p className="text-[10px] font-bold text-[#0B132B]">
                        {selectedTutor.course || "Expert"}
                      </p>
                    </div>
                    <div className="p-5 bg-slate-50 rounded-2xl border border-slate-100">
                      <p className="text-[8px] font-black text-slate-700 dark:text-slate-300 uppercase tracking-widest mb-1">
                        NID Number
                      </p>
                      <p className="text-[10px] font-bold text-[#0B132B] font-mono">
                        {selectedTutor.nidNumber || "Not Provided"}
                      </p>
                    </div>
                    <div className="p-5 bg-slate-50 rounded-2xl border border-slate-100">
                      <p className="text-[8px] font-black text-slate-700 dark:text-slate-300 uppercase tracking-widest mb-1">
                        Birth Date
                      </p>
                      <p className="text-[10px] font-bold text-[#0B132B]">
                        {selectedTutor.birthDate || "Not Provided"}
                      </p>
                    </div>
                    <div className="p-5 bg-slate-50 rounded-2xl border border-slate-100 sm:col-span-2 flex items-center justify-between">
                      <div>
                        <p className="text-[8px] font-black text-slate-700 dark:text-slate-300 uppercase tracking-widest mb-1">
                          Account Registration Date & Time
                        </p>
                        <p className="text-xs font-black text-[#0D5BFF] font-mono flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5" />
                          {formatJoinDate(selectedTutor.createdAt).full}
                        </p>
                      </div>
                      {formatJoinDate(selectedTutor.createdAt).relative && (
                        <span className="bg-blue-50 text-[#0D5BFF] text-[8px] font-black px-2 py-1 rounded-lg font-mono">
                          {formatJoinDate(selectedTutor.createdAt).relative}
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="mb-4 space-y-1">
                      <p className="text-[9px] font-black text-slate-700 dark:text-slate-300 uppercase tracking-widest">
                        Verification Protocol Check (1 Valid ID Required: NID or University/College ID)
                      </p>
                      <p
                        lang="bn"
                        className="font-bn text-xs text-slate-600 dark:text-slate-400"
                      >
                        শিক্ষকের NID অথবা বিশ্ববিদ্যালয়/কলেজের আইডি কার্ড—যেকোনো একটি যাচাই ও অনুমোদন করুন।
                      </p>
                    </div>
                    {(() => {
                      const selVerif = getTutorVerificationStatus(selectedTutor);
                      const isVerifiedTutor = selVerif.overall === "approved";
                      return (
                        <div className="space-y-4">
                          {/* Overall Verification Method & Manual Admin Verification Exception */}
                          <div
                            className={`p-5 rounded-3xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                              isVerifiedTutor
                                ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60"
                                : "bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-200/80 dark:border-indigo-800/50"
                            }`}
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                                    isVerifiedTutor
                                      ? "bg-emerald-600 text-white"
                                      : "bg-indigo-600 text-white"
                                  }`}
                                >
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                  {isVerifiedTutor
                                    ? selVerif.isManuallyVerified
                                      ? "Manually Verified by Admin"
                                      : "Document Verified"
                                    : selVerif.label}
                                </span>
                                {selectedTutor.verifiedAt && isVerifiedTutor && (
                                  <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                                    {new Date(selectedTutor.verifiedAt).toLocaleDateString()}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                                {isVerifiedTutor
                                  ? selVerif.isManuallyVerified && !selVerif.hasSubmittedAnyDocument
                                    ? "Approved via Authorized Manual Admin Verification (no identity documents uploaded)."
                                    : "Tutor currently holds full Verified Tutor privileges across the platform."
                                  : selVerif.hasSubmittedAnyDocument
                                    ? "Review submitted identity documents below, or use Manual Verification if verified offline."
                                    : "No identity document uploaded yet. You may approve via Authorized Manual Verification if verified independently."}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {!isVerifiedTutor ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setManualVerifyModal({
                                      tutor: selectedTutor,
                                      mode: "manual_approve",
                                    })
                                  }
                                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
                                >
                                  <UserCheck className="w-3.5 h-3.5" />
                                  Manually Verify Tutor
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setManualVerifyModal({
                                      tutor: selectedTutor,
                                      mode: "revoke",
                                    })
                                  }
                                  className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
                                >
                                  <ShieldAlert className="w-3.5 h-3.5" />
                                  Revoke Verification
                                </button>
                              )}
                            </div>
                          </div>

                          {/* NID Section */}
                          <div className={`p-6 rounded-3xl border space-y-4 transition-all duration-500 ${
                            selVerif.nidStatus === "approved"
                              ? "bg-emerald-950/90 text-emerald-100 border-emerald-500/40 shadow-lg shadow-emerald-950/20"
                              : selVerif.nidStatus === "rejected"
                              ? "bg-[#1f0d11]/90 text-rose-100 border-rose-500/30"
                              : "bg-[#0B132B] text-white border-white/5"
                          }`}>
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-3">
                                <Shield className={`w-4 h-4 ${selVerif.nidStatus === "approved" ? "text-emerald-400" : "text-[#0D5BFF]"}`} />
                                <span className="text-[10px] font-black uppercase tracking-widest">
                                  NID DOCUMENTATION
                                </span>
                              </div>
                              <span
                                className={`text-[8px] font-black uppercase tracking-widest px-2.5 py-1 rounded-md ${
                                  selVerif.nidStatus === "approved"
                                    ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 font-mono"
                                    : selVerif.nidStatus === "rejected"
                                    ? "bg-rose-500/20 text-rose-400 border border-rose-500/30 font-mono"
                                    : selVerif.hasNidSubmission
                                    ? "text-amber-400 font-mono"
                                    : "text-slate-400 font-mono"
                                }`}
                              >
                                {selVerif.hasNidSubmission ? selVerif.nidStatus : "Not Uploaded"}
                              </span>
                            </div>
                            <div className="flex gap-4">
                              <button
                                disabled={selVerif.nidStatus === "approved"}
                                onClick={() =>
                                  handleVerifyTutor(selectedTutor.id, "nid", "approved")
                                }
                                className={`flex-1 py-3 text-white rounded-xl text-[9px] font-black uppercase italic transition-all flex items-center justify-center gap-1.5 ${
                                  selVerif.nidStatus === "approved"
                                    ? "bg-emerald-600 cursor-default border border-emerald-400/50 shadow-md shadow-emerald-600/10"
                                    : "bg-emerald-500 hover:bg-emerald-600 hover:scale-[1.02] active:scale-[0.98]"
                                }`}
                              >
                                {selVerif.nidStatus === "approved"
                                  ? "✓ Approved NID"
                                  : selVerif.hasNidSubmission
                                  ? "Approve NID"
                                  : "Manual Verify (No NID)"}
                              </button>
                              <button
                                disabled={!selVerif.hasNidSubmission || selVerif.nidStatus === "rejected"}
                                onClick={() =>
                                  handleVerifyTutor(selectedTutor.id, "nid", "rejected")
                                }
                                className={`flex-1 py-3 rounded-xl text-[9px] font-black uppercase italic transition-all flex items-center justify-center gap-1.5 disabled:opacity-50 ${
                                  selVerif.nidStatus === "rejected"
                                    ? "bg-rose-600 text-white border border-rose-400 cursor-default"
                                    : "bg-rose-500/20 hover:bg-rose-500 text-rose-500 hover:text-white border border-rose-500/30 hover:scale-[1.02] active:scale-[0.98]"
                                }`}
                              >
                                {selVerif.nidStatus === "rejected" ? "✗ Rejected" : "Reject"}
                              </button>
                            </div>
                          </div>

                          {/* Academic Section */}
                          <div className={`p-6 rounded-3xl border space-y-4 transition-all duration-500 ${
                            selVerif.academicStatus === "approved"
                              ? "bg-emerald-50 border-emerald-200 text-emerald-900 shadow-lg shadow-emerald-100/30"
                              : selVerif.academicStatus === "rejected"
                              ? "bg-rose-50 border-rose-100 text-rose-900"
                              : "bg-slate-50 border-slate-100"
                          }`}>
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-3">
                                <GraduationCap className={`w-4 h-4 ${selVerif.academicStatus === "approved" ? "text-emerald-600" : "text-[#0D5BFF]"}`} />
                                <span className="text-[10px] font-black uppercase tracking-widest">
                                  ACADEMIC CREDENTIALS
                                </span>
                              </div>
                              <span
                                className={`text-[8px] font-black uppercase tracking-widest px-2.5 py-1 rounded-md ${
                                  selVerif.academicStatus === "approved"
                                    ? "bg-emerald-100 text-emerald-800 border border-emerald-200 font-mono font-bold"
                                    : selVerif.academicStatus === "rejected"
                                    ? "bg-rose-100 text-rose-800 border border-rose-200 font-mono font-bold"
                                    : selVerif.hasAcademicSubmission
                                    ? "text-amber-700 font-bold font-mono"
                                    : "text-slate-500 font-bold font-mono"
                                }`}
                              >
                                {selVerif.hasAcademicSubmission ? selVerif.academicStatus : "Not Uploaded"}
                              </span>
                            </div>
                            <div className="flex gap-4">
                              <button
                                disabled={selVerif.academicStatus === "approved"}
                                onClick={() =>
                                  handleVerifyTutor(
                                    selectedTutor.id,
                                    "academic",
                                    "approved",
                                  )
                                }
                                className={`flex-1 py-3 text-white rounded-xl text-[9px] font-black uppercase italic transition-all flex items-center justify-center gap-1.5 ${
                                  selVerif.academicStatus === "approved"
                                    ? "bg-emerald-600 border border-emerald-400/50 cursor-default shadow-md shadow-emerald-600/10"
                                    : "bg-[#0D5BFF] hover:bg-blue-700 hover:scale-[1.02] active:scale-[0.98]"
                                }`}
                              >
                                {selVerif.academicStatus === "approved"
                                  ? "✓ Credentials Approved"
                                  : selVerif.hasAcademicSubmission
                                  ? "Verify Academic"
                                  : "Manual Verify (No ID)"}
                              </button>
                              <button
                                disabled={!selVerif.hasAcademicSubmission || selVerif.academicStatus === "rejected"}
                                onClick={() =>
                                  handleVerifyTutor(
                                    selectedTutor.id,
                                    "academic",
                                    "rejected",
                                  )
                                }
                                className={`flex-1 py-3 rounded-xl text-[9px] font-black uppercase italic transition-all flex items-center justify-center gap-1.5 disabled:opacity-50 ${
                                  selVerif.academicStatus === "rejected"
                                    ? "bg-rose-600 text-white border border-rose-400 cursor-default"
                                    : "bg-slate-200 hover:bg-rose-500 hover:text-white text-slate-700 hover:scale-[1.02] active:scale-[0.98] font-bold"
                                }`}
                              >
                                {selVerif.academicStatus === "rejected" ? "✗ Rejected" : "Reject"}
                              </button>
                            </div>
                          </div>

                          {/* Request Corrections / Additional Information Action */}
                          <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                              <p className="text-[10px] font-black uppercase tracking-wider text-amber-900 dark:text-amber-300">
                                Need Clearer NID or University ID Scans?
                              </p>
                              <p className="text-[10px] text-amber-800/80 dark:text-amber-200/80">
                                Notify {selectedTutor.name} to re-upload or clarify verification documents.
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                await sendNotification(
                                  selectedTutor.id,
                                  "Verification Update: Additional Information Required",
                                  "Our verification team reviewed your profile and requested clearer NID / University ID documentation. Please update your documents in your Pro Profile.",
                                  "warning"
                                );
                              }}
                              className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[9px] font-black uppercase tracking-wider whitespace-nowrap cursor-pointer shrink-0"
                            >
                              Request Corrections
                            </button>
                          </div>

                          {/* Admin-Only Verification Audit History */}
                          <div className="p-5 rounded-3xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-slate-700 dark:text-slate-200">
                                <Lock className="w-3.5 h-3.5 text-[#0D5BFF]" />
                                Admin-Only Verification Audit History
                              </span>
                              {selectedTutorAuditsLoading && (
                                <span className="text-[10px] text-slate-400">Loading...</span>
                              )}
                            </div>
                            {selectedTutorAudits.length === 0 && !selectedTutorAuditsLoading ? (
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                No verification audit records logged yet for this tutor.
                              </p>
                            ) : (
                              <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                                {selectedTutorAudits.map((entry) => (
                                  <div
                                    key={entry.id}
                                    className="p-3 rounded-2xl bg-white dark:bg-slate-950/80 border border-slate-200/70 dark:border-slate-800 text-xs space-y-1"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="font-bold text-slate-900 dark:text-white capitalize">
                                        {entry.action.replace("_", " ")} ({entry.verificationMethod})
                                      </span>
                                      <span className="text-[10px] font-mono text-slate-400">
                                        {new Date(entry.timestamp).toLocaleString()}
                                      </span>
                                    </div>
                                    {entry.verificationReason && (
                                      <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                                        {entry.verificationReason}
                                      </p>
                                    )}
                                    <p className="text-[10px] text-slate-400">
                                      Admin: {entry.adminName || entry.adminEmail || entry.adminId}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })()}

                    {/* Financial Footprint */}
                    <div className="space-y-4">
                      <p className="text-[9px] font-black text-slate-700 dark:text-slate-300 uppercase tracking-widest italic">
                        Financial Footprint
                      </p>
                      <div className="p-6 bg-slate-50 border border-slate-100 rounded-3xl space-y-4">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <Wallet className="w-4 h-4 text-[#0D5BFF]" />
                            <span className="text-[10px] font-black uppercase tracking-widest text-[#0B132B]">
                              Earning History
                            </span>
                          </div>
                          <span className="text-xl font-black text-[#0B132B] italic">
                            ৳{selectedTutor.balance || 0}
                          </span>
                        </div>
                        <div className="space-y-2 max-h-[150px] overflow-y-auto custom-scrollbar pr-2">
                          {payments
                            .filter((p) => p.tutorId === selectedTutor.id)
                            .map((p) => (
                              <div
                                key={p.id}
                                className="flex items-center justify-between p-3 bg-white rounded-xl border border-slate-100 italic"
                              >
                                <div className="flex flex-col">
                                  <span className="text-[8px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest">
                                    {new Date(p.date).toLocaleDateString()}
                                  </span>
                                  <span className="text-[9px] font-bold text-[#0B132B]">
                                    {p.transactionId}
                                  </span>
                                </div>
                                <span
                                  className={`text-[10px] font-black ${p.status === "approved" ? "text-emerald-700 font-bold" : "text-slate-600 font-bold"}`}
                                >
                                  +৳{p.amount}
                                </span>
                              </div>
                            ))}
                          {payments.filter(
                            (p) => p.tutorId === selectedTutor.id,
                          ).length === 0 && (
                            <p className="text-[9px] font-black text-slate-600 uppercase tracking-widest text-center py-4">
                              No financial events synchronized
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Visual Evidence */}
              <div className="md:flex-1 min-w-0 min-h-0 bg-slate-100 p-5 sm:p-8 flex flex-col md:overflow-y-auto custom-scrollbar">
                <div className="flex items-center justify-between mb-6">
                  <h4 className="text-[10px] font-black text-slate-700 dark:text-slate-300 uppercase tracking-widest">
                    Document Evidence
                  </h4>
                  <button
                    onClick={() => setSelectedTutor(null)}
                    className="w-10 h-10 bg-white rounded-full flex items-center justify-center hover:bg-rose-500 hover:text-white transition-all shadow-sm"
                  >
                    <LayoutDashboard className="w-5 h-5 rotate-45" />
                  </button>
                </div>

                {/* Segmented Tab Control */}
                <div className="flex bg-slate-200/60 p-1 rounded-2xl mb-6 border border-slate-200/40">
                  <button
                    onClick={() => setActiveDocTab("nid")}
                    className={`flex-1 py-3 text-[9px] font-black uppercase tracking-wider rounded-xl transition-all flex items-center justify-center gap-2 ${
                      activeDocTab === "nid"
                        ? "bg-[#0B132B] text-white shadow-md shadow-[#0B132B]/10"
                        : "text-slate-700 hover:text-[#0B132B] hover:bg-white/40 font-bold"
                    }`}
                  >
                    <Shield className="w-3.5 h-3.5" />
                    National ID (NID)
                  </button>
                  <button
                    onClick={() => setActiveDocTab("academic")}
                    className={`flex-1 py-3 text-[9px] font-black uppercase tracking-wider rounded-xl transition-all flex items-center justify-center gap-2 ${
                      activeDocTab === "academic"
                        ? "bg-[#0B132B] text-white shadow-md shadow-[#0B132B]/10"
                        : "text-slate-700 hover:text-[#0B132B] hover:bg-white/40 font-bold"
                    }`}
                  >
                    <GraduationCap className="w-3.5 h-3.5" />
                    Academic ID Card
                  </button>
                </div>

                <div className="flex-1 bg-white rounded-[2rem] border border-slate-200 p-4 shadow-inner flex flex-col overflow-y-auto custom-scrollbar min-h-[320px]">
                  {activeDocTab === "nid" ? (
                    <div className="space-y-6">
                      <div className="flex items-center justify-between px-2">
                        <span className="text-[10px] font-black uppercase tracking-widest text-slate-700 dark:text-slate-300">
                          Verified NID scans
                        </span>
                        <span className={`text-[8px] font-black uppercase px-2.5 py-1 rounded ${
                          selectedTutor.nidStatus === "approved"
                            ? "bg-emerald-500/10 text-emerald-800 border border-emerald-500/20 font-bold"
                            : selectedTutor.nidStatus === "rejected"
                            ? "bg-rose-500/10 text-rose-800 border border-rose-500/20 font-bold"
                            : "bg-amber-500/10 text-amber-800 border border-amber-500/20 font-bold"
                        }`}>
                          NID: {selectedTutor.nidStatus || "awaiting"}
                        </span>
                      </div>

                      {selectedTutor.nidFrontImg || selectedTutor.nidBackImg ? (
                        <div className="grid grid-cols-1 gap-6">
                          {selectedTutor.nidFrontImg && (
                            <div className="space-y-2">
                              <p className="text-[9px] font-black text-slate-700 dark:text-slate-300 uppercase tracking-widest ml-2">
                                NID Front Image
                              </p>
                              <VerificationDocThumbnail
                                doc={{
                                  tutorId: selectedTutor.id,
                                  docKind: "nid-front",
                                  sourceHint: selectedTutor.nidFrontImg,
                                  label: `${selectedTutor.name || "Tutor"} — NID Front`,
                                }}
                                onInspect={(doc) => setZoomDoc(doc)}
                                className="h-60"
                                inspectLabel="Inspect Front NID"
                              />
                            </div>
                          )}

                          {selectedTutor.nidBackImg && (
                            <div className="space-y-2">
                              <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest ml-2">
                                NID Back Image
                              </p>
                              <VerificationDocThumbnail
                                doc={{
                                  tutorId: selectedTutor.id,
                                  docKind: "nid-back",
                                  sourceHint: selectedTutor.nidBackImg,
                                  label: `${selectedTutor.name || "Tutor"} — NID Back`,
                                }}
                                onInspect={(doc) => setZoomDoc(doc)}
                                className="h-60"
                                inspectLabel="Inspect Back NID"
                              />
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="flex-1 flex flex-col items-center justify-center bg-slate-50 rounded-xl border border-dashed border-slate-200 text-center p-8 py-16">
                          <Shield className="w-10 h-10 text-slate-400 mb-3" />
                          <p className="text-[10px] font-black text-slate-700 dark:text-slate-300 uppercase tracking-widest">
                            No NID Scans Uploaded yet
                          </p>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-6">
                      <div className="flex items-center justify-between px-2">
                        <span className="text-[10px] font-black uppercase tracking-widest text-slate-700 dark:text-slate-300">
                          Academic ID & credentials
                        </span>
                        <span className={`text-[8px] font-black uppercase px-2.5 py-1 rounded ${
                          selectedTutor.academicStatus === "approved"
                            ? "bg-emerald-500/10 text-emerald-800 border border-emerald-500/20 font-bold"
                            : selectedTutor.academicStatus === "rejected"
                            ? "bg-rose-500/10 text-rose-800 border border-rose-500/20 font-bold"
                            : "bg-amber-500/10 text-amber-800 border border-amber-500/20 font-bold"
                        }`}>
                          Academic: {selectedTutor.academicStatus || "awaiting"}
                        </span>
                      </div>

                      {selectedTutor.documents && selectedTutor.documents.length > 0 ? (
                        <div className="grid gap-4">
                          {selectedTutor.documents.map((docUrl, idx) => (
                            <div key={`${selectedTutor.id}-acad-${idx}`} className="space-y-1.5">
                              <p className="text-[9px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest ml-2">
                                Academic Document {idx + 1}
                              </p>
                              <VerificationDocThumbnail
                                doc={{
                                  tutorId: selectedTutor.id,
                                  docKind: "academic",
                                  index: idx,
                                  sourceHint: docUrl,
                                  label: `${selectedTutor.name || "Tutor"} — Academic Document ${idx + 1}`,
                                }}
                                onInspect={(doc) => setZoomDoc(doc)}
                                className="h-64"
                                inspectLabel="Inspect Document / PDF"
                              />
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="flex-1 flex flex-col items-center justify-center bg-slate-50 rounded-xl border border-dashed border-slate-200 text-center p-8 py-16">
                          <GraduationCap className="w-10 h-10 text-slate-400 mb-3" />
                          <p className="text-[10px] font-black text-slate-700 dark:text-slate-300 uppercase tracking-widest">
                            No ID Cards or Credentials Uploaded
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-6 p-6 bg-amber-50 border border-amber-100 rounded-2xl">
                  <div className="flex items-center gap-3 mb-2">
                    <Zap className="w-4 h-4 text-amber-500" />
                    <span className="text-[9px] font-black text-amber-800 uppercase tracking-widest italic">
                      Admin Advisory
                    </span>
                  </div>
                  <p className="text-[9px] font-bold text-amber-900 leading-relaxed uppercase">
                    Ensure photo identity matches name and university
                    affiliation before authorizing full expert access.
                  </p>
                </div>
              </div>
            </motion.div>
        )}
      </ModalPortal>

      {/* Lightbox High Definition Document & PDF Viewer */}
      <SecureDocumentLightbox
        doc={zoomDoc}
        onClose={() => setZoomDoc(null)}
      />

      {/* Bulk Verification Confirmation Modal */}
      <ModalPortal
        isOpen={Boolean(bulkConfirm)}
        onClose={() => setBulkConfirm(null)}
        level="elevated"
        labelledBy="admin-bulk-verify-title"
        overlayClassName="bg-slate-950/70 backdrop-blur-sm p-3 sm:p-4"
      >
        {bulkConfirm && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-[#111A2E] border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl p-6 w-[min(420px,calc(100vw-24px))] space-y-5 my-auto"
          >
            <div className="space-y-2">
              <h3 id="admin-bulk-verify-title" className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                <AlertTriangle className={`w-5 h-5 shrink-0 ${bulkConfirm.status === "approved" ? "text-emerald-500" : "text-rose-500"}`} />
                <span>
                  {bulkConfirm.status === "approved" ? "Bulk Approve Tutors?" : "Bulk Reject Tutors?"}
                </span>
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Are you sure you want to {bulkConfirm.status === "approved" ? "approve" : "reject"} verification credentials for{" "}
                <strong className="text-slate-900 dark:text-white">{bulkConfirm.count} selected tutor{bulkConfirm.count === 1 ? "" : "s"}</strong>?
                Each tutor will be notified immediately.
              </p>
            </div>
            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setBulkConfirm(null)}
                className="min-h-[44px] px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={executeBulkAction}
                className={`min-h-[44px] px-5 py-2 text-white rounded-xl text-xs font-bold cursor-pointer ${
                  bulkConfirm.status === "approved"
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-rose-600 hover:bg-rose-700"
                }`}
              >
                {bulkConfirm.status === "approved" ? "Confirm Approve" : "Confirm Reject"}
              </button>
            </div>
          </div>
        )}
      </ModalPortal>

      {/* Portaled Non-Blocking Admin Toast */}
      {adminToast && typeof document !== "undefined" && createPortal(
        <div className="fixed bottom-6 right-6 z-[1300] px-4 py-3 rounded-2xl shadow-xl flex items-center gap-2.5 border text-xs font-bold bg-white dark:bg-[#111A2E] border-slate-200 dark:border-slate-800 max-w-[calc(100vw-32px)]">
          <div className={`w-2.5 h-2.5 rounded-full shrink-0 ${adminToast.type === "success" ? "bg-emerald-500" : "bg-rose-500"}`} />
          <span className="text-slate-800 dark:text-slate-200 break-words">{adminToast.message}</span>
        </div>,
        document.body
      )}

      <div className="bg-slate-50 dark:bg-[#0D1526] rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-slate-200/80 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <h3 className="text-xl sm:text-2xl font-black text-[#0B132B] dark:text-white uppercase italic">
            Global Ledger Audit
          </h3>
          <button className="flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-[#111A2E] border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold uppercase tracking-wider hover:border-[#0D5BFF] transition-colors cursor-pointer">
            <ArrowDownCircle className="w-4 h-4 text-[#0D5BFF]" />
            Export XLS
          </button>
        </div>

        <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full min-w-[640px]">
              <thead className="bg-slate-50/70 dark:bg-slate-900/50">
                <tr className="border-b border-slate-100 dark:border-slate-800">
                  <th className="px-4 py-3 text-left text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                    Timestamp
                  </th>
                  <th className="px-4 py-3 text-left text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                    Sender ID
                  </th>
                  <th className="px-4 py-3 text-left text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                    Reference Hash
                  </th>
                  <th className="px-4 py-3 text-left text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                    Payload (৳)
                  </th>
                  <th className="px-4 py-3 text-right text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                    Verification
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                {allPayments
                  .sort(
                    (a, b) =>
                      new Date(b.date).getTime() - new Date(a.date).getTime(),
                  )
                  .map((payment) => (
                    <tr
                      key={payment.id}
                      className="group hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="px-4 py-3 text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {new Date(payment.date).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-xs font-bold font-mono text-[#0B132B] dark:text-slate-100">
                          {payment.bKashNumber}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 shrink-0">
                            <FileText className="w-3.5 h-3.5" />
                          </div>
                          <span className="text-xs font-bold font-mono text-[#0B132B] dark:text-slate-200">
                            {payment.transactionId}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-sm font-black text-[#0B132B] dark:text-white italic">
                          ৳{payment.amount}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span
                          className={`px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider border ${
                            payment.status === "approved"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/50"
                              : payment.status === "rejected"
                                ? "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900/50"
                                : "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/50"
                          }`}
                        >
                          {payment.status}
                        </span>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <AdminManualVerificationModal
        tutor={manualVerifyModal?.tutor || null}
        mode={manualVerifyModal?.mode || "manual_approve"}
        isSubmitting={manualVerifyLoading}
        onClose={() => setManualVerifyModal(null)}
        onConfirm={handleConfirmManualVerification}
      />
    </div>
  );
}

interface BannerEditorFormProps {
  currentText: string;
  onSave: (text: string) => Promise<void>;
}

function BannerEditorForm({ currentText, onSave }: BannerEditorFormProps) {
  const [inputText, setInputText] = useState(currentText);
  const [isSaving, setIsSaving] = useState(false);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    setInputText(currentText);
  }, [currentText]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;
    setIsSaving(true);
    setSuccess(false);
    try {
      await onSave(inputText);
      setSuccess(true);
      setTimeout(() => setSuccess(false), 3000);
    } catch (err) {
      console.error(err);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="space-y-2">
        <label className="block text-[10px] font-black uppercase text-slate-700 dark:text-slate-300 tracking-wider">
          Announcement Text
        </label>
        <textarea
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder="Enter promotional banner announcement..."
          maxLength={500}
          rows={3}
          className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 text-xs font-medium focus:ring-2 focus:ring-[#0D5BFF] focus:border-transparent outline-none text-[#0B132B] dark:text-white transition-all resize-none"
        />
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 text-[10px] text-slate-700 dark:text-slate-300 font-bold uppercase tracking-wider">
          <span>💡 Tip: Separate announcements with ` • ` bullet symbols</span>
          <span>{inputText.length} / 500 characters</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() => setInputText(inputText.toUpperCase())}
          className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700/80 rounded-xl text-[9px] font-black uppercase tracking-wider transition-all cursor-pointer text-slate-600 dark:text-slate-300 border border-transparent hover:border-slate-300 dark:hover:border-slate-600"
        >
          Convert to All Caps
        </button>

        <button
          type="button"
          onClick={() => setInputText("0% COMMISSION FOR INTERNATIONAL ISLAMIC UNIVERSITY CHITTAGONG (IIUC) STUDENTS  • JOIN AS A TUTOR TODAY AND GET 0% COMMISSION FOR THE FIRST 3 MONTHS! • VERIFIED EXPERT MENTORS AVAILABLE IN OUR NEAR • ")}
          className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700/80 rounded-xl text-[9px] font-black uppercase tracking-wider transition-all cursor-pointer text-slate-600 dark:text-slate-300 border border-transparent hover:border-slate-300 dark:hover:border-slate-600"
        >
          Reset to Default
        </button>
      </div>

      <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
        {success ? (
          <span className="text-[10px] font-black text-emerald-500 uppercase tracking-widest animate-pulse">
            ✓ Broadcast applied live successfully!
          </span>
        ) : (
          <span className="text-[9px] font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-widest">
            Updates will propagate globally in real-time.
          </span>
        )}

        <button
          type="submit"
          disabled={isSaving || !inputText.trim()}
          className="px-6 py-3 bg-[#0D5BFF] hover:bg-[#0D5BFF]/95 text-white rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all shadow-lg shadow-blue-500/10 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isSaving ? "Publishing..." : "Apply Live Changes"}
        </button>
      </div>
    </form>
  );
}

interface AppLinkEditorFormProps {
  currentLink: string;
  onSave: (link: string) => Promise<void>;
}

function AppLinkEditorForm({ currentLink, onSave }: AppLinkEditorFormProps) {
  const [inputLink, setInputLink] = useState(currentLink);
  const [isSaving, setIsSaving] = useState(false);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    setInputLink(currentLink);
  }, [currentLink]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputLink.trim()) return;
    setIsSaving(true);
    setSuccess(false);
    try {
      await onSave(inputLink);
      setSuccess(true);
      setTimeout(() => setSuccess(false), 3000);
    } catch (err) {
      console.error(err);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="space-y-2">
        <label className="block text-[10px] font-black uppercase text-slate-700 dark:text-slate-300 tracking-wider">
          Android App Link (.apk URL)
        </label>
        <input
          type="url"
          value={inputLink}
          onChange={(e) => setInputLink(e.target.value)}
          placeholder="Enter Android app APK download URL..."
          className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 text-xs font-medium focus:ring-2 focus:ring-[#0D5BFF] focus:border-transparent outline-none text-[#0B132B] dark:text-white transition-all"
        />
        <p className="text-[9px] text-slate-700 dark:text-slate-300 font-bold uppercase tracking-wider">
          This URL will be linked to all "Download APK" buttons on the website.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() => setInputLink("https://github.com/m13hmahadi250/EduTrack-Bangladesh-APP/releases/download/edutrackbd/EduTrack.Bangladesh.apk")}
          className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700/80 rounded-xl text-[9px] font-black uppercase tracking-wider transition-all cursor-pointer text-slate-600 dark:text-slate-300 border border-transparent hover:border-slate-300 dark:hover:border-slate-600"
        >
          Reset to Default Release
        </button>
      </div>

      <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
        {success ? (
          <span className="text-[10px] font-black text-emerald-500 uppercase tracking-widest animate-pulse">
            ✓ Link saved successfully!
          </span>
        ) : (
          <span className="text-[9px] font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-widest">
            Changes will propagate globally in real-time.
          </span>
        )}

        <button
          type="submit"
          disabled={isSaving || !inputLink.trim()}
          className="px-6 py-3 bg-emerald-500 hover:bg-emerald-600 text-white rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all shadow-lg shadow-emerald-500/10 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isSaving ? "Saving..." : "Save App Link"}
        </button>
      </div>
    </form>
  );
}
