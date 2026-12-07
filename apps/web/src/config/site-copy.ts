import {
  isCopyOverrideKey,
  MAX_COPY_OVERRIDE_LENGTH,
  PROLOGUE_EPIGRAPH_LEAD,
  type CopyOverrideKey,
  type CopyOverridesMap,
  type DotLeafPaths,
  type SiteCopyCatalog,
} from "@powlshaw/contracts";

/**
 * D66 / V6 门廊扉页初始随机短句抽取池（12 句「哦，对了，……」双墨阶种子句，霞鹜文楷正体，双行 2 --lh 内从容折行）。
 * 运行时优先读取 `site_settings['prologue.epigraph_pool']`，为空或未初始化时回退至此池。
 */
export const DEFAULT_EPIGRAPH_POOL = Object.freeze([
  `${PROLOGUE_EPIGRAPH_LEAD}长夜尚未退尽之前，总有人先在素纸上拨亮一豆灯火。`,
  `${PROLOGUE_EPIGRAPH_LEAD}我们在虚构的星图里辨认潮汐，也为旧年的雪命名归途。`,
  `${PROLOGUE_EPIGRAPH_LEAD}字句如晨雾初散时的飞鸟，掠过纸页便留下了刻度。`,
  `${PROLOGUE_EPIGRAPH_LEAD}自二零一七年起收进折页的故事，翻开时仍有初稿微温的墨香。`,
  `${PROLOGUE_EPIGRAPH_LEAD}每一篇未署名的来稿，都是一封寄往未知岸线的瓶中信。`,
  `${PROLOGUE_EPIGRAPH_LEAD}白昼将喧嚣归还街巷，夜灯把未写完的宇宙留给书桌。`,
  `${PROLOGUE_EPIGRAPH_LEAD}不必追问风从哪一页吹起，展卷之人自会听见回响。`,
  `${PROLOGUE_EPIGRAPH_LEAD}有人用刻度尺描摹星轨，有人在页边记下一瞬的微光。`,
  `${PROLOGUE_EPIGRAPH_LEAD}旧事与新篇并排安放，像冬夜屋檐下次第结成的冰棱。`,
  `${PROLOGUE_EPIGRAPH_LEAD}故事并非为了抵达终局，而是让同行者在途中彼此认出。`,
  `${PROLOGUE_EPIGRAPH_LEAD}当钟摆停在破晓前的一刻，万物都还保有尚未定型的名字。`,
  `${PROLOGUE_EPIGRAPH_LEAD}纸页很轻，却足以承住一整季的雨水、星辰与长谈。`,
] as const);

/**
 * 默认门廊隐藏音轨资源键（`01 §5.1`、`09 §2.1`）：
 * 仓库尚未置入音频文件前保持 `null`，防止请求 404；上传至 R2 或 `public/audio/` 后于后台配置即自动点亮羽毛开关。
 */
export const DEFAULT_PROLOGUE_AUDIO_ASSET_KEY: string | null = null;

/**
 * 00-master.md 附录 B：《破晓旧制》V6.0 默认 Markdown 种子（挂载于 `/about`，支持管理员在后台修订）。
 */
export const DEFAULT_CHARTER_MD = `## 破晓旧制

- **组织与评议**：破晓写作组（创社于 2017 年）分为写作组本体和评委组。评委组由组员自愿报名参与，对历次写作活动进行评议（截稿后 1–2 周内），评议结束后于周末线上或线下举行创作谈。
- **正赛与外场**：正赛采用关键词抽签写作形式（写作期通常 3–4 周）；第 1–9 届设奇幻/科幻分组，自第 10 届起取消硬二分分类回归自由文学创作；错过截稿时间的投稿计入「破晓外场」，评委自由决定是否评议。
- **三代赛制演进**：第 1–3 届为随机分组双败淘汰制；第 4 届定型为一轮—二轮—决赛三段，前两轮分组获至少一胜进决赛；第 5 届及以后取消分组，前两轮由评委投票与策划人综合确认入围。
- **学年节律与实验室**：正赛避开期中期末，秋季招新后启一轮，春季期末月前决赛；寒暑假及空档举办冬活、夏活与实验企划（危机合约、交换写作、接龙写作、文学地图、双阵营 Tag BP 对决、\`pawlkmon go\` 等），历年活动作品统一归档于活动页，筹备中的实验企划陈列于「实验室」。
`;

/**
 * D67 全站集中结构化微文案词典（V6.0：当代东亚独立文学季刊 · 一纸四案素纸骨相）。
 * 覆盖 prologue / chrome / pages / desk / empty / errors 六大命名空间，零散落硬编码。
 */
