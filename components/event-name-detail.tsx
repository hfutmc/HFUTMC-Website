"use client";

import { useState, useEffect } from "react";
import { CloseOutlined, LikeOutlined, PaperClipOutlined, TeamOutlined } from "@ant-design/icons";
import Link from "next/link";
import dynamic from "next/dynamic";
import { fetcher } from "@/lib";
import { EVENT_STATUS_LABEL } from "@/types";
import { statusColor, formatEventTime, parseEventFiles } from "@/lib/event-helpers";
import { PlayerChip } from "@/components/player-chip";
import { MedalIcon } from "@/components/medal-icon";
import { MentionText } from "@/components/mention-text";
import { MarkdownView } from "@/lib/markdown-view";
import { RatingPanel } from "@/components/event-rating-panel";
import { CommentPanel } from "@/components/event-comment-panel";
import { EventAiScore } from "@/components/event-ai-score";
import { getMemberNames } from "@/lib/members";
import type { EventDetail, EventStatus } from "@/types";

// 勋章预览模态框：点击勋章时才加载对应 chunk
const MedalPreviewModal = dynamic(() => import("@/components/medal-preview-modal").then((m) => m.MedalPreviewModal), { ssr: false });

// 报名已转移到列表预览界面，此处不再引入报名弹窗

interface Props {
  detail: EventDetail;
  backHref: string; // 返回列表链接
  backLabel: string; // 返回文案
}

