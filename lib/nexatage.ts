// Public destinations only. Never append an Emby token, class or study topic.
const destinations = {
  clerka: { name: "Clerka", url: process.env.NEXT_PUBLIC_CLERKA_URL },
  atlasroom: { name: "Atlasroom", url: process.env.NEXT_PUBLIC_ATLASROOM_URL },
} as const;
export function learningTool(key: keyof typeof destinations) {
  const { name, url } = destinations[key];
  if (!url) return null;
  try {
    const target = new URL(url);
    if (target.protocol !== "https:" || target.username || target.password) return null;
    return { name, href: target.href };
  } catch {
    return null;
  }
}
