import { requireFan } from "@/lib/auth";
import { artists, followedSeries, SERIES_NAMES } from "@/lib/fan";
import { safeNextPath } from "@/lib/session";
import SiteHeader from "@/components/SiteHeader";
import ArtistPicker from "./ArtistPicker";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pick your artists", robots: { index: false } };

export default async function Welcome({ searchParams }: { searchParams: Promise<{ next?: string; edit?: string }> }) {
  const user = await requireFan("/welcome");
  const { next, edit } = await searchParams;
  const [list, series] = await Promise.all([artists(user.id), followedSeries(user.id)]);
  return (
    <>
      <SiteHeader />
      <main className="wrap page" style={{ maxWidth: 960 }}>
        {!edit && <p className="small muted" style={{ margin: 0 }}>Step 2 of 2</p>}
        <h1 className="display" style={{ fontSize: "clamp(40px, 6vw, 72px)" }}>Who do you want to see live?</h1>
        <p className="soft" style={{ marginTop: 0, maxWidth: 620 }}>Pick at least 3. Your feed starts with them, and we tell you first when their festivals go on sale.</p>
        <ArtistPicker
          artists={list}
          festivals={Object.entries(SERIES_NAMES).map(([id, name]) => ({ id, name, on: series.includes(id) }))}
          next={safeNextPath(next, "/")}
          editing={!!edit}
        />
      </main>
    </>
  );
}
