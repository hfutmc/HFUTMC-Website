import { permanentRedirect } from "next/navigation";

// 根路由：服务端重定向到社区介绍（next.config.ts redirects 兜底）
export default function RootPage() {
  permanentRedirect("/hfutmc");
}
