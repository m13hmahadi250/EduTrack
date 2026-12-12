import React, { useEffect, useState, useRef } from 'react';
import { useAppStore, Message, Notification as AppNotification } from '../store';
import { useShallow } from 'zustand/react/shallow';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { MessageSquare, X, WifiOff, Wifi, ArrowRight, BellRing, Settings } from 'lucide-react';
import UserAvatar from './UserAvatar';
import { canViewTutorPhoto } from '../../shared/tutorPrivacy';
import { getCachedAuthorizedPhotoUrl, isAuthorizedProxyPhotoUrl, parseAuthorizedProxyPhotoUrl } from '../lib/authorizedMedia';

interface ActiveToast {
  id: string;
  type: 'message' | 'online' | 'offline' | 'notification';
  title?: string;
  content: string;
  senderName: string;
  senderAvatar?: string;
  notifType?: 'info' | 'success' | 'warning' | 'error';
}

// Helper to read/write persistent notified IDs so reloading or re-entering the site never repeats toasts
const getStoredNotifiedIds = (): Set<string> => {
  try {
    const raw = localStorage.getItem('edutrack_notified_toast_ids');
    if (raw) {
      return new Set(JSON.parse(raw));
    }
  } catch (e) {}
  return new Set();
};

const storeNotifiedId = (id: string) => {
  try {
    const ids = getStoredNotifiedIds();
    ids.add(id);
    const arr = Array.from(ids).slice(-500);
    localStorage.setItem('edutrack_notified_toast_ids', JSON.stringify(arr));
  } catch (e) {}
};