export const SITE_COPY = {
  prologue: {
    brandTitle: "破晓",
    brandLatin: "PowlShaw",
    brandSubtitle: "破晓写作组文学档案与共同体阅读空间",
    sealAriaLabel: "破晓阴刻飞鸟圆印",
    primaryActionLabel: "进入质明集",
    secondaryActionLabel: "空房间",
    colophonLabel: "POWLSHAW · EST. 2017",
    themeLightLabel: "昼",
    themeDarkLabel: "夜",
    themeSwitchAriaLabel: "切换昼夜模式",
    paperSelectorTitle: "素纸底色",
    paperWashi: "宣白月晕",
    paperPorcelain: "冷素瓷白",
    paperDawn: "破晓玉白",
    paperGallery: "极白画廊",
    audioToggleAriaLabel: "播放或暂停门廊背景音轨",
  },
  chrome: {
    siteTitle: "破晓 · PowlShaw",
    siteDescription: "破晓写作组文学档案馆（EST. 2017）、正赛与活动评议主场及共同体阅读客厅。",
    topbar: {
      estLabel: "EST. 2017",
      themeToggleAria: "展开四案素纸底色面板",
      themeLightFull: "昼 · 素纸",
      themeDarkFull: "夜 · 墨砚",
      paperSectionLabel: "全站素纸",
      accountMenuProfile: "个人主页",
      accountMenuUpload: "上传作品",
      accountMenuDrawer: "私密抽屉",
      accountMenuManage: "账号与马甲管理",
    },
    nav: {
      brandHomeAriaLabel: "返回破晓季刊首页",
      powlshaw: "正赛",
      events: "活动",
      reading: "共读",
      lab: "实验室",
      reviews: "评议",
      salon: "讨论室",
      wander: "空房间",
      search: "检索",
      searchShortcutMac: "⌘K",
      searchShortcutOther: "Ctrl K",
      inbox: "消息",
      inboxUnreadTemplate: "消息 {count}",
      upload: "上传作品",
      login: "登录",
      logout: "退出登录",
      mobileDrawerOpen: "目录",
      mobileDrawerClose: "收起",
      mobileDrawerTitle: "破晓导航与素纸设置",
    },
    readerBar: {
      back: "← 返回",
      backCompact: "←",
      standardPaper: "标准纸本",
      standardPaperCompact: "纸本",
      originalSkin: "原装版式",
      toc: "目录",
      bubblesToggle: "共读气泡",
      coReadingMode: "共读模式",
      spoilerLockOn: "防剧透锁：开",
      spoilerLockOff: "防剧透锁：关",
      fontDecrease: "A-",
      fontIncrease: "A+",
      fontDecreaseAria: "缩小正文字号",
      fontIncreaseAria: "放大正文字号",
      mobileToolsTrigger: "⋯ 抽屉",
      lightOnlyNotice: "作者设为仅日间配色 · 可切换标准纸本视图",
      customOnlyNotice: "本篇采用独立装帧配色 · 可切换标准纸本视图",
    },
    status: {
      loadingDelayed: "正在取卷……",
      offlineBanner: "网络暂断 · 当前草稿已安妥暂存本地",
      onlineRestored: "连线已恢复，本地暂存可正常同步",
      successPrefix: "✓",
      errorPrefix: "！",
      dangerPrefix: "✕",
    },
    glyphs: {
      trackLiterary: "正赛",
      trackFantasy: "奇幻",
      trackScifi: "科幻",
      trackOutOfComp: "破晓外场",
      trackSpecial: "活动",
      trackTeaRoom: "茶水间",
      trackAriaTemplate: "赛道：{name}",
      stampNew: "NEW",
      stampUpdated: "UPD",
      stampFinalist: "决赛入围",
    },
    colophon: {
      foundedLabel: "破晓写作组 · EST. 2017",
      line1: "当代独立写作共同体档案与季节刊物",
      line2: "所有作品版权归原作者所有，未经许可请勿转载或用于模型训练",
      line3: "以素纸与纸墨安放十年长夜里的每一次落笔与回应",
      rssLabel: "RSS 订阅",
      aboutLabel: "关于破晓",
      backToPrologue: "返扉页",
    },
    searchModal: {
      dialogTitle: "全站检索",
      inputPlaceholder: "检索篇名、作者、风物轻签、评议、书评或讨论……",
      quickLinksHeading: "常用入口",
      groupWorks: "作品",
      groupAuthors: "作者主页",
      groupReviews: "评议",
      groupEssays: "书评",
      groupSalon: "讨论",
      groupBookChapters: "共读章节",
      groupMyBubbles: "我的气泡与笔记",
      spoilerFoldLabel: "此处涉及剧透折叠 · 按空格或右方向键展开",
      keyboardHint: "↑↓ 移动 · Enter 打开 · Esc 关闭",
      closeLabel: "关闭检索",
    },
  },
  pages: {
    home: {
      mainEventEyebrow: "当期破晓正赛",
      specialEventEyebrow: "当期写作活动",
      offseasonEyebrow: "破晓写作组 · EST. 2017",
      offseasonTitle: "破晓质明集",
      offseasonLead: "历届正赛、季节活动与共同体书评于此按卷静陈。",
      keywordsLabel: "关键词",
      enterDirectoryLink: "展阅当期作品目录",
      enterReviewsLink: "进入独立评议主场",
      enterAskboxLink: "前往创作谈提问箱",
      clockFallbackQuote: "此刻纸页静默，且借晨雾将下一行句子留白。",
      recentWorksEyebrow: "近期新作",
      viewAllWorksLink: "前往检索与全部篇目",
      chronicleEyebrow: "历年破晓",
      chronicleEditionSuffix: "届",
      chronicleSpecialLabel: "历年活动",
      bulletinsEyebrow: "公告",
      bulletinPinnedBadge: "置顶",
      bulletinExpandAction: "展开详情",
      bulletinCollapseAction: "收起详情",
    },
    wander: {
      eyebrow: "EMPTY ROOM",
      title: "空房间",
      lead: "在素铅银灰白立方中自由抽取、拼贴与落字；房内隐去出处，底部放置匣随时展读原文。",
      drawAction: "抽取",
      drawPoolAll: "全站随机",
      drawPoolWorks: "作品摘句",
      drawPoolReviews: "评议金句",
      shuffleRoomAction: "打乱房间",
      arrangeRoomAction: "布置房间",
      addNoteAction: "+ 落字",
      addNoteDialogTitle: "在房间里落下一句",
      addNotePlaceholder: "写下一行短句（纯文本，最多 140 字）……",
      gridToggleLabel: "微点阵与刻度",
      marqueeSelectHint: "拖拽空白处可框选多块微移",
      tiltHandleHint: "拖拽字块边角微柄可直接旋转角度",
      maxBlocksReachedNotice: "房间字块已满 24 枚上限，可先移出旧块再放入新句。",
      exportPostcardAction: "导出明信片 PNG",
      exportCanvasAction: "导出 .canvas",
      copyShareLinkAction: "复制分享链接",
      shareLinkCopiedNotice: "分享短链已复制到剪贴板。",
      hashTooLongNotice: "当前拼贴内容超出短链上限（2000 字符），建议改用「导出明信片 PNG」保存。",
      trayHeading: "标本放置匣",
      sendToRoomAction: "送入房间",
      openOriginalWork: "展读原文 ↗",
      axisMaterialBare: "融底无框",
      axisMaterialSheet: "素白浮笺",
      axisMaterialFrame: "主色细框",
      axisScaleNote: "小注",
      axisScaleBody: "常文",
      axisScalePull: "拔句",
      axisInkPrimary: "主墨",
      axisInkMuted: "淡墨",
      axisOrientHorizontal: "横排",
      axisOrientVertical: "竖排",
      axisRotateReset: "归零",
      axisPinAction: "朱点钉住",
      axisLinkSilkAction: "红丝牵连",
      axisRemoveAction: "移出",
    },
    search: {
      eyebrow: "全站检索与高级筛选",
      title: "检索与馆藏索引",
      lead: "按关键词、届次、赛道、作者主页、标签与风物轻签自由包含或排除，并可勾选篇目入篮装订合订本。",
      queryPlaceholder: "输入篇名、正文片段、作者或风物轻签……",
      tabTable: "目录视图",
      tabTimeline: "编年视图",
      sortLabel: "排序方式",
      sortPublishedDesc: "最新发表",
      sortPublishedAsc: "最早发表",
      sortWordsDesc: "字数由多到少",
      sortWordsAsc: "字数由少到多",
      sortEditionDesc: "届次由新到旧",
      sortEditionAsc: "届次由旧到新",
      includeFilterLabel: "包含条件",
      excludeFilterLabel: "排除条件",
      motifTagFilterLabel: "风物轻签",
      resetFilters: "重置全部筛选",
      conflictExcludeWinsNotice: "同项同时出现在包含与排除条件中，已依规则按排除优先过滤。",
      loadMore: "继续展开后续篇目",
      addToBasket: "加入合订本建书篮",
      removeFromBasket: "移出建书篮",
      basketStatusTemplate: "建书篮已选 {count} 篇",
      basketClearDanger: "清空建书篮",
      exportEpubAction: "导出 EPUB 3.0",
      printA5Action: "前往 A5 印刷排版",
      openSaddleStitchTool: "A4 骑马钉拼版工具",
      saddleStitchTitle: "A4 横向双面骑马钉本地拼版",
      saddleStitchDropHint: "拖入由 A5 印刷页导出的 PDF 文件，浏览器本地完成页序重排",
      overPageLimitWarning: "当前选篇预估逾百页，骑马钉折页偏厚，建议拆分为上下两册。",
      skippedUnavailableWorksNotice: "部分篇目已转为内部馆藏或暂不可公开，导出时已自动略过。",
    },
    about: {
      eyebrow: "关于破晓",
      title: "破晓写作组与旧制案内",
      lead: "创社于 2017 年的独立文学写作共同体，记录正赛、季节活动、评议与共读的十年轨辙。",
      floorplanTitle: "破晓空间平面案内图",
      floorplanAccessibleHeading: "全站功能分区与路由文字导览",
      charterEyebrow: "破晓旧制",
      evolutionEyebrow: "赛制与分类沿革",
      evolutionSummary:
        "历届正赛由双败淘汰演进至评委票与人工复核，第 10 届起取消奇幻/科幻硬二分回归自由文学创作。",
    },
    auth: {
      loginEyebrow: "成员入席",
      loginTitle: "登录破晓",
      loginLead: "凭社团成员账号登录，解锁内部馆藏、自由署名写评、共读气泡与作品上传。",
      usernameLabel: "账号名",
      passwordLabel: "登录密码",
      loginSubmit: "验证入席",
      goRegisterLink: "持邀请码注册新账号",
      goResetPasswordLink: "使用一次性口令重设密码",
      registerEyebrow: "招新登记",
      registerTitle: "凭邀请码注册",
      registerLead: "破晓采用受邀制，请填写管理员签发的招新邀请码与首个公开笔名。",
      inviteCodeLabel: "邀请码",
      initialPenNameLabel: "初始笔名",
      registerSubmit: "完成登记",
      resetEyebrow: "口令重置",
      resetTitle: "凭一次性口令重设密码",
      resetLead: "请输入账号名与管理员签发的十五分钟一次性重置口令。",
      resetTokenLabel: "一次性重置口令",
      newPasswordLabel: "新密码",
      resetSubmit: "确认重设密码",
    },
    authorProfile: {
      eyebrow: "个人主页",
      tabOverview: "总览",
      tabWorks: "作品年表",
      tabReviews: "评议专栏",
      tabReading: "点格子阅读墙",
      tabAskbox: "提问箱",
      expandAllTemplate: "展开全部（共 {count} 条）→",
      relatedAuthorsLabel: "公开关联笔名",
      privateDrawerEntry: "私密抽屉",
      viewGridWall: "方格墙",
      viewTextList: "纯文字表",
      askboxComposeLink: "写一封提问 ↗",
    },
    work: {
      wordCountTemplate: "{count} 字",
      motifTagLabel: "风物轻签",
      bgmBoxTrigger: "伴读曲目题记",
      prevChapter: "← 上一章",
      chapterDirectory: "章节目录",
      nextChapter: "下一章 →",
      likeAction: "赞赏印记",
      markWish: "想读",
      markReading: "在读",
      markDone: "已读",
      markDrawerTitle: "阅读标记与短评",
      markTagsPlaceholder: "最多 5 枚短签，以空格或逗号分隔",
      markMemoPlaceholder: "记下一两句读后感（140 字内）……",
      markPublicLabel: "公开展示于个人主页点格子阅读墙",
      markSaveAction: "保存阅读标记",
      backlinksHeading: "四向互文回链",
      backlinkVolumeLabel: "归属卷册",
      backlinkReviewsTemplate: "{count} 则当届评议 ↗",
      backlinkSalonHeading: "讨论室回声",
      viewSkinSourceAction: "查看装帧源码",
      viewSkinSourceTitle: "本篇装帧 CSS 源码（只读）",
      skinArtistNoteHeading: "作者装帧手记",
      prevWorkInVolume: "← 卷内上一篇",
      nextWorkInVolume: "卷内下一篇 →",
      randomWalkAction: "✜ 随机串门",
      addToBasketAction: "加入合订本建书篮",
      skinGroupEditorial: "素雅刊本",
      skinGroupPoetry: "诗笺手稿",
      skinGroupDossier: "卷宗剧场",
      skinGroupMultimodal: "多模态与自由装帧",
      commentsHeading: "读者留评",
      commentPlaceholder: "写下读后感，支持 /heimu 剧透黑幕……",
      commentSubmit: "落笔留言",
      replyAction: "回复",
      deleteCommentDanger: "移除此评",
      authorBadge: "作者",
      blindAuthorOptInTemplate: "以盲审代号 {code} (作者) 匿名回应",
      blindAuthorTimingHint: "请注意：盲审期内回复时间仍可能形成推测线索，勾选前请酌情考量。",
      removedCommentPlaceholder: "[该评论已移除]",
      internalCollectionPlaceholder: "[内部馆藏篇目 · 受邀登录后可见]",
    },
    powlshaw: {
      eyebrow: "破晓正赛馆",
      title: "破晓正赛",
      lead: "自 2017 年起按届次首尾循环陈列的正赛总卷，右侧纯白书页一镜到底连读。",
      wheelAriaLabel: "正赛届次循环转轮",
      ruleGen1To3: "第一至三届 · 随机分组双败淘汰制",
      ruleGen4: "第四届 · 三段制分组一胜入决赛",
      ruleGen5Plus: "第五至九届 · 评委投票与策划人复核入围",
      ruleGen10Plus: "第十届起 · 取消奇幻/科幻硬二分，回归无分类自由创作",
      enterReviewsLink: "当届评议 ↗",
      enterAskboxLink: "当届创作谈提问箱",
      enterTalkSummaryLink: "本届创作谈纪要 ↗",
      addEditionToBasket: "整卷加入建书篮",
    },
    events: {
      eyebrow: "破晓活动",
      title: "历年活动",
      lead: "冬活、夏活与历届主题写作活动文集，含历史实验活动归档与结项勘误尾注。",
      wheelAriaLabel: "活动节令循环转轮",
      statusPrep: "筹备中",
      statusWriting: "写作期",
      statusReview: "评议期",
      statusTalk: "创作谈",
      statusArchived: "已归档",
      errataSectionTitle: "结项勘误尾注",
      enterTalkSummaryLink: "本期创作谈纪要 ↗",
      blindImmediateDisclaimer:
        "本活动采用即投即显隐名模式，稿件按确定性伪随机序呈现，不揭示投稿时刻。",
      addVolumeToBasket: "整卷加入建书篮",
    },
    reviews: {
      eyebrow: "独立评议系统",
      overviewTitle: "评议",
      overviewLead:
        "历届正赛与活动的评议总览：一页悬链红丝纵览星轨，亦可切换书评读本安静顺读与自由署名落笔。",
      groupMainEvents: "正赛评议",
      groupSpecialEvents: "活动评议",
      titleSuffix: "评议",
      modeSilkCanvas: "悬链星丝展卷",
      modeBookReader: "书评读本与审稿工作",
      allTrailsLabel: "全览丝络",
      toggleVerticalShortOn: "混排短竖",
      toggleVerticalShortOff: "全部横排",
      writeReviewAction: "执笔评议",
      writeReviewTitleTemplate: "执笔评议 · 《{title}》",
      freeAliasHint: "自由取名 · 与账号及个人主页零绑定",
      freeAliasPlaceholder: "任意填一个临时署名（如：夜航船）",
      swapAliasAction: "换名",
      bindProfileOption: "同步关联我的公开评委档案（可选）",
      compareOriginalAction: "对照原文",
      promptDimensionsTrigger: "评议维度参考",
      promptDimensionsList: "结构与节奏 · 人物与视角 · 意象与语言 · 留白与余韵 · 概念完成度",
      hotCitedParagraphsTemplate: "本篇有 {count} 处段落被多位评委引述 · 点击直达",
      submitReviewAction: "落笔提交",
      antiConformityFoldTemplate: "你尚未提交本篇评议，已暂为折叠 {count} 则同僚评语防先入为主",
      expandPeerReviewsAction: "手动展开查看",
      matrixDrawerTrigger: "展开交叉点阵",
      matrixStatsTemplate: "共 {works} 篇作品 · {judges} 位评委 · {reviews} 则有效评议",
      filterAll: "全部",
      filterLongOnly: "仅看重评 ◉",
      filterCitedOrSeconded: "被引述或有附议",
      filterUnreviewedByMe: "我未评",
      votePass: "通过",
      voteFail: "保留/不通过",
      voteAbstain: "纯评",
      secondAction: "附议",
      secondedLabel: "已附议",
      citeSelectionAction: "引述选中段落",
      citedByCountTemplate: "被 {count} 位评委引述",
      addPostscriptAction: "添写附言",
      expandMorePostscriptsTemplate: "展开其余 {count} 条附言",
      quoteRevisedBadge: "(原文已修订)",
      removedReviewPlaceholder: "[原评议已移除]",
      archivedRemovedFoldTitle: "历史已移除评议",
      exportPublicWorkbook: "导出 .xlsx ↗",
      askboxTitle: "提问箱",
      askboxRealNameOption: "署名提问",
      askboxAnonymousOption: "对作者匿名",
      askboxAnonymousDisplayName: "匿名读者",
      askboxQuestionPlaceholder: "写下想请教作者的问题（上限 1000 字）……",
      askboxLimitHint: "仅限受邀成员投递，同一目标单日最多 3 问。",
      askboxSubmitAction: "投递信笺",
      askboxClosedNotice: "当前提问箱已暂停收信，仅陈列过往已答问答。",
      askboxHeldForRevealNotice: "回答已妥善暂存，将在本轮活动揭面时自动公开呈现。",
      askboxExportCardsAction: "导出创作谈问答卡片",
    },
    reading: {
      eyebrow: "双轨共读",
      title: "共读总厅",
      lead: "当期主推书目、私有周度进度矩阵与默认纯单栏覆盖抽屉共读室，全程防剧透守护。",
      statusRecruiting: "招募中",
      statusActive: "共读中",
      statusConcluded: "已结营",
      enrollAction: "报名本期共读",
      enrollDialogTitle: "报名参与本期共读",
      enrollSpoilerLockLabel: "开启防剧透章节锁（隐藏未读章节正文、插图、气泡密度与超前书评）",
      continueReadingAction: "进入阅读室 →",
      publicEnrolledCountTemplate: "{count} 位成员共读中",
      scheduleHeading: "周度共读日程",
      progressMatrixTitle: "周度分章进度矩阵",
      tocDrawerTrigger: "目录抽屉",
      notesDrawerTrigger: "共读便笺",
      spoilerLockedChapterLabel: "未读锁定",
      essaysHeading: "长篇书评",
      writeEssayAction: "撰写长篇书评",
      essaySpoilerFoldTemplate: "本文含第 {chapter} 章及之前剧透，已按当前进度折遮 · 确认展开",
      filterAllPartners: "全部伙伴",
      filterMineOnly: "仅看自己",
      chapterNotesHeading: "整章总批",
      chapterNoteModeLabel: "整章总批",
      quoteBubbleModeLabel: "划句留泡",
      chapterNotePlaceholder: "写下读完本章的一句总感（不锚定具体句子）……",
      forwardMarkConfirmTemplate:
        "将自动标记第 1 至第 {chapter} 章为已读并推进防剧透锁，确认继续？",
      bubbleSharedOption: "同步至本期共读流",
      bubblePrivateOption: "仅自己可见（私密划线）",
      bubbleSubmitAction: "落笔留泡",
      reactionClever: "妙批",
      reactionAgree: "同感",
      withdrawnBubblePlaceholder: "[批注已撤回]",
      orphanedBubblesFoldTitle: "历史段落留批",
      finishBookMarkPrompt: "已读完末章，可将本书记入个人主页点格子阅读墙并顺手撰文留评。",
      essayTitleLabel: "书评标题",
      essayPublicQuoteLimitHint: "公开书评累计引用原书正文不得超过 1000 字。",
      essayNotesDrawerTitle: "本书个人划线与气泡",
    },
    salon: {
      eyebrow: "公共讨论室",
      title: "讨论室",
      lead: "纯白青瓷双舱：在 NOTES 随手记下创作碎念与书签，在 THREADS 展开长评、书单与深谈。",
      notesHeading: "NOTES",
      threadsHeading: "THREADS",
      backToPortal: "← 返回门廊",
      enterNotesAction: "进入 NOTES →",
      enterThreadsAction: "步入 THREADS →",
      filterAll: "全部",
      filterSingleWork: "含作品长评",
      filterAnthology: "多篇书单",
      filterFree: "自由深谈",
      sortByActivity: "按最近活跃",
      sortByCreated: "按发布时间",
      newNotePlaceholder: "随手记一句碎念、读后感，或输入 @作品名 关联站内篇目……",
      publishNoteAction: "发布短笺",
      newThreadAction: "发起长谈",
      onlyOpToggle: "只看楼主",
      quoteSelectionAction: "划词引用",
      replyFloorTemplate: "回复 #{floor} @{name}",
      workMentionPrefix: "↳ 提及",
      workMicroCardPrefix: "站内作品",
      sendHighlightToNotesAction: "转入讨论室 NOTES",
      threadBibliographyHeading: "本帖提及篇目",
      anthologyAutoTriggerTemplate: "一键将本文提及的 {count} 篇公开作品加入合订本建书篮",
      proposalOpenBadge: "讨论中",
      proposalAdoptedBadge: "已采纳",
      proposalArchivedBadge: "已归档",
      pinnedBadge: "置顶",
      editedSuffix: "已修订",
      collapsedExpandAction: "展开已折叠内容",
      deletePostDanger: "移除正文",
      deletedPostPlaceholder: "[帖主已移除正文]",
    },
    lab: {
      eyebrow: "LABORATORY",
      title: "实验室",
      lead: "收纳破晓正在筹备与待上线的实验性文学企划；历史实验活动作品均已同构归档于「活动」卷册。",
      statusComingSoon: "待上线",
      statusPlanning: "策划中",
      itemLoreTitle: "世界观共创",
      itemLoreLead: "多宇宙正典与演绎分层共创设定集，支持词条编修与双链回溯。",
      itemCrisisTitle: "危机合约",
      itemCrisisLead: "规则词条构筑、互斥组合与限定字数算分写作实验。",
      itemExchangeTitle: "交换写作",
      itemExchangeLead: "盲抽双视角互写与并排锁步对照阅读实验。",
      itemRelayTitle: "接龙写作",
      itemRelayLead: "多人接力续写与分支叙事场景树实验。",
      itemMapTitle: "文学地图",
      itemMapLead: "时空地标、航路刻线与作品互文联动海图实验。",
      itemBpTitle: "BP 对决",
      itemBpLead: "双阵营词池禁选对抗与匿名风味评审实验。",
      itemPawlkmonTitle: "pawlkmon go",
      itemPawlkmonLead: "全新立项中的跨轮次文学互动实验企划。",
    },
    inbox: {
      eyebrow: "消息中心",
      title: "站内消息",
      tabAll: "全部通知",
      tabUnread: "仅看未读",
      markAllReadAction: "全部标为已读",
      rssSettingsTrigger: "个人与隔离马甲通知 RSS",
      rssGenerateAction: "生成独立 RSS 订阅密钥",
      rssResetDanger: "重置并作废旧密钥",
      rssOneTimeSecretHint: "完整订阅地址仅在生成此刻展示一次，请妥善保存。",
    },
  },
  desk: {
    eyebrow: "作品上传与管理",
    title: "创作者工作台",
    navDraftsAndWorks: "作品与草稿",
    navNewWork: "上传新作品",
    navPrivateDrawer: "私密抽屉",
    navPenNames: "笔名与隔离马甲",
    navHistoricalClaims: "历史笔名认领",
    navAccountSettings: "账号与安全",
    navCuratorConsole: "策划人编务台",
    navAdminConsole: "社团管理台",
    editor: {
      modeZen: "单栏禅定",
      modeSplit: "左编右览",
      structureSingle: "单篇作品",
      structureMultiChapter: "多章长篇",
      motifTagLabel: "风物轻签（可选）",
      motifTagPlaceholder: "自拟风物轻签或形态宣言，如：雪霜 · 铜铃 / 纯 CSS 潮汐诗（16 字内）",
      autosaveSavedHint: "已自动暂存",
      autosaveSavingHint: "正在保存草稿……",
      importDocxOrMdHint: "拖入 .docx 或 .md 文档自动导入正文、插图与脚注",
      markEnglishAction: "标定外文段落",
      imageDimAuto: "自动按亮度判断",
      imageDimForce: "夜间强制降亮",
      imageDimExempt: "夜间原貌豁免",
      imagePaperizeLabel: "黑白线稿昼夜纸色化",
      panePresets: "装帧皮肤（4 组推荐）",
      paneCustomCss: "自由 CSS 沙盒",
      shareCustomCssSourceLabel:
        "公开装帧源码与首段 /* 装帧手记 */（仅在作品公开且已揭面后展示，隔离马甲慎开）",
      paneAttachments: "旁注与附件",
      paneRevisions: "历史快照与回滚",
      colorFollowSite: "随全站素纸与昼夜自适应",
      colorLightOnly: "仅日间配色（夜间提示标准纸本）",
      colorCustomOnly: "独立装帧配色（提供标准纸本切换）",
      indentCjk: "中式段首缩进两字（无段距）",
      indentModern: "现代齐头分段（一行段距）",
      fleuronLabel: "章节尾花",
      fleuronCjkRings: "东亚古典三连零（〇〇〇）",
      fleuronFeather: "破晓白鸟孤羽",
      fleuronTwig: "东亚折枝新芽",
      fleuronEclipsePhases: "日蚀三阶微相",
      fleuronArchPortal: "微雕石拱门印",
      saveDraftAction: "保存草稿",
      publishAction: "发布作品",
      publishUpdateAction: "发布修订更新",
      withdrawToDraftDanger: "撤回至草稿",
      deleteDraftDanger: "永久删除草稿",
      cssColorOnlyWarning: "检测到随站配色模式仅声明文字色而未设底色，夜间可读性可能偏低。",
    },
    drawer: {
      title: "本人私密抽屉",
      tabDrafts: "未发布草稿",
      tabHighlights: "个人划线与气泡",
      tabAskboxQueue: "提问箱待答队列",
      pauseAskboxToggle: "暂停接收新提问",
      batchArchiveAction: "批量归档选中问题",
      silentMuteSenderDanger: "静默屏蔽此提问者",
      reportQuestionDanger: "举报骚扰内容",
      coauthorMuteNotice: "合写作品拉黑仅作用于你本人视角，不影响其他合写作者正常查看与作答。",
    },
    claims: {
      title: "历史笔名认领",
      lead: "检索历届归档中尚未认领的旧笔名并提交核验说明，核准后旧作将归入你的个人主页。",
      searchPlaceholder: "搜索历史笔名或作品名……",
      isolateOnApproveLabel: "核准后直接设为「严格隔离马甲」（不与主号公开关联）",
      proofNoteLabel: "身份核验说明",
      submitClaimAction: "提交认领申请",
    },
    curator: {
      title: "策划人编务台",
      conflictOfInterestBanner:
        "检测到你在本活动参赛，系统已自动切换为盲态只读，禁止查阅他人封存稿或操作揭面。",
      exportEditorWorkbook: "导出编务互导 .xlsx",
      importEditorWorkbook: "导入编务 .xlsx 并预览差异",
      confirmAdvancementTitle: "正赛入围人工确认汇总",
      confirmRevealDanger: "确认执行活动揭面",
    },
    admin: {
      title: "社团管理台",
      invitesHeading: "招新邀请码签发",
      usersHeading: "成员角色与账号状态",
      issueResetTokenAction: "签发 15 分钟一次性重置口令",
      claimsApprovalHeading: "历史笔名认领审批",
      workTakedownAction: "转为内部馆藏（仅成员可见）",
      workTakedownConfirmNotice:
        "转入内部馆藏后，访客首字节立即拦截，关联检索、时钟与回链将同步收拢。",
      readingAdminHeading: "共读书目上传与版权治理",
      readingCopyrightNotice:
        "上传共读书籍须如实登记版权依据，仅限受邀报名成员在线共读，不提供整本导出。",
      readingEmergencyTakedownDanger: "紧急版权下架本书",
      copyOverridesHeading: "全站微文案热覆写",
      epigraphPoolHeading: "门廊 12 句短句库管理",
      prologueAudioHeading: "门廊隐藏音轨配置",
      bulletinsAndCharterHeading: "首页公告与《破晓旧制》编辑",
    },
  },
  empty: {
    authorProfilePreparing: "个人主页尚在整理中，暂无已揭面公开作品与阅读记录。",
    authorWorks: "暂未收录该笔名下的已揭面公开作品。",
    authorReviews: "该笔名暂未留下公开绑定的评议记录。",
    authorReading: "尚无公开展示的点格子阅读标记或长篇书评。",
    authorAskbox: "提问箱尚未公开展示已答信笺。",
    homeRecentWorks: "近期暂无新发表的公开篇目。",
    homeBulletins: "近期暂无新公告。",
    wanderEmptyRoom: "房间尚空 · 点上方「抽取」拾取一句，或点「+ 落字」写下一句。",
    searchFiltered: "当前筛选条件下未找到匹配篇目，可放宽排除项或重置条件。",
    searchNoResultsTemplate: "未找到与「{query}」匹配的公开记录。",
    searchClearAction: "清空检索词",
    workComments: "文末尚无留评，欢迎成为第一位留下回响的读者。",
    eventTrackSubmissions: "本赛道尚在征稿或暂无已公开展示的投稿篇目。",
    reviewsOverview: "全站尚未开放任何场次的公开评议卷宗。",
    reviewsEventEmpty: "本轮评议尚无落笔。",
    reviewsFiltered: "当前筛选条件下尚无符合条件的评议记录。",
    askboxPublic: "本场创作谈提问箱尚无已公开作答的问题。",
    readingBooks: "共读总厅尚无开放中的共读书目。",
    readingEssays: "本书尚未收录可按当前进度阅读的长篇书评。",
    readingChapterBubbles: "本章尚无共享便笺，选中任一句子即可落下第一枚圆滴气泡。",
    salonNotes: "NOTES 轻动态流尚无落笔。",
    salonThreads: "THREADS 编目尚无符合条件的长谈帖。",
    inboxNotifications: "信箱清净，暂无未读或历史消息。",
    drawerDrafts: "私密抽屉内暂无未发布草稿。",
    drawerHighlights: "暂未保存任何个人划线与共读笔记。",
    drawerAskboxQueue: "暂无待答提问。",
  },
  errors: {
    notFoundEyebrow: "404 · 迷失卷页",
    notFoundTitle: "此页未见于馆藏目录",
    notFoundDescription: "你寻访的路径或许已经迁址，或尚未收入破晓档案。",
    notFoundWanderAction: "推门进入空房间",
    notFoundHomeAction: "返回季刊首页",
    forbiddenEyebrow: "403 · 馆藏门禁",
    forbiddenTitle: "内部馆藏需受邀凭证",
    forbiddenDescription:
      "此卷属社团内部馆藏、共读进度受限或尚处盲审封存期，需持相应受邀身份方可展阅。",
    forbiddenLoginAction: "受邀成员登录",
    forbiddenHomeAction: "返回季刊首页",
    readingTakenDownTitle: "该共读书目已下线",
    readingTakenDownDescription: "应版权治理或馆务审校要求，本书章节与研读资料已停止访问。",
    serviceUnavailableTitle: "书库暂忙，请稍候展卷",
    serviceUnavailableDescription:
      "数据校验连接偶有迟滞，为确保私密馆藏安全已暂缓放行，请稍后刷新。",
    unexpectedErrorTitle: "纸页排印偶生舛误",
    unexpectedErrorDescription: "当前视图渲染未能顺利完成，你可重试加载或先行返回季刊首页。",
    retryAction: "重新展卷",
    unauthorized: "登录会话已过期或失效，请重新验证入席。",
    rateLimited: "操作过于频密，请稍歇片刻再试。",
    versionConflict: "卷面已被另一窗口先行更新（409），请核对最新内容后再行保存。",
    inviteCodeInvalid: "邀请码无效、已过期或可用次数已尽。",
    resetTokenExpired: "一次性重置口令无效或已逾十五分钟有效期，请联系管理员重新签发。",
    capabilityDeferredBlocked:
      "当前版本仅开放显隐控制与线下关键词展示，实验性特活能力已归档至实验室待上线。",
    missingNonCompetingTrustee:
      "启用隐名模式的活动启动前，须至少保留一名未参赛的策划人或管理员作为托管结算人。",
    selfPassVoteBlocked: "该稿件不开放当前账号提交通过票表态。",
    duplicateReviewVoteBlocked: "当前账号已对本篇作品提交过有效票型，请直接编辑原评议。",
    publicEssayQuoteLimitExceeded:
      "公开长篇书评引用原书原文累计已逾 1000 字上限，请精简引文或改设为仅成员可见。",
    salonEditWindowExpired: "讨论室主帖仅支持在发布后三十分钟内且无回复前修订。",
    blindWorkPublicQuoteBlocked: "未揭面阶段的作品暂不可发布为公开讨论室摘句。",
    readingBookPublicQuoteBlocked:
      "共读书籍章节摘句受版权隔离约束，仅可存入私密抽屉或设为仅成员可见。",
  },
} as const satisfies SiteCopyCatalog;

