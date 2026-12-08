"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  CheckCircleOutlined,
  CloseOutlined,
  GiftOutlined,
  GoldOutlined,
  HistoryOutlined,
  LockOutlined,
  SafetyCertificateOutlined,
  ShoppingOutlined,
  ThunderboltOutlined,
  TrophyOutlined,
} from "@ant-design/icons";
import { fetcher, useAuth } from "@/lib";
import { PRIZE_TYPE_LABEL } from "@/types";
import type { PrizeItem } from "@/types";

interface PrizeListResp { items: PrizeItem[]; total: number; }
interface UserBalance { balance: number; claims: PrizeClaim[]; }
interface PrizeClaim {
  id: number;
  prize_name: string;
  points_cost: number;
  claimed_at: string;
  claimed_code?: string;
}

const CATEGORIES = [
  { key: "", label: "全部补给", code: "ALL" },
  { key: "cape", label: "限定披风", code: "CAPE" },
  { key: "cdk_mc", label: "正版游戏", code: "GAME" },
  { key: "cdk_dungeon2", label: "地下城", code: "DGN" },
  { key: "postcard", label: "社区明信片", code: "CARD" },
  { key: "other", label: "实体周边", code: "GEAR" },
] as const;

const CATEGORY_COPY: Record<string, string> = {
  cape: "角色藏品",
  cdk_mc: "数字库存",
  cdk_dungeon2: "冒险许可",
  postcard: "社区纪念",
  other: "实体掉落",
};

function prizeImage(item: PrizeItem) {
  if (item.image_url) return item.image_url;
  const name = item.name.toLowerCase();
  if (name.includes("贴纸")) return "/prize-assets/stickers.webp";
  if (name.includes("钥匙扣")) return "/prize-assets/keychain.webp";
  if (name.includes("t恤") || name.includes("t-shirt")) return "/prize-assets/tshirt.webp";
  if (name.includes("地下城2 豪华")) return "/prize-assets/dungeons-deluxe.webp";
  if (name.includes("地下城")) return "/prize-assets/dungeons-standard.webp";
  if (name.includes("明信片套装")) return "/prize-assets/postcard-set.webp";
  if (name.includes("明信片")) return "/prize-assets/postcard-single.webp";
  if (name.includes("披风")) return "/prize-assets/cape.webp";
  if (name.includes("minecraft") || name.includes("正版") || name.includes("cdk")) return "/prize-assets/game.webp";
  return "/prize-assets/stickers.webp";
}

function stockMeta(item: PrizeItem) {
  const remaining = item.remaining_quantity;
  const ratio = item.total_quantity > 0 ? Math.max(0, Math.min(100, (remaining / item.total_quantity) * 100)) : 0;
  if (remaining <= 0) return { label: "补给耗尽", tone: "sold", ratio: 0 };
  if (remaining <= 3) return { label: `最后 ${remaining} 件`, tone: "low", ratio };
  return { label: `库存 ${remaining}`, tone: "ready", ratio };
}

