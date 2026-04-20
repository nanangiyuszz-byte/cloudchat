import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Phone, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { normalizePhone, orderUserPair } from "@/lib/utils";

export function NewChatDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (conversationId: string) => void;
}) {
  const { user } = useAuth();
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const cleaned = normalizePhone(phone);
    if (cleaned.length < 7) return toast.error("Enter a valid phone number");
    const target = `+${cleaned}`;
    if (target === user.user_metadata?.phone) return toast.error("That's your own number");

    setLoading(true);
    try {
      // Find target profile by phone
      const { data: targetProfile, error: pErr } = await supabase
        .from("profiles")
        .select("id, display_name, phone")
        .eq("phone", target)
        .maybeSingle();

      if (pErr) throw pErr;
      if (!targetProfile) {
        toast.error("No iboycloud user with that number");
        setLoading(false);
        return;
      }
      if (targetProfile.id === user.id) {
        toast.error("That's your own number");
        setLoading(false);
        return;
      }

      const [a, b] = orderUserPair(user.id, targetProfile.id);

      // Try existing conversation
      const { data: existing } = await supabase
        .from("conversations")
        .select("id")
        .eq("user_a", a)
        .eq("user_b", b)
        .maybeSingle();

      if (existing) {
        onCreated(existing.id);
        setPhone("");
        return;
      }

      // Create new
      const { data: created, error: cErr } = await supabase
        .from("conversations")
        .insert({ user_a: a, user_b: b })
        .select("id")
        .single();

      if (cErr) throw cErr;
      toast.success(`Chat started with ${targetProfile.display_name}`);
      onCreated(created.id);
      setPhone("");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to start chat";
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/30 backdrop-blur-sm md:items-center"
          onClick={onClose}
        >
          <motion.div
            initial={{ y: 40, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 40, opacity: 0, scale: 0.96 }}
            transition={{ type: "spring", duration: 0.4, bounce: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className="glass w-full max-w-md rounded-t-3xl p-6 shadow-elegant md:rounded-3xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold">Start a new chat</h2>
              <button
                onClick={onClose}
                className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-4 text-sm text-muted-foreground">
              Enter the phone number of someone already on iboycloud Chat.
            </p>
            <form onSubmit={handleSubmit}>
              <div className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-sm shadow-soft focus-within:border-primary focus-within:shadow-glow">
                <Phone className="h-4 w-4 text-muted-foreground" />
                <input
                  type="tel"
                  autoFocus
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+1 555 123 4567"
                  className="w-full bg-transparent outline-none placeholder:text-muted-foreground"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-primary px-4 py-3 text-sm font-semibold text-primary-foreground shadow-glow disabled:opacity-60"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Start Chat"}
              </button>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
