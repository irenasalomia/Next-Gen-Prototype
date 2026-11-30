import type { Friend } from "@/lib/fan";

export function friendsLine(friends: Friend[], verb = "going") {
  const n = friends.map((f) => f.name);
  if (n.length === 0) return null;
  if (n.length === 1) return `${n[0]} is ${verb}`;
  if (n.length === 2) return `${n[0]} and ${n[1]} are ${verb}`;
  return `${n[0]}, ${n[1]} and ${n.length - 2} more are ${verb}`;
}

/** Avatar stack + "Maria and Andrei are going". Only accepted friends are ever listed. */
export default function FriendsGoing({ friends }: { friends: Friend[] }) {
  if (friends.length === 0) return null;
  return (
    <span className="friends-going">
      <span className="stack-avatars" aria-hidden="true">
        {friends.slice(0, 3).map((f) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={f.id} src={`/api/users/${f.id}/photo`} alt="" width={28} height={28} />
        ))}
      </span>
      {friendsLine(friends)}
    </span>
  );
}