export default function MessageToastCenter() {
  const { messages, currentUser, users, notifications } = useAppStore(
    useShallow((s) => ({
      messages: s.messages,
      currentUser: s.currentUser,
      users: s.users,
      notifications: s.notifications,
    }))
  );
  const navigate = useNavigate();
  const location = useLocation();
  const [toasts, setToasts] = useState<ActiveToast[]>([]);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  
  // Track browser Notification API permission status
  const [permissionStatus, setPermissionStatus] = useState<NotificationPermission>(
    'Notification' in window ? Notification.permission : 'denied'
  );
  const [showPermissionPrompt, setShowPermissionPrompt] = useState(false);
  
  const sessionStartTimeRef = useRef<number>(Date.now() - 3000); // 3 seconds tolerance before mount
  const notifiedIdsRef = useRef<Set<string>>(getStoredNotifiedIds());
  const notifiedNotifIdsRef = useRef<Set<string>>(getStoredNotifiedIds());
  const recentNotifKeysRef = useRef<Map<string, number>>(new Map());
  const seenContentKeysRef = useRef<Map<string, number>>(new Map());

  // Toast Queue state to display at most 1 toast at a time smoothly
  const toastQueueRef = useRef<ActiveToast[]>([]);
  const activeToastTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Helper to check and record recent notification keys to strictly prevent double/duplicate notifications
  const isDuplicateNotificationKey = (key: string, contentKey?: string): boolean => {
    const now = Date.now();
    recentNotifKeysRef.current.forEach((timestamp, k) => {
      if (now - timestamp > 60000) {
        recentNotifKeysRef.current.delete(k);
      }
    });
    seenContentKeysRef.current.forEach((timestamp, k) => {
      if (now - timestamp > 300000) { // 5 minutes duplicate protection
        seenContentKeysRef.current.delete(k);
      }
    });

    const lastSeen = recentNotifKeysRef.current.get(key);
    if (lastSeen && now - lastSeen < 30000) {
      return true; // Duplicate ID detected within 30 seconds
    }

    if (contentKey) {
      const lastContentSeen = seenContentKeysRef.current.get(contentKey);
      if (lastContentSeen && now - lastContentSeen < 120000) { // 2 minutes window for identical text
        return true;
      }
      seenContentKeysRef.current.set(contentKey, now);
    }

    recentNotifKeysRef.current.set(key, now);
    return false;
  };

  // Process the queue one by one
  const processNextToastInQueue = () => {
    if (toastQueueRef.current.length === 0) return;

    setToasts(currentToasts => {
      // If already displaying a toast, wait for it to dismiss
      if (currentToasts.length >= 1) return currentToasts;

      const nextToast = toastQueueRef.current.shift();
      if (!nextToast) return currentToasts;

      // Clear existing auto-dismiss timer if any
      if (activeToastTimerRef.current) {
        clearTimeout(activeToastTimerRef.current);
      }

      // Schedule auto-dismiss for this single toast
      activeToastTimerRef.current = setTimeout(() => {
        setToasts(prev => {
          const remaining = prev.filter(t => t.id !== nextToast.id);
          // Trigger queue check for next toast after animation finishes
          setTimeout(() => {
            processNextToastInQueue();
          }, 400);
          return remaining;
        });
      }, 5000);

      return [nextToast];
    });
  };

  const enqueueToast = (toast: ActiveToast) => {
    // Check if duplicate is already in active toasts or queue
    const isInQueue = toastQueueRef.current.some(t => t.id === toast.id || (t.type === toast.type && t.content === toast.content));
    if (isInQueue) return;

    toastQueueRef.current.push(toast);
    processNextToastInQueue();
  };

  // Helper to dispatch standard or Service Worker-driven native notifications (works on Android mobile status bar and PC)
  const triggerNativeNotification = async (
    title: string,
    body: string,
    options: {
      icon?: string;
      tag?: string;
      onClickUrl?: string;
      onClickAction?: () => void;
    } = {}
  ) => {
    // 1. Android Native WebView Interface (calls window.AndroidInterface.showNotification)
    if (window.AndroidInterface && typeof window.AndroidInterface.showNotification === 'function') {
      try {
        window.AndroidInterface.showNotification(title, body);
        return;
      } catch (err) {
        console.warn('AndroidInterface.showNotification error:', err);
      }
    }

    // 2. Browser / PWA Notifications (requires permission check)
    if (!('Notification' in window) || Notification.permission !== 'granted') {
      return;
    }

    const destinationUrl = options.onClickUrl 
      ? new URL(options.onClickUrl, window.location.origin).href 
      : window.location.origin + '/';

    const notifTag = options.tag || 'edutrack-mobile-' + Date.now();

    // Try service worker registration first (highest compatibility for Android mobile notification bar and PWA)
    if ('serviceWorker' in navigator) {
      try {
        const registration = await navigator.serviceWorker.ready;
        if (registration && 'showNotification' in registration) {
          await registration.showNotification(title, {
            body,
            icon: options.icon || '/android-chrome-192x192.png',
            badge: '/favicon-96x96.png',
            tag: notifTag,
            renotify: true,
            vibrate: [200, 100, 200, 100, 200],
            requireInteraction: false,
            data: destinationUrl,
            actions: [
              { action: 'open', title: 'Open App' },
              { action: 'close', title: 'Dismiss' }
            ]
          } as any);
          return;
        }
      } catch (swErr) {
        console.warn('Failed to dispatch notification via Service Worker, falling back to legacy constructor:', swErr);
      }
    }

    // Fallback to legacy window.Notification constructor
    try {
      const legacyNotif = new window.Notification(title, {
        body,
        icon: options.icon || '/android-chrome-192x192.png',
        badge: '/favicon-96x96.png',
        tag: notifTag,
        silent: false,
        requireInteraction: false
      });

      legacyNotif.onclick = () => {
        window.focus();
        if (options.onClickAction) {
          options.onClickAction();
        } else if (options.onClickUrl) {
          navigate(options.onClickUrl);
        }
        legacyNotif.close();
      };
    } catch (err) {
      console.warn('Failed to dispatch legacy desktop notification:', err);
    }
  };

  // Check notification permissions and prompt nicely on load
  useEffect(() => {
    if (localStorage.getItem('edutrack_notif_prompt_dismissed') === 'true') {
      return;
    }

    if (window.AndroidInterface && typeof window.AndroidInterface.showNotification === 'function') {
      setPermissionStatus('granted');
      return;
    }

    if ('Notification' in window) {
      setPermissionStatus(Notification.permission);
      
      if (Notification.permission === 'default') {
        const timer = setTimeout(() => {
          if (localStorage.getItem('edutrack_notif_prompt_dismissed') !== 'true') {
            setShowPermissionPrompt(true);
          }
        }, 2000);
        return () => clearTimeout(timer);
      }
    }
  }, [currentUser]);

  // Handle explicit permission grant
  const handleRequestPermission = async () => {
    localStorage.setItem('edutrack_notif_prompt_dismissed', 'true');
    setShowPermissionPrompt(false);

    if (window.AndroidInterface && typeof window.AndroidInterface.showNotification === 'function') {
      try {
        window.AndroidInterface.showNotification('📱 Android System Bar Linked!', 'EduTrack alerts will now appear directly in your mobile notification bar.');
        setPermissionStatus('granted');
        return;
      } catch (err) {
        console.error('Error invoking AndroidInterface.showNotification:', err);
      }
    }

    if ('Notification' in window) {
      try {
        const permission = await Notification.requestPermission();
        setPermissionStatus(permission);
        
        if (permission === 'granted') {
          triggerNativeNotification('📱 Android System Bar Linked!', 'EduTrack alerts will now appear directly in your mobile notification bar.', {
            icon: '/android-chrome-192x192.png',
            tag: 'edutrack-confirm',
            onClickUrl: '/'
          });
        }
      } catch (err) {
        console.error('Error requesting notification permission:', err);
      }
    }
  };

  const handleDismissPrompt = () => {
    setShowPermissionPrompt(false);
    localStorage.setItem('edutrack_notif_prompt_dismissed', 'true');
  };

  // Track network connectivity status
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      const toastId = 'connect-' + Date.now();
      enqueueToast({
        id: toastId,
        type: 'online',
        title: 'Connection Restored',
        content: 'You are back online. Aligning transmissions seamlessly.',
        senderName: ''
      });
    };

    const handleOffline = () => {
      setIsOnline(false);
      const toastId = 'disconnect-' + Date.now();
      enqueueToast({
        id: toastId,
        type: 'offline',
        title: 'Offline Mode Active',
        content: 'You are offline. Viewing your cached lesson schedules and messages.',
        senderName: ''
      });
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Monitor incoming messages for Toast triggering
  useEffect(() => {
    if (!currentUser) return;

    messages.forEach(m => {
      // 1. If message was sent before current session started, record it and skip toast
      const msgTime = m.timestamp ? new Date(m.timestamp).getTime() : 0;
      if (msgTime < sessionStartTimeRef.current) {
        notifiedIdsRef.current.add(m.id);
        storeNotifiedId(m.id);
        return;
      }

      // 2. Process real-time unread messages
      if (m.receiverId === currentUser.id && !m.isRead && !notifiedIdsRef.current.has(m.id)) {
        notifiedIdsRef.current.add(m.id);
        storeNotifiedId(m.id);

        const isTabHidden = document.hidden;
        const isNotOnMessagesPath = location.pathname !== '/messages';

        if (isTabHidden || isNotOnMessagesPath) {
          const sender = users.find(u => u.id === m.senderId);
          const senderName = sender ? sender.name : 'Unknown User';
          const currentSessions = useAppStore.getState().sessions || [];
          const photoAllowed =
            currentUser.role === 'student' && sender?.role === 'tutor'
              ? canViewTutorPhoto({ id: currentUser.id, role: currentUser.role }, sender.id, currentSessions)
              : true;
          const senderAvatar = photoAllowed ? sender?.profileImage : undefined;

          const msgKey = `msg_${m.id}`;
          const contentKey = `msg_text_${senderName}_${m.content}`;
          if (isDuplicateNotificationKey(msgKey, contentKey)) return;

          enqueueToast({
            id: m.id,
            type: 'message',
            content: m.content,
            senderName,
            senderAvatar
          });

          let nativeIcon = '/android-chrome-192x192.png';
          if (senderAvatar) {
            if (isAuthorizedProxyPhotoUrl(senderAvatar)) {
              const parsedProxy = parseAuthorizedProxyPhotoUrl(senderAvatar);
              const cachedBlob = parsedProxy
                ? getCachedAuthorizedPhotoUrl(parsedProxy.tutorId, parsedProxy.version)
                : null;
              nativeIcon = cachedBlob || '/android-chrome-192x192.png';
            } else {
              nativeIcon = senderAvatar;
            }
          }

          triggerNativeNotification(`New Message from ${senderName}`, m.content, {
            icon: nativeIcon,
            tag: 'edutrack-msg-' + m.senderId,
            onClickUrl: '/messages'
          });
        }
      }
    });
  }, [messages, currentUser, users, location.pathname, navigate]);

  // Monitor incoming general notifications for Toast & Native trigger
  useEffect(() => {
    if (!currentUser) return;

    notifications.forEach(n => {
      // 1. If notification was created before current session started, record it and skip toast
      const notifTime = n.timestamp ? new Date(n.timestamp).getTime() : 0;
      if (notifTime < sessionStartTimeRef.current) {
        notifiedNotifIdsRef.current.add(n.id);
        storeNotifiedId(n.id);
        return;
      }

      // 2. Process real-time unread notifications
      if (n.userId === currentUser.id && !n.isRead && !notifiedNotifIdsRef.current.has(n.id)) {
        notifiedNotifIdsRef.current.add(n.id);
        storeNotifiedId(n.id);

        const notifTitle = n.title || 'System Notification';
        const notifKey = `notif_${n.id}`;
        const contentKey = `notif_text_${notifTitle}_${n.message}`;
        if (isDuplicateNotificationKey(notifKey, contentKey)) return;

        enqueueToast({
          id: n.id,
          type: 'notification',
          title: notifTitle,
          content: n.message,
          senderName: 'EduTrack Alert',
          notifType: n.type
        });

        triggerNativeNotification(notifTitle, n.message, {
          icon: '/android-chrome-192x192.png',
          tag: 'edutrack-notif-' + n.id,
          onClickUrl: '/'
        });
      }
    });
  }, [notifications, currentUser]);

  const handleDismiss = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (activeToastTimerRef.current) {
      clearTimeout(activeToastTimerRef.current);
    }
    setToasts(prev => {
      const remaining = prev.filter(t => t.id !== id);
      setTimeout(() => {
        processNextToastInQueue();
      }, 300);
      return remaining;
    });
  };

  const handleToastClick = (toast: ActiveToast) => {
    if (activeToastTimerRef.current) {
      clearTimeout(activeToastTimerRef.current);
    }
    if (toast.type === 'message') {
      navigate('/messages');
    } else if (toast.type === 'notification') {
      useAppStore.getState().markAsRead(toast.id);
    }
    setToasts(prev => {
      const remaining = prev.filter(t => t.id !== toast.id);
      setTimeout(() => {
        processNextToastInQueue();
      }, 300);
      return remaining;
    });
  };

  return (
    <div id="toast-notification-hub" className="fixed top-4 left-3 right-3 sm:left-auto sm:top-6 sm:right-6 z-[9999] pointer-events-none flex flex-col gap-3 sm:gap-4 sm:w-full sm:max-w-md">
      <AnimatePresence>
        {/* Render persistent permission prompt ribbon if it is default */}
        {showPermissionPrompt && currentUser && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="pointer-events-auto w-full bg-gradient-to-r from-[#0D5BFF] to-[#1EA5FC] text-white p-5 rounded-[2rem] shadow-2xl relative overflow-hidden border border-blue-400/20"
          >
            {/* Background design accents */}
            <div className="absolute top-[-10%] right-[-10%] w-32 h-32 bg-white/10 rounded-full blur-2xl"></div>

            <div className="flex justify-between items-start gap-4 relative z-10">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center flex-shrink-0">
                  <BellRing className="w-5 h-5 text-white animate-bounce" />
                </div>
                <div className="flex-1">
                  <h4 className="text-[9px] font-black uppercase tracking-[0.2em] text-blue-200">ANDROID & MOBILE ALERTS</h4>
                  <p className="text-xs font-black uppercase italic mt-1">Enable Mobile Status Bar Alerts</p>
                  <p className="text-[10px] text-blue-50/90 leading-relaxed mt-1">
                    Receive instant alerts in your Android mobile notification bar when new messages, class logs, or payment updates arrive.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDismissPrompt}
                className="w-8 h-8 rounded-xl hover:bg-white/10 flex items-center justify-center transition-all text-white/80 hover:text-white flex-shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            
            <div className="mt-4 flex items-center justify-between">
              <button
                onClick={handleRequestPermission}
                className="px-5 py-2.5 bg-white text-[#0D5BFF] text-[9px] font-black uppercase tracking-widest rounded-xl hover:bg-blue-50 hover:shadow-lg transition-all"
              >
                Enable Notifications
              </button>
              <span className="text-[8px] font-black uppercase tracking-widest text-white/70 italic mr-2">ANDROID STATUS BAR PWA</span>
            </div>
          </motion.div>
        )}

        {toasts.map(toast => {
          const isMsg = toast.type === 'message';
          const isOnlineToast = toast.type === 'online';
          const isOfflineToast = toast.type === 'offline';
          const isNotif = toast.type === 'notification';

          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, x: 48, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96, x: 36 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              onClick={() => handleToastClick(toast)}
              className={`pointer-events-auto w-full border backdrop-blur-xl text-[#0B132B] dark:text-white p-4 sm:p-5 rounded-2xl shadow-[0_20px_50px_-18px_rgba(11,19,43,0.28)] dark:shadow-[0_24px_60px_-16px_rgba(2,6,23,0.82)] relative overflow-hidden group transition-all duration-200 ${
                isMsg || isNotif ? 'cursor-pointer hover:-translate-x-1' : ''
              } ${
                isOnlineToast 
                  ? 'bg-emerald-50/92 dark:bg-emerald-950/92 border-emerald-500/25' 
                  : isOfflineToast 
                  ? 'bg-amber-50/92 dark:bg-amber-950/92 border-amber-500/25' 
                  : isNotif
                  ? toast.notifType === 'success'
                    ? 'bg-emerald-50/95 dark:bg-emerald-950/95 border-emerald-500/25'
                    : toast.notifType === 'error'
                    ? 'bg-rose-50/95 dark:bg-rose-950/95 border-rose-500/25'
                    : toast.notifType === 'warning'
                    ? 'bg-amber-50/95 dark:bg-amber-950/95 border-amber-500/25'
                    : 'bg-blue-50/95 dark:bg-[#111A2E]/95 border-blue-500/25'
                  : 'bg-white/95 dark:bg-[#111A2E]/95 border-blue-100/90 dark:border-blue-900/45'
              }`}
            >
              {/* Subtle highlight accent */}
              {isMsg && (
                <div className="absolute top-0 right-0 w-24 h-24 bg-[#0D5BFF]/8 rounded-full blur-2xl group-hover:bg-[#0D5BFF]/12 transition-all duration-300" />
              )}
              {isNotif && (
                <div className="absolute top-0 right-0 w-24 h-24 bg-current/5 rounded-full blur-2xl group-hover:bg-current/10 transition-all duration-300" />
              )}

              <div className="flex justify-between items-start gap-3.5 relative z-10">
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  {/* Status Indicator Icon / Avatar */}
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 border ${
                    isOnlineToast 
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/20' 
                      : isOfflineToast 
                      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/20' 
                      : isNotif
                      ? toast.notifType === 'success'
                        ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                        : toast.notifType === 'error'
                        ? 'bg-rose-500/10 text-rose-500 border-rose-500/20'
                        : toast.notifType === 'warning'
                        ? 'bg-amber-500/10 text-amber-500 border-amber-500/20'
                        : 'bg-blue-500/10 text-[#0D5BFF] dark:text-blue-400 border-blue-500/20'
                      : 'bg-[#0D5BFF]/10 text-[#0D5BFF] dark:bg-[#0D5BFF]/20 border-transparent overflow-hidden'
                  }`}>
                    {isMsg ? (
                      <UserAvatar
                        src={toast.senderAvatar}
                        locked={!toast.senderAvatar}
                        name={toast.senderName}
                        className="w-full h-full rounded-xl"
                        textClassName="text-sm font-black text-white"
                      />
                    ) : isNotif ? (
                      toast.notifType === 'success' ? (
                        <span className="text-emerald-500 font-bold text-lg">✓</span>
                      ) : toast.notifType === 'error' ? (
                        <span className="text-rose-500 font-bold text-lg">✕</span>
                      ) : toast.notifType === 'warning' ? (
                        <span className="text-amber-500 font-bold text-lg">!</span>
                      ) : (
                        <span className="text-[#0D5BFF] dark:text-blue-400 font-bold text-lg">i</span>
                      )
                    ) : isOnlineToast ? (
                      <Wifi className="w-5 h-5" />
                    ) : (
                      <WifiOff className="w-5 h-5" />
                    )}
                  </div>

                  {/* Context Content */}
                  <div className="flex-1 min-w-0">
                    <h4 className={`text-[10px] font-extrabold uppercase tracking-[0.14em] mb-0.5 ${
                      isOnlineToast 
                        ? 'text-emerald-600 dark:text-emerald-400' 
                        : isOfflineToast 
                        ? 'text-amber-600 dark:text-amber-500' 
                        : isNotif
                        ? toast.notifType === 'success'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : toast.notifType === 'error'
                          ? 'text-rose-600 dark:text-rose-400'
                          : toast.notifType === 'warning'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-[#0D5BFF] dark:text-blue-400'
                        : 'text-[#0D5BFF] dark:text-blue-400'
                    }`}>
                      {isMsg ? 'New Message' : toast.title}
                    </h4>
                    
                    {isMsg ? (
                      <div className="space-y-0.5">
                        <p className="text-xs font-bold text-[#0B132B] dark:text-white truncate">
                          {toast.senderName}
                        </p>
                        <p className="text-xs font-medium leading-relaxed line-clamp-2 pr-2 break-words text-slate-600 dark:text-slate-300">
                          {toast.content}
                        </p>
                      </div>
                    ) : (
                      <p className="text-xs font-medium leading-relaxed text-slate-600 dark:text-slate-300">
                        {toast.content}
                      </p>
                    )}
                  </div>
                </div>

                {/* Dismiss button */}
                <button
                  type="button"
                  onClick={(e) => handleDismiss(toast.id, e)}
                  className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center transition-colors text-slate-400 hover:text-slate-700 dark:hover:text-white flex-shrink-0 cursor-pointer"
                  aria-label="Dismiss notification"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Navigation CTA footer for actual messages */}
              {(isMsg || isNotif) && (
                <div className="mt-3 pt-2.5 border-t border-slate-100/80 dark:border-slate-800/70 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#0D5BFF] dark:text-blue-400 relative z-10">
                  <span className="flex items-center gap-1.5 group-hover:translate-x-0.5 transition-transform">
                    {isMsg ? 'Open Messages' : 'Mark as read'} <ArrowRight className="w-3 h-3" />
                  </span>
                </div>
              )}

              {/* Subtle bottom progress timer bar */}
              {(isMsg || isNotif) && (
                <div className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-blue-100/60 dark:bg-slate-800 overflow-hidden">
                  <motion.div
                    initial={{ scaleX: 1 }}
                    animate={{ scaleX: 0 }}
                    transition={{ duration: 5, ease: 'linear' }}
                    style={{ transformOrigin: 'left' }}
                    className="h-full bg-gradient-to-r from-[#0D5BFF] to-[#3B82F6]"
                  />
                </div>
              )}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
