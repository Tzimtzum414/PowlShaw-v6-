/**
 * P6 — `/lab` 实验室静态总厅（08 §3.4 / §4 R2 / `D73`）。
 *
 * `/lab` 是不落数据库的纯排印编目：7 项实验企划全部取自 `SITE_COPY.lab` 与
 * contracts 的 `LAB_CATALOG_IDS` / `LAB_CATALOG_STATUS_BY_ID`，条目不可点击，
 * 也不存在任何 `/lab/*` 子路由。`'use cache'` + `cacheTag('lab')` 只包裹同一份
 * 确定性视图，编辑文案通过 site-copy 标签失效即可，无需业务表查询。
 */
import { cacheTag } from "next/cache";

import {
  CACHE_TAGS,
  LAB_CATALOG_IDS,
  LAB_CATALOG_STATUS_BY_ID,
  type LabCatalogId,
  type LabCatalogStatus,
  type LabHallViewDto,
} from "@powlshaw/contracts";

import { SITE_COPY } from "../../config/site-copy";

interface LabCatalogCopy {
  readonly title: string;
  readonly lead: string;
}

/** 逐项绑定既有 site-copy 键；新增键必须先进入 D67 词典，此处不得自造文案。 */
const LAB_CATALOG_COPY: Record<LabCatalogId, LabCatalogCopy> = {
  lore_cocreation: {
    title: SITE_COPY.pages.lab.itemLoreTitle,
    lead: SITE_COPY.pages.lab.itemLoreLead,
  },
  crisis_contract: {
    title: SITE_COPY.pages.lab.itemCrisisTitle,
    lead: SITE_COPY.pages.lab.itemCrisisLead,
  },
  exchange_writing: {
    title: SITE_COPY.pages.lab.itemExchangeTitle,
    lead: SITE_COPY.pages.lab.itemExchangeLead,
  },
  relay_writing: {
    title: SITE_COPY.pages.lab.itemRelayTitle,
    lead: SITE_COPY.pages.lab.itemRelayLead,
  },
  literary_map: { title: SITE_COPY.pages.lab.itemMapTitle, lead: SITE_COPY.pages.lab.itemMapLead },
  bp_duel: { title: SITE_COPY.pages.lab.itemBpTitle, lead: SITE_COPY.pages.lab.itemBpLead },
  pawlkmon_go: {
    title: SITE_COPY.pages.lab.itemPawlkmonTitle,
    lead: SITE_COPY.pages.lab.itemPawlkmonLead,
  },
};

function statusLabelFor(status: LabCatalogStatus): string {
  return status === "planning"
    ? SITE_COPY.pages.lab.statusPlanning
    : SITE_COPY.pages.lab.statusComingSoon;
}

/** 纯函数：无 DB、无 `next/headers`、无随机数；7 项顺序由 contracts 固定。 */
export function buildLabHallView(): LabHallViewDto {
  return {
    eyebrow: SITE_COPY.pages.lab.eyebrow,
    title: SITE_COPY.pages.lab.title,
    lead: SITE_COPY.pages.lab.lead,
    items: LAB_CATALOG_IDS.map((id) => {
      const copy = LAB_CATALOG_COPY[id];
      const status = LAB_CATALOG_STATUS_BY_ID[id];
      return {
        id,
        title: copy.title,
        lead: copy.lead,
        status,
        statusLabel: statusLabelFor(status),
      };
    }),
  };
}

/** `/lab` 的唯一数据入口：静态视图进 `'lab'` 缓存标签。 */
export async function getLabHallViewCached(): Promise<LabHallViewDto> {
  "use cache";
  cacheTag(CACHE_TAGS.lab());
  return buildLabHallView();
}
