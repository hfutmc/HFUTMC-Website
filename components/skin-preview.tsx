"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDownOutlined, CloseOutlined, SearchOutlined } from "@ant-design/icons";

// 皮肤元信息（来自 /api/skin/[name]/meta）
interface SkinMeta {
  found: boolean;
  model?: "slim" | "default";
  skinUrl?: string;
}

/**
 * 单个 3D 查看器画布：负责一个 SkinViewer 实例的创建与销毁
 * skinview3d 动态加载（chunk 分离），避免拖慢详情页首屏 JS
 */
function SkinViewerCanvas({ skinUrl, size, model }: { skinUrl: string; size: number; model?: "slim" | "default" }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let viewer: { dispose(): void } | null = null;
    let cancelled = false;

    import("skinview3d").then((mod) => {
      if (cancelled || !canvas) return;
      const v = new mod.SkinViewer({
        canvas,
        width: size,
        height: size,
        skin: skinUrl, // 同源代理 URL，CSP 允许且无跨域问题
        // 用元信息接口返回的模型（slim/default）精确指定；未知时才交给自动识别
        model: model === "slim" ? "slim" : model === "default" ? "default" : "auto-detect",
        enableControls: true, // 拖拽旋转 + 滚轮缩放（pan 默认关闭）
      });
      v.autoRotate = true; // 自动缓慢旋转
      v.autoRotateSpeed = 1.0;
      viewer = v;
    });

    return () => {
      cancelled = true;
      viewer?.dispose();
    };
  }, [skinUrl, size, model]);

  return <canvas ref={canvasRef} />;
}

/**
 * 玩家皮肤预览：页内小预览 + 点击打开大窗口弹窗
 * 自带"下载皮肤"按钮，皮肤数据走同源代理 /api/skin/[name]
 */
export function SkinPreview({ player, size = 180 }: { player: string; size?: number }) {
  const [status, setStatus] = useState<"loading" | "found" | "empty" | "error">("loading");
  const [skinUrl, setSkinUrl] = useState("");
  const [skinModel, setSkinModel] = useState<"slim" | "default" | undefined>(undefined);
  const [open, setOpen] = useState(false); // 大窗口开关
  const [attempt, setAttempt] = useState(0); // 失败重试计数

  // 1. 查询皮肤元信息（用长超时 fetch，不用全局 fetcher——它 8 秒超时，
  //    而 LittleSkin 首次响应可能 3~8 秒，超时会被误判成"暂无皮肤"）
  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    fetch(`/api/skin/${encodeURIComponent(player)}/meta`, {
      signal: AbortSignal.timeout(15000),
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((json) => {
        if (cancelled) return;
        const meta = json?.data as SkinMeta | undefined;
        if (meta?.found && meta.skinUrl) {
          setSkinUrl(meta.skinUrl);
          setSkinModel(meta.model);
          setStatus("found");
        } else {
          setStatus("empty");
        }
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [player, attempt]);

  const downloadHref = `/api/skin/${encodeURIComponent(player)}?download=1`;

  if (status === "loading") {
    return (
      <div
        className="mx-auto flex items-center justify-center text-xs text-mc-text-light"
        style={{ width: size, height: size }}
      >
        加载皮肤…
      </div>
    );
  }

  if (status === "empty") {
    return (
      <div
        className="mx-auto flex items-center justify-center text-xs text-mc-text-light"
        style={{ width: size, height: size }}
      >
        暂无皮肤
      </div>
    );
  }

  if (status === "error") {
    return (
      <div
        className="mx-auto flex flex-col items-center justify-center gap-2 text-xs text-mc-text-light"
        style={{ width: size, height: size }}
      >
        <span>皮肤加载失败</span>
        <button
          onClick={() => setAttempt((a) => a + 1)}
          className="mc-btn text-xs"
        >
          重试
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-2">
      {/* 页内小预览 */}
      <SkinViewerCanvas skinUrl={skinUrl} size={size} model={skinModel} />

      <div className="flex items-center gap-3">
        <button onClick={() => setOpen(true)} className="mc-btn text-xs">
          <SearchOutlined /> 大图预览
        </button>
        <a
          href={downloadHref}
          className="mc-btn text-xs"
          title="下载皮肤 PNG"
        >
          <ArrowDownOutlined /> 下载皮肤
        </a>
      </div>

      {/* 大窗口弹窗 */}
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: "rgba(0, 0, 0, 0.72)" }}
          onClick={() => setOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              // 薄像素相框：浅绿面板 + 顶部受光 + 2px 深色描边 + 轻硬投影
              padding: 6,
              border: "2px solid var(--mc-text)",
              backgroundColor: "var(--mc-bg-panel)",
              backgroundImage:
                "linear-gradient(180deg, rgba(255,255,255,0.35), rgba(255,255,255,0) 30%)",
              boxShadow:
                "inset 0 2px 0 rgba(255,255,255,0.5), inset 0 -2px 0 rgba(0,0,0,0.12), 4px 4px 0 rgba(0,0,0,0.4)",
              maxWidth: "92vw",
              maxHeight: "92vh",
              overflow: "auto",
            }}
          >
            <div className="mc-panel w-auto p-6" style={{ background: "var(--mc-bg-panel)" }}>
              <div className="mb-3 flex items-center justify-between gap-6">
                <span className="mc-title text-sm text-mc-text">{player} 的皮肤预览</span>
                <button onClick={() => setOpen(false)} className="mc-btn mc-btn-stone text-xs">
                  <CloseOutlined /> 关闭
                </button>
              </div>

              <SkinViewerCanvas skinUrl={skinUrl} size={480} model={skinModel} />

              <p className="mt-2 text-center text-xs text-mc-text-light">
                拖拽旋转 · 滚轮缩放
              </p>
              <div className="mt-3 text-center">
                <a href={downloadHref} className="mc-btn text-xs">
                  <ArrowDownOutlined /> 下载皮肤
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
