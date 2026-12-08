"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";

export type SiteLanguage = "zh-CN" | "en";

interface LanguageContextValue {
  language: SiteLanguage;
  setLanguage: (language: SiteLanguage) => void;
  toggleLanguage: () => void;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);
const STORAGE_KEY = "hfut-mc-language";

// 仅翻译网站界面文本。活动名称、成员简介、评论等社区内容保持原文。
const ENGLISH_UI: Record<string, string> = {
  // Navigation and account
  "社区介绍": "Community",
  "\"合\"你一起活动集": "Event Collection",
  "\"合\"你一起活动集介绍": "About Events",
  "“合”你一起活动集": "Event Collection",
  "周常活动": "Weekly Events",
  "节日活动": "Festival Events",
  "多校联谊活动": "Intercollegiate Events",
  "多校联谊": "Intercollegiate",
  "线下活动": "Offline Events",
  "其他活动": "Other Events",
  "活动投稿": "Submit an Event",
  "成员列表": "Members",
  "积分奖励": "Rewards",
  "积分市场": "Rewards Store",
  "积分获取规则": "How to Earn Points",
  "注册": "Sign Up",
  "登录": "Log In",
  "游客": "Guest",
  "个人档案": "Profile",
  "修改密码": "Change Password",
  "积分详情": "Points",
  "管理界面": "Admin Panel",
  "登出": "Log Out",
  "返回主页": "Back to Home",
  "用户菜单": "User menu",
  "打开导航菜单": "Open navigation menu",
  "关闭导航菜单": "Close navigation menu",
  "后退": "Back",
  "前进": "Forward",
  "回到顶部": "Back to top",
  "查看合影集": "View gallery",
  "快速导航": "Quick Navigator",
  "打开快速导航": "Open quick navigator",
  "搜索页面、活动或功能…": "Search pages, events or features…",
  "搜索页面、活动或功能": "Search pages, events or features",
  "导航结果": "Navigation results",
  "探索": "Explore",
  "活动": "Events",
  "账户": "Account",
  "社区主页": "Community Home",
  "返回 HFUT MC 主世界": "Return to the HFUT MC overworld",
  "寻找社区玩家与建造者": "Find community players and builders",
  "浏览并兑换社区奖励": "Browse and redeem community rewards",
  "查看积分任务与规则": "View point missions and rules",
  "进入「合」你一起活动集": "Enter the HFUT Together event network",
  "每周固定刷新的社区玩法": "Weekly community game modes",
  "节气与节日限定企划": "Seasonal and festival projects",
  "与其他高校玩家共同联机": "Play with students from other universities",
  "校园聚会与社区面基": "Campus meetups and community gatherings",
  "实验玩法与特别企划": "Experimental modes and special projects",
  "提交你的下一场活动创意": "Submit your next event idea",
  "登录你的社区账户": "Sign in to your community account",
  "创建新的社区账户": "Create a new community account",
  "查看你的资料、身份组与勋章": "View your profile, groups and medals",
  "当前": "Current",
  "没有找到对应传送点": "No matching destination",
  "换一个关键词试试": "Try another keyword",
  "选择": "Select",
  "前往": "Open",
  "跳到主要内容": "Skip to main content",
  "正在生成世界": "Generating World",
  "加载页面资源与社区数据，请稍候": "Loading page resources and community data",

  // Footer
  "备案信息": "Registration",
  "ICP备案号：待填写": "ICP registration: pending",
  "免责声明": "Disclaimer",
  "HFUT Minecraft 社区是由以合肥工业大学学生为主的群体自发创建的社区，非校方正式社团，言行不代表学校。": "HFUT Minecraft is an independent community created mainly by students of Hefei University of Technology. It is not an official university organization and does not represent the university.",
  "本网站为非官方非盈利性质的由 Minecraft 爱好者创建与运维的网站，与 Mojang 跟 Microsoft 无关。": "This is an unofficial, non-profit website created and maintained by Minecraft fans. It is not affiliated with Mojang or Microsoft.",
  "关注我们": "Follow Us",
  "社区群": "Community QQ Group",
  "合工大MC群": "HFUT Minecraft QQ Group",
  "B站": "Bilibili",
  "QQ群": "QQ Group",
  "QQ频道": "QQ Channel",
  "抖音": "Douyin",

  // Home
  "从工大校园出发，进入一个由创造力、工程思维和热爱共同搭建的方块宇宙。": "Step out from the HFUT campus and enter a block universe built with creativity, engineering and passion.",
  "探索活动": "Explore Events",
  "认识建造者": "Meet the Builders",
  "搜索活动": "Search Events",
  "查看成员": "View Members",
  "服务器": "Servers",
  "服务器总览": "Server Overview",
  "服务器分类": "Server Categories",
  "查看在线状态与服务器分类": "See live status and server categories",
  "浏览历史": "Browsing History",
  "由合工大学生发起的 Minecraft 社区，一起玩生存、做建筑、参加联机活动。": "A Minecraft community started by HFUT students for survival, building, and multiplayer events.",
  "社区成员": "Community Members",
  "精彩活动": "Events Held",
  "服务器世界": "Server Worlds",
  "不只是游戏，": "More than a game,",
  "是我们的": "it is our ",
  "第二校园": "second campus",
  "。": ".",
  "HFUT MC 是由合工大学生玩家自发创建的非官方社区。我们在这里交流、合作，把想象变成可以走进去的世界。": "HFUT MC is an unofficial community created by HFUT players. Here we connect, collaborate and turn imagination into worlds you can walk through.",
  "从原版生存、校园复原到红石技术和小游戏赛事，无论新手还是老玩家，都能找到自己的坐标。": "From vanilla survival and campus reconstruction to redstone engineering and minigame events, every new or veteran player can find a place here.",
  "通过": "Sign in with",
  "统一身份认证，解锁服务器、活动与成员档案。": "for unified authentication and access to servers, events and member profiles.",
  "选择你的玩法": "Choose Your Playstyle",
  "四种方向，同一个世界。": "Four paths, one shared world.",
  "把每一次上线变成新的故事。": "Turn every login into a new story.",
  "原版生存": "Vanilla Survival",
  "在原版生存服中体验最纯粹的 Minecraft，挖矿、建造、探索，与社区成员共同打造属于我们的世界。": "Experience Minecraft at its purest: mine, build and explore with the community in a world we create together.",
  "建筑创作": "Creative Building",
  "复原工程与自由建筑并行，从校园复原到奇幻造景，用方块记录创意与匠心。": "Reconstruct the campus or build freely, recording creativity and craftsmanship one block at a time.",
  "红石技术": "Redstone Engineering",
  "红石爱好者交流电路设计、自动化农场与机械装置，一起把黑科技搬进游戏。": "Share circuit designs, automated farms and machinery, and bring engineering magic into the game.",
  "小游戏活动": "Minigame Events",
  "定期举办小型、中型、大型活动与小游戏派对，奖品丰厚，欢乐不断。": "Join regular events and minigame parties of every size, with prizes and plenty of fun.",
  "世界正在运行": "The World Is Live",
  "状态每 30 秒自动更新。下一格方块，等你来放。": "Status refreshes every 30 seconds. The next block is yours to place.",
  "下一位建造者，": "Will the next builder",
  "会是你吗？": "be you?",
  "浏览成员档案": "Browse Members",
  "查看近期活动": "View Recent Events",

  // Events hub and lists
  "「合」你一起": "HFUT Together",
  "活动集": "Event Network",
  "从每周固定局到跨校大企划，这里是所有公开活动的集合站。选一条路线，带上你的方块与好奇心出发。": "From weekly sessions to intercollegiate projects, this is the hub for every public event. Choose a route and bring your blocks and curiosity.",
  "浏览本周活动 →": "Browse This Week →",
  "发起一场活动": "Create an Event",
  "活动概览": "Event Overview",
  "活动分区": "Event Channels",
  "创意可能": "Creative Possibilities",
  "玩家开放": "Open to Players",
  "选择活动频道": "Choose an Event Channel",
  "每个频道都有自己的活动节奏与玩法风格": "Each channel has its own rhythm and playstyle.",
  "固定刷新、轻松上车。每周都有一场值得期待的新玩法。": "A fresh, easy-to-join game every week.",
  "把节气与节日做成方块世界里限时开放的特别企划。": "Limited-time block-world celebrations inspired by festivals and seasons.",
  "跨越校区与服务器，和其他高校玩家一起创造新故事。": "Cross campuses and servers to create new stories with players from other universities.",
  "从屏幕走到现实，面基、聚会和属于社区的真实记忆。": "Step beyond the screen for meetups and real community memories.",
  "无法被类型定义的实验玩法、突发企划与隐藏任务。": "Experimental modes, surprise projects and hidden missions beyond categories.",
  "不只做参与者。提交你的点子，把下一场活动变成现实。": "Go beyond participating: submit your idea and make the next event real.",
  "活动集由": "The event network was initiated by",
  "发起，也等待你的下一份创意。": "and is waiting for your next idea.",
  "查看积分市场 →": "View Rewards Store →",
  "每周固定开展的社区小游戏活动，按时报名即可参与。": "Weekly community minigames. Register on time and jump in.",
  "节日主题庆典活动，与成员一同欢度佳节。": "Festival-themed celebrations with the community.",
  "跨校联动，与其他高校 Minecraft 社区共同开展的活动。": "Joint events with Minecraft communities from other universities.",
  "线下聚会、面基与校园活动，记录屏幕之外的社区时刻。": "Meetups and campus activities that create memories beyond the screen.",
  "不属于以上分类的特别企划与实验玩法。": "Special projects and experimental modes outside the other categories.",
  "活动总览": "Event Overview",
  "切换活动分类": "Switch event category",
  "周常": "Weekly",
  "节日": "Festival",
  "联谊": "Campus Link",
  "线下": "Offline",
  "其他": "Other",
  "筛选活动": "Filter Events",
  "检索中": "Searching",
  "活动名": "Event Name",
  "主持人": "Host",
  "开始日期": "Start Date",
  "结束日期": "End Date",
  "按活动名搜索": "Search by event name",
  "按主持人筛选": "Filter by host",
  "重置": "Reset",
  "加载中": "Loading",
  "加载更多活动": "Load More Events",
  "移动鼠标，查看勋章反光与浮雕角度": "Move the cursor to explore the medal's reflection and relief",
  "这一页还没有新任务": "No missions here yet",
  "投稿活动 →": "Submit an Event →",
  "头条": "Featured",
  "⭐ 头条": "⭐ Featured",
  "含文件": "Files",
  "该活动包含可下载文件": "This event includes downloadable files",
  "筹划中": "Planning",
  "进行中": "Ongoing",
  "已结束": "Ended",
  "已中断": "Interrupted",
  "主持": "Host",
  "投稿": "Submitted by",
  "奖励：": "Reward:",
  "奖励": "Reward",
  "暂无奖励说明": "No reward details",
  "参与章": "Participation",
  "名次章(金)": "Gold",
  "名次章(银)": "Silver",
  "名次章(铜)": "Bronze",
  "奖励勋章": "Reward Medals",
  "含活动文件": "Event files",
  "共": "",
  "人报名": "registered",
  "报名参加": "Join Event",
  "已报名": "Registered",
  "你已报名该活动": "You are registered for this event",
  "查看详情 →": "View Details →",
  "返回周常活动列表": "Back to Weekly Events",
  "返回节日活动列表": "Back to Festival Events",
  "返回多校联谊活动列表": "Back to Intercollegiate Events",
  "返回线下活动列表": "Back to Offline Events",
  "返回其他活动列表": "Back to Other Events",
  "报名人数": "Registrations",
  "点击查看全部报名玩家": "View all registered players",
  "点击放大预览": "Click to enlarge",
  "暂无评分": "No ratings yet",
  "发表评论": "Post Comment",
  "写下你的评论...（输入 @ 可提及玩家）": "Write a comment... (type @ to mention a player)",
  "提交中...": "Submitting...",
  "评论已发表": "Comment posted",
  "确认报名": "Confirm Registration",
  "报名成功！": "Registration successful!",
  "请输入 LittleSkin 角色名": "Enter your LittleSkin character name",
  "请输入学校": "Enter your school",

  // Members
  "HFUT Minecraft 社区成员，共": "HFUT Minecraft community ·",
  "人": "members",
  "按标签筛选": "Filter by Tag",
  "全部": "All",
  "搜索 LittleSkin 角色名 / 正版 ID / QQ号": "Search LittleSkin character name / Minecraft ID / QQ",
  "搜索": "Search",
  "暂无成员数据": "No member data",
  "查看大头像": "View full avatar",
  "正版 ID:": "Minecraft ID:",
  "学校:": "School:",
  "上一页": "Previous",
  "下一页": "Next",
  "枚勋章 · 点我查看全部": "medals · view all",
  "运营成员": "Operations",
  "技术组": "Technical Team",
  "宣传组": "Media Team",
  "外联组": "Outreach Team",
  "社区管理员": "Community Admin",
  "复原工程参与者": "Reconstruction Contributor",
  "整合包开发者": "Modpack Developer",
  "小游戏主持者": "Minigame Host",
  "外校友人": "Guest from Another School",
  "网站管理员": "Website Admin",
  "成员": "Member",
  "管理员": "Admin",
  "超管": "Super Admin",
  "开发者": "Developer",

  // Reward store
  "积分补给库": "Rewards Vault",
  "把每一次活动参与，兑换成看得见的社区纪念。限定掉落、正版游戏与实体周边，都在这里等待解锁。": "Turn every event into a tangible community memory. Limited drops, Minecraft game codes and physical gear are waiting to be unlocked.",
  "积分兑换流程": "Points redemption flow",
  "参加活动": "Join Events",
  "赢取积分": "Earn Points",
  "解锁奖励": "Unlock Rewards",
  "当前可用积分": "Available Points",
  "我的兑换记录": "My Redemptions",
  "登录后同步积分": "Log in to sync points",
  "补给库状态": "Vault status",
  "兑换保障": "Protected Redemption",
  "记录全程可追踪": "Every record is traceable",
  "数字奖励": "Digital Rewards",
  "兑换成功即发放": "Delivered instantly",
  "本季库存": "Season Inventory",
  "种奖励可兑换": "rewards available",
  "收起记录": "Hide History",
  "背包还是空的，去挑一件喜欢的奖励吧。": "Your inventory is empty. Pick a reward you like.",
  "选择你的下一件收藏": "Choose Your Next Collectible",
  "库存会随兑换实时变化 · 图片仅作商品类别展示": "Stock updates in real time · Images represent product categories.",
  "奖品分类": "Reward categories",
  "全部补给": "All Rewards",
  "限定披风": "Limited Capes",
  "正版游戏": "Minecraft Game",
  "地下城": "Dungeons",
  "社区明信片": "Postcards",
  "实体周边": "Merchandise",
  "角色藏品": "Character Collectible",
  "数字库存": "Digital Stock",
  "冒险许可": "Adventure License",
  "社区纪念": "Community Keepsake",
  "实体掉落": "Physical Drop",
  "正在读取补给库": "Loading Rewards Vault",
  "该分类暂时没有补给": "No rewards in this category",
  "商品图": "Product image",
  "补给耗尽": "Out of Stock",
  "兑换价格": "Redemption Cost",
  "已售罄": "Sold Out",
  "查看奖励": "View Reward",
  "请先登录后再兑换": "Log in before redeeming",
  "积分不足": "Not enough points",
  "积分只能通过社区活动获得，无法购买或转让。": "Points can only be earned through community events and cannot be purchased or transferred.",
  "查看积分规则 →": "View Points Rules →",
  "关闭详情": "Close details",
  "兑换后将写入你的奖励记录。数字奖励即时发放，实体奖励请留意社区管理员的领取通知。": "The reward will be added to your records. Digital rewards are delivered instantly; for physical items, watch for collection instructions from an admin.",
  "积分": "Points",
  "剩余库存": "Remaining Stock",
  "奖励提供": "Provided By",
  "我的积分": "My Points",
  "读取中": "Loading",
  "未登录": "Not logged in",
  "正在确认兑换...": "Confirming redemption...",
  "登录后兑换": "Log in to redeem",
  "本轮补给已耗尽": "This reward is out of stock",
  "确认兑换": "Confirm Redemption",
  "实物": "Physical",
  "虚拟CDK": "Digital CDK",
  "披风": "Cape",
  "正版CDK": "Minecraft CDK",
  "地下城2 CDK": "Dungeons II CDK",
  "其他周边": "Other Merchandise",

  // Forms, account and common dialogs
  "注册 HFUT MC 账号": "Create an HFUT MC Account",
  "只需 LittleSkin 角色名，即可加入社区": "Join the community with only your LittleSkin character name.",
  "可以报名活动，并在报名时自动回填账号信息": "Register for events with account details filled in automatically.",
  "用于领取活动勋章以及积分，积分可兑换奖励": "Collect event medals and points, then redeem points for rewards.",
  "暴露你的其他信息（手机号和邮箱）": "Expose other personal information such as your phone number or email.",
  "注册后会怎么样？": "What happens after signing up?",
  "自动获取角色头像和模型用于展示": "Your character avatar and model are loaded automatically.",
  "注册不会怎么样？": "What will not happen?",
  "暴露你的密码（哈希加盐加密，只允许单向匹配，超管也看不到）": "We will not expose your password. It is salted and hashed, and cannot be viewed even by administrators.",
  "让 Mojang 移除 Herobrine": "This will not make Mojang remove Herobrine.",
  "LittleSkin 角色名": "LittleSkin Character Name",
  "学校": "School",
  "用于活动报名时快速回填": "Used to autofill event registrations.",
  "确认密码": "Confirm Password",
  "QQ 号": "QQ Number",
  "（选填）": "(optional)",
  "个人简介": "Bio",
  "用于发放奖励时联系你": "Used to contact you about rewards",
  "简单介绍一下自己，例如喜欢的玩法、入坑时间……": "Introduce yourself, such as your favorite playstyle or when you started playing...",
  "已有账号？": "Already have an account?",
  "去登录": "Log in",
  "LittleSkin 角色名长度需在 2-64 字符之间": "LittleSkin character name must be 2–64 characters.",
  "学校为必填项（用于活动报名时快速回填）": "School is required for event registration autofill.",
  "密码长度需在 6-64 位之间": "Password must be 6–64 characters.",
  "两次输入的密码不一致": "The passwords do not match.",
  "登 录": "Log In",
  "密码": "Password",
  "请输入密码": "Enter your password",
  "以游客身份访问": "Continue as Guest",
  "没有账号？": "No account?",
  "点我注册": "Sign up",
  "登录失败": "Login failed",
  "注册失败": "Registration failed",
  "注册中...": "Signing up...",
  "注册并登录": "Sign Up and Log In",
  "显示密码": "Show password",
  "隐藏密码": "Hide password",
  "再次输入密码": "Confirm password",
  "至少 6 位": "At least 6 characters",
  "在读学校": "School",
  "例如：合肥工业大学": "Example: Hefei University of Technology",
  "例如：Steve_2033": "Example: Steve_2033",
  "你的 LittleSkin 角色名": "Your LittleSkin character name",
  "你的游戏ID": "Your Minecraft ID",
  "你的QQ号": "Your QQ number",
  "介绍一下你自己吧": "Tell us about yourself",
  "保存修改": "Save Changes",
  "保存中...": "Saving...",
  "资料已更新！": "Profile updated!",
  "活动名称": "Event Name",
  "给你的活动起个名字吧": "Give your event a name",
  "描述你的活动玩法、规则和预期奖励": "Describe the gameplay, rules and expected rewards",
  "提交投稿": "Submit Event",
  "选择勋章图片": "Choose Medal Image",
  "勋章预览": "Medal Preview",
  "重新选择": "Choose Again",
  "上传中...": "Uploading...",
  "关闭": "Close",
  "取消": "Cancel",
  "确认": "Confirm",
  "保存": "Save",
  "删除": "Delete",
  "编辑": "Edit",
  "新增": "Add",
  "成功": "Success",
  "失败": "Failed",
  "加载失败": "Failed to load",
  "操作失败": "Operation failed",
  "提交失败": "Submission failed",
  "保存失败": "Failed to save",
  "上传失败": "Upload failed",
  "未知": "Unknown",
  "无": "None",
  "暂无": "None",
  "处理中…": "Processing...",
  "处理中...": "Processing...",
  "确认修改": "Confirm Change",
  "请输入当前密码": "Enter current password",
  "请输入新密码": "Enter a new password",
  "再次输入新密码": "Enter the new password again",
  "关闭勋章预览": "Close medal preview",
  "关闭 (Esc)": "Close (Esc)",
  "上一张": "Previous",
  "下一张": "Next",
  "下载皮肤": "Download Skin",
  "下载皮肤 PNG": "Download Skin PNG",
  "暂无皮肤": "No skin available",
  "上传进度": "Upload Progress",
  "上传中": "Uploading",
  "暂停中": "Paused",
  "冰糖问答": "Ask Bingtang",
  "问冰糖任何问题...": "Ask Bingtang anything...",
  "发送": "Send",
  "收起": "Collapse",
  "展开": "Expand",
  "复制回答": "Copy answer",
  "⧉ 复制": "⧉ Copy",

  // Servers and admin basics
  "在线": "Online",
  "离线": "Offline",
  "维护中": "Maintenance",
  "已结档": "Archived",
  "短期服": "Short-term Server",
  "长期服": "Long-term Server",
  "主服": "Main Server",
  "版本:": "Version:",
  "在线人数:": "Online players:",
  "最大人数:": "Capacity:",
  "复制": "Copy",
  "复制地址": "Copy address",
  "已复制": "Copied",
  "地图预览": "Map Preview",
  "活动服务器": "Event Server",
  "查询中...": "Checking...",
  "离线 / 未开启（请稍后再试）": "Offline / not started (please try again later)",
  "状态获取失败": "Failed to load status",
  "标签管理": "Tag Management",
  "冰糖调教": "Bingtang AI",
  "操作日志": "Audit Log",
  "成员管理": "Member Management",
  "合影轮播": "Gallery",
  "活动管理": "Event Management",
  "审核": "Moderation",
  "投稿管理": "Submissions",
  "文件上传": "File Uploads",
  "站点设置": "Site Settings",
  "资产管理": "Asset Management",
  "新增活动": "Add Event",
  "新增成员": "Add Member",
  "新增奖品": "Add Reward",
  "待审核": "Pending",
  "已通过": "Approved",
  "已驳回": "Rejected",
  "驳回": "Reject",
  "欢迎加入 HFUT MC 社区": "Welcome to the HFUT MC Community",
  "按自己的节奏熟悉网站；引导只提供建议，不会强制你进行任何操作。": "Explore at your own pace. This guide only offers suggestions and never forces an action.",
  "稍后再说 ×": "Maybe Later ×",
  "完善玩家档案": "Complete Your Player Profile",
  "填写正版角色名、QQ 号，并至少选择一个身份组": "Add your Minecraft name, QQ number, and at least one identity group.",
  "更换自定义头像": "Choose a Custom Avatar",
  "上传并裁剪一张你喜欢的头像": "Upload and crop an avatar you like.",
  "报名一次活动": "Register for an Event",
  "选择感兴趣的活动完成报名": "Pick an event you like and register.",
  "完成一次积分兑换": "Redeem Points Once",
  "前往积分市场，用积分兑换一份奖励": "Visit the rewards store and redeem a reward with points.",
  "新手引导": "New Player Guide",
};