/** 活动详情页（按活动名动态路由）：展示活动内容/合影/参与玩家/趣事 + 文件下载，报名/评分/评论已移至列表预览 */
export function EventNameDetail({ detail: initialDetail, backHref, backLabel }: Props) {
  const [detail, setDetail] = useState<EventDetail>(initialDetail);
  const [liked, setLiked] = useState(false);
  const [showFileMenu, setShowFileMenu] = useState(false);
  // 当前点击的勋章预览（medalKey + 名称），非空时弹出模态框
  const [medalPreview, setMedalPreview] = useState<{ key: string; title: string } | null>(null);
  // 报名玩家弹窗开关（点击"报名人数"打开）
  const [showPlayers, setShowPlayers] = useState(false);
  // 合影全屏预览：当前预览的照片索引（null = 未打开）
  const [photoPreview, setPhotoPreview] = useState<number | null>(null);
  // 注册成员名单（供趣事 @提及 渲染玩家资料组件）
  const [memberNames, setMemberNames] = useState<Set<string>>(new Set());

  const event = detail.event;
  const files = parseEventFiles(event.file_url);

  // 活动合影图片
  let photos: string[] = [];
  try { photos = JSON.parse((event as any).image_urls || "[]"); } catch { photos = []; }

  // 活动趣事（JSON 数组 [{id, text}]）
  let facts: { id: number; text: string }[] = [];
  try { facts = JSON.parse((event as any).fun_facts || "[]"); } catch { facts = []; }

  // 参与玩家
  const players = detail.players || [];

  useEffect(() => {
    getMemberNames().then(setMemberNames);
  }, []);

  async function doLike() {
    if (liked) return;
    try {
      await fetcher(`/api/events/${event.id}/like`, { method: "POST" });
      setLiked(true);
      setDetail({ ...detail, event: { ...detail.event, likes: detail.event.likes + 1 } });
    } catch {}
  }

  return (
    <div className="mx-auto max-w-[88rem] p-6">
      <Link href={backHref} className="mc-title mb-4 inline-block text-base text-mc-text-light hover:text-mc-text">
        ← {backLabel}
      </Link>

      <article className="mc-panel p-8">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="mc-title text-2xl text-mc-text">{event.title}</h1>
          <span className="mc-tag text-sm" style={{ backgroundColor: statusColor(event.status) }}>
            {EVENT_STATUS_LABEL[event.status as EventStatus]}
          </span>
        </div>

        <dl className="mt-4 grid grid-cols-1 gap-4 text-base text-mc-text-light sm:grid-cols-2">
          <div>
            <dt className="mc-title inline text-base text-mc-text">主持者：</dt>
            <dd className="inline">
              <PlayerChip player={event.host_name} size={26} nameClass="text-base" />
            </dd>
          </div>
          <div>
            <dt className="mc-title inline text-base text-mc-text">投稿人：</dt>
            <dd className="inline">
              <PlayerChip player={event.submitter} size={26} nameClass="text-base" />
            </dd>
          </div>
          <div>
            <dt className="mc-title inline text-base text-mc-text">活动奖励：</dt>
            <dd className="inline">{event.reward_description || "—"}</dd>
            {event.medal_slug && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {([
                  ["participation", "参与章"],
                  ["gold", "名次章(金)"],
                  ["silver", "名次章(银)"],
                  ["bronze", "名次章(铜)"],
                ] as const).map(([rank, rankTitle]) => (
                  <button
                    key={rank}
                    type="button"
                    title={`查看${rankTitle}`}
                    onClick={() => setMedalPreview({ key: `${event.medal_slug}:${rank}`, title: rankTitle })}
                    className="transition-transform hover:scale-110 active:scale-95"
                  >
                    <MedalIcon medalKey={`${event.medal_slug}:${rank}`} title={rankTitle} size={44} />
                  </button>
                ))}
                <span className="text-sm text-mc-text-light">本活动可获得勋章</span>
              </div>
            )}
          </div>
          <div>
            <dt className="mc-title inline text-base text-mc-text">报名人数：</dt>
            <dd className="mt-1.5 inline-block">
              {/* 凸显：绿色按钮样式，点击总览全部报名玩家 */}
              <button
                type="button"
                onClick={() => setShowPlayers(true)}
                className="mc-btn text-sm"
                title="点击查看全部报名玩家"
              >
                <TeamOutlined /> 共 {detail.registration_count} 人报名
              </button>
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="mc-title inline text-base text-mc-text">时间范围：</dt>
            <dd className="inline">{formatEventTime(event.start_time, true)} ~ {formatEventTime(event.end_time, true)}</dd>
          </div>
        </dl>

        <div className="mc-divider my-5" />

        {/* AI 综合评分（由评论样本生成，未生成时自动隐藏） */}
        <EventAiScore eventId={event.id} />

        {/* 操作行：评分 / 点赞（报名在列表预览界面；评论在下方评论区；收藏入口已移除） */}
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <RatingPanel eventId={event.id} />
          <button className={`mc-btn mc-btn-dark text-sm ${liked ? "opacity-50" : ""}`} onClick={doLike} disabled={liked}><LikeOutlined /> 点赞 {event.likes}</button>
        </div>

        {/* 活动文件：按钮交互，点击展开文件列表（即使暂无文件也常驻显示，方便发现入口） */}
        <div className="mb-5">
          <button
            className="mc-btn mc-btn-dark text-sm"
            disabled={files.length === 0}
            onClick={() => setShowFileMenu((v) => !v)}
          >
            <PaperClipOutlined /> 下载活动文件（{files.length}）{files.length > 0 ? (showFileMenu ? "▲" : "▼") : ""}
          </button>
          {files.length === 0 && (
            <p className="mt-2 text-sm text-mc-text-light">该活动暂未提供下载文件，请留意后续公告</p>
          )}
          {showFileMenu && files.length > 0 && (
            <ul className="mc-panel mt-2 w-full max-w-md space-y-1 p-2" style={{ background: "var(--mc-bg-panel)" }}>
              {files.map((f, i) => (
                <li key={`${f.url}-${i}`}>
                  <a
                    href={f.url}
                    target="_blank"
                    rel="noreferrer"
                    className="block truncate px-3 py-2 text-xs text-mc-text transition-colors duration-100 hover:bg-mc-green-light/50 hover:text-mc-green-darker"
                    title={f.url}
                  >
                    <PaperClipOutlined /> {f.name}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* 活动说明：独立小面板，Markdown 渲染（支持 **加粗**、列表、链接、表格等 + @玩家名 提及转站内链接） */}
        <section className="mb-5">
          <h3 className="mc-title mb-2 text-xl text-mc-text">活动说明</h3>
          <div className="mc-panel p-4">
            {event.content ? (
              <MarkdownView
                text={event.content}
                memberNames={memberNames}
                className="md-body text-base leading-relaxed text-mc-text-light"
              />
            ) : (
              <p className="text-base text-mc-text-light">暂无详细说明</p>
            )}
          </div>
        </section>

        {/* 评论区（主要展示区；登录且报名该活动的玩家可评论/回复） */}
        <section id="event-comments" className="mb-5 scroll-mt-20">
          <CommentPanel eventId={event.id} registered={detail.current_registered ?? false} registerHref={backHref} />
        </section>

        {/* 活动合影图片：点击任意照片全屏预览 */}
        {photos.length > 0 && (
          <section className="mb-5">
            <h3 className="mc-title mb-2 text-base text-mc-text">活动合影</h3>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
              {photos.map((url, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setPhotoPreview(i)}
                  className="mc-panel relative aspect-video w-full cursor-zoom-in overflow-hidden transition-transform duration-150 hover:scale-[1.02] focus:outline-none"
                  title="点击放大预览"
                >
                  <img
                    src={url}
                    alt={`活动合影 ${i + 1}`}
                    loading="lazy"
                    decoding="async"
                    className="absolute inset-0 h-full w-full object-cover"
                    onError={(e) => {
                      // 图片加载失败时隐藏整个卡片，避免留下空盒子
                      (e.target as HTMLImageElement).parentElement?.style.setProperty("display", "none");
                    }}
                  />
                </button>
              ))}
            </div>
          </section>
        )}

        {/* 活动趣事（支持 @玩家名 提及 → 渲染为玩家资料组件） */}
        {facts.length > 0 && (
          <section>
            <h3 className="mc-title mb-2 text-base text-mc-text">活动趣事</h3>
            <ul className="space-y-2">
              {facts.map((f) => (
                <li key={f.id} className="mc-panel p-3 text-base text-mc-text-light">
                  <MentionText text={f.text} memberNames={memberNames} size={20} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </article>

      {/* 勋章预览模态框 */}
      {medalPreview && (
        <MedalPreviewModal
          medalKey={medalPreview.key}
          title={medalPreview.title}
          onClose={() => setMedalPreview(null)}
        />
      )}

      {/* 报名玩家弹窗：点击"报名人数"打开，总览全部报名玩家（玩家资料组件，点击跳转资料页） */}
      {showPlayers && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center p-4"
          style={{ backgroundColor: "rgba(0,0,0,0.55)" }}
          onClick={() => setShowPlayers(false)}
        >
          <div
            className="mc-panel w-full max-w-xl p-5"
            style={{ background: "var(--mc-bg-panel)", borderColor: "var(--mc-text)", maxHeight: "75vh", overflowY: "auto" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="mc-title text-base text-mc-text"><TeamOutlined /> 报名玩家（{players.length}）</h3>
              <button type="button" className="mc-btn mc-btn-stone text-sm" onClick={() => setShowPlayers(false)}>
                关闭
              </button>
            </div>
            {players.length === 0 ? (
              <p className="text-base text-mc-text-light">暂无玩家报名</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {players.map((name) => (
                  <PlayerChip key={name} player={name} size={28} nameClass="text-sm" />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 合影全屏预览：点击任意照片打开；支持左右切换与关闭 */}
      {photoPreview !== null && photos[photoPreview] && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center"
          style={{ backgroundColor: "rgba(0,0,0,0.88)" }}
          onClick={() => setPhotoPreview(null)}
        >
          <button
            type="button"
            className="absolute right-4 top-4 rounded px-3 py-1.5 text-lg text-white transition-colors hover:bg-white/20"
            onClick={() => setPhotoPreview(null)}
          >
            <CloseOutlined /> 关闭
          </button>
          {photos.length > 1 && (
            <>
              <button
                type="button"
                className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full px-4 py-2 text-4xl text-white transition-colors hover:bg-white/20"
                onClick={(e) => { e.stopPropagation(); setPhotoPreview((photoPreview - 1 + photos.length) % photos.length); }}
              >
                ‹
              </button>
              <button
                type="button"
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full px-4 py-2 text-4xl text-white transition-colors hover:bg-white/20"
                onClick={(e) => { e.stopPropagation(); setPhotoPreview((photoPreview + 1) % photos.length); }}
              >
                ›
              </button>
            </>
          )}
          <img
            src={photos[photoPreview]}
            alt={`活动合影 ${photoPreview + 1}`}
            className="max-h-[85vh] max-w-[92vw] rounded object-contain"
            onClick={(e) => e.stopPropagation()}
          />
          <span className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded bg-black/60 px-3 py-1 text-sm text-white">
            {photoPreview + 1} / {photos.length}
          </span>
        </div>
      )}
    </div>
  );
}