type ExactEqual<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;

/**
 * Compile-time guarantee that `SITE_COPY` leaf keys and `@powlshaw/contracts` `CopyOverrideKey`
 * stay 1:1 identical with zero drift.
 */
export type SiteCopyLeafKey = DotLeafPaths<typeof SITE_COPY>;
const _assertCopyOverrideKeysExact: ExactEqual<SiteCopyLeafKey, CopyOverrideKey> = true;
void _assertCopyOverrideKeysExact;

function cloneDeepCatalog<T>(value: T): T {
  if (value === null || typeof value !== "object") {
    return value;
  }
  const copy: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    copy[key] = cloneDeepCatalog(child);
  }
  return copy as T;
}

function setLeafAtPath(target: Record<string, unknown>, path: CopyOverrideKey, text: string): void {
  const segments = path.split(".");
  let cursor: Record<string, unknown> = target;
  for (let i = 0; i < segments.length - 1; i += 1) {
    const seg = segments[i];
    if (!seg) return;
    const next = cursor[seg];
    if (next === null || typeof next !== "object") return;
    cursor = next as Record<string, unknown>;
  }
  const leaf = segments[segments.length - 1];
  if (leaf && typeof cursor[leaf] === "string") {
    cursor[leaf] = text;
  }
}

/**
 * Merges runtime `site_settings['site.copy_overrides']` onto `SITE_COPY` safely (`D67`).
 * Unknown keys, empty strings, or values exceeding `MAX_COPY_OVERRIDE_LENGTH` are ignored.
 */
