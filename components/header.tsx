"use client";

import Link from "next/link";
import { NavBackForward } from "@/components/nav-back-forward";
import { useState, useRef, useEffect, useLayoutEffect } from "react";
import { GoldOutlined, KeyOutlined, LogoutOutlined, SettingOutlined, UserOutlined } from "@ant-design/icons";
import { useRouter, usePathname } from "next/navigation";
import dynamic from "next/dynamic";
import { useAuth, fetcher, getAvatarUrl, PIXEL_IMAGE } from "@/lib";
import { Avatar } from "@/components/avatar";
import { useLanguage } from "@/components/language-provider";
import { SiteCommandPalette } from "@/components/site-command-palette";
import { ROLE_LABEL } from "@/types";
import type { EventType, Role } from "@/types";

// 修改密码模态框仅在点击时加载（独立 chunk，不进入全站首屏 JS）
const ChangePasswordModal = dynamic(() => import("./change-password-modal").then((m) => m.ChangePasswordModal), { ssr: false });

// --- 级联导航类型（支持递归子菜单）---
interface NavChild {
  label: string;
  href: string;
  children?: NavChild[];
  recent?: boolean;
}
interface NavItem {
  label: string;
  href?: string;
  children?: NavChild[];
  icon?: React.ReactNode;
  recent?: boolean;
}

function buildNavItems(recentEventTypes: EventType[]): NavItem[] {
  return [
    { label: "社区介绍", href: "/hfutmc" },
    {
      label: "\"合\"你一起活动集",
      children: [
        { label: "探索活动", href: "/explore" },
        { label: "\"合\"你一起活动集介绍", href: "/events" },
        { label: "周常活动", href: "/weekly-events", recent: recentEventTypes.includes("weekly") },
        { label: "节日活动", href: "/festival-events", recent: recentEventTypes.includes("festival") },
        { label: "多校联谊活动", href: "/inter-school-events", recent: recentEventTypes.includes("inter-school") },
        { label: "线下活动", href: "/offline-events", recent: recentEventTypes.includes("offline") },
        { label: "其他活动", href: "/other-events", recent: recentEventTypes.includes("other") },
        { label: "活动投稿", href: "/event-submission" },
      ],
    },
    { label: "成员列表", href: "/members" },
    { label: "服务器", href: "/servers" },
    {
      label: "积分奖励",
      icon: <GoldOutlined />,
      children: [
        { label: "积分市场", href: "/prize-pool" },
        { label: "积分获取规则", href: "/points-rules" },
      ],
    },
  ];
}

