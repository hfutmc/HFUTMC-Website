"use client";

import { BilibiliFilled, DiscordFilled, QqOutlined } from "@ant-design/icons";
import { useState } from "react";

const qqGroups = [
  { name: "社区群", number: "654213553" },
  { name: "合工大MC群", number: "910938776" },
];

const socialLinks = [
  { name: "Discord", icon: <DiscordFilled aria-hidden="true" className="text-[#a9afff]" />, href: "https://discord.gg/q8hKxf6Er" },
  { name: "B站", icon: <BilibiliFilled aria-hidden="true" className="text-[#ffc0d3]" />, href: "https://space.bilibili.com/3546884272556065" },
  { name: "抖音", icon: <img src="/imgs/ui/douyin-logo.ico" alt="" width={16} height={16} className="size-4" />, href: "https://www.douyin.com/user/MS4wLjABAAAAhhn_gRUbcLFLlIvv0Jz-YGbDoNVxeQ7R117-7Q1IRe3righG7vzXvAZT6oj_g8hm" },
];

export function Footer() {
  const [copiedNumber, setCopiedNumber] = useState("");
  const [copyFailed, setCopyFailed] = useState(false);

  async function copyNumber(number: string, field: HTMLElement | null) {
    setCopiedNumber(number);
    try {
      await navigator.clipboard.writeText(number);
      setCopyFailed(false);
    } catch {
      if (field) {
        const selection = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(field);
        selection?.removeAllRanges();
        selection?.addRange(range);
      }
      setCopyFailed(true);
    }
  }

  return (
    <footer className="mc-site-footer mt-auto">
      <div className="mx-auto flex max-w-[88rem] flex-wrap items-center justify-between gap-x-6 gap-y-1.5 px-4 py-2.5 text-sm text-white">
        <div className="flex flex-wrap items-center gap-x-4">
          <a
            href="https://beian.miit.gov.cn"
            target="_blank"
            rel="noopener noreferrer"
            className="text-white/70 transition-colors duration-150 hover:text-mc-neon hover:underline"
          >
            豫ICP备2026044896号
          </a>
          <details className="max-w-full">
            <summary className="cursor-pointer py-1.5 text-white/80 hover:text-mc-neon">免责声明</summary>
            <div className="max-w-xl py-1 leading-relaxed text-white/70">
              <p>HFUT Minecraft 社区是由以合肥工业大学学生为主的群体自发创建的社区，非校方正式社团，言行不代表学校。</p>
              <p className="mt-1">本网站为非官方非盈利性质的由 Minecraft 爱好者创建与运维的网站，与 Mojang 跟 Microsoft 无关。</p>
            </div>
          </details>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1" aria-label="关注我们" role="group">
          <ul className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {qqGroups.map(({ name, number }) => (
              <li key={number} className="inline-flex min-h-8 items-center gap-1 whitespace-nowrap">
                <QqOutlined aria-hidden="true" className="mr-0.5 shrink-0 text-base text-[#b7e8fd]" />
                <span className="text-white/70">{name}</span>{" "}
                <button
                  type="button"
                  aria-label={`复制${name}群号 ${number}`}
                  title="复制群号"
                  onClick={(event) => void copyNumber(number, event.currentTarget.firstElementChild as HTMLElement)}
                  className="py-1 tabular-nums underline decoration-dotted underline-offset-4 hover:text-mc-neon focus-visible:text-mc-neon"
                >
                  <span className="select-all">{number}</span>
                </button>
              </li>
            ))}
            {socialLinks.map(({ name, href, icon }) => (
              <li key={name}>
                <a
                  href={href}
                  className="inline-flex min-h-8 items-center gap-1.5 whitespace-nowrap py-1 text-white/80 underline-offset-4 hover:text-mc-neon hover:underline focus-visible:underline"
                >
                  <span className="inline-flex shrink-0 items-center text-base" aria-hidden="true">{icon}</span>
                  <span>{name}</span>
                </a>
              </li>
            ))}
          </ul>
          <p aria-live="polite" className="basis-full text-xs text-white/80 empty:hidden">
            {copiedNumber && (copyFailed ? "群号已选中，请手动复制。" : `已复制 ${copiedNumber}`)}
          </p>
        </div>
        <div className="mc-footer-assistant-dock" />
      </div>
    </footer>
  );
}
