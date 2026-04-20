import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { Avatar } from "./Avatar";
import { formatRelative } from "@/lib/utils";

interface ConversationRow {
  id: string;
  user_a: string;
  user_b: string;
  last_message_at: string;
}

interface PreviewItem {
  conversationId: string;
  otherId: string;
  otherName: string;
  otherPhone: string;
  otherAvatar: string | null;
  lastMessage: string;
  lastAt: string;
  hasNewStatus?: boolean;
}

export function ConversationList({
  activeId,
  onSelect,
}: {
  activeId: string | null;
  onSelect: (id: string) => void;
}) {
  const { user } = useAuth();
  const [items, setItems] = useState<PreviewItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    if (!user) return;
    const { data: convos, error } = await supabase
      .from("conversations")
      .select("id, user_a, user_b, last_message_at")
      .or(`user_a.eq.${user.id},user_b.eq.${user.id}`)
      .order("last_message_at", { ascending: false });

    if (error || !convos) {
      setLoading(false);
      return;
    }

    const otherIds = (convos as ConversationRow[]).map((c) =>
      c.user_a === user.id ? c.user_b : c.user_a
    );

    const [{ data: profiles }, { data: lastMsgs }, { data: statuses }] = await Promise.all([
      supabase
        .from("profiles")
        .select("id, display_name, phone, avatar_url")
        .in("id", otherIds.length ? otherIds : ["00000000-0000-0000-0000-000000000000"]),
      supabase
        .from("messages")
        .select("conversation_id, content, kind, created_at")
        .in(
          "conversation_id",
          convos.length ? convos.map((c) => c.id) : ["00000000-0000-0000-0000-000000000000"]
        )
        .order("created_at", { ascending: false }),
      supabase
        .from("statuses")
        .select("user_id")
        .gt("created_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()),
    ]);

    const profileMap = new Map((profiles ?? []).map((p) => [p.id, p]));
    const lastByConvo = new Map<string, { content: string | null; kind: string }>();
    (lastMsgs ?? []).forEach((m) => {
      if (!lastByConvo.has(m.conversation_id)) {
        lastByConvo.set(m.conversation_id, { content: m.content, kind: m.kind });
      }
    });
    const statusUsers = new Set((statuses ?? []).map((s) => s.user_id));

    const result: PreviewItem[] = (convos as ConversationRow[]).map((c) => {
      const otherId = c.user_a === user.id ? c.user_b : c.user_a;
      const other = profileMap.get(otherId);
      const lm = lastByConvo.get(c.id);
      const preview = !lm
        ? "Tap to say hi 👋"
        : lm.kind === "image"
          ? "📷 Photo"
          : lm.kind === "video"
            ? "🎥 Video"
            : lm.kind === "file"
              ? "📎 File"
              : (lm.content ?? "");
      return {
        conversationId: c.id,
        otherId,
        otherName: other?.display_name ?? "Unknown",
        otherPhone: other?.phone ?? "",
        otherAvatar: other?.avatar_url ?? null,
        lastMessage: preview,
        lastAt: c.last_message_at,
        hasNewStatus: statusUsers.has(otherId),
      };
    });

    setItems(result);
    setLoading(false);
  };

  useEffect(() => {
    load();
    if (!user) return;

    const ch = supabase
      .channel("convos-list")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "conversations" },
        () => load()
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages" },
        () => load()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  return (
    <div className="h-full overflow-y-auto px-2 pb-4 pt-3">
      {loading ? (
        <div className="space-y-2 px-2">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="flex items-center gap-3 rounded-2xl px-3 py-3">
              <div className="h-11 w-11 animate-pulse rounded-full bg-muted" />
              <div className="flex-1 space-y-2">
                <div className="h-3 w-1/2 animate-pulse rounded bg-muted" />
                <div className="h-3 w-3/4 animate-pulse rounded bg-muted" />
              </div>
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="px-4 py-12 text-center text-sm text-muted-foreground">
          No conversations yet. <br /> Tap the <span className="font-semibold text-primary">+</span> button to start one.
        </div>
      ) : (
        <ul className="space-y-1">
          {items.map((item) => (
            <li key={item.conversationId}>
              <motion.button
                whileTap={{ scale: 0.98 }}
                onClick={() => onSelect(item.conversationId)}
                className={`flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition-colors ${
                  activeId === item.conversationId
                    ? "bg-accent"
                    : "hover:bg-muted/60"
                }`}
              >
                <Avatar
                  name={item.otherName}
                  url={item.otherAvatar}
                  size={46}
                  ring={item.hasNewStatus}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-sm font-semibold">{item.otherName}</span>
                    <span className="text-[11px] text-muted-foreground">{formatRelative(item.lastAt)}</span>
                  </div>
                  <div className="truncate text-xs text-muted-foreground">{item.lastMessage}</div>
                </div>
              </motion.button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
