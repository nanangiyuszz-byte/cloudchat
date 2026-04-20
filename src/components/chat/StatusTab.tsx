import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Plus, X, Image as ImageIcon, Type as TypeIcon, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { Avatar } from "./Avatar";
import { formatRelative } from "@/lib/utils";

interface StatusRow {
  id: string;
  user_id: string;
  kind: "text" | "image";
  content: string | null;
  media_url: string | null;
  bg_color: string | null;
  created_at: string;
}

interface Profile {
  id: string;
  display_name: string;
  avatar_url: string | null;
}

interface GroupedStatus {
  user: Profile;
  statuses: StatusRow[];
  latest: string;
}

const STATUS_COLORS = ["#10B981", "#0EA5E9", "#8B5CF6", "#EC4899", "#F59E0B", "#EF4444"];

export function StatusTab() {
  const { user, profile } = useAuth();
  const [groups, setGroups] = useState<GroupedStatus[]>([]);
  const [myStatuses, setMyStatuses] = useState<StatusRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showComposer, setShowComposer] = useState(false);
  const [viewing, setViewing] = useState<GroupedStatus | null>(null);

  const load = async () => {
    if (!user) return;
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { data: statuses } = await supabase
      .from("statuses")
      .select("*")
      .gt("created_at", since)
      .order("created_at", { ascending: false });

    if (!statuses) {
      setLoading(false);
      return;
    }

    const userIds = Array.from(new Set(statuses.map((s) => s.user_id)));
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, display_name, avatar_url")
      .in("id", userIds.length ? userIds : ["00000000-0000-0000-0000-000000000000"]);

    const profMap = new Map((profiles ?? []).map((p) => [p.id, p as Profile]));
    const grouped = new Map<string, GroupedStatus>();
    statuses.forEach((s) => {
      const prof = profMap.get(s.user_id);
      if (!prof) return;
      if (!grouped.has(s.user_id)) {
        grouped.set(s.user_id, { user: prof, statuses: [], latest: s.created_at });
      }
      grouped.get(s.user_id)!.statuses.push(s as StatusRow);
    });

    const all = Array.from(grouped.values());
    setMyStatuses(grouped.get(user.id)?.statuses ?? []);
    setGroups(all.filter((g) => g.user.id !== user.id));
    setLoading(false);
  };

  useEffect(() => {
    load();
    const ch = supabase
      .channel("statuses-list")
      .on("postgres_changes", { event: "*", schema: "public", table: "statuses" }, () => load())
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  return (
    <div className="h-full overflow-y-auto px-2 pb-4 pt-3">
      {/* My Status */}
      <button
        onClick={() => setShowComposer(true)}
        className="flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition-colors hover:bg-muted/60"
      >
        <div className="relative">
          <Avatar
            name={profile?.display_name ?? ""}
            url={profile?.avatar_url}
            size={46}
            ring={myStatuses.length > 0}
          />
          <div className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-gradient-primary ring-2 ring-card">
            <Plus className="h-3.5 w-3.5 text-primary-foreground" />
          </div>
        </div>
        <div className="flex-1">
          <div className="text-sm font-semibold">My Status</div>
          <div className="text-xs text-muted-foreground">
            {myStatuses.length > 0 ? `${myStatuses.length} update${myStatuses.length > 1 ? "s" : ""}` : "Tap to add status update"}
          </div>
        </div>
      </button>

      <div className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Recent updates
      </div>

      {loading ? (
        <div className="px-4 py-12 text-center text-sm text-muted-foreground">Loading...</div>
      ) : groups.length === 0 ? (
        <div className="px-4 py-12 text-center text-sm text-muted-foreground">
          No recent updates. <br /> Statuses disappear after 24 hours.
        </div>
      ) : (
        <ul className="space-y-1">
          {groups.map((g) => (
            <li key={g.user.id}>
              <button
                onClick={() => setViewing(g)}
                className="flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition-colors hover:bg-muted/60"
              >
                <Avatar name={g.user.display_name} url={g.user.avatar_url} size={46} ring />
                <div>
                  <div className="text-sm font-semibold">{g.user.display_name}</div>
                  <div className="text-xs text-muted-foreground">
                    {formatRelative(g.statuses[0].created_at)} • {g.statuses.length} update{g.statuses.length > 1 ? "s" : ""}
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* Composer */}
      <AnimatePresence>
        {showComposer && (
          <StatusComposer
            onClose={() => setShowComposer(false)}
            onPosted={() => {
              setShowComposer(false);
              load();
            }}
          />
        )}
      </AnimatePresence>

      {/* Viewer */}
      <AnimatePresence>
        {viewing && <StatusViewer group={viewing} onClose={() => setViewing(null)} />}
      </AnimatePresence>
    </div>
  );
}

function StatusComposer({ onClose, onPosted }: { onClose: () => void; onPosted: () => void }) {
  const { user } = useAuth();
  const [mode, setMode] = useState<"text" | "image">("text");
  const [text, setText] = useState("");
  const [color, setColor] = useState(STATUS_COLORS[0]);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);

  const post = async () => {
    if (!user) return;
    if (mode === "text" && !text.trim()) return toast.error("Write something first");
    if (mode === "image" && !file) return toast.error("Pick an image");

    setPosting(true);
    try {
      let media_url: string | null = null;
      if (mode === "image" && file) {
        const ext = file.name.split(".").pop() || "jpg";
        const path = `${user.id}/${Date.now()}.${ext}`;
        const { error } = await supabase.storage.from("status-media").upload(path, file);
        if (error) throw error;
        media_url = supabase.storage.from("status-media").getPublicUrl(path).data.publicUrl;
      }
      const { error } = await supabase.from("statuses").insert({
        user_id: user.id,
        kind: mode,
        content: text.trim() || null,
        media_url,
        bg_color: color,
      });
      if (error) throw error;
      toast.success("Status posted");
      onPosted();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to post");
    } finally {
      setPosting(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ y: 30, opacity: 0, scale: 0.95 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        exit={{ y: 30, opacity: 0, scale: 0.95 }}
        onClick={(e) => e.stopPropagation()}
        className="glass w-full max-w-md rounded-3xl p-5 shadow-elegant"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">New Status</h2>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-3 flex gap-1 rounded-2xl bg-muted p-1">
          <button
            onClick={() => setMode("text")}
            className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm ${
              mode === "text" ? "bg-card font-semibold shadow-soft" : "text-muted-foreground"
            }`}
          >
            <TypeIcon className="h-4 w-4" /> Text
          </button>
          <button
            onClick={() => setMode("image")}
            className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm ${
              mode === "image" ? "bg-card font-semibold shadow-soft" : "text-muted-foreground"
            }`}
          >
            <ImageIcon className="h-4 w-4" /> Image
          </button>
        </div>

        {mode === "text" ? (
          <>
            <div
              className="mb-3 flex aspect-[9/16] max-h-[400px] w-full items-center justify-center rounded-2xl p-6 text-center text-xl font-semibold text-white"
              style={{ backgroundColor: color }}
            >
              {text || "Type something..."}
            </div>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="What's on your mind?"
              maxLength={200}
              rows={3}
              className="w-full resize-none rounded-2xl border border-border bg-card p-3 text-sm shadow-soft outline-none focus:border-primary"
            />
            <div className="mt-3 flex flex-wrap gap-2">
              {STATUS_COLORS.map((c) => (
                <button
                  key={c}
                  onClick={() => setColor(c)}
                  className={`h-8 w-8 rounded-full ring-2 ring-offset-2 ring-offset-card transition-transform ${
                    c === color ? "ring-primary scale-110" : "ring-transparent"
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </>
        ) : (
          <>
            {preview ? (
              <div className="mb-3 overflow-hidden rounded-2xl">
                <img src={preview} alt="" className="aspect-[9/16] max-h-[400px] w-full object-cover" />
              </div>
            ) : (
              <label className="mb-3 flex aspect-[9/16] max-h-[400px] w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border bg-muted/50 text-muted-foreground hover:border-primary hover:text-primary">
                <ImageIcon className="h-10 w-10" />
                <span className="text-sm">Tap to choose image</span>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    if (f.size > 10 * 1024 * 1024) return toast.error("Image too large (max 10MB)");
                    setFile(f);
                    setPreview(URL.createObjectURL(f));
                  }}
                />
              </label>
            )}
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Add a caption (optional)"
              maxLength={120}
              className="w-full rounded-2xl border border-border bg-card px-3 py-2.5 text-sm shadow-soft outline-none focus:border-primary"
            />
          </>
        )}

        <button
          onClick={post}
          disabled={posting}
          className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-primary px-4 py-3 text-sm font-semibold text-primary-foreground shadow-glow disabled:opacity-60"
        >
          {posting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Post Status"}
        </button>
      </motion.div>
    </motion.div>
  );
}

function StatusViewer({ group, onClose }: { group: GroupedStatus; onClose: () => void }) {
  const [idx, setIdx] = useState(0);
  const current = group.statuses[idx];

  useEffect(() => {
    const t = setTimeout(() => {
      if (idx < group.statuses.length - 1) setIdx(idx + 1);
      else onClose();
    }, 5000);
    return () => clearTimeout(t);
  }, [idx, group.statuses.length, onClose]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/90 p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.9 }}
        animate={{ scale: 1 }}
        exit={{ scale: 0.9 }}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md"
      >
        {/* Progress bars */}
        <div className="absolute left-2 right-2 top-2 z-10 flex gap-1">
          {group.statuses.map((_, i) => (
            <div key={i} className="h-1 flex-1 overflow-hidden rounded-full bg-white/30">
              <div
                className="h-full bg-white"
                style={{
                  width: i < idx ? "100%" : i === idx ? "100%" : "0%",
                  transition: i === idx ? "width 5s linear" : "none",
                }}
              />
            </div>
          ))}
        </div>

        {/* Header */}
        <div className="absolute left-3 top-5 z-10 flex items-center gap-2 text-white">
          <Avatar name={group.user.display_name} url={group.user.avatar_url} size={36} />
          <div>
            <div className="text-sm font-semibold">{group.user.display_name}</div>
            <div className="text-xs opacity-80">{formatRelative(current.created_at)}</div>
          </div>
        </div>
        <button
          onClick={onClose}
          className="absolute right-3 top-5 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white/20 text-white backdrop-blur"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Content */}
        {current.kind === "text" ? (
          <div
            className="flex aspect-[9/16] w-full items-center justify-center rounded-3xl p-8 text-center text-2xl font-semibold text-white"
            style={{ backgroundColor: current.bg_color ?? "#10B981" }}
          >
            {current.content}
          </div>
        ) : (
          <div className="relative aspect-[9/16] w-full overflow-hidden rounded-3xl bg-black">
            {current.media_url && (
              <img src={current.media_url} alt="" className="h-full w-full object-contain" />
            )}
            {current.content && (
              <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent p-4 text-center text-white">
                {current.content}
              </div>
            )}
          </div>
        )}

        {/* Tap zones */}
        <button
          onClick={() => setIdx((i) => Math.max(0, i - 1))}
          className="absolute left-0 top-0 h-full w-1/3"
          aria-label="previous"
        />
        <button
          onClick={() => {
            if (idx < group.statuses.length - 1) setIdx(idx + 1);
            else onClose();
          }}
          className="absolute right-0 top-0 h-full w-1/3"
          aria-label="next"
        />
      </motion.div>
    </motion.div>
  );
}