// 单层子菜单项（不支持递归弹出，子项内联展开以避免溢出屏幕）
function MenuItem({ item, onClose }: { item: NavChild; onClose: () => void }) {
  const hasKids = item.children && item.children.length > 0;
  const [expanded, setExpanded] = useState(false);

  if (item.label.startsWith("──")) {
    return <hr className="my-1 border-mc-text/30" />;
  }

  if (hasKids) {
    return (
      <div>
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="flex w-full items-center justify-between px-3 py-2 text-xs text-mc-text transition-colors duration-100 hover:bg-mc-green-light/50 hover:text-mc-green-darker"
        >
          {item.label}
          <span aria-hidden="true">{expanded ? "▾" : "▸"}</span>
        </button>
        {expanded && (
          <div className="border-l-2 border-mc-green/30 bg-mc-bg-dark/50">
            {item.children!.map((kid) => (
              <Link
                key={kid.href || kid.label}
                href={kid.href || "#"}
                className="flex items-center justify-between gap-4 px-5 py-1.5 text-xs text-mc-text-light transition-colors duration-100 hover:bg-mc-green-light/50 hover:text-mc-green-darker"
                onClick={(e) => {
                  if (!kid.href) e.preventDefault();
                  else onClose();
                }}
              >
                <span>{kid.label}</span>
                {kid.recent && <span className="nav-recent-badge" aria-label="近期新增活动">NEW</span>}
              </Link>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <Link
      href={item.href}
      className="flex items-center justify-between gap-4 px-3 py-2 text-xs text-mc-text transition-colors duration-100 hover:bg-mc-green-light/50 hover:text-mc-green-darker"
      onClick={onClose}
    >
      <span>{item.label}</span>
      {item.recent && <span className="nav-recent-badge" aria-label="近期新增活动">NEW</span>}
    </Link>
  );
}

// 渲染所有子菜单项
function SubMenu({ items, onClose }: { items: NavChild[]; onClose: () => void }) {
  return (
    <div
      className="mc-panel p-1"
      style={{
        background: "var(--mc-bg-panel)",
        maxHeight: "70vh",
        overflowY: "auto",
      }}
    >
      {items.map((child) => (
        <MenuItem key={child.label || child.href} item={child} onClose={onClose} />
      ))}
    </div>
  );
}

// 移动端导航项：递归展开所有子级，点击跳转后自动关闭
function MobileNavItem({ item, onNavigate }: { item: NavItem; onNavigate: () => void }) {
  return (
    <div className="border-b-2 border-mc-green/30 py-1">
      {item.href ? (
        <Link
          href={item.href}
          onClick={onNavigate}
          className="mc-title flex items-center justify-between gap-3 py-2 text-sm text-white"
        >
          <span>{item.label}</span>
          {item.recent && <span className="nav-recent-badge" aria-label="近期新增活动">NEW</span>}
        </Link>
      ) : (
        <div className="mc-title flex items-center gap-1 py-2 text-sm text-mc-neon">{item.icon}{item.label}</div>
      )}
      {item.children && (
        <div className="ml-2 border-l-2 border-mc-green/30 pl-3">
          {item.children.map((child) => (
            <MobileNavItem key={child.label || child.href} item={child} onNavigate={onNavigate} />
          ))}
        </div>
      )}
    </div>
  );
}

export function Header() {
  const { user, profile, isAdmin, logout } = useAuth();
  const { language, toggleLanguage } = useLanguage();
  const [openNav, setOpenNav] = useState<string | null>(null);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [changePwdOpen, setChangePwdOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [recentEventTypes, setRecentEventTypes] = useState<EventType[]>([]);
  // 用户菜单位置（fixed 定位，打开时按视口计算，避免超出屏幕）
  const [menuPos, setMenuPos] = useState<{
    top?: number;
    bottom?: number;
    left?: number;
    maxHeight?: number;
  } | null>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const menuPanelRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const router = useRouter();
  const pathname = usePathname();
  const isAdminRoute = pathname.startsWith("/admin");
  // 社区 Logo（后台可替换，未设置时用默认图）
  const [logoUrl, setLogoUrl] = useState<string | null>(null);

  // 读取后台配置的社区 Logo
  useEffect(() => {
    fetcher<{ logo_url: string }>("/api/settings/logo")
      .then((d) => setLogoUrl(d.logo_url || ""))
      .catch(() => {});
  }, []);

  // 最近 7 天新建过活动的分类在桌面/移动导航中显示 NEW 标签。
  useEffect(() => {
    let active = true;
    const loadRecentTypes = (fresh = false) => {
      const suffix = fresh ? `?refresh=${Date.now()}` : "";
      fetcher<{ types: EventType[] }>(`/api/events/recent-categories${suffix}`)
        .then((data) => { if (active) setRecentEventTypes(data.types || []); })
        .catch(() => { if (active) setRecentEventTypes([]); });
    };
    const onEventCreated = () => loadRecentTypes(true);
    loadRecentTypes();
    window.addEventListener("mc:event-created", onEventCreated);
    return () => {
      active = false;
      window.removeEventListener("mc:event-created", onEventCreated);
    };
  }, [pathname]);

  const navItems = buildNavItems(recentEventTypes);

  // 点击外部关闭菜单
  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenNav(null);
      }
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  // 打开用户菜单时：按按钮实际位置计算 fixed 定位。
  // 下方空间够就向下展开，不够则向上翻转；左右两边都不会超出视口
  useLayoutEffect(() => {
    if (!userMenuOpen) return;
    const btn = userMenuRef.current;
    const panel = menuPanelRef.current;
    if (!btn || !panel) return;
    const rect = btn.getBoundingClientRect();
    const panelW = 200;
    const gap = 8;
    const spaceBelow = window.innerHeight - rect.bottom - gap;
    const spaceAbove = rect.top - gap;
    // scrollHeight 是内容完整高度（不受 maxHeight 压缩影响）
    const panelH = panel.scrollHeight;
    const openUp = panelH > spaceBelow && panelH <= spaceAbove;
    const maxH = Math.min(panelH, openUp ? spaceAbove : spaceBelow);
    const left = Math.max(
      gap,
      Math.min(rect.right - panelW, window.innerWidth - panelW - gap),
    );
    setMenuPos({
      ...(openUp
        ? { bottom: window.innerHeight - rect.top + gap }
        : { top: rect.bottom + gap }),
      left,
      maxHeight: Math.max(80, maxH),
    });
  }, [userMenuOpen]);

  // 菜单打开期间：滚动或窗口变化时关闭（fixed 定位不随页面滚动）
  useEffect(() => {
    if (!userMenuOpen) return;
    const close = () => setUserMenuOpen(false);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [userMenuOpen]);

  const roleLabel: string = user ? ROLE_LABEL[user.role as Role] : "游客";
  const playerName = profile?.minecraft_username || user?.littleskin_id || "Steve";
  const avatar = profile?.avatar_url || getAvatarUrl(playerName, 64);

  function goLogin() {
    router.push("/login");
  }

  function goRegister() {
    router.push("/register");
  }

  return (
    <header
      className="mc-site-header sticky top-0 z-50"
      onKeyDown={(event) => {
        if (event.key === "Escape" && mobileNavOpen) {
          setMobileNavOpen(false);
          document.getElementById("mobile-site-menu-toggle")?.focus();
        }
      }}
    >
      <div className="mx-auto flex h-20 max-w-[88rem] items-center justify-between gap-2 px-3 sm:px-4">
        {/* 左：社区头像 */}
        <Link href="/hfutmc" className="flex shrink-0 items-center gap-2 hover:opacity-90" title="返回主页">
          <img
            src={logoUrl || PIXEL_IMAGE.COMMAND_BLOCK}
            alt="HFUT MC"
            className="size-12 sm:size-14"
          />
          <span className="mc-title hidden text-base text-white sm:inline">
            HFUT MC
          </span>
        </Link>

        {/* 中：级联导航（桌面端显示，移动端折叠进汉堡菜单） */}
        <nav ref={navRef} className="hidden items-center gap-1 lg:flex">
          {navItems.map((item) => {
            const itemActive = item.href
              ? pathname === item.href || pathname.startsWith(item.href + "/")
              : !!item.children?.some((child) => pathname === child.href || pathname.startsWith(child.href + "/"));
            const itemOpen = openNav === item.label;
            return (
            <div
              key={item.label}
              className="relative"
              onMouseEnter={() => setOpenNav(item.label)}
              onMouseLeave={() => setOpenNav((cur) => (cur === item.label ? null : cur))}
            >
              {item.href ? (
                <Link
                  href={item.href}
                  className="site-nav-item mc-title px-3 py-2 text-[0.9rem] [text-shadow:none]"
                  data-active={itemActive ? "true" : undefined}
                >
                  {item.label}
                </Link>
              ) : (
                <button
                  className="site-nav-item mc-title gap-1 px-3 py-2 text-[0.9rem] [text-shadow:none]"
                  data-active={itemActive ? "true" : undefined}
                  data-open={itemOpen ? "true" : undefined}
                >
                  {item.icon}{item.label}
                  <span aria-hidden="true" className="site-nav-chevron">▾</span>
                </button>
              )}

              {/* 级联子菜单 */}
              {item.children && openNav === item.label && (
                <div className="absolute left-0 top-full min-w-[210px]" style={{ zIndex: 55 }}>
                  <SubMenu items={item.children} onClose={() => setOpenNav(null)} />
                </div>
              )}
            </div>
            );
          })}
        </nav>

        {/* 右：注册/登录/用户头像 */}
        <div className="site-header-actions flex items-center gap-1.5 sm:gap-2">
          <div className="hidden lg:block"><NavBackForward /></div>
          {!isAdminRoute && (
            <SiteCommandPalette
              profileHref={user ? `/members/${user.littleskin_id || user.id}` : undefined}
            />
          )}
          {!isAdminRoute && (
            <button
              type="button"
              onClick={toggleLanguage}
              className="mc-language-toggle"
              aria-label={language === "zh-CN" ? "切换到英文" : "Switch to Chinese"}
              title={language === "zh-CN" ? "切换到英文" : "Switch to Chinese"}
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <circle cx="12" cy="12" r="8.5" />
                <path d="M3.8 12h16.4M12 3.5c2.2 2.4 3.3 5.2 3.3 8.5S14.2 18.1 12 20.5C9.8 18.1 8.7 15.3 8.7 12S9.8 5.9 12 3.5Z" />
              </svg>
              <span>{language === "zh-CN" ? "EN" : "中"}</span>
            </button>
          )}
          {!user && (
            <>
              <button onClick={goRegister} className="mc-btn mc-btn-stone site-header-register text-xs">
                注册
              </button>
              <button onClick={goLogin} className="mc-btn site-header-login text-xs">
                登录
              </button>
            </>
          )}
          {user && (
            <div className="relative" ref={userMenuRef}>
              <button
                onClick={() => setUserMenuOpen((v) => !v)}
                className="flex items-center gap-2 hover:opacity-90"
                title="用户菜单"
              >
                <Avatar
                  src={avatar}
                  name={playerName}
                  size={40}
                />
                <span
                  className="mc-tag site-header-role text-xs"
                  style={{
                    backgroundColor:
                      user.role === "super_admin"
                        ? "var(--mc-gold)"
                        : user.role === "admin" || user.role === "web_dev"
                        ? "var(--mc-cyan)"
                        : "var(--mc-green-dark)",
                    color: user.role === "super_admin" ? "var(--mc-text)" : "#fff",
                  }}
                >
                  {roleLabel}
                </span>
              </button>

              {userMenuOpen && (
                <div
                  ref={menuPanelRef}
                  className="mc-panel w-[200px] p-1"
                  style={{
                    background: "var(--mc-bg-panel)",
                    position: "fixed",
                    zIndex: 60,
                    // menuPos 未算出前放屏幕外，useLayoutEffect 同步定位，用户看不到闪动
                    ...(menuPos ?? { top: -9999, left: -9999 }),
                    overflowY: "auto",
                  }}
                >
                  <div className="border-b-2 border-mc-text/30 px-3 py-2">
                    <div className="mc-title text-xs text-mc-text">{user.littleskin_id}</div>
                  </div>
                  <Link
                    href={`/members/${user.littleskin_id || user.id}`}
                    className="flex items-center gap-2 px-3 py-2 text-xs text-mc-text transition-colors duration-100 hover:bg-mc-green-light/50 hover:text-mc-green-darker"
                    onClick={() => setUserMenuOpen(false)}
                  >
                    <UserOutlined /> 个人档案
                  </Link>
                  <button
                    onClick={() => {
                      setChangePwdOpen(true);
                      setUserMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-mc-text transition-colors duration-100 hover:bg-mc-green-light/50 hover:text-mc-green-darker"
                  >
                    <KeyOutlined /> 修改密码
                  </button>
                  <Link
                    href="/credits"
                    className="flex items-center gap-2 px-3 py-2 text-xs text-mc-text transition-colors duration-100 hover:bg-mc-green-light/50 hover:text-mc-green-darker"
                    onClick={() => setUserMenuOpen(false)}
                  >
                    <GoldOutlined /> 积分详情
                  </Link>
                  {isAdmin && (
                    <Link
                      href="/admin"
                      className="flex items-center gap-2 px-3 py-2 text-xs text-mc-text transition-colors duration-100 hover:bg-mc-green-light/50 hover:text-mc-green-darker"
                      onClick={() => setUserMenuOpen(false)}
                    >
                      <SettingOutlined /> 管理界面
                    </Link>
                  )}
                  <button
                    onClick={() => {
                      logout();
                      setUserMenuOpen(false);
                      router.push("/hfutmc");
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-mc-text hover:bg-mc-red hover:text-white"
                  >
                    <LogoutOutlined /> 登出
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 汉堡按钮（移动端展开导航） */}
          <button
            type="button"
            id="mobile-site-menu-toggle"
            aria-expanded={mobileNavOpen}
            aria-controls="mobile-site-menu"
            aria-label={mobileNavOpen ? "关闭导航菜单" : "打开导航菜单"}
            onClick={() => setMobileNavOpen((v) => !v)}
            className="flex size-11 shrink-0 items-center justify-center lg:hidden"
            style={{
              background: "var(--mc-bg-panel)",
              border: "2px solid var(--mc-text)",
              boxShadow:
                "inset 0 3px 0 rgba(255,255,255,0.55), inset 0 -3px 0 rgba(0,0,0,0.18), 3px 3px 0 var(--mc-shadow)",
              color: "var(--mc-text)",
            }}
          >
            {mobileNavOpen ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="square">
                <line x1="5" y1="5" x2="19" y2="19" />
                <line x1="19" y1="5" x2="5" y2="19" />
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="square">
                <line x1="4" y1="6" x2="20" y2="6" />
                <line x1="4" y1="12" x2="20" y2="12" />
                <line x1="4" y1="18" x2="20" y2="18" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* 移动端导航菜单：覆盖 header 下方整屏，递归列出所有导航项 */}
        <nav
          id="mobile-site-menu"
          aria-label="站点导航"
          hidden={!mobileNavOpen}
          className="mobile-site-menu fixed inset-x-0 bottom-0 z-40 overflow-y-auto lg:hidden"
          style={{ top: "calc(4.5rem + 1px)" }}
          onClick={() => setMobileNavOpen(false)}
        >
          <div
            className="mx-auto max-w-[88rem] px-4 py-3"
            onClick={(e) => e.stopPropagation()}
          >
            {!user && (
              <div className="site-mobile-account flex gap-2 pb-3">
                <Link href="/login" className="mc-btn" onClick={() => setMobileNavOpen(false)}>登录</Link>
                <Link href="/register" className="mc-btn mc-btn-stone" onClick={() => setMobileNavOpen(false)}>注册</Link>
              </div>
            )}
            <div className="flex flex-wrap gap-2 border-b border-mc-green/30 pb-3">
              <NavBackForward onNavigate={() => setMobileNavOpen(false)} />
              {!isAdminRoute && (
                <button type="button" className="mc-btn mc-btn-stone" onClick={() => {
                  setMobileNavOpen(false);
                  window.dispatchEvent(new Event("hfutmc:open-gallery"));
                }}>
                  查看合影集
                </button>
              )}
            </div>
            {navItems.map((item) => (
              <MobileNavItem
                key={item.label}
                item={item}
                onNavigate={() => setMobileNavOpen(false)}
              />
            ))}
          </div>
        </nav>

      {/* 修改密码模态框 */}
      {changePwdOpen && (
        <ChangePasswordModal onClose={() => setChangePwdOpen(false)} />
      )}
    </header>
  );
}
