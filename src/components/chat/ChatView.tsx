import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { motion, AnimatePresence, type PanInfo } from "framer-motion";
import {
  ArrowLeft,
  Paperclip,
  Send,
  Smile,
  X,
  Image as ImageIcon,
  Video as VideoIcon,
  FileText,
  Reply,
  Download,
} from "lucide-react";
import EmojiPicker, { EmojiStyle, Theme } from "emoji-picker-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { Avatar } from "./Avatar";
import { formatTime, formatRelative } from "@/lib/utils";

interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  kind: "text" | "image" | "video" | "file";
  content: string | null;
  media_url: string | null;
  media_name: string | null;
  media_size: number | null;
  reply_to_id: string | null;
  created_at: string;
}

interface OtherProfile {
  id: string;
  display_name: string;
  phone: string;
  avatar_url: string | null;
  last_seen: string;
}

interface Reaction {
  id: string;
  message_id: string;
  user_id: string;
  emoji: string;
}

const REACTION_QUICK = ["❤️", "😂", "😮", "😢", "👍", "🙏"];

export function ChatView({
  conversationId,
  onBack,
}: {
  conversationId: string;
  onBack: () => void;
}) {
  const { user, profile } = useAuth();
  const [other, setOther] = useState<OtherProfile | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [showEmoji, setShowEmoji] = useState(false);
  const [showReactionFor, setShowReactionFor] = useState<string | null>(null);
  const [otherTyping, setOtherTyping] = useState(false);
  const [otherOnline, setOtherOnline] = useState(false);
  const [uploading, setUploading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load other participant + messages
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!user) return;
      const { data: convo } = await supabase
        .from("conversations")
        .select("user_a, user_b")
        .eq("id", conversationId)
        .single();
      if (!convo || cancelled) return;
      const otherId = convo.user_a === user.id ? convo.user_b : convo.user_a;
      const { data: prof } = await supabase
        .from("profiles")
        .select("id, display_name, phone, avatar_url, last_seen")
        .eq("id", otherId)
        .single();
      if (cancelled) return;
      setOther(prof as OtherProfile);

      const { data: msgs } = await supabase
        .from("messages")
        .select("*")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: true });
      if (cancelled) return;
      setMessages((msgs ?? []) as Message[]);

      const ids = (msgs ?? []).map((m) => m.id);
      if (ids.length) {
        const { data: rxns } = await supabase
          .from("message_reactions")
          .select("*")
          .in("message_id", ids);
        if (!cancelled) setReactions((rxns ?? []) as Reaction[]);
      } else {
        setReactions([]);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [conversationId, user]);

  // Realtime: messages + reactions + typing + presence
  useEffect(() => {
    if (!user || !other) return;

    const channelName = `chat:${conversationId}`;
    const ch = supabase.channel(channelName, {
      config: { presence: { key: user.id } },
    });

    ch.on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${conversationId}` },
      (payload) => {
        const m = payload.new as Message;
        setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
      }
    );

    ch.on(
      "postgres_changes",
      { event: "DELETE", schema: "public", table: "messages", filter: `conversation_id=eq.${conversationId}` },
      (payload) => {
        const old = payload.old as { id: string };
        setMessages((prev) => prev.filter((m) => m.id !== old.id));
      }
    );

    ch.on(
      "postgres_changes",
      { event: "*", schema: "public", table: "message_reactions" },
      async () => {
        // Refetch reactions for current messages
        const { data } = await supabase
          .from("message_reactions")
          .select("*")
          .in(
            "message_id",
            messages.length ? messages.map((m) => m.id) : ["00000000-0000-0000-0000-000000000000"]
          );
        setReactions((data ?? []) as Reaction[]);
      }
    );

    ch.on(
      "postgres_changes",
      { event: "*", schema: "public", table: "typing_indicators", filter: `conversation_id=eq.${conversationId}` },
      (payload) => {
        const row = (payload.new ?? payload.old) as { user_id: string; updated_at?: string } | null;
        if (!row || row.user_id === user.id) return;
        if (payload.eventType === "DELETE") {
          setOtherTyping(false);
        } else {
          setOtherTyping(true);
          if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
          typingTimeoutRef.current = setTimeout(() => setOtherTyping(false), 3500);
        }
      }
    );

    ch.on("presence", { event: "sync" }, () => {
      const state = ch.presenceState();
      const online = Object.keys(state).some((k) => k === other.id);
      setOtherOnline(online);
    });

    ch.subscribe(async (status) => {
      if (status === "SUBSCRIBED") {
        await ch.track({ online_at: new Date().toISOString() });
      }
    });

    return () => {
      supabase.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId, user?.id, other?.id]);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, otherTyping]);

  // Reactions grouped per message
  const reactionMap = useMemo(() => {
    const map = new Map<string, Map<string, Set<string>>>();
    reactions.forEach((r) => {
      if (!map.has(r.message_id)) map.set(r.message_id, new Map());
      const inner = map.get(r.message_id)!;
      if (!inner.has(r.emoji)) inner.set(r.emoji, new Set());
      inner.get(r.emoji)!.add(r.user_id);
    });
    return map;
  }, [reactions]);

  // Send typing
  const sendTyping = useCallback(async () => {
    if (!user) return;
    await supabase
      .from("typing_indicators")
      .upsert(
        { conversation_id: conversationId, user_id: user.id, updated_at: new Date().toISOString() },
        { onConflict: "conversation_id,user_id" }
      );
  }, [conversationId, user]);

  const stopTyping = useCallback(async () => {
    if (!user) return;
    await supabase
      .from("typing_indicators")
      .delete()
      .eq("conversation_id", conversationId)
      .eq("user_id", user.id);
  }, [conversationId, user]);

  const handleTextChange = (v: string) => {
    setText(v);
    sendTyping();
  };

  // Send message
  const sendMessage = async (override?: Partial<Message>) => {
    if (!user) return;
    const payload = {
      conversation_id: conversationId,
      sender_id: user.id,
      kind: (override?.kind ?? "text") as Message["kind"],
      content: override?.content ?? (text.trim() || null),
      media_url: override?.media_url ?? null,
      media_name: override?.media_name ?? null,
      media_size: override?.media_size ?? null,
      reply_to_id: replyTo?.id ?? null,
    };
    if (payload.kind === "text" && !payload.content) return;
    setText("");
    setReplyTo(null);
    setShowEmoji(false);
    stopTyping();
    const { error } = await supabase.from("messages").insert(payload);
    if (error) toast.error(error.message);
  };

  // Upload file
  const handleFile = async (file: File) => {
    if (!user) return;
    if (file.size > 25 * 1024 * 1024) return toast.error("File too large (max 25MB)");
    setUploading(true);
    try {
      const ext = file.name.split(".").pop() || "bin";
      const path = `${user.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
      const { error: upErr } = await supabase.storage.from("chat-media").upload(path, file);
      if (upErr) throw upErr;
      const { data } = supabase.storage.from("chat-media").getPublicUrl(path);
      const kind: Message["kind"] = file.type.startsWith("image/")
        ? "image"
        : file.type.startsWith("video/")
          ? "video"
          : "file";
      await sendMessage({
        kind,
        content: file.name,
        media_url: data.publicUrl,
        media_name: file.name,
        media_size: file.size,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Upload failed";
      toast.error(msg);
    } finally {
      setUploading(false);
    }
  };

  // Add or remove reaction
  const toggleReaction = async (messageId: string, emoji: string) => {
    if (!user) return;
    const userReactions = reactions.filter((r) => r.message_id === messageId && r.user_id === user.id);
    const existing = userReactions.find((r) => r.emoji === emoji);
    if (existing) {
      await supabase.from("message_reactions").delete().eq("id", existing.id);
    } else {
      await supabase.from("message_reactions").insert({ message_id: messageId, user_id: user.id, emoji });
    }
    setShowReactionFor(null);
  };

  if (!other) {
    return (
      <div className="chat-doodle flex h-full items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-app">
      {/* Header */}
      <header className="glass flex items-center gap-3 border-b border-border px-4 py-3 shadow-soft">
        <button
          onClick={onBack}
          className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground md:hidden"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <Avatar name={other.display_name} url={other.avatar_url} size={42} online={otherOnline} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{other.display_name}</div>
          <div className="truncate text-xs text-muted-foreground">
            {otherTyping ? (
              <span className="inline-flex items-center gap-1.5 text-primary">
                typing
                <span className="typing-dot" />
                <span className="typing-dot" />
                <span className="typing-dot" />
              </span>
            ) : otherOnline ? (
              "Online"
            ) : (
              `Last seen ${formatRelative(other.last_seen)}`
            )}
          </div>
        </div>
      </header>

      {/* Messages */}
      <div ref={scrollRef} className="chat-doodle flex-1 overflow-y-auto px-3 py-4 md:px-6">
        <div className="mx-auto flex max-w-3xl flex-col gap-2">
          <AnimatePresence initial={false}>
            {messages.map((m) => {
              const mine = m.sender_id === user!.id;
              const reps = reactionMap.get(m.id);
              const replyMsg = m.reply_to_id ? messages.find((x) => x.id === m.reply_to_id) : null;
              return (
                <MessageBubble
                  key={m.id}
                  message={m}
                  mine={mine}
                  replyMsg={replyMsg ?? null}
                  reactions={reps}
                  onReply={() => setReplyTo(m)}
                  onLongPressStart={() => {
                    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
                    longPressTimerRef.current = setTimeout(() => setShowReactionFor(m.id), 450);
                  }}
                  onLongPressEnd={() => {
                    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
                  }}
                  onReact={(em) => toggleReaction(m.id, em)}
                  showReactions={showReactionFor === m.id}
                  closeReactions={() => setShowReactionFor(null)}
                  myId={user!.id}
                  otherName={other.display_name}
                  myName={profile?.display_name ?? "You"}
                />
              );
            })}
          </AnimatePresence>
          {otherTyping && (
            <div className="flex items-center gap-2 self-start rounded-2xl bg-bubble-in px-4 py-2.5 shadow-soft">
              <span className="typing-dot" />
              <span className="typing-dot" />
              <span className="typing-dot" />
            </div>
          )}
        </div>
      </div>

      {/* Reply preview */}
      <AnimatePresence>
        {replyTo && (
          <motion.div
            initial={{ y: 12, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 12, opacity: 0 }}
            className="border-t border-border bg-card px-4 py-2"
          >
            <div className="flex items-start gap-3 rounded-xl border-l-4 border-primary bg-muted/60 px-3 py-2">
              <Reply className="mt-0.5 h-4 w-4 text-primary" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-primary">
                  Replying to {replyTo.sender_id === user!.id ? "yourself" : other.display_name}
                </div>
                <div className="truncate text-xs text-muted-foreground">
                  {replyTo.content || (replyTo.kind === "image" ? "📷 Photo" : replyTo.kind === "video" ? "🎥 Video" : "📎 File")}
                </div>
              </div>
              <button
                onClick={() => setReplyTo(null)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Composer */}
      <div className="border-t border-border bg-card px-3 py-3">
        <div className="mx-auto flex max-w-3xl items-end gap-2">
          <button
            onClick={() => setShowEmoji((s) => !s)}
            className="flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <Smile className="h-5 w-5" />
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
          >
            <Paperclip className="h-5 w-5" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFile(f);
              e.target.value = "";
            }}
          />
          <div className="flex flex-1 items-center rounded-full border border-border bg-background px-4 py-2.5 shadow-soft focus-within:border-primary">
            <input
              value={text}
              onChange={(e) => handleTextChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              onBlur={stopTyping}
              placeholder={uploading ? "Uploading..." : "Type a message..."}
              className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <button
            onClick={() => sendMessage()}
            disabled={!text.trim() && !uploading}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-primary text-primary-foreground shadow-glow transition-transform hover:scale-105 active:scale-95 disabled:opacity-50 disabled:hover:scale-100"
          >
            <Send className="h-5 w-5" />
          </button>
        </div>

        <AnimatePresence>
          {showEmoji && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              className="mx-auto mt-2 max-w-3xl"
            >
              <EmojiPicker
                onEmojiClick={(e) => setText((t) => t + e.emoji)}
                emojiStyle={EmojiStyle.NATIVE}
                theme={Theme.LIGHT}
                width="100%"
                height={350}
                lazyLoadEmojis
                searchDisabled={false}
                skinTonesDisabled
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

// =============================================
// MESSAGE BUBBLE (with swipe-to-reply)
// =============================================
function MessageBubble({
  message,
  mine,
  replyMsg,
  reactions,
  onReply,
  onLongPressStart,
  onLongPressEnd,
  onReact,
  showReactions,
  closeReactions,
  myId,
  otherName,
  myName,
}: {
  message: Message;
  mine: boolean;
  replyMsg: Message | null;
  reactions?: Map<string, Set<string>>;
  onReply: () => void;
  onLongPressStart: () => void;
  onLongPressEnd: () => void;
  onReact: (emoji: string) => void;
  showReactions: boolean;
  closeReactions: () => void;
  myId: string;
  otherName: string;
  myName: string;
}) {
  const swipeThreshold = 60;

  const handleDragEnd = (_: unknown, info: PanInfo) => {
    if (Math.abs(info.offset.x) > swipeThreshold) {
      onReply();
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.18 }}
      className={`flex ${mine ? "justify-end" : "justify-start"}`}
    >
      <div className="relative max-w-[78%]">
        <motion.div
          drag="x"
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.3}
          onDragEnd={handleDragEnd}
          onPointerDown={onLongPressStart}
          onPointerUp={onLongPressEnd}
          onPointerLeave={onLongPressEnd}
          className={`relative cursor-grab rounded-3xl px-3.5 py-2 shadow-soft active:cursor-grabbing ${
            mine
              ? "rounded-br-md bg-bubble-out text-bubble-out-foreground"
              : "rounded-bl-md bg-bubble-in text-bubble-in-foreground"
          }`}
        >
          {replyMsg && (
            <div
              className={`mb-1.5 rounded-xl border-l-4 px-2.5 py-1.5 text-xs ${
                mine ? "border-primary-foreground/40 bg-foreground/5" : "border-primary bg-primary/5"
              }`}
            >
              <div className="font-semibold opacity-80">
                {replyMsg.sender_id === myId ? myName : otherName}
              </div>
              <div className="line-clamp-2 opacity-70">
                {replyMsg.content || (replyMsg.kind === "image" ? "📷 Photo" : "📎 Attachment")}
              </div>
            </div>
          )}

          <MessageContent message={message} />

          <div className="mt-0.5 flex justify-end">
            <span className={`text-[10px] ${mine ? "opacity-70" : "text-muted-foreground"}`}>
              {formatTime(message.created_at)}
            </span>
          </div>
        </motion.div>

        {/* Reactions display */}
        {reactions && reactions.size > 0 && (
          <div className={`mt-1 flex flex-wrap gap-1 ${mine ? "justify-end" : "justify-start"}`}>
            {Array.from(reactions.entries()).map(([emoji, users]) => (
              <button
                key={emoji}
                onClick={() => onReact(emoji)}
                className="glass flex items-center gap-1 rounded-full px-2 py-0.5 text-xs shadow-soft"
              >
                <span>{emoji}</span>
                <span className="text-[10px] text-muted-foreground">{users.size}</span>
              </button>
            ))}
          </div>
        )}

        {/* Quick reaction popover */}
        <AnimatePresence>
          {showReactions && (
            <>
              <div className="fixed inset-0 z-30" onClick={closeReactions} />
              <motion.div
                initial={{ opacity: 0, y: 10, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.9 }}
                className={`glass absolute z-40 -top-12 flex gap-1 rounded-full px-2 py-1.5 shadow-elegant ${
                  mine ? "right-0" : "left-0"
                }`}
              >
                {REACTION_QUICK.map((em) => (
                  <button
                    key={em}
                    onClick={() => onReact(em)}
                    className="text-xl transition-transform hover:scale-125 active:scale-95"
                  >
                    {em}
                  </button>
                ))}
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

function MessageContent({ message }: { message: Message }) {
  if (message.kind === "image" && message.media_url) {
    return (
      <div className="overflow-hidden rounded-2xl">
        <img
          src={message.media_url}
          alt={message.media_name ?? "image"}
          className="max-h-72 w-full max-w-xs object-cover"
          loading="lazy"
        />
        {message.content && message.content !== message.media_name && (
          <div className="mt-1.5 px-1 text-sm">{message.content}</div>
        )}
      </div>
    );
  }
  if (message.kind === "video" && message.media_url) {
    return (
      <div className="overflow-hidden rounded-2xl">
        <video controls className="max-h-72 w-full max-w-xs rounded-2xl">
          <source src={message.media_url} />
        </video>
      </div>
    );
  }
  if (message.kind === "file" && message.media_url) {
    return (
      <a
        href={message.media_url}
        target="_blank"
        rel="noopener noreferrer"
        download={message.media_name ?? undefined}
        className="flex items-center gap-3 rounded-2xl bg-foreground/5 px-3 py-2.5 text-sm transition-colors hover:bg-foreground/10"
      >
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-primary text-primary-foreground">
          <FileText className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{message.media_name ?? "File"}</div>
          {message.media_size != null && (
            <div className="text-[11px] opacity-70">{formatBytes(message.media_size)}</div>
          )}
        </div>
        <Download className="h-4 w-4 opacity-70" />
      </a>
    );
  }
  return <p className="whitespace-pre-wrap break-words text-sm leading-relaxed pr-12">{message.content}</p>;
}

function formatBytes(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}