const DYNAMIC_TRANSLATIONS: Array<[RegExp, (...parts: string[]) => string]> = [
  [/^HFUT Minecraft 社区成员，共\s*(\d+)\s*人$/, (count) => `HFUT Minecraft community · ${count} members`],
  [/^共\s*(\d+)\s*人报名$/, (count) => `${count} registered`],
  [/^参与\s*(\d+)\s*个活动$/, (count) => `${count} events joined`],
  [/^(\d+)\s*枚勋章 · 点我查看全部$/, (count) => `${count} medals · view all`],
  [/^(\d+)\s*项结果$/, (count) => `${count} results`],
  [/^(\d+)\s*个条件$/, (count) => `${count} filters`],
  [/^数据已同步 ·\s*(\d+)\s*EVENTS$/, (count) => `Data synced · ${count} EVENTS`],
  [/^最后\s*(\d+)\s*件$/, (count) => `Last ${count}`],
  [/^库存\s*(\d+)$/, (count) => `${count} in stock`],
  [/^(\d+)\s*种奖励可兑换$/, (count) => `${count} rewards available`],
  [/^还差\s*(\d+)\s*积分$/, (count) => `${count} more points needed`],
  [/^由\s*(.+)\s*提供$/, (name) => `Provided by ${name}`],
  [/^第\s*(\d+)\s*\/\s*(\d+)\s*页$/, (page, total) => `Page ${page} / ${total}`],
  [/^(\d+)\s*\/\s*(\d+)\s*已完成$/, (done, total) => `${done} / ${total} completed`],
  [/^全程可获得\s*(\d+)\s*积分$/, (points) => `${points} points available`],
  [/^\+(\d+)\s*积分$/, (points) => `+${points} pts`],
];

