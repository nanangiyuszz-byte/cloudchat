import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { MessageSquare, Circle as StatusIcon, LogOut, Plus, Users } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { ConversationList } from "./ConversationList";
import { ChatView } from "./ChatView";
import { StatusTab } from "./StatusTab";
import { NewChatDialog } from "./NewChatDialog";
import { Avatar } from "./Avatar";

type Tab = "chats" | "status";

export function AppShell() {
  const { profile, signOut } = useAuth();
  const [tab, setTab] = useState<Tab>("chats");
  const [activeConvo, setActiveConvo] = useState<string | null>(null);
  const [showNewChat, setShowNewChat] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  // On mobile, hide sidebar when chat is open
  const sidebarVisible = !isMobile || !activeConvo;
  const chatVisible = !isMobile || !!activeConvo;

  return (
    <div className="bg-app flex h-screen w-full overflow-hidden">
      {/* Sidebar */}
      <AnimatePresence initial={false}>
        {sidebarVisible && (
          <motion.aside
            initial={{ x: isMobile ? -20 : 0, opacity: isMobile ? 0 : 1 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: -20, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="flex h-full w-full flex-col border-r border-border bg-card md:w-[360px] md:min-w-[360px] lg:w-[400px] lg:min-w-[400px]"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 px-5 py-4">
              <div className="flex items-center gap-3">
                <Avatar
                  name={profile?.display_name ?? ""}
                  url={profile?.avatar_url}
                  size={40}
                />
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold">{profile?.display_name}</div>
                  <div className="truncate text-xs text-muted-foreground">{profile?.phone}</div>
                </div>
              </div>
              <button
                onClick={signOut}
                title="Sign out"
                className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>

            {/* Tabs */}
            <div className="px-3">
              <div className="glass flex gap-1 rounded-2xl p-1 shadow-soft">
                <TabButton active={tab === "chats"} onClick={() => setTab("chats")} icon={<MessageSquare className="h-4 w-4" />}>
                  Chats
                </TabButton>
                <TabButton active={tab === "status"} onClick={() => setTab("status")} icon={<StatusIcon className="h-4 w-4 fill-current" />}>
                  Status
                </TabButton>
              </div>
            </div>

            {/* Body */}
            <div className="relative flex-1 overflow-hidden">
              {tab === "chats" ? (
                <ConversationList activeId={activeConvo} onSelect={setActiveConvo} />
              ) : (
                <StatusTab />
              )}

              {/* Floating action button */}
              {tab === "chats" && (
                <button
                  onClick={() => setShowNewChat(true)}
                  className="absolute bottom-5 right-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-primary text-primary-foreground shadow-glow transition-transform hover:scale-105 active:scale-95"
                  title="New chat"
                >
                  <Plus className="h-6 w-6" />
                </button>
              )}
            </div>

            {/* Community banner */}
            <a
              href="https://whatsapp.com/channel/0029VbBsAy17T8bbFQZ9y410"
              target="_blank"
              rel="noopener noreferrer"
              className="mx-3 mb-3 flex items-center gap-3 rounded-2xl bg-gradient-primary px-4 py-3 text-primary-foreground shadow-glow transition-transform hover:scale-[1.02]"
            >
              <Users className="h-5 w-5" />
              <div className="flex-1">
                <div className="text-sm font-semibold">Join our Community</div>
                <div className="text-xs opacity-90">News & updates on WhatsApp</div>
              </div>
            </a>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Chat area */}
      {chatVisible && (
        <main className="flex-1 min-w-0">
          {activeConvo ? (
            <ChatView
              conversationId={activeConvo}
              onBack={() => setActiveConvo(null)}
            />
          ) : (
            <EmptyChatState />
          )}
        </main>
      )}

      <NewChatDialog
        open={showNewChat}
        onClose={() => setShowNewChat(false)}
        onCreated={(id) => {
          setShowNewChat(false);
          setActiveConvo(id);
        }}
      />
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`relative flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
        active ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {active && (
        <motion.span
          layoutId="tab-pill"
          className="absolute inset-0 rounded-xl bg-gradient-primary shadow-glow"
          transition={{ type: "spring", bounce: 0.2, duration: 0.5 }}
        />
      )}
      <span className="relative z-10 flex items-center gap-2">
        {icon}
        {children}
      </span>
    </button>
  );
}

function EmptyChatState() {
  return (
    <div className="chat-doodle flex h-full flex-col items-center justify-center px-6 text-center">
      <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-primary shadow-glow">
        <MessageSquare className="h-9 w-9 text-primary-foreground" />
      </div>
      <h2 className="text-xl font-semibold">iboycloud Chat</h2>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">
        Select a conversation to start messaging, or tap the + button to start a new chat with anyone by their phone number.
      </p>
    </div>
  );
}
