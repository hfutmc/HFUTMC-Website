import Link from "next/link";
import { PIXEL_IMAGE } from "@/lib";
import { HomeStats } from "@/components/home-stats";
import { getCommunityStats } from "@/lib/community-stats";

export const dynamic = "force-dynamic";

export default async function HfutmcPage() {
  const stats = await getCommunityStats().catch(() => undefined);

  return (
    <div className="home-world">
      <section className="home-hero">
        <div className="home-hero__content">
          <div className="home-kicker"><span /> HEFEI UNIVERSITY OF TECHNOLOGY</div>
          <div className="home-hero__lockup">
            <img src={PIXEL_IMAGE.COMMAND_BLOCK} alt="HFUT MC logo" width={192} height={203} decoding="async" className="home-hero__logo" />
            <div>
              <h1>HFUT<br /><em>MINECRAFT</em></h1>
            </div>
          </div>
          <div className="home-hero__actions">
            <Link href="/explore" className="mc-btn home-primary-action">搜索活动 <span aria-hidden="true">→</span></Link>
            <Link href="/members" className="mc-btn home-primary-action">查看成员 <span aria-hidden="true">→</span></Link>
          </div>
          <HomeStats initialStats={stats} />
        </div>
      </section>
    </div>
  );
}