const textOriginals = new WeakMap<Text, string>();
const attributeOriginals = new WeakMap<Element, Map<string, string>>();
const TRANSLATABLE_ATTRIBUTES = ["aria-label", "placeholder", "title"] as const;
const SKIP_ELEMENT_SELECTOR = "script, style, noscript, code, pre, [data-no-translate], [contenteditable='true']";
const SKIP_TEXT_SELECTOR = `${SKIP_ELEMENT_SELECTOR}, textarea`;

function hasChinese(value: string) {
  return /[\u3400-\u9fff]/.test(value);
}

function translateValue(value: string) {
  const match = value.match(/^(\s*)([\s\S]*?)(\s*)$/);
  if (!match) return value;
  const [, leading, body, trailing] = match;
  if (!body) return value;

  const exact = ENGLISH_UI[body];
  if (exact !== undefined) return `${leading}${exact}${trailing}`;
  if (!hasChinese(body)) return value;

  for (const [pattern, formatter] of DYNAMIC_TRANSLATIONS) {
    const dynamicMatch = body.match(pattern);
    if (dynamicMatch) return `${leading}${formatter(...dynamicMatch.slice(1))}${trailing}`;
  }
  return value;
}

function translateNodeValue(node: Text, value: string) {
  const match = value.match(/^(\s*)([\s\S]*?)(\s*)$/);
  if (match?.[2] === "通过" && node.parentElement?.closest("button")) {
    return `${match[1]}Approve${match[3]}`;
  }
  return translateValue(value);
}

