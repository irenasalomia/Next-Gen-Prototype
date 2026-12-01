import type { Friend } from "@/lib/fan";
import { tr, type Lang } from "@/lib/i18n";

export function friendsLine(friends: Friend[], lang: Lang = "en") {
  const n = friends.map((f) => f.name);
  if (n.length === 0) return null;
  if (n.length === 1) return tr(lang, "{a} is going", { a: n[0] });
  if (n.length === 2) return tr(lang, "{a} and {b} are going", { a: n[0], b: n[1] });
  return tr(lang, "{a}, {b} and {n} more are going", { a: n[0], b: n[1], n: n.length - 2 });
}

/** Avatar stack + "Maria and Andrei are going". Only accepted friends are ever listed. */
export default function FriendsGoing({ friends, lang = "en" }: { friends: Friend[]; lang?: Lang }) {
  if (friends.length === 0) return null;
  return (
    <span className="friends-going">
      <span className="stack-avatars" aria-hidden="true">
        {friends.slice(0, 3).map((f) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={f.id} src={`/api/users/${f.id}/photo`} alt="" width={28} height={28} />
        ))}
      </span>
      {friendsLine(friends, lang)}
    </span>
  );
}
