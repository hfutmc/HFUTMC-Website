import Link from "next/link";

// 404 页面：点击末地门返回主世界（主页）
export default function NotFound() {
  return (
    <main className="not-found-world">
      <div className="not-found-world__copy">
        <h1>404</h1>
        <p>这片区块还没有生成。穿过末地门，返回熟悉的主世界。</p>
      </div>

      <Link href="/" className="not-found-portal" aria-label="穿过末地门返回主页">
        <img
          src="/generated/overworld-return-portal-final.png"
          alt="通往主世界的末地门"
          width={720}
          height={720}
          decoding="async"
        />
        <span>返回主世界 →</span>
      </Link>

    </main>
  );
}
