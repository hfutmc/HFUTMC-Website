import { fetcher } from "./fetcher";

// 注册成员名单（@提及 渲染用）——模块级缓存 + 并发去重，全局多个组件共用，只发一次请求。
// 详情页里 EventNameDetail 与 CommentPanel 都会用到，避免重复请求拖慢加载。

let cachedNames: Set<string> | null = null;
let loading: Promise<Set<string>> | null = null;

/** 获取注册成员名字集合（@玩家名 提及解析用） */
export function getMemberNames(): Promise<Set<string>> {
  if (cachedNames) return Promise.resolve(cachedNames);
  if (!loading) {
    loading = fetcher<{ items: { minecraft_username: string; littleskin_id: string }[] }>(
      "/api/members?page=1&page_size=200",
    )
      .then((d) => {
        cachedNames = new Set(
          (d.items || []).map((m) => m.minecraft_username || m.littleskin_id).filter(Boolean),
        );
        return cachedNames;
      })
      .catch(() => {
        cachedNames = new Set();
        return cachedNames;
      })
      .finally(() => {
        loading = null;
      });
  }
  return loading;
}
