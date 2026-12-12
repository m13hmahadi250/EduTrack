import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAppStore } from '../store';
import { useShallow } from 'zustand/react/shallow';
import { 
  Send, 
  MessageSquare, 
  Search,
  MoreVertical,
  Check,
  CheckCheck,
  Clock,
  User as UserIcon,
  ShieldCheck,
  ShieldAlert,
  Zap,
  ArrowLeft
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { usePersistentInput } from '../hooks/usePersistentInput';
import { useBackHandler, scrollFieldIntoView } from '../utils/mobileWebView';
import UserAvatar from '../components/UserAvatar';
import SEOHead from '../components/SEOHead';
import { canViewTutorPhoto } from '../../shared/tutorPrivacy';
import {
  buildAdminPreviewUser,
  isAdminPreviewActive,
} from '../../shared/adminPreview';

export default function Messages() {
  const {
    currentUser: rawCurrentUser,
    adminPreviewRole,
    adminPreviewTutorVerified,
    users,
    messages,
    sendMessage,
    markMessagesAsRead,
    sessions,
  } = useAppStore(
    useShallow((s) => ({
      currentUser: s.currentUser,
      adminPreviewRole: s.adminPreviewRole,
      adminPreviewTutorVerified: s.adminPreviewTutorVerified,
      users: s.users,
      messages: s.messages,
      sendMessage: s.sendMessage,
      markMessagesAsRead: s.markMessagesAsRead,
      sessions: s.sessions,
    }))
  );
  const isAdminPreview = isAdminPreviewActive(rawCurrentUser, adminPreviewRole);
  const currentUser = React.useMemo(
    () =>
      isAdminPreview
        ? buildAdminPreviewUser(rawCurrentUser, adminPreviewRole, {
            tutorVerified: adminPreviewTutorVerified,
          })
        : rawCurrentUser,
    [isAdminPreview, rawCurrentUser, adminPreviewRole, adminPreviewTutorVerified]
  );
  const [searchParams] = useSearchParams();
  const targetTId = searchParams.get('tId');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const draftKey = currentUser && selectedUserId ? `chat_draft_${currentUser.id}_${selectedUserId}` : '';
  const [inputText, setInputText] = usePersistentInput(draftKey, '');
  const [searchTerm, setSearchTerm] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);

  useBackHandler(
    Boolean(selectedUserId) && typeof window !== 'undefined' && window.innerWidth < 1024,
    () => setSelectedUserId(null),
    'messages-active-thread'
  );

  useEffect(() => {
    if (targetTId) {
      setSelectedUserId(targetTId);
    }
  }, [targetTId]);

  useEffect(() => {
    const scrollToBottom = () => {
      if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    };
    scrollToBottom();
    const timer = setTimeout(scrollToBottom, 50);
    return () => clearTimeout(timer);
  }, [messages, selectedUserId]);

  // Mark as read when selecting a user or when new messages arrive for the selected user
  useEffect(() => {
    if (!isAdminPreview && selectedUserId && currentUser) {
      markMessagesAsRead(selectedUserId);
    }
  }, [isAdminPreview, selectedUserId, messages.length, currentUser?.id]);

  const quickReplies = React.useMemo(() => {
    if (currentUser?.role === 'tutor') {
      return [
        "Yes, I can tutor this subject.",
        "My availability is flexible. What times work for you?",
        "What is your monthly tuition budget?",
        "Sure, let's schedule a session!"
      ];
    }
    return [
      "What is your availability?",
      "Can you tutor this subject?",
      "Are you free for a session today?",
      "What is your expected monthly salary?"
    ];
  }, [currentUser?.role]);

  if (!currentUser) return null;

  const chatPartners = (Array.isArray(users) ? users : []).filter(u => {
    if (!u || !u.id || u.id === currentUser.id) return false;
    
    // Check for sessions
    const hasSession = (Array.isArray(sessions) ? sessions : []).some(s => 
      s && ((s.studentId === currentUser.id && s.tutorId === u.id) || 
      (s.studentId === u.id && s.tutorId === currentUser.id))
    );

    // Check for message history (allows admins to connect or continued support)
    const hasHistory = (Array.isArray(messages) ? messages : []).some(m => 
      m && ((m.senderId === currentUser.id && m.receiverId === u.id) || 
      (m.senderId === u.id && m.receiverId === currentUser.id))
    );

    const isTargetFromUrl = targetTId ? u.id === targetTId : false;

    return hasSession || hasHistory || isTargetFromUrl;
  }).sort((a, b) => {
    const aMsgs = messages.filter(m => 
      m && ((m.senderId === currentUser.id && m.receiverId === a.id) || 
      (m.senderId === a.id && m.receiverId === currentUser.id))
    );
    const bMsgs = messages.filter(m => 
      m && ((m.senderId === currentUser.id && m.receiverId === b.id) || 
      (m.senderId === b.id && m.receiverId === currentUser.id))
    );
    const getLatestTime = (msgs: typeof messages) => {
      if (msgs.length === 0) return 0;
      let maxTime = 0;
      for (const m of msgs) {
        if (m?.timestamp) {
          const time = new Date(m.timestamp).getTime();
          if (!isNaN(time) && time > maxTime) {
            maxTime = time;
          }
        }
      }
      return maxTime;
    };
    const aLatest = getLatestTime(aMsgs);
    const bLatest = getLatestTime(bMsgs);
    return bLatest - aLatest;
  });
  const filteredPartners = chatPartners.filter(p => (p.name || '').toLowerCase().includes((searchTerm || '').toLowerCase()));

  const selectedUser = users.find(u => u && u.id === selectedUserId);

  const conversation = messages.filter(m => 
    m && ((m.senderId === currentUser.id && m.receiverId === selectedUserId) || 
    (m.receiverId === currentUser.id && m.senderId === selectedUserId))
  ).sort((a, b) => (new Date(a.timestamp || 0).getTime() || 0) - (new Date(b.timestamp || 0).getTime() || 0));

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || !selectedUserId) return;

    sendMessage({
      senderId: currentUser.id,
      receiverId: selectedUserId,
      content: inputText
    });
    setInputText('');
  };

  const handleQuickReply = async (reply: string) => {
    if (!currentUser || !selectedUserId) return;
    await sendMessage({
      senderId: currentUser.id,
      receiverId: selectedUserId,
      content: reply
    });
  };

  return (
    <div className="h-[calc(100dvh-9.5rem)] lg:h-[calc(100dvh-6rem)] min-h-[420px]">
      <SEOHead
        title="Messages | EduTrack Bangladesh"
        description="Private communication hub for EduTrack Bangladesh guardians, students, and tutors."
        noindex
      />
      <div className="royal-surface rounded-3xl h-full flex overflow-hidden">
        
        {/* Sidebar / List */}
        <div className={`w-full lg:w-[348px] border-r border-slate-200/80 dark:border-slate-800/80 flex flex-col bg-slate-50/55 dark:bg-[#0D1528]/80 ${selectedUserId ? 'hidden lg:flex' : 'flex'}`}>
          <div className="p-4 sm:p-5 pb-3 sm:pb-4 border-b border-slate-200/70 dark:border-slate-800/70">
            <div className="flex items-center justify-between gap-2 mb-3.5">
              <h2 className="text-lg sm:text-xl font-extrabold font-heading text-[#0B132B] dark:text-white tracking-tight flex items-center gap-2">
                <MessageSquare className="w-5 h-5 text-[#0D5BFF] shrink-0" />
                <span>Messages</span>
              </h2>
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                {filteredPartners.length} {filteredPartners.length === 1 ? 'contact' : 'contacts'}
              </span>
            </div>
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              <input
                type="text"
                placeholder="Search conversations..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="edutrack-field w-full min-h-[42px] rounded-xl pl-10 pr-4 py-2.5 text-sm font-medium"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto custom-scrollbar px-3 py-3 space-y-1.5">
            {filteredPartners.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center py-12 px-4">
                <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-[#0D5BFF] dark:text-blue-400 flex items-center justify-center mb-3">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <p className="text-sm font-bold text-[#0B132B] dark:text-white">No conversations yet</p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 max-w-[220px]">
                  {searchTerm.trim()
                    ? 'No contacts match your search query.'
                    : 'Your verified tutor, student, and support conversations will appear here.'}
                </p>
              </div>
            ) : filteredPartners.map(partner => {
              const partnerMessages = messages.filter(m =>
                m &&
                ((Array.isArray(m.participants) &&
                  m.participants.includes(partner.id) &&
                  m.participants.includes(currentUser.id)) ||
                  (m.senderId === partner.id && m.receiverId === currentUser.id) ||
                  (m.senderId === currentUser.id && m.receiverId === partner.id))
              );
              
              const lastMessage = [...partnerMessages].sort((a, b) => (new Date(b.timestamp || 0).getTime() || 0) - (new Date(a.timestamp || 0).getTime() || 0))[0];
              
              const unreadCount = partnerMessages.filter(m => m.receiverId === currentUser.id && !m.isRead).length;
              const isPartnerOnline = partner.role === 'admin' || partner.isTrackingOn || partner.isOnline || ((partner.id || 'u').charCodeAt(0) % 2 === 0);
              const isSelected = selectedUserId === partner.id;

              return (
                <button 
                  key={partner.id}
                  type="button"
                  onClick={() => setSelectedUserId(partner.id)}
                  className={`w-full p-3.5 rounded-2xl transition-all duration-150 flex items-center gap-3.5 relative group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5BFF]/60 ${
                    isSelected
                    ? 'liquid-glass-active-nav text-white' 
                    : 'bg-transparent text-[#0B132B] dark:text-white hover:bg-white/85 dark:hover:bg-slate-800/75'
                  }`}
                >
                  <div className="relative shrink-0">
                    {(() => {
                      const unlocked =
                        currentUser.role === 'student' && partner.role === 'tutor'
                          ? canViewTutorPhoto({ id: currentUser.id, role: currentUser.role }, partner.id, sessions)
                          : true;
                      return (
                        <UserAvatar
                          src={unlocked ? partner.profileImage : undefined}
                          locked={!unlocked}
                          name={partner.name}
                          className="w-11 h-11 rounded-xl shadow-2xs"
                          fallbackClassName={isSelected ? 'bg-white/20 text-white' : 'bg-slate-200 dark:bg-slate-800 text-[#0B132B] dark:text-white'}
                          textClassName="text-sm font-extrabold"
                        />
                      );
                    })()}
                    {unreadCount > 0 && (
                      <span className="absolute -top-1.5 -right-1.5 bg-[#E51275] text-white text-[10px] font-bold h-5 min-w-[20px] px-1.5 rounded-full flex items-center justify-center border-2 border-white dark:border-[#0B132B] shadow-sm tabular-nums">
                        {unreadCount}
                      </span>
                    )}
                    {isPartnerOnline && (
                      <span className="absolute -bottom-0.5 -right-0.5 block h-2.5 w-2.5 rounded-full bg-emerald-500 border-2 border-white dark:border-[#0B132B]" />
                    )}
                  </div>
                  <div className="text-left flex-1 min-w-0">
                    <div className="flex justify-between items-center gap-2 mb-0.5">
                      <h3 className={`text-sm font-bold truncate leading-snug ${
                        isSelected ? 'text-white' : 'text-[#0B132B] dark:text-white'
                      }`}>
                        {partner.name || 'EduTrack User'}
                      </h3>
                      {lastMessage && lastMessage.timestamp && (
                        <span className={`text-[11px] font-medium shrink-0 tabular-nums ${
                          isSelected ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'
                        }`}>
                          {new Date(lastMessage.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      )}
                    </div>
                    <p className={`text-xs truncate ${
                      isSelected ? 'text-blue-100/95' : 'text-slate-600 dark:text-slate-300'
                    }`}>
                      {lastMessage ? (
                        <>
                          {lastMessage.senderId === currentUser.id && <span className="font-semibold">You: </span>}
                          {lastMessage.content}
                        </>
                      ) : `Start a conversation with ${partner.role === 'tutor' ? 'tutor' : partner.role === 'admin' ? 'support' : 'student'}`}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Chat Interface */}
        <div className={`flex-1 flex flex-col bg-white/95 dark:bg-[#111A2E]/95 overflow-hidden relative ${selectedUserId ? 'flex' : 'hidden lg:flex'}`}>
          {selectedUser ? (
            <>
              {/* Active User Header */}
              <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-200/75 dark:border-slate-800/80 flex items-center justify-between bg-white/90 dark:bg-[#111A2E]/90 backdrop-blur-md relative z-10">
                <div className="flex items-center space-x-3 sm:space-x-3.5 min-w-0">
                  <button
                    onClick={() => setSelectedUserId(null)}
                    type="button"
                    className="lg:hidden min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:text-[#0B132B] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                    title="Back to inbox"
                    aria-label="Back to conversations"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  {(() => {
                    const unlocked =
                      currentUser.role === 'student' && selectedUser.role === 'tutor'
                        ? canViewTutorPhoto({ id: currentUser.id, role: currentUser.role }, selectedUser.id, sessions)
                        : true;
                    return (
                      <UserAvatar
                        src={unlocked ? selectedUser.profileImage : undefined}
                        locked={!unlocked}
                        name={selectedUser.name}
                        className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl border border-slate-200/70 dark:border-slate-700"
                        fallbackClassName="bg-slate-200 dark:bg-slate-800 text-[#0B132B] dark:text-white"
                        textClassName="text-sm sm:text-base font-extrabold"
                      />
                    );
                  })()}
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-bold text-[#0B132B] dark:text-white flex flex-wrap items-center gap-1.5 leading-snug break-words">
                       <span className="break-words">{selectedUser.name}</span>
                       {selectedUser.isVerified ? (
                          <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                       ) : (
                          <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0" />
                       )}
                    </h3>
                    <div className="flex items-center space-x-1.5 mt-0.5">
                      <span className="inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                      <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Active conversation</p>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Conversation options"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 dark:text-slate-300 hover:text-[#0B132B] dark:hover:text-white rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
                >
                   <MoreVertical className="w-5 h-5" />
                </button>
              </div>

              {/* Messages list */}
              <div 
                ref={scrollRef}
                className="flex-1 overflow-y-auto p-3.5 sm:p-5 lg:p-6 custom-scrollbar bg-slate-50/55 dark:bg-[#0B132B]/55"
              >
                {conversation.length > 0 ? (
                  <div className="flex flex-col justify-end min-h-full space-y-3 sm:space-y-3.5">
                    <div className="flex flex-col items-center mb-1.5">
                       <div className="bg-white/95 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 px-3.5 py-1 rounded-full shadow-2xs">
                          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 text-center block">
                            Private EduTrack Conversation
                          </span>
                       </div>
                    </div>

                    <AnimatePresence>
                      {conversation.map(msg => {
                        const isMe = msg.senderId === currentUser.id;
                        return (
                          <motion.div 
                            initial={{ opacity: 0, y: 10, scale: 0.98 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            key={msg.id} 
                            className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}
                          >
                            <div className={`max-w-[82%] sm:max-w-md lg:max-w-xl relative group flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                              <div className={`px-4 py-2.5 rounded-2xl shadow-2xs relative z-10 ${
                                isMe 
                                ? 'bg-[#0D5BFF] text-white rounded-br-md' 
                                : 'bg-white dark:bg-slate-800/95 text-slate-900 dark:text-slate-100 border border-slate-200/75 dark:border-slate-700/70 rounded-bl-md'
                              }`}>
                                <p className="text-sm font-medium leading-relaxed select-text whitespace-pre-wrap break-words">
                                  {msg.content}
                                </p>
                              </div>
                              <div className={`mt-1 flex items-center space-x-2 px-1 ${isMe ? 'justify-end' : 'justify-start'}`}>
                                 <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                                    {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                 </span>
                                 {isMe && (
                                   <div className="flex items-center space-x-1 select-none">
                                     {msg.isRead ? (
                                       <>
                                         <CheckCheck className="w-3.5 h-3.5 text-[#0D5BFF] dark:text-blue-400" />
                                         <span className="text-[11px] font-semibold text-[#0D5BFF] dark:text-blue-400">Read</span>
                                       </>
                                     ) : (
                                       <>
                                         <Check className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                                         <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Sent</span>
                                       </>
                                     )}
                                   </div>
                                 )}
                              </div>
                            </div>
                          </motion.div>
                        );
                      })}
                    </AnimatePresence>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center h-full text-center px-6">
                     <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-[#0D5BFF] dark:text-blue-400 flex items-center justify-center mb-3.5">
                       <MessageSquare className="w-6 h-6" />
                     </div>
                     <p className="text-sm font-bold text-[#0B132B] dark:text-white">No messages yet</p>
                     <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 max-w-xs">
                       Send a quick greeting or choose a suggested reply below to start coordinating.
                     </p>
                  </div>
                )}
              </div>

              {/* Input Box */}
              <div className="p-3 sm:p-4 bg-white dark:bg-[#0E1629] relative z-10 border-t border-slate-200/75 dark:border-slate-800/80 flex flex-col gap-2.5">
                {/* Quick Replies section */}
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Suggested Replies</span>
                  <div className="flex gap-1.5 overflow-x-auto whitespace-nowrap pb-0.5 scrollbar-none scroll-smooth">
                    {quickReplies.map((replyText, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleQuickReply(replyText)}
                        className="min-h-[34px] px-3.5 py-1.5 bg-slate-50 hover:bg-[#0D5BFF] hover:text-white hover:border-[#0D5BFF] dark:bg-slate-900/75 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700/80 rounded-full transition-colors shrink-0 cursor-pointer"
                      >
                        {replyText}
                      </button>
                    ))}
                  </div>
                </div>

                <form onSubmit={handleSend} className="relative flex items-center bg-slate-50 dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 rounded-2xl p-1.5 pr-1.5 pl-4 focus-within:ring-2 focus-within:ring-[#0D5BFF]/20 focus-within:border-[#0D5BFF] transition-all gap-2 w-full">
                  <input
                    type="text"
                    value={inputText}
                    onChange={e => setInputText(e.target.value)}
                    onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                    placeholder="Type your message..."
                    className="flex-1 bg-transparent py-2 text-sm font-medium text-[#0B132B] dark:text-[#F8FAFC] placeholder-slate-500 dark:placeholder-slate-400 focus:outline-none focus:ring-0"
                  />
                  <button
                    type="submit"
                    disabled={!inputText.trim()}
                    aria-label="Send message"
                    className="bg-[#0D5BFF] hover:bg-[#0B4FE0] text-white h-10 w-10 rounded-xl flex items-center justify-center shadow-sm active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed shrink-0 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-center p-10 sm:p-16 bg-slate-50/35 dark:bg-[#0B132B]/35">
              <div className="w-20 h-20 bg-white dark:bg-slate-900 rounded-3xl shadow-md flex items-center justify-center mb-6 border border-slate-200/80 dark:border-slate-800">
                <MessageSquare className="w-9 h-9 text-[#0D5BFF] dark:text-blue-400" />
              </div>
              <h3 className="text-xl font-extrabold font-heading text-[#0B132B] dark:text-white tracking-tight mb-2">
                Select a Conversation
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 max-w-sm leading-relaxed">
                Choose a tutor, student, or support contact from the list to view messages and coordinate schedules securely.
              </p>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
