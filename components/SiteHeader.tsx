import NavBar from "@/components/NavBar";
import CommunityNav from "@/components/community/CommunityNav";
import { viewer } from "@/lib/community/auth";

export default async function SiteHeader() {
  const user = await viewer();
  return (
    <>
      <NavBar signedIn={!!user} />
      <CommunityNav admin={user?.role === "admin"} />
    </>
  );
}
