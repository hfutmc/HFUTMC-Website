"use client";

import { useEffect, useState } from "react";
import { CloseOutlined } from "@ant-design/icons";
import Cropper from "react-easy-crop";
import type { Area } from "react-easy-crop";

const OUTPUT_SIZE = 512; // 裁剪输出边长（服务端 reencodeAvatar 会再压到 256）

/** 加载图片（供 canvas 绘制裁剪结果） */
function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("图片加载失败"));
    img.src = src;
  });
}

/** 按裁剪像素区域截取并导出为 PNG Blob */
async function cropToBlob(src: string, area: Area): Promise<Blob> {
  const img = await loadImage(src);
  const canvas = document.createElement("canvas");
  canvas.width = OUTPUT_SIZE;
  canvas.height = OUTPUT_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建画布");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  // 从原图截取裁剪区域，缩放到 512x512
  ctx.drawImage(img, area.x, area.y, area.width, area.height, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("导出图片失败"))), "image/png");
  });
  return blob;
}

interface AvatarCropProps {
  file: File;
  onCancel: () => void;
  /** 确认上传；抛出错误时组件内显示错误信息 */
  onConfirm: (blob: Blob) => Promise<void> | void;
}

/** 头像裁剪弹窗：正方形裁剪框 + 缩放，确认后输出 512px PNG */
export function AvatarCrop({ file, onCancel, onConfirm }: AvatarCropProps) {
  const [src, setSrc] = useState("");
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<Area | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  // 用 data URL 加载图片（blob URL 在 StrictMode 双挂载下会被 cleanup 提前 revoke，导致图片加载失败）
  useEffect(() => {
    const reader = new FileReader();
    reader.onload = () => setSrc(reader.result as string);
    reader.readAsDataURL(file);
    return () => reader.abort();
  }, [file]);

  const confirm = async () => {
    if (!area || saving) return;
    setSaving(true);
    setErr("");
    try {
      const blob = await cropToBlob(src, area);
      await onConfirm(blob);
    } catch (e: any) {
      setErr(e.message || "裁剪失败");
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.72)" }}
      onClick={onCancel}
    >
      <div
        className="mc-panel w-full max-w-md p-5"
        style={{ background: "var(--mc-bg-panel)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <span className="mc-title text-sm text-mc-text">裁剪头像</span>
          <button onClick={onCancel} className="mc-btn mc-btn-stone flex items-center justify-center text-xs">
            <CloseOutlined />
          </button>
        </div>

        {/* 裁剪区（react-easy-crop 需要相对定位容器） */}
        <div className="relative h-72 w-full overflow-hidden" style={{ background: "var(--mc-bg)" }}>
          {src && (
            <Cropper
              image={src}
              crop={crop}
              zoom={zoom}
              aspect={1}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={(_, areaPixels) => setArea(areaPixels)}
            />
          )}
        </div>

        {/* 缩放滑杆 */}
        <div className="mt-3 flex items-center gap-3">
          <span className="text-xs text-mc-text-light">缩放</span>
          <input
            type="range"
            min={1}
            max={3}
            step={0.05}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="flex-1"
          />
          <span className="text-xs text-mc-text-light">+</span>
        </div>

        {err && <p className="mt-2 text-xs text-mc-red">{err}</p>}

        <div className="mt-4 flex justify-end gap-2">
          <button onClick={onCancel} className="mc-btn mc-btn-stone text-xs">
            取消
          </button>
          <button onClick={confirm} disabled={saving} className="mc-btn text-xs">
            {saving ? "处理中…" : "确认上传"}
          </button>
        </div>
      </div>
    </div>
  );
}
