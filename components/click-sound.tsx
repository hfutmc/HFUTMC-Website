"use client";

import { useEffect } from "react";

// 统一点击音效：所有按钮 / 链接 / 可点击元素点击时播放
const SOUND_URL = "/audio/Succesfull_Hit.ogg";

export function ClickSound() {
  useEffect(() => {
    // 复用同一个 Audio 实例（惰性创建）
    let audio: HTMLAudioElement | null = null;

    const play = () => {
      if (!audio) audio = new Audio(SOUND_URL);
      audio.currentTime = 0; // 快速连点时从头播放
      void audio.play().catch(() => {
        /* 音频加载失败/被浏览器拦截时静默 */
      });
    };

    // 全局事件委托：命中可点击元素才发声
    const onClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      const clickable = target?.closest?.(
        "button, a[href], [role='button'], input[type='button'], input[type='submit'], select",
      );
      if (clickable) play();
    };

    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  return null;
}