function shouldSkipText(node: Node) {
  const element = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
  return Boolean(element?.closest(SKIP_TEXT_SELECTOR));
}

function shouldSkipElement(element: Element) {
  return Boolean(element.closest(SKIP_ELEMENT_SELECTOR));
}

function updateTextNode(node: Text, language: SiteLanguage) {
  if (shouldSkipText(node)) return;
  const current = node.nodeValue ?? "";
  const stored = textOriginals.get(node);

  if (language === "zh-CN") {
    if (stored !== undefined && current !== stored) node.nodeValue = stored;
    return;
  }

  if (stored !== undefined) {
    const expected = translateNodeValue(node, stored);
    if (current === expected) return;
    // React 或异步请求更新了中文内容时，以新内容作为原文重新翻译。
    const translated = translateNodeValue(node, current);
    if (translated !== current) {
      textOriginals.set(node, current);
      node.nodeValue = translated;
    }
    return;
  }

  const translated = translateNodeValue(node, current);
  if (translated === current) return;
  textOriginals.set(node, current);
  node.nodeValue = translated;
}

function updateAttributes(element: Element, language: SiteLanguage) {
  if (shouldSkipElement(element)) return;
  let originals = attributeOriginals.get(element);

  for (const attribute of TRANSLATABLE_ATTRIBUTES) {
    const current = element.getAttribute(attribute);
    if (current === null) continue;
    const stored = originals?.get(attribute);

    if (language === "zh-CN") {
      if (stored !== undefined && current !== stored) element.setAttribute(attribute, stored);
      continue;
    }

    if (stored !== undefined && current === translateValue(stored)) continue;
    if (!hasChinese(current)) continue;

    if (!originals) {
      originals = new Map<string, string>();
      attributeOriginals.set(element, originals);
    }
    originals.set(attribute, current);
    const translated = translateValue(current);
    if (translated !== current) element.setAttribute(attribute, translated);
  }
}

