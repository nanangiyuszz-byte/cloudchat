import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { MessageCircle, Phone, Lock, User as UserIcon, Camera, ArrowRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth, phoneToEmail } from "@/lib/auth-context";
import { normalizePhone, getInitials } from "@/lib/utils";

export const Route = createFileRoute("/auth")({
  component: AuthPage,
});

type Mode = "login" | "register";

function AuthPage() {
  const navigate = useNavigate();
  const { user, loading, refreshProfile } = useAuth();
  const [mode, setMode] = useState<Mode>("login");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && user) navigate({ to: "/app" });
  }, [user, loading, navigate]);

  const handleAvatar = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) {
      toast.error("Image too large (max 5MB)");
      return;
    }
    setAvatarFile(f);
    setAvatarPreview(URL.createObjectURL(f));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizePhone(phone);
    if (cleaned.length < 7) return toast.error("Enter a valid phone number");
    if (password.length < 6) return toast.error("Password must be at least 6 characters");

    setSubmitting(true);
    try {
      if (mode === "register") {
        if (!displayName.trim()) {
          toast.error("Please enter a display name");
          setSubmitting(false);
          return;
        }
        const email = phoneToEmail(cleaned);
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/app`,
            data: {
              phone: `+${cleaned}`,
              display_name: displayName.trim(),
            },
          },
        });
        if (error) throw error;

        // Upload avatar if provided
        if (data.user && avatarFile) {
          const ext = avatarFile.name.split(".").pop() || "jpg";
          const path = `${data.user.id}/avatar-${Date.now()}.${ext}`;
          const { error: upErr } = await supabase.storage
            .from("avatars")
            .upload(path, avatarFile, { upsert: true });
          if (!upErr) {
            const { data: urlData } = supabase.storage.from("avatars").getPublicUrl(path);
            await supabase
              .from("profiles")
              .update({ avatar_url: urlData.publicUrl })
              .eq("id", data.user.id);
          }
        }
        toast.success("Welcome to iboycloud Chat!");
        await refreshProfile();
        navigate({ to: "/app" });
      } else {
        const email = phoneToEmail(cleaned);
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        toast.success("Signed in");
        navigate({ to: "/app" });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-app min-h-screen flex items-center justify-center p-4">
      <div className="pointer-events-none absolute -top-32 -left-20 h-80 w-80 rounded-full bg-primary/15 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -right-20 h-96 w-96 rounded-full bg-primary-glow/15 blur-3xl" />

      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="relative w-full max-w-md"
      >
        <div className="glass rounded-3xl p-7 shadow-elegant">
          <div className="mb-6 flex flex-col items-center text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-primary shadow-glow">
              <MessageCircle className="h-7 w-7 text-primary-foreground" />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight">
              {mode === "login" ? "Welcome back" : "Create your account"}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {mode === "login" ? "Sign in to continue chatting" : "Join iboycloud Chat in seconds"}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            {mode === "register" && (
              <>
                <div className="flex justify-center">
                  <label className="group relative cursor-pointer">
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={handleAvatar}
                    />
                    <div className="status-ring">
                      <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-muted text-muted-foreground">
                        {avatarPreview ? (
                          <img src={avatarPreview} alt="avatar" className="h-full w-full object-cover" />
                        ) : displayName ? (
                          <span className="text-xl font-semibold text-foreground">
                            {getInitials(displayName)}
                          </span>
                        ) : (
                          <Camera className="h-7 w-7" />
                        )}
                      </div>
                    </div>
                    <div className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full bg-gradient-primary shadow-soft">
                      <Camera className="h-3.5 w-3.5 text-primary-foreground" />
                    </div>
                  </label>
                </div>

                <Field icon={<UserIcon className="h-4 w-4" />}>
                  <input
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Display name"
                    maxLength={40}
                    className="w-full bg-transparent outline-none placeholder:text-muted-foreground"
                  />
                </Field>
              </>
            )}

            <Field icon={<Phone className="h-4 w-4" />}>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Phone number (e.g. +15551234567)"
                inputMode="tel"
                autoComplete="tel"
                className="w-full bg-transparent outline-none placeholder:text-muted-foreground"
              />
            </Field>

            <Field icon={<Lock className="h-4 w-4" />}>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password (min 6 characters)"
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                className="w-full bg-transparent outline-none placeholder:text-muted-foreground"
              />
            </Field>

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-primary px-4 py-3 text-sm font-semibold text-primary-foreground shadow-glow transition-transform hover:scale-[1.01] active:scale-[0.99] disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  {mode === "login" ? "Sign In" : "Create Account"}
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          <div className="mt-5 text-center text-sm text-muted-foreground">
            {mode === "login" ? (
              <>
                New here?{" "}
                <button onClick={() => setMode("register")} className="font-semibold text-primary hover:underline">
                  Create account
                </button>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <button onClick={() => setMode("login")} className="font-semibold text-primary hover:underline">
                  Sign in
                </button>
              </>
            )}
          </div>
        </div>

        <p className="mt-4 text-center text-xs text-muted-foreground">
          <Link to="/" className="hover:underline">← Back to splash</Link>
        </p>
      </motion.div>
    </div>
  );
}

function Field({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-sm shadow-soft transition-all focus-within:border-primary focus-within:shadow-glow">
      <span className="text-muted-foreground">{icon}</span>
      {children}
    </div>
  );
}
