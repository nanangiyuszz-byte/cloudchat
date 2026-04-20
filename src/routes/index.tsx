import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { MessageCircle, ArrowRight } from "lucide-react";
import { useAuth } from "@/lib/auth-context";

export const Route = createFileRoute("/")({
  component: SplashScreen,
});

function SplashScreen() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [progress, setProgress] = useState(0);
  const [ready, setReady] = useState(false);
  const [exiting, setExiting] = useState(false);
  const audioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    let p = 0;
    const id = setInterval(() => {
      p += Math.random() * 8 + 4;
      if (p >= 100) {
        p = 100;
        clearInterval(id);
        setReady(true);
      }
      setProgress(Math.round(p));
    }, 110);
    return () => clearInterval(id);
  }, []);

  const playPop = () => {
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      audioCtxRef.current = ctx;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(420, ctx.currentTime);
      o.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.15);
      g.gain.setValueAtTime(0.0001, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.32);
      o.connect(g).connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + 0.35);
    } catch {
      // ignore
    }
  };

  const handleEnter = () => {
    if (loading) return;
    playPop();
    setExiting(true);
    setTimeout(() => {
      navigate({ to: user ? "/app" : "/auth" });
    }, 650);
  };

  return (
    <AnimatePresence>
      {!exiting && (
        <motion.div
          key="splash"
          initial={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 1.08, filter: "blur(8px)" }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-app overflow-hidden"
        >
          {/* Decorative orbs */}
          <div className="pointer-events-none absolute -top-32 -left-20 h-80 w-80 rounded-full bg-primary/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-32 -right-20 h-96 w-96 rounded-full bg-primary-glow/20 blur-3xl" />

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="relative flex flex-col items-center"
          >
            <div className="relative mb-8">
              <div className="absolute inset-0 animate-pulse-soft rounded-3xl bg-gradient-primary blur-2xl opacity-60" />
              <div className="relative flex h-24 w-24 items-center justify-center rounded-3xl bg-gradient-primary shadow-glow">
                <MessageCircle className="h-12 w-12 text-primary-foreground" strokeWidth={2.4} />
              </div>
            </div>

            <h1 className="text-3xl font-semibold tracking-tight text-foreground">iboycloud Chat</h1>
            <p className="mt-2 text-sm text-muted-foreground">Premium realtime messaging</p>

            {/* Progress bar */}
            <div className="mt-10 w-64">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <motion.div
                  className="h-full rounded-full bg-gradient-primary"
                  style={{ width: `${progress}%` }}
                  transition={{ ease: "easeOut" }}
                />
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
                <span>{ready ? "Ready" : "Loading experience"}</span>
                <span className="tabular-nums">{progress}%</span>
              </div>
            </div>

            {/* Enter button */}
            <AnimatePresence>
              {ready && (
                <motion.button
                  key="enter"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.4 }}
                  onClick={handleEnter}
                  className="group mt-10 inline-flex items-center gap-2 rounded-full bg-gradient-primary px-8 py-3.5 text-sm font-semibold text-primary-foreground shadow-glow transition-transform hover:scale-[1.03] active:scale-[0.98]"
                >
                  Enter Chat
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </motion.button>
              )}
            </AnimatePresence>
          </motion.div>

          <p className="absolute bottom-6 text-xs text-muted-foreground">
            © {new Date().getFullYear()} iboycloud
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
