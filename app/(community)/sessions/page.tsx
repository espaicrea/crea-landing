import { sessions } from "@/lib/community/queries";
import { communityCopy, communityMetadata } from "@/lib/community/locale";
import { Heading, SessionCard } from "@/components/community/ui";

export async function generateMetadata() {
  return communityMetadata("sessions");
}

export default async function SessionsPage() {
  const [list, c] = await Promise.all([sessions(), communityCopy()]);
  return (
    <>
      <Heading eyebrow="[crea]" title={c.sessions} />
      <section className="community-section">
        {list.length ? (
          <div className="community-grid">
            {list.map((s) => (
              <SessionCard key={s.id} session={s} c={c} />
            ))}
          </div>
        ) : (
          <p className="community-empty">{c.noSessions}</p>
        )}
      </section>
    </>
  );
}