export function resolveSiteCopy(overrides?: CopyOverridesMap | null): SiteCopyCatalog {
  if (!overrides || Object.keys(overrides).length === 0) {
    return SITE_COPY;
  }
  const merged = cloneDeepCatalog(SITE_COPY) as unknown as Record<string, unknown>;
  for (const [key, rawValue] of Object.entries(overrides)) {
    if (
      isCopyOverrideKey(key) &&
      typeof rawValue === "string" &&
      rawValue.length > 0 &&
      rawValue.length <= MAX_COPY_OVERRIDE_LENGTH
    ) {
      setLeafAtPath(merged, key, rawValue);
    }
  }
  return merged as unknown as SiteCopyCatalog;
}

/**
 * Reads a single string value from a `SiteCopyCatalog` by its typed `CopyOverrideKey` dot-path.
 */
export function getSiteCopyByKey(catalog: SiteCopyCatalog, key: CopyOverrideKey): string {
  const segments = key.split(".");
  let cursor: unknown = catalog;
  for (const seg of segments) {
    if (cursor === null || typeof cursor !== "object") {
      return "";
    }
    cursor = (cursor as Record<string, unknown>)[seg];
  }
  return typeof cursor === "string" ? cursor : "";
}

/**
 * Replaces `{token}` placeholders in a `SITE_COPY` template string without regex injection risk.
 */