function translateTree(root: Node, language: SiteLanguage) {
  if (root.nodeType === Node.TEXT_NODE) {
    updateTextNode(root as Text, language);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE) return;

  const element = root as Element;
  if (shouldSkipElement(element)) return;
  updateAttributes(element, language);
  element.querySelectorAll("*").forEach((child) => updateAttributes(child, language));

  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let textNode = walker.nextNode();
  while (textNode) {
    updateTextNode(textNode as Text, language);
    textNode = walker.nextNode();
  }
}

function GlobalInterfaceTranslator({ language, enabled = true }: { language: SiteLanguage; enabled?: boolean }) {
  useEffect(() => {
    translateTree(document.body, language);
    if (!enabled) return;

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === "characterData") {
          updateTextNode(mutation.target as Text, language);
        } else if (mutation.type === "attributes") {
          updateAttributes(mutation.target as Element, language);
        } else {
          mutation.addedNodes.forEach((node) => translateTree(node, language));
        }
      }
    });

    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...TRANSLATABLE_ATTRIBUTES],
    });
    return () => observer.disconnect();
  }, [enabled, language]);

  return null;
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [language, setLanguageState] = useState<SiteLanguage>("zh-CN");
  const isAdminRoute = pathname.startsWith("/admin");
  const effectiveLanguage: SiteLanguage = isAdminRoute ? "zh-CN" : language;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "en" || saved === "zh-CN") setLanguageState(saved);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const setLanguage = useCallback((nextLanguage: SiteLanguage) => {
    setLanguageState(nextLanguage);
    window.localStorage.setItem(STORAGE_KEY, nextLanguage);
    document.cookie = `${STORAGE_KEY}=${nextLanguage}; Max-Age=31536000; Path=/; SameSite=Lax`;
  }, []);

  const toggleLanguage = useCallback(() => {
    setLanguage(language === "zh-CN" ? "en" : "zh-CN");
  }, [language, setLanguage]);

  useEffect(() => {
    document.documentElement.lang = effectiveLanguage;
  }, [effectiveLanguage]);

  const value = useMemo(
    () => ({ language: effectiveLanguage, setLanguage, toggleLanguage }),
    [effectiveLanguage, setLanguage, toggleLanguage],
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}
      <GlobalInterfaceTranslator language={effectiveLanguage} enabled={!isAdminRoute} />
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("useLanguage must be used inside LanguageProvider");
  return context;
}
