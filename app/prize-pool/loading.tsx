// 奖池加载骨架屏
export default function PrizePoolLoading() {
  return (
    <div className="mx-auto max-w-[88rem] p-6 animate-pulse">
      <div className="mc-panel mb-6 p-6">
        <div className="h-8 w-32 bg-mc-stone/30" />
        <div className="mt-2 h-4 w-64 bg-mc-stone/20" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="mc-panel p-4">
            <div className="h-24 bg-mc-stone/20" />
            <div className="mt-3 h-4 w-24 bg-mc-stone/30" />
            <div className="mt-1 h-3 w-16 bg-mc-stone/20" />
          </div>
        ))}
      </div>
    </div>
  );
}