export function formatSiteCopy(
  template: string,
  params: Readonly<Record<string, string | number>>,
): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (full, token: string) => {
    if (Object.hasOwn(params, token)) {
      const value = params[token];
      return value !== undefined ? String(value) : full;
    }
    return full;
  });
}

/**
 * Decoupled appearance & frameless topbar icon copy (`DayNightToggle`, `PaperSchemePopover`, Search trigger).
 * Kept as a separate frozen export so `SITE_COPY` leaf keys remain 1:1 synchronized with `@powlshaw/contracts` `CopyOverrideKey`.
 */
export const APPEARANCE_COPY = Object.freeze({
  paperPopoverAria: "选择页面素纸底色",
  dayNightToggleTitle: "切换昼夜模式",
  dayNightSwitchToDark: "切换至夜间模式",
  dayNightSwitchToLight: "切换至白昼模式",
  searchTriggerAriaTemplate: "检索全站作品与内容（{shortcut}）",
});

/**
 * D29 Visual Direction Specimen centralized copy (`02 §R3.3, §8`, `D29`, `D58–D67`).
 * Kept as a separate frozen export so `SITE_COPY` leaf keys remain 1:1 synchronized with `@powlshaw/contracts` `CopyOverrideKey`.
 */
export const SPECIMEN_COPY = Object.freeze({
  pageTitle: "V6.0 视觉定调与三大高危原语样张",
  eyebrow: "P1-V6 · 四案素纸、五色区白名单与 PROTOTYPE-FIRST 签收卷",
  heading: "破晓 V6.0 设计系统定调与高危原语样张",
  lead: "本卷同屏呈现四案可切换素纸 × 夜间温润墨砚、五色区白名单、ArictiaButton / GateFrameButton、28px 柔和点格子与 20px 圆滴气泡，并先行隔离打样 CycleWheel⇄EditionStrip、纯 SVG SilkLayer 与空房间 Canvas 2D 竖排 CJK 导出。",
  openBookWorkbenchLink: "进入内书单栏黄金书页样张（1280px [A+ 21px] & sticky 上收核验） →",
  backToEditorialSpecimen: "← 返回外刊 V6 总览样张",
  sections: {
    s1Eyebrow: "签收一 · 纸墨色板与 3+9 骨架",
    s1Title: "暖昼 / 暖墨夜四底三墨与旧版冷灰淘汰对照",
    s1Note: "全站取消冷蓝夜底与冷灰细线，微暖炭墨在昼夜四类底纸上全面达成 AAA 对比度。",
    warmInkLabel: "现行基线 · 微暖炭墨（#1A1916 / #3D3A34 / #5C5850）",
    legacyColdLabel: "淘汰参考 · 旧冷灰墨（#181A1F / #3A3F4A / #565B66 · 仅留样张对照）",
    s2Eyebrow: "签收二 · 内书和纸瓦片三档比对",
    s2Title: "256×256 预烘无缝 AVIF 纸纹不透明度实机校准",
    s2Note:
      "纸纹仅铺设于内书外框 --bg-washi-frame，浮动书页 --bg-book-page 与阅读眉栏 100% 零纹理。",
    grainTierLow: "浅档（昼 0.04 / 夜 0.03）",
    grainTierMid: "中档默认（昼 0.06 / 夜 0.04）",
    grainTierHigh: "深档（昼 0.08 / 夜 0.05）",
    floatingSheetSample: "浮动书页纯净无纹区（washi ↔ book ≥ 1.20:1）",
    s3Eyebrow: "签收三 · 三级线制与漫游索书卡",
    s3Title: "L1 栏头线自动消重、长短列表呼吸律与双层对战行",
    s3ShortListHeading: "短列表（≤ 8 行 · 自动隐藏行间线靠行距呼吸）",
    s3LongListHeading: "长列表（> 8 行 · L3 半透明细线 + 悬停左侧 2px 竖标）",
    s3CallSlipExcerpt:
      "冬至后第三场雪落下来的时候，旧天文台的铜浑仪还停在去岁春分的刻度上。守夜人把煤油灯拨低半寸，听见山谷尽头的铁轨传来一声极轻的震颤——那是十年才途经此地一次的夜间邮政列车。",
    s4Eyebrow: "签收四 · 字体栈与标点归位",
    s4Title: "源流明体 · 思源宋体 · 霞鹜文楷与 PS-CJK-Punct 连续标点挤压",
    s4PunctSampleZh:
      "中文语境（PS-CJK-Punct + chws）：他说：“破晓将至——你听见《星图》里的回响了吗？”（「正是此刻。」）《旧制》，卷一。",
    s4PunctSampleEn:
      "Latin Context (Newsreader Native — no PS-CJK-Punct): “Dawn breaks — ‘listen to the astrolabe’s quiet chime,’ she wrote in Vol. IX…”",
    s4IndentModeLabel: "中文铅印默认（cjk_indent · 首行缩进 2em + 零段距）",
    s4ModernModeLabel: "现代随笔块状（modern_block · 零缩进 + 空 1 --lh 段距）",
    s4SamplePara1:
      "纸页并非盛放字句的透明器皿，它本身便参与着每一次呼吸与停顿。当铅字以四十宇一行落定于清润和纸之上，行间的留白便成了读者目光驻足的回廊。",
    s4SamplePara2:
      "至于页边的批注与题记，则交由霞鹜文楷与 Newsreader Italic 斜体轻声唱和，去除博客时代粗重的侧边竖条，仅凭两字缩进维系古籍眉批的克制分寸。",
    s4Blockquote:
      "「凡百工之事，皆贵平直方正；唯字里行间留三分温润，夜读方不刺目。」——《破晓排印札记 · Appendix Typography》",
    s5Eyebrow: "签收五 · 五档同源红系完整东京塔与尺度锐度矩阵",
    s5Title: "4× 无损母版离线预烘焙 1x/2x/3x 锐化档（全轮廓零裁切零模糊 · 五档红调按页适配）",
    s5CoreHeading: "五档同源红系完整倒悬东京塔（贴顶线贴右缘 · 昼夜双版实景）",
    s5ReserveHeading: "三档尺度与窄屏 112px 轮廓锐度实测（hero / masthead / 移动紧凑避让）",
    s5CoverCollisionLabel: "移动端（< 640px · 112/128px 分段避让）与 1280px [A+ 21px] 零遮字核验",
    s6Eyebrow: "签收六 · 整像素形符与方头图标",
    s6Title: "赛道 / 阵营响应式内联 SVG（6px · 7px · 9px）与内书方头尖角图标",
    s6IconNotice:
      "红线声明：<Icon /> 覆写 square/miter 方头尖角，严格限定仅内书工具栏、眉栏与信箱调用；外刊层 100% 零图标。",
    s6MarkWallLabel: "书房点格子触控热区校准（≥ 44×44px 直角方格）",
    s7Eyebrow: "签收七 · 特活色库与色弱模拟",
    s7Title: "六组双令牌传统色与双阵营正交互补对（正常 / Protan / Deutan 实机滤镜）",
    s7PairDefault: "默认对 canglv_jiangzi（▲ 苍绿 vs ▼ 绛紫）",
    s7PairAlt: "备选对 jiangzi_tenghuang（▲ 绛紫 vs ▼ 藤黄）",
    s7VisionNormal: "正常色觉（OKLab ΔE ≥ 0.14）",
    s7VisionProtan: "红色弱模拟 Protan（ΔE ≥ 0.06）",
    s7VisionDeutan: "绿色弱模拟 Deutan（ΔE ≥ 0.06）",
    s8Eyebrow: "签收八 · 交互状态与四项仪式",
    s8Title: "排印式表单套件、形色正交反馈与四项受控仪式动效实验室",
    s8HeimuSample: "悬停或聚焦此处显影行内黑幕机密文字（未显影态零透字）",
    s8HighlightSample: "此句挂载固定藤黄派生高亮底 --hl-bg（昼 10.53:1 / 夜 8.04:1 AAA）",
    s8LinkSample: "中文超链接启用 skip-ink: none 不断裂底笔下划线",
    s8RitualTrigger: "重播当期三项事件仪式",
    s8ArchivedModeToggle: "切换已结项归档静默态（archived · 100% 零自动动画）",
    s9Eyebrow: "签收九 · 正文插图与迷你封面",
    s9Title: "ProseFigure 智能亮图夜间柔化、线稿纸色化与 OG 迷你排印封面",
    s9BrightCaption: "白底高亮度插图（is_bright=1 · 夜间自动施加 brightness(0.88) contrast(0.95)）",
    s9DarkCaption: "深色夜景原画（默认 100% 原貌保留，拒绝一刀切压暗）",
    s9PaperizeCaption:
      "黑白星图线稿（data-paperize · 昼 multiply 融纸 / 夜 invert+screen 化入墨纸）",
    s9OgPreviewLabel: "动态 OG 迷你排印封面（1200×630 比例与 300px 社交缩略图实测）",
  },
  bookWorkbench: {
    pageTitle: "内书单栏黄金书页与覆盖抽屉样张",
    tocHeading: "分章目录抽屉",
    tocToggleMobile: "展开目录抽屉",
    chapters: [
      { index: "01", title: "第一章 · 子午线上的旧浑仪", words: 3420 },
      { index: "02", title: "第二章 · 压叶标本与冬夜来信", words: 4180 },
      { index: "03", title: "第三章 · 潮汐钟表匠的旁注", words: 3890 },
      { index: "04", title: "第四章 · 破晓前的最后一班列车", words: 5120 },
    ],
    workEyebrow: "第十届破晓正赛 · 无分类主卷",
    workTitle: "子午线上的旧浑仪与潮汐来信",
    workLead:
      "谨以此卷核验 1280px 视口下 [A+ 21px] 单栏黄金书页与覆盖式抽屉零水平溢出，以及移动端 48px 单栏沉浸报头 sticky+transform 上收与底边逃生角标。",
    workAuthor: "执笔：木墨 · 审校：破晓编委会",
    workCatalogSlip:
      "馆藏编目签 · 抽选词签：〔子午线〕〔压叶标本〕〔夜行列车〕 · 装帧策略：跟随全站昼夜纸墨",
    asideHeading: "页边原注与共读便笺（固定 15.5rem）",
    asideNote1:
      "〔原注一〕浑仪赤道环刻周天三百六十五又四分之一度，字号设下限 max(12.5px, 0.8em)，缩至 14px 亦不发虚。",
    asideNote2:
      "〔共读便笺 · 林深〕此处双破折号「——」经 PS-CJK-Punct 合字不断裂，右廊固定 248px 永不挤压中央四十宇版心。",
    asideNote3:
      "〔排版校记〕向下滚动逾一屏（100vh）后，键鼠桌面常驻 34px 护眼眉栏，触控与移动端浮现底边 [标准纸本] 逃生角标。",
  },
});
