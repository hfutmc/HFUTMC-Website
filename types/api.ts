// 后端 API 统一响应格式
export interface ApiResponse<T = unknown> {
  code: number;
  message: string;
  data: T;
}

// 用户角色
export type Role = "user" | "admin" | "super_admin" | "web_dev";

// 用户表
export interface User {
  id: number;
  littleskin_id: string;
  role: Role;
  created_at: string;
  updated_at: string;
}

// 成员列表项 / 详情
export interface MedalItem {
  key: string;      // 形如 "backstab:participation"（slug:rank）
  label: string;    // 形如 "背刺 2025-03-07 名次章(金)"
}

// 成员活动参与记录
export interface ActivityRecord {
  event_id: number;
  name: string;
  type?: EventType; // 活动类型，用于跳转对应分类的详情页
  signed_at: string;
}

export interface Member {
  id: number;
  user_id: number;
  littleskin_id: string;
  minecraft_username: string;
  qq_number: string;
  school: string;
  bio: string;
  tags: string[];
  avatar_url: string;
  role: Role;
  medals?: MedalItem[];            // 全部获奖勋章
  equipped_medals?: string[];      // 当前佩戴的勋章 key（最多 5 个）
  event_count?: number;            // 参与活动数
  activity_events?: ActivityRecord[]; // 参与的活动记录（详情接口返回）
}

// 认证响应
export interface AuthResp {
  token: string;
  user: User;
}

// 当前用户信息（含 profile）
export interface MeResp {
  user: User;
  profile: Member;
}

// 成员列表响应
export interface MemberListResp {
  items: Member[];
  total: number;
  page: number;
  page_size: number;
}

// 所有身份组标签
export const ALL_TAGS = [
  "运营成员",
  "技术组",
  "宣传组",
  "外联组",
  "社区管理员",
  "复原工程参与者",
  "整合包开发者",
  "小游戏主持者",
  "外校友人",
  "网站管理员",
] as const;

// 标签 -> 样式类映射
export const TAG_STYLE: Record<string, string> = {
  运营成员: "mc-tag-ops",
  技术组: "mc-tag-tech",
  宣传组: "mc-tag-promo",
  外联组: "mc-tag-external",
  社区管理员: "mc-tag-admin",
  复原工程参与者: "mc-tag-dev",
  整合包开发者: "mc-tag-dev",
  小游戏主持者: "mc-tag-tech",
  外校友人: "mc-tag-friend",
  网站管理员: "mc-tag-admin",
};

// 角色中文显示
export const ROLE_LABEL: Record<Role, string> = {
  user: "成员",
  admin: "管理员",
  super_admin: "超管",
  web_dev: "开发者",
};

// ===== 活动模块 =====
export type EventType = "weekly" | "festival" | "inter-school" | "offline" | "other";
export type EventStatus = "planning" | "ongoing" | "ended" | "interrupted";

export const EVENT_STATUS_LABEL: Record<EventStatus, string> = {
  planning: "筹划中",
  ongoing: "进行中",
  ended: "已结束",
  interrupted: "已中断",
};

export const EVENT_TYPE_LABEL: Record<EventType, string> = {
  weekly: "周常活动",
  festival: "节日活动",
  "inter-school": "多校联谊活动",
  offline: "线下活动",
  other: "其他活动",
};

export interface EventItem {
  id: number;
  title: string;
  type: EventType;
  status: EventStatus;
  host_id: number;
  host_name: string;
  reward_description: string;
  submitter: string;
  file_url: string;
  start_time: string | null;
  end_time: string | null;
  content?: string;
  image_urls?: string;
  likes: number;
  favorites: number;
  registration_count: number;
  real_registration_count?: number; // 真实报名数（不含后台手动覆盖值）
  registration_override?: number;   // 后台手动覆盖的报名数（显示 = 真实报名 + 覆盖值）
  medal_slug?: string;              // 活动勋章 slug（空 = 不发勋章），对应 public/medals/{slug}/ 下的参与章/名次章
  medal_slugs?: Record<string, string>; // 勋章分槽位设置：{participation|gold|silver|bronze: slug}，槽位为空时回退到 medal_slug
  fun_facts?: string;               // 活动趣事 JSON 数组字符串，每项 {id, text}，text 支持 @玩家名 提及
  featured?: number;                // 头条标记：1 = 分类列表页置顶为头条（卡片头部金色「头条」标签）
  ai_score?: number | null;         // AI 综合评分（0-100，最新一次），未生成为 null
}

