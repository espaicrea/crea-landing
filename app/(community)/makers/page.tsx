import { publicMakers } from "@/lib/community/queries";
import { communityCopy, communityMetadata } from "@/lib/community/locale";
import { Heading, MakerCard } from "@/components/community/ui";

export async function generateMetadata() {
  return communityMetadata("makers");
}

export default async function MakersPage() {
  const [list, c] = await Promise.all([publicMakers(), communityCopy()]);
  return (
    <>
      <Heading eyebrow={c.community} title={c.makers} />
      <section className="community-section">
        {!list.length && <p className="community-empty">{c.noMakers}</p>}
        <div className="community-grid">
          {list.map((user) => (
            <MakerCard key={user.id} user={user} />
          ))}
        </div>
      </section>
    </>
  );
}
