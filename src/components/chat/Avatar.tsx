import { getInitials } from "@/lib/utils";

interface AvatarProps {
  name: string;
  url?: string | null;
  size?: number;
  ring?: boolean;
  online?: boolean;
}

export function Avatar({ name, url, size = 44, ring, online }: AvatarProps) {
  const initials = getInitials(name || "?");
  const inner = (
    <div
      className="flex items-center justify-center overflow-hidden rounded-full bg-gradient-primary text-primary-foreground"
      style={{ width: size, height: size, fontSize: size * 0.36 }}
    >
      {url ? (
        <img src={url} alt={name} className="h-full w-full object-cover" />
      ) : (
        <span className="font-semibold">{initials}</span>
      )}
    </div>
  );

  return (
    <div className="relative inline-block">
      {ring ? <div className="status-ring">{inner}</div> : inner}
      {online && (
        <span
          className="absolute bottom-0 right-0 block h-3 w-3 rounded-full bg-primary ring-2 ring-card"
          title="Online"
        />
      )}
    </div>
  );
}
