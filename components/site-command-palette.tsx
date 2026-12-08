"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";

interface CommandItem {
  label: string;
  description: string;
  href: string;
  group: "探索" | "活动" | "账户";
  keywords: string;
  glyph: string;
}

const PUBLIC_COMMANDS: CommandItem[] = [
  { label: "服务器总览", description: "查看在线状态与服务器分类", href: "/servers", group: "探索", keywords: "server status online 服务器 主服 长期服 短期服 在线", glyph: "▤" },
  { label: "社区主页", description: "返回 HFUT MC 主世界", href: "/hfutmc", group: "探索", keywords: "home main 首页 主页 社区介绍", glyph: "⌂" },
  { label: "成员列表", description: "寻找社区玩家与建造者", href: "/members", group: "探索", keywords: "member player 成员 玩家", glyph: "◎" },
  { label: "积分市场", description: "浏览并兑换社区奖励", href: "/prize-pool", group: "探索", keywords: "reward prize points 奖励 商品 积分", glyph: "◆" },
  { label: "积分获取规则", description: "查看积分任务与规则", href: "/points-rules", group: "探索", keywords: "points rule task 积分 规则 任务", glyph: "+" },
  { label: "活动总览", description: "进入「合」你一起活动集", href: "/events", group: "活动", keywords: "event overview 活动 总览", glyph: "▦" },
  { label: "探索活动", description: "筛选全部活动、保存计划或导出日历", href: "/explore", group: "活动", keywords: "explore calendar plan search 筛选 日历 计划", glyph: "⌕" },
  { label: "周常活动", description: "每周固定刷新的社区玩法", href: "/weekly-events", group: "活动", keywords: "weekly 周常 每周", glyph: "W" },
  { label: "节日活动", description: "节气与节日限定企划", href: "/festival-events", group: "活动", keywords: "festival 节日", glyph: "F" },
  { label: "多校联谊活动", description: "与其他高校玩家共同联机", href: "/inter-school-events", group: "活动", keywords: "school intercollegiate 联谊 多校", glyph: "M" },
  { label: "线下活动", description: "校园聚会与社区面基", href: "/offline-events", group: "活动", keywords: "offline meetup 线下 聚会", glyph: "L" },
  { label: "其他活动", description: "实验玩法与特别企划", href: "/other-events", group: "活动", keywords: "other special 其他 特别", glyph: "?" },
  { label: "活动投稿", description: "提交你的下一场活动创意", href: "/event-submission", group: "活动", keywords: "submit create 投稿 发起", glyph: "+" },
  { label: "登录", description: "登录你的社区账户", href: "/login", group: "账户", keywords: "login sign in 登录", glyph: "→" },
  { label: "注册", description: "创建新的社区账户", href: "/register", group: "账户", keywords: "register sign up 注册", glyph: "✦" },
];

function normalize(value: string) {
  return value.trim().toLocaleLowerCase();
}

export function SiteCommandPalette({ profileHref }: { profileHref?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const commands = useMemo(() => {
    if (!profileHref) return PUBLIC_COMMANDS;
    return [
      {
        label: "个人档案",
        description: "查看你的资料、身份组与勋章",
        href: profileHref,
        group: "账户" as const,
        keywords: "profile account 个人 档案 资料 勋章",
        glyph: "☺",
      },
      ...PUBLIC_COMMANDS.filter((item) => item.group !== "账户"),
    ];
  }, [profileHref]);

  const visibleGroups = useMemo(() => {
    const needle = normalize(query);
    const matches = !needle ? commands : commands.filter((item) =>
      normalize(`${item.label} ${item.description} ${item.keywords}`).includes(needle),
    );
    return (["探索", "活动", "账户"] as const)
      .map((group) => ({ group, items: matches.filter((item) => item.group === group) }))
      .filter(({ items }) => items.length > 0);
  }, [commands, query]);
  const filtered = visibleGroups.flatMap(({ items }) => items);

  useEffect(() => {
    function onShortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLocaleLowerCase() === "k") {
        event.preventDefault();
        setOpen((current) => !current);
      }
    }
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, []);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  function close() {
    setOpen(false);
    setQuery("");
    setActiveIndex(0);
  }

  function navigate(href: string) {
    close();
    if (href !== pathname) router.push(href);
  }

  function onDialogKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    if (!filtered.length) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % filtered.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => (index - 1 + filtered.length) % filtered.length);
    } else if (event.key === "Enter" && event.target === inputRef.current && !event.nativeEvent.isComposing) {
      event.preventDefault();
      navigate(filtered[Math.min(activeIndex, filtered.length - 1)].href);
    }
  }

  let visibleIndex = -1;

  return (
    <>
      <button
        type="button"
        className="site-command-trigger"
        onClick={() => setOpen(true)}
        aria-label="打开快速导航"
        aria-keyshortcuts="Control+K Meta+K"
        title="快速导航 (Ctrl/⌘ + K)"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="m15.5 15.5 4 4" />
        </svg>
        <span>快速导航</span>
        <kbd>⌘K</kbd>
      </button>

      {open && createPortal(
        <div className="site-command-backdrop" role="presentation" onMouseDown={close}>
          <section
            className="site-command-palette"
            role="dialog"
            aria-modal="true"
            aria-label="快速导航"
            onMouseDown={(event) => event.stopPropagation()}
            onKeyDown={onDialogKeyDown}
          >
            <div className="site-command-search">
              <span aria-hidden="true">⌕</span>
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActiveIndex(0);
                }}
                placeholder="搜索页面、活动或功能…"
                aria-label="搜索页面、活动或功能"
                autoComplete="off"
              />
              <button type="button" className="site-command-close" onClick={close} aria-label="关闭快速导航">×</button>
            </div>

            <div className="site-command-results" role="listbox" aria-label="导航结果">
              {visibleGroups.map(({ group, items }) => (
                <div className="site-command-group" key={group}>
                  <div className="site-command-group__label">{group}</div>
                  {items.map((item) => {
                    visibleIndex += 1;
                    const index = visibleIndex;
                    const active = index === Math.min(activeIndex, filtered.length - 1);
                    return (
                      <button
                        type="button"
                        key={item.href}
                        role="option"
                        aria-selected={active}
                        data-active={active ? "true" : undefined}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => navigate(item.href)}
                      >
                        <span className="site-command-glyph" aria-hidden="true">{item.glyph}</span>
                        <span className="site-command-copy">
                          <b>{item.label}</b>
                          <small>{item.description}</small>
                        </span>
                        {pathname === item.href ? <em>当前</em> : <span className="site-command-arrow">↗</span>}
                      </button>
                    );
                  })}
                </div>
              ))}
              {filtered.length === 0 && (
                <div className="site-command-empty">
                  <span>◇</span>
                  <b>没有找到对应传送点</b>
                  <small>换一个关键词试试</small>
                </div>
              )}
            </div>

            <footer className="site-command-footer">
              <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
              <span><kbd>↵</kbd> 前往</span>
              <span>HFUT MC / WORLD NAVIGATOR</span>
            </footer>
          </section>
        </div>,
        document.body,
      )}
    </>
  );
}