export default function PrizePoolPage() {
  const [items, setItems] = useState<PrizeItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState("");
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const [balance, setBalance] = useState<number | null>(null);
  const [claims, setClaims] = useState<PrizeClaim[]>([]);
  const [showClaims, setShowClaims] = useState(false);
  const [selected, setSelected] = useState<PrizeItem | null>(null);
  const [buying, setBuying] = useState(false);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const { user } = useAuth();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetcher<PrizeListResp>(`/api/prizes?page=1&page_size=50${category ? `&category=${category}` : ""}`);
      setItems(data.items || []);
      setTotal(data.total);
      if (!category) {
        const counts: Record<string, number> = {};
        (data.items || []).forEach(item => { counts[item.category] = (counts[item.category] || 0) + 1; });
        setCategoryCounts(counts);
      }
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [category]);

  const loadUser = useCallback(async () => {
    if (!user) {
      setBalance(null);
      setClaims([]);
      return;
    }
    try {
      const data = await fetcher<UserBalance>("/api/user/balance");
      setBalance(data.balance);
      setClaims(data.claims || []);
    } catch {
      setBalance(null);
    }
  }, [user]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  useEffect(() => {
    const timer = window.setTimeout(() => { void loadUser(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadUser]);
  useEffect(() => {
    if (!selected) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setSelected(null); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [selected]);

  const showToast = (msg: string, ok = true) => {
    setToast({ msg, ok });
    window.setTimeout(() => setToast(null), 3000);
  };

  const handleBuy = async (prize: PrizeItem) => {
    if (!user) { showToast("请先登录后再兑换", false); return; }
    if (balance === null || balance < prize.points_price) { showToast("积分不足", false); return; }
    setBuying(true);
    try {
      const data = await fetcher<{ claim?: { claimed_code?: string; remaining_balance?: number } }>("/api/prizes/buy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prize_id: prize.id }),
      });
      showToast(`兑换成功${data.claim?.claimed_code ? ` · CDK: ${data.claim.claimed_code}` : "！"}`);
      setBalance(data.claim?.remaining_balance ?? balance - prize.points_price);
      setSelected(null);
      load();
      loadUser();
    } catch (error: unknown) {
      showToast(error instanceof Error ? error.message : "兑换失败", false);
    } finally {
      setBuying(false);
    }
  };

  const availableCount = items.filter(item => item.remaining_quantity > 0).length;
  const categoryLabel = (key: string) => CATEGORIES.find(item => item.key === key)?.label || key;

  return (
    <main className="prize-vault mc-page-enter">
      {toast && (
        <div className={`prize-toast ${toast.ok ? "is-success" : "is-error"}`} role="status">
          {toast.ok ? <CheckCircleOutlined /> : <LockOutlined />}<span>{toast.msg}</span>
        </div>
      )}

      <section className="prize-hero" aria-labelledby="prize-heading">
        <div className="prize-hero__copy">
          <div className="prize-eyebrow"><span>社区奖励</span></div>
          <h1 id="prize-heading">积分补给库</h1>
          <p>把每一次活动参与，兑换成看得见的社区纪念。限定掉落、正版游戏与实体周边，都在这里等待解锁。</p>
          <div className="prize-hero__flow" aria-label="积分兑换流程">
            <span><b>01</b> 参加活动</span><i>→</i><span><b>02</b> 赢取积分</span><i>→</i><span><b>03</b> 解锁奖励</span>
          </div>
        </div>
        <div className="prize-balance-card">
          <div className="prize-balance-card__top"><span><GoldOutlined /> 积分余额</span><i className={user ? "is-online" : ""}>{user ? "已登录" : "游客"}</i></div>
          <div className="prize-balance-card__value"><strong>{user ? (balance ?? "—") : "—"}</strong><span>积分</span></div>
          {user ? (
            <button className="prize-history-button" onClick={() => setShowClaims(value => !value)}><HistoryOutlined /> 我的兑换记录 <b>{claims.length}</b></button>
          ) : (
            <Link className="prize-history-button" href="/login"><LockOutlined /> 登录后查看积分 <b>→</b></Link>
          )}
        </div>
      </section>

      <section className="prize-status-strip" aria-label="补给库状态">
        <div><SafetyCertificateOutlined /><span>兑换保障<strong>记录全程可追踪</strong></span></div>
        <div><ThunderboltOutlined /><span>数字奖励<strong>兑换成功即发放</strong></span></div>
        <div><TrophyOutlined /><span>本季库存<strong>{availableCount} 种奖励可兑换</strong></span></div>
      </section>

      {showClaims && user && (
        <section className="prize-claims" aria-labelledby="claims-heading">
          <div className="prize-section-head">
            <div><span>PLAYER INVENTORY</span><h2 id="claims-heading">我的兑换记录</h2></div>
            <button onClick={() => setShowClaims(false)}><CloseOutlined /> 收起记录</button>
          </div>
          {claims.length === 0 ? (
            <div className="prize-claims__empty"><GiftOutlined /><span>背包还是空的，去挑一件喜欢的奖励吧。</span></div>
          ) : (
            <div className="prize-claims__list">
              {claims.map(claim => (
                <article key={claim.id}>
                  <span className="prize-claims__index">#{String(claim.id).padStart(3, "0")}</span>
                  <div><strong>{claim.prize_name}</strong><small>{new Date(claim.claimed_at).toLocaleDateString("zh-CN")}</small></div>
                  <b>−{claim.points_cost} XP</b>{claim.claimed_code && <code>{claim.claimed_code}</code>}
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="prize-catalog" aria-labelledby="catalog-heading">
        <div className="prize-section-head prize-section-head--catalog">
          <div><span>REWARD CATALOG / {String(total).padStart(2, "0")}</span><h2 id="catalog-heading">选择你的下一件收藏</h2></div>
          <p>库存会随兑换实时变化 · 图片仅作商品类别展示</p>
        </div>
        <nav className="prize-filters" aria-label="奖品分类">
          {CATEGORIES.map(item => (
            <button key={item.key} type="button" className={category === item.key ? "is-active" : ""} onClick={() => setCategory(item.key)}>
              <small>{item.code}</small><span>{item.label}</span><b>{item.key ? (categoryCounts[item.key] ?? "·") : total}</b>
            </button>
          ))}
        </nav>

        {loading ? (
          <div className="prize-system-state"><span className="prize-loader" /><b>正在读取补给库</b><small>LOADING REWARD DATA...</small></div>
        ) : items.length === 0 ? (
          <div className="prize-system-state"><GiftOutlined /><b>该分类暂时没有补给</b><small>WAITING FOR NEXT DROP</small></div>
        ) : (
          <div className="prize-grid">
            {items.map((item, index) => {
              const stock = stockMeta(item);
              const soldOut = item.remaining_quantity <= 0;
              const affordable = balance !== null && balance >= item.points_price;
              return (
                <article key={item.id} className={`prize-card ${soldOut ? "is-sold" : ""}`} onClick={() => setSelected(item)}>
                  <div className="prize-card__media">
                    <Image src={prizeImage(item)} alt={`${item.name} 商品图`} fill sizes="(max-width: 640px) 100vw, (max-width: 1100px) 50vw, 33vw" className="prize-product-image" priority={index < 3} unoptimized />
                    <div className="prize-card__media-shade" />
                    <span className={`prize-stock prize-stock--${stock.tone}`}>{stock.label}</span>
                    <span className="prize-card__category">{CATEGORY_COPY[item.category] || categoryLabel(item.category)}</span>
                  </div>
                  <div className="prize-card__body">
                    <div className="prize-card__meta"><span>{categoryLabel(item.category)}</span><b>{PRIZE_TYPE_LABEL[item.type]}</b></div>
                    <h3>{item.name}</h3><p>由 {item.sponsor || "HFUT MC 社区"} 提供</p>
                    <div className="prize-card__stockbar"><i style={{ width: `${stock.ratio}%` }} /></div>
                    <div className="prize-card__footer">
                      <div><small>兑换价格</small><strong><GoldOutlined /> {item.points_price}</strong><span>XP</span></div>
                      <button type="button" disabled={soldOut} aria-label={`兑换 ${item.name}`} onClick={event => {
                        event.stopPropagation();
                        if (!user) { showToast("请先登录后再兑换", false); return; }
                        if (!affordable) { showToast("积分不足", false); return; }
                        setSelected(item);
                      }}>
                        {soldOut ? <LockOutlined /> : <ShoppingOutlined />}{soldOut ? "已售罄" : "查看奖励"}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <footer className="prize-vault__footer"><span>HFUT MINECRAFT COMMUNITY</span><p>积分只能通过社区活动获得，无法购买或转让。</p><Link href="/points-rules">查看积分规则 →</Link></footer>

      {selected && (
        <div className="prize-modal" role="dialog" aria-modal="true" aria-labelledby="prize-modal-title" onClick={() => setSelected(null)}>
          <article className="prize-modal__panel" onClick={event => event.stopPropagation()}>
            <button className="prize-modal__close" type="button" onClick={() => setSelected(null)} aria-label="关闭详情"><CloseOutlined /></button>
            <div className="prize-modal__media">
              <Image src={prizeImage(selected)} alt={`${selected.name} 商品大图`} fill sizes="(max-width: 700px) 100vw, 48vw" className="prize-product-image" unoptimized priority />
              <div className="prize-modal__media-copy"><span>REWARD PREVIEW</span><b>#{String(selected.id).padStart(3, "0")}</b></div>
            </div>
            <div className="prize-modal__content">
              <span className="prize-modal__eyebrow">{categoryLabel(selected.category)} · {PRIZE_TYPE_LABEL[selected.type]}</span>
              <h2 id="prize-modal-title">{selected.name}</h2>
              <p>兑换后将写入你的奖励记录。数字奖励即时发放，实体奖励请留意社区管理员的领取通知。</p>
              <div className="prize-modal__price"><GoldOutlined /><strong>{selected.points_price}</strong><span>积分</span></div>
              <dl>
                <div><dt>剩余库存</dt><dd>{selected.remaining_quantity} / {selected.total_quantity}</dd></div>
                <div><dt>奖励提供</dt><dd>{selected.sponsor || "HFUT MC 社区"}</dd></div>
                <div><dt>我的积分</dt><dd className={balance !== null && balance >= selected.points_price ? "is-enough" : "is-low"}>{user ? (balance ?? "读取中") : "未登录"}</dd></div>
              </dl>
              <button className="prize-modal__redeem" type="button" disabled={selected.remaining_quantity <= 0 || buying} onClick={() => handleBuy(selected)}>
                {buying ? "正在确认兑换..." : !user ? "登录后兑换" : selected.remaining_quantity <= 0 ? "本轮补给已耗尽" : balance !== null && balance < selected.points_price ? `还差 ${selected.points_price - balance} 积分` : "确认兑换"}{!buying && <span>→</span>}
              </button>
            </div>
          </article>
        </div>
      )}
    </main>
  );
}
