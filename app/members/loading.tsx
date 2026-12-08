// 成员列表加载骨架屏
export default function MembersLoading() {
  return (
    <div className="mx-auto max-w-[88rem] p-6 animate-pulse">
      <div className="mc-panel mb-6 p-4">
        <div className="h-5 w-24 bg-mc-stone/30" />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 9 }).map((_, i) => (
          <div key={i} className="mc-panel p-4">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 bg-mc-stone/30" />
              <div className="space-y-1">
                <div className="h-4 w-20 bg-mc-stone/30" />
                <div className="h-3 w-16 bg-mc-stone/20" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
