"use client";

import { useState, useCallback } from "react";
import { BgColorsOutlined, ControlOutlined, GlobalOutlined } from "@ant-design/icons";
import Link from "next/link";

interface ServerCard {
  name: string;
  href: string;
  description: string;
  icon: React.ReactNode;
}

const SUB_SERVERS: ServerCard[] = [
  { name: "生存服", href: "/servers/survival", description: "原版生存，自由探索，经典玩法回归本源", icon: <GlobalOutlined /> },
  { name: "镜像服", href: "/servers/mirror-survival", description: "生存服镜像，数据同步，多线无忧", icon: "🪞" },
  { name: "创造服", href: "/servers/creative", description: "无限资源，建筑梦想，创意无边界", icon: <BgColorsOutlined /> },
  { name: "校园复原服", href: "/servers/hfut", description: "1:1 复原合工大校园，在方块中漫步母校", icon: "🏫" },
  { name: "小游戏服", href: "/servers/mini-games", description: "多种小游戏模式，轻松一刻欢乐多", icon: <ControlOutlined /> },
  { name: "粘液科技服", href: "/servers/slime-fun", description: "SlimeFun 科技树，工业与魔法的碰撞", icon: "🔮" },
  { name: "地图预览", href: "/servers/preview", description: "Dynmap/BlueMap 在线地图，一览服务器全貌", icon: "🗺️" },
];

export function ServerCarousel() {
  const [current, setCurrent] = useState(0);
  const total = SUB_SERVERS.length;

  const prev = useCallback(() => setCurrent((c) => (c - 1 + total) % total), [total]);
  const next = useCallback(() => setCurrent((c) => (c + 1) % total), [total]);

  const s = SUB_SERVERS[current];

  return (
    <div className="mc-panel overflow-hidden">
      {/* 轮播卡片 */}
      <div className="relative p-6 pb-2">
        <div className="text-center">
          <span className="text-6xl">{s.icon}</span>
          <h3 className="mc-title mt-3 text-lg text-mc-text">{s.name}</h3>
          <p className="mt-1 text-xs text-mc-text-light">{s.description}</p>
          <Link
            href={s.href}
            className="mc-btn mt-4 inline-block text-xs"
          >
            进入服务器
          </Link>
        </div>
      </div>

      {/* 文字切换导航栏 */}
      <div className="flex items-center border-t-2 border-mc-text/20 bg-mc-panel">
        <button
          onClick={prev}
          className="px-3 py-2 text-sm text-mc-text-light transition-colors hover:text-mc-text"
        >
          ◀
        </button>
        <div className="flex flex-1 justify-center gap-1 overflow-x-auto py-2">
          {SUB_SERVERS.map((sv, i) => (
            <button
              key={sv.name}
              onClick={() => setCurrent(i)}
              className={`shrink-0 px-3 py-1 text-xs transition-colors ${
                i === current
                  ? "mc-btn text-xs"
                  : "text-mc-text-light hover:text-mc-text"
              }`}
            >
              {sv.name}
            </button>
          ))}
        </div>
        <button
          onClick={next}
          className="px-3 py-2 text-sm text-mc-text-light transition-colors hover:text-mc-text"
        >
          ▶
        </button>
      </div>
    </div>
  );
}