export interface EventDetail {
  event: EventItem & {
    content: string;
    winners: string;
  };
  registration_count: number;
  winners: number[];
  players?: string[];           // 参与玩家名字列表（报名该活动的成员）
  current_registered?: boolean; // 当前用户是否已报名该活动
}

export interface EventListResp {
  items: EventItem[];
  total: number;
  page: number;
  page_size: number;
}

export interface Registration {
  id: number;
  event_id: number;
  user_id: number;
  littleskin_id: string;
  school: string;
  signed_at: string;
  event?: EventItem;
}

// ===== 服务器模块 =====
export type ServerType = "short_term" | "long_term" | "main";
export type ServerStatus = "online" | "offline" | "maintaining" | "closed";

export const SERVER_STATUS_LABEL: Record<ServerStatus, string> = {
  online: "在线",
  offline: "离线",
  maintaining: "维护中",
  closed: "已结档",
};

export const SERVER_TYPE_LABEL: Record<ServerType, string> = {
  short_term: "短期服",
  long_term: "长期服",
  main: "主服",
};

export interface ServerItem {
  id: number;
  name: string;
  type: ServerType;
  status: ServerStatus;
  address: string;
  description: string;
  version: string;
  max_players: number;
  online_count: number;
  image_url: string;
  sort_order: number;
}

// ===== 奖品模块 =====
export type PrizeType = "physical" | "digital";
export type PrizeCategory = "cape" | "postcard" | "cdk_mc" | "cdk_dungeon2" | "other";

export const PRIZE_TYPE_LABEL: Record<PrizeType, string> = {
  physical: "实物",
  digital: "虚拟CDK",
};

export const PRIZE_CATEGORY_LABEL: Record<PrizeCategory, string> = {
  cape: "披风",
  postcard: "社区明信片",
  cdk_mc: "正版CDK",
  cdk_dungeon2: "地下城2 CDK",
  other: "其他周边",
};

export interface PrizeItem {
  id: number;
  name: string;
  type: PrizeType;
  category: PrizeCategory;
  total_quantity: number;
  remaining_quantity: number;
  image_url: string;
  sponsor: string;
  points_price: number;
  cdk_codes?: string;
}

export interface PrizeClaim {
  id: number;
  user_id: number;
  event_id: number | null;
  prize_id: number;
  claimed_code: string;
  claimed_at: string;
  prize?: PrizeItem;
  event?: EventItem;
}

// ===== 活动投稿 =====
export type SubmissionStatus = "pending" | "approved" | "rejected";

export const SUBMISSION_STATUS_LABEL: Record<SubmissionStatus, string> = {
  pending: "待审核",
  approved: "已通过",
  rejected: "已驳回",
};

export interface SubmissionItem {
  id: number;
  user_id: number;
  user_name: string;
  title: string;
  content: string;
  image_url: string;
  status: SubmissionStatus;
  reviewer_id: number | null;
  review_remark: string;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SubmissionListResp {
  items: SubmissionItem[];
  total: number;
  page: number;
  page_size: number;
}

// ===== 活动评论 =====
export interface CommentItem {
  id: number;
  event_id: number;
  user_id: number;
  user_name: string;
  content: string;
  parent_id?: number;          // 0 = 顶层评论；>0 = 回复某条评论
  created_at: string;
  likes?: number;
  liked?: boolean;
  replies?: CommentItem[];     // 该顶层评论下的回复
}

export interface CommentListResp {
  items: CommentItem[];
  total: number;
}

// ===== 活动评分 =====
export interface RatingResp {
  rating: number;
  average: number;
  count: number;
}

// ===== 管理员操作日志 =====
export interface AdminLogItem {
  id: number;
  user_id: number;
  username: string;
  method: string;
  path: string;
  params: string;
  status_code: number;
  duration_ms: number;
  ip: string;
  created_at: string;
}
