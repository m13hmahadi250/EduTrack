import React, { useState, useEffect, useRef, useMemo, memo } from 'react';
import { useAppStore, Message, User } from '../store';
import { useShallow } from 'zustand/react/shallow';
import { Send, User as UserIcon, ShieldAlert, Check, CheckCheck, ArrowLeft } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { usePersistentInput } from '../hooks/usePersistentInput';
import UserAvatar from './UserAvatar';
import { canViewTutorPhoto } from '../../shared/tutorPrivacy';
import { scrollFieldIntoView } from '../utils/mobileWebView';

interface ChatWindowProps {
  recipientId: string;
  onBack?: () => void;
}

export default function ChatWindow({ recipientId, onBack }: ChatWindowProps) {
  const { messages, sendMessage, markMessagesAsRead, currentUser, users, sessions, typingStatus, setTyping } = useAppStore(useShallow((state) => ({
    messages: state.messages,
    sendMessage: state.sendMessage,
    markMessagesAsRead: state.markMessagesAsRead,
    currentUser: state.currentUser,
    users: state.users,
    sessions: state.sessions,
    typingStatus: state.typingStatus,
    setTyping: state.setTyping
  })));
  const draftKey = currentUser ? `chat_draft_${currentUser.id}_${recipientId}` : '';
  const [content, setContent] = usePersistentInput(draftKey, '');
  const [isTypingLocal, setIsTypingLocal] = useState(false);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const recipient = useMemo(() => users.find(u => u.id === recipientId), [users, recipientId]);

  const isRecipientTyping = typingStatus[recipientId] === currentUser?.id;

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-resize textarea height as user types multiline messages
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      const scrollHeight = textareaRef.current.scrollHeight;
      textareaRef.current.style.height = `${Math.min(scrollHeight, 120)}px`;
    }
  }, [content]);

  // Handle typing indicator
  const handleContentChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    setContent(value);

    if (!isTypingLocal && value.trim()) {
      setIsTypingLocal(true);
      setTyping(recipientId, true);
    }

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);

    typingTimeoutRef.current = setTimeout(() => {
      setIsTypingLocal(false);
      setTyping(recipientId, false);
    }, 2000);
  };

  // Allow Enter to go to new line, and Ctrl+Enter or Cmd+Enter to send
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      handleSend(e);
    }
  };

  // Filter messages for this conversation
  const chatMessages = useMemo(() => messages
    .filter(m => (m.senderId === currentUser?.id && m.receiverId === recipientId) || 
                 (m.senderId === recipientId && m.receiverId === currentUser?.id))
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()), [messages, currentUser?.id, recipientId]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [chatMessages]);

  useEffect(() => {
    if (recipientId) {
      markMessagesAsRead(recipientId);
    }
  }, [recipientId, messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() || !currentUser) return;

    await sendMessage({
      senderId: currentUser.id,
      receiverId: recipientId,
      content: content.trim()
    });
    setContent('');
  };

  interface QuickReplyItem {
    label: string;
    text: string;
  }

  const quickReplies: QuickReplyItem[] = useMemo(() => {
    if (currentUser?.role === 'admin') {
      return [
        {
          label: "📋 Verification & Tuition Setup",
          text: `Hello,\n\nTo complete your tuition setup and profile verification on EduTrack, please send us:\n\nYour preferred Tuition Days & Time\n\nA clear photo of your NID or University Student ID Card\n\nThis helps us keep the platform safe and verified for everyone. Thank you!`
        },
        {
          label: "🔍 Documents Under Review",
          text: "Hello! Your verification documents have been received and are currently under administrative review."
        },
        {
          label: "⚠️ Update Profile Bio",
          text: "Please update your profile details and documents to complete verification."
        },
        {
          label: "👋 General Admin Support",
          text: "Hello! How can EduTrack administration assist you today?"
        }
      ];
    }
    if (currentUser?.role === 'tutor') {
      return [
        { label: "Yes, I can tutor this subject.", text: "Yes, I can tutor this subject." },
        { label: "My availability is flexible. What times work for you?", text: "My availability is flexible. What times work for you?" },
        { label: "What is your budget per hour?", text: "What is your budget per hour?" },
        { label: "Sure, let's schedule a session!", text: "Sure, let's schedule a session!" }
      ];
    }
    return [
      { label: "What is your availability?", text: "What is your availability?" },
      { label: "Can you tutor this subject?", text: "Can you tutor this subject?" },
      { label: "Are you free for a session today?", text: "Are you free for a session today?" },
      { label: "What are your hourly rates?", text: "What are your hourly rates?" }
    ];
  }, [currentUser?.role]);

  const handleQuickReply = async (replyText: string) => {
    if (!currentUser) return;
    await sendMessage({
      senderId: currentUser.id,
      receiverId: recipientId,
      content: replyText
    });
  };

  if (!recipient) return null;

  return (
    <div className="flex flex-col h-[min(540px,calc(100dvh-13rem))] sm:h-[600px] royal-surface rounded-2xl sm:rounded-3xl overflow-hidden">
      {/* Header */}
      <div className="p-3.5 sm:p-4 border-b border-slate-200/75 dark:border-slate-800/80 flex items-center justify-between bg-slate-50/75 dark:bg-slate-900/65">
        <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
          {onBack && (
            <button
              onClick={onBack}
              type="button"
              className="lg:hidden min-w-[44px] min-h-[44px] -ml-1 flex items-center justify-center text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
              title="Back to contacts"
              aria-label="Back to contacts"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          {(() => {
            const unlocked =
              currentUser?.role === 'student' && recipient.role === 'tutor'
                ? canViewTutorPhoto({ id: currentUser.id, role: currentUser.role }, recipient.id, sessions)
                : true;
            return (
              <UserAvatar
                src={unlocked ? recipient.profileImage : undefined}
                locked={!unlocked}
                name={recipient.name}
                className="w-9 h-9 rounded-xl border border-slate-200/80 dark:border-slate-700"
                fallbackClassName="bg-slate-100 dark:bg-slate-800 text-[#0D5BFF]"
                textClassName="text-xs font-extrabold"
              />
            );
          })()}
          <div className="min-w-0">
            <h4 className="text-sm font-bold text-[#0B132B] dark:text-white break-words leading-snug">
              {recipient.role === 'admin' ? 'EduTrack Support' : recipient.name}
            </h4>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full" />
              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Direct chat</span>
            </div>
          </div>
        </div>
        <div className="hidden sm:inline-flex items-center px-2.5 py-1 bg-blue-50 dark:bg-blue-950/60 text-[11px] font-semibold text-[#0D5BFF] dark:text-blue-300 rounded-lg border border-blue-200/70 dark:border-blue-800/60 tabular-nums">
          #{recipient.id.substring(0, 8)}
        </div>
      </div>

      {/* Messages Area */}
      <div 
        ref={scrollRef}
        className="flex-1 overflow-y-auto p-3.5 sm:p-5 custom-scrollbar scroll-smooth bg-slate-50/50 dark:bg-[#0B132B]/55"
      >
        {chatMessages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6">
            <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-[#0D5BFF] dark:text-blue-400 flex items-center justify-center mb-3">
              <Send className="w-5 h-5" />
            </div>
            <p className="text-sm font-bold text-[#0B132B] dark:text-white">No messages yet</p>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 max-w-[240px]">
              Start the conversation below or pick a quick reply to save time.
            </p>
          </div>
        ) : (
          <div className="flex flex-col justify-end min-h-full space-y-3">
            {chatMessages.map((msg) => {
              const isMe = msg.senderId === currentUser?.id;
              return (
                <motion.div 
                  initial={{ opacity: 0, y: 10, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  key={msg.id} 
                  className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}
                >
                  <div className={`max-w-[85%] sm:max-w-[78%] flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                    <div className={`
                      px-4 py-2.5 rounded-2xl text-[13.5px] sm:text-sm font-normal leading-relaxed select-text whitespace-pre-wrap break-words text-left
                      ${isMe 
                        ? 'bg-[#0D5BFF] text-white rounded-br-md shadow-xs shadow-[#0D5BFF]/15' 
                        : 'bg-white dark:bg-slate-800/95 text-slate-900 dark:text-slate-100 rounded-bl-md border border-slate-200/80 dark:border-slate-700/70 shadow-2xs'}
                    `}>
                      {msg.content}
                    </div>
                    <div className={`flex items-center gap-1.5 mt-1 px-1 ${isMe ? 'justify-end' : 'justify-start'}`}>
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                        {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </p>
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

            {isRecipientTyping && (
              <motion.div 
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex justify-start"
              >
                <div className="bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700 rounded-2xl px-3.5 py-2 rounded-tl-md flex items-center gap-2 shadow-2xs">
                  <div className="flex gap-1">
                    <span className="w-1.5 h-1.5 bg-[#0D5BFF] rounded-full animate-bounce [animation-delay:-0.3s]"></span>
                    <span className="w-1.5 h-1.5 bg-[#0D5BFF] rounded-full animate-bounce [animation-delay:-0.15s]"></span>
                    <span className="w-1.5 h-1.5 bg-[#0D5BFF] rounded-full animate-bounce"></span>
                  </div>
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 leading-none">Typing...</span>
                </div>
              </motion.div>
            )}
          </div>
        )}
      </div>

      {/* Input Area */}
      <form onSubmit={handleSend} className="p-3 sm:p-3.5 bg-white dark:bg-[#0E1629] border-t border-slate-200/75 dark:border-slate-800/85 flex flex-col gap-2.5">
        {/* Quick Replies section */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            {currentUser?.role === 'admin' ? 'Admin Quick Suggestions' : 'Suggested Replies'}
          </span>
          <div className="flex gap-1.5 overflow-x-auto whitespace-nowrap pb-0.5 scrollbar-none scroll-smooth">
            {quickReplies.map((reply, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleQuickReply(reply.text)}
                title={reply.text}
                className="min-h-[34px] px-3.5 py-1.5 bg-slate-50 hover:bg-[#0D5BFF] hover:text-white hover:border-[#0D5BFF] dark:bg-slate-900/75 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700/80 rounded-full transition-colors shrink-0 cursor-pointer max-w-[280px] sm:max-w-[340px] truncate"
              >
                {reply.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative flex items-end bg-slate-50 dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 rounded-2xl p-1.5 pr-1.5 pl-3.5 focus-within:ring-2 focus-within:ring-[#0D5BFF]/20 focus-within:border-[#0D5BFF] transition-all gap-2 w-full">
          <textarea 
            ref={textareaRef}
            rows={1}
            value={content}
            onChange={handleContentChange}
            onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
            onKeyDown={handleKeyDown}
            placeholder="Type a message (Enter for new line)..."
            className="flex-1 bg-transparent py-2 text-sm font-normal text-[#0B132B] dark:text-[#F8FAFC] placeholder-slate-500 dark:placeholder-slate-400 focus:outline-none focus:ring-0 resize-none max-h-32 min-h-[40px] leading-normal custom-scrollbar"
          />
          <button 
            type="submit"
            disabled={!content.trim()}
            className="bg-[#0D5BFF] hover:bg-[#0B4FE0] text-white min-w-[42px] min-h-[42px] w-10 h-10 rounded-xl flex items-center justify-center shadow-sm active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed shrink-0 cursor-pointer"
            title="Send message (or press Ctrl+Enter)"
            aria-label="Send message"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </form>
    </div>
  );
}
