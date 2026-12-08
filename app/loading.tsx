// 加载中页面
export default function Loading() {
  return (
    <div className="mc-route-loading" role="status" aria-live="polite">
      <strong lang="zh-CN" data-no-translate>正在生成世界</strong>
      <span lang="en" data-no-translate className="mt-1 text-sm opacity-80">Loading the world</span>
      <p lang="zh-CN" data-no-translate>加载页面资源与社区数据，请稍候</p>
      <span lang="en" data-no-translate className="mt-1 text-xs opacity-75">Loading page resources and community data</span>
      <div className="mc-route-loading__track" aria-hidden="true"><span /></div>
    </div>
  );
}
