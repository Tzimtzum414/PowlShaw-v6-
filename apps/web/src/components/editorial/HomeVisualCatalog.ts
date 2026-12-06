/** Locked Primary Tower Asset (`α · Coaxial Vermilion 3D 1:1 Master`, `908×970` 1x / `1816×1940` 2x / `2724×2910` 3x) */
export const PRIMARY_TOWER_PLATE = {
  id: "tower-alpha",
  daySrc: "/plates/tower/tower-alpha-day.webp",
  daySrc1x: "/plates/tower/tower-alpha-day-1x.webp",
  daySrc3x: "/plates/tower/tower-alpha-day-3x.webp",
  nightSrc: "/plates/tower/tower-alpha-night.webp",
  nightSrc1x: "/plates/tower/tower-alpha-night-1x.webp",
  nightSrc3x: "/plates/tower/tower-alpha-night-3x.webp",
  width: 1816,
  height: 1940,
} as const;

export interface HomeRecentWorkSample {
  indexLabel: string;
  slug: string;
  title: string;
  author: string;
  words: number;
  motifTag: string;
  dateLabel: string;
  isFinalist?: boolean;
}

/** Realistic V6 editorial index sample (`09 §2.2`: zero track icons from 10th edition, quiet Kai `motif_tag` at row tail) */
export const HOME_RECENT_WORKS: ReadonlyArray<HomeRecentWorkSample> = [
  {
    indexLabel: "01",
    slug: "inverted-tower-clockwork",
    title: "倒悬的观测站与第七次涨潮",
    author: "林汐",
    words: 14280,
    motifTag: "铁塔 · 潮汐",
    dateLabel: "11-28",
    isFinalist: true,
  },
  {
    indexLabel: "02",
    slug: "salt-glass-letters",
    title: "寄往白鸟河滩的盐渍来信",
    author: "陈微尘",
    words: 9840,
    motifTag: "书简 · 寒雾",
    dateLabel: "11-26",
  },
  {
    indexLabel: "03",
    slug: "clockmaker-without-hands",
    title: "没有指针的钟表匠学徒",
    author: "沈南乔",
    words: 18650,
    motifTag: "齿轮 · 失忆",
    dateLabel: "11-24",
    isFinalist: true,
  },
  {
    indexLabel: "04",
    slug: "winter-greenhouse-taxonomy",
    title: "冬日温室里的伪造标本目录",
    author: "顾折枝",
    words: 11320,
    motifTag: "压叶 · 博物",
    dateLabel: "11-21",
  },
  {
    indexLabel: "05",
    slug: "paper-bridge-over-fog",
    title: "雾中吊桥与第三十七号渡口",
    author: "陆未明",
    words: 16400,
    motifTag: "拱廊 · 渡船",
    dateLabel: "11-19",
  },
  {
    indexLabel: "06",
    slug: "library-of-unwritten-footnotes",
    title: "未曾写下的脚注馆",
    author: "周青瓷",
    words: 8790,
    motifTag: "书堆 · 梦境",
    dateLabel: "11-17",
  },
  {
    indexLabel: "07",
    slug: "nocturne-for-enceladus",
    title: "土卫二冰羽下的低声夜曲",
    author: "江遥",
    words: 13150,
    motifTag: "星渊 · 远航",
    dateLabel: "11-15",
  },
  {
    indexLabel: "08",
    slug: "crimson-curtain-rehearsal",
    title: "空剧场排练厅的最后一场雪",
    author: "白露",
    words: 10940,
    motifTag: "幕布 · 独白",
    dateLabel: "11-12",
  },
  {
    indexLabel: "09",
    slug: "red-thread-cartography",
    title: "以红丝缝补海岸线的人",
    author: "许砚",
    words: 15210,
    motifTag: "海图 · 归途",
    dateLabel: "11-09",
  },
  {
    indexLabel: "10",
    slug: "kiln-fire-at-dawn",
    title: "拂晓开窑前的四十分钟",
    author: "唐照",
    words: 7630,
    motifTag: "窑火 · 素瓷",
    dateLabel: "11-06",
  },
];

export const HOME_CHRONICLE_EDITIONS: ReadonlyArray<{
  label: string;
  code: string;
  href: string;
  active?: boolean;
}> = [
  { label: "第十届", code: "10th", href: "/powlshaw?edition=10", active: true },
  { label: "第九届", code: "9th", href: "/powlshaw?edition=9" },
  { label: "第八届", code: "8th", href: "/powlshaw?edition=8" },
  { label: "第七届", code: "7th", href: "/powlshaw?edition=7" },
  { label: "第六届", code: "6th", href: "/powlshaw?edition=6" },
  { label: "第五届", code: "5th", href: "/powlshaw?edition=5" },
  { label: "第四届", code: "4th", href: "/powlshaw?edition=4" },
  { label: "第三届", code: "3rd", href: "/powlshaw?edition=3" },
  { label: "第二届", code: "2nd", href: "/powlshaw?edition=2" },
  { label: "第一届", code: "1st", href: "/powlshaw?edition=1" },
];

export const HOME_BULLETINS = [
  {
    id: "b-01",
    date: "2026-12-01",
    pinned: true,
    headline: "第十届破晓正赛终轮截稿与评议展卷开启公告",
    detail:
      "本届正赛自第 10 届起正式取消「科幻 / 奇幻」硬二分赛道，全卷归入无分类文学主卷，作者可于上传时自拟风物轻签。终轮评议采用双模态展卷与书评读本，评委提交前默认折叠同僚评议以保独立观感。",
  },
  {
    id: "b-02",
    date: "2026-11-22",
    pinned: false,
    headline: "冬活「白鸟过河滩」共读书目与慢读防剧透锁启用说明",
    detail:
      "本期共读阅读室默认采用单栏黄金书页与覆盖式目录/便笺抽屉，段末气泡以 20px 无框微红圆滴呈现。报名慢读的成员自动受双分支防剧透 SQL 保护，仅可见自己已读章节前的讨论。",
  },
  {
    id: "b-03",
    date: "2026-11-10",
    pinned: false,
    headline: "破晓 V6.0 四套素纸基底与空房间明信片工坊开放试用",
    detail:
      "点击顶栏右侧日蚀双环按钮，可在「宣白月晕 / 冷素瓷白 / 破晓玉白 / 极白画廊」及对应四套夜间温润墨砚间零跳变切换；空房间现支持四轴正交标本拼贴、和纸明信片 PNG 导出与无库 URL Hash 分享。",
  },
] as const;
