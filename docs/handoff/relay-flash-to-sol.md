# P1 交接 Flash→Sol

P1 50表/FTS5/门禁/三桶/灾备；feat/core @ c380c09；verify EXIT 0；vitest 296；fk-check 50表/0 FK未改 state-core.md、UI、contracts、package.json、next.config.ts。

## 高危
1 packages/db/src/schema/events.ts:89-98 judge 可空 SET NULL+部分唯一 WHERE user_id IS NOT NULL。
2 apps/web/src/server/uploads/lease.ts:19-89 pipeline.ts:53-172 330s/3次/Fence，affected=1 才提交。
3 apps/web/src/server/media/access.ts:75-180 slug 不变/sealed 作者+非参赛 admin/共读双分支+剧透锁。
4 apps/web/src/proxy.ts:95-152 gate.ts:394-431 先剥内部头/HMAC 5s/私有 DB 异常 503。
5 apps/web/src/server/backup/bundle.ts:188-430 cleanup.ts:91-170 空库还原；清理先验当日只读备份。

## 外围
.github/workflows/{ci,disaster-backup}.yml；deploy/chengdu-cold-backup/**；apps/web/scripts/{backup-disaster,backup-sovereign,restore-verify,cleanup-expired}.ts；scripts/ts-run.mjs；vitest pool:"forks"；.gitignore .local-backups/。

## 铁律
I-01 ✅16.4.5/19.3+rewrite403 I-02 ✅无POST cron I-03 ✅查库+双清 I-04 ✅UI未动 I-05 ✅slug+UUID I-06 ✅无muted列 I-07 ✅sealed403 I-08 ✅双分支+锁 I-09 ✅三态/200noindex I-10 ✅3处nullable+部分唯一 I-11 ✅三值 I-12 ✅reindex+_s_

## Sol 靶点
1 works.slug 无 DB 触发器，UPDATE 可绕盲审。
2 manifest 未签名，写 backups 桶可伪造。
3 sealed 到 307 有 TOCTOU。
4 lease attempts≥3 误报 lease_active。
5 buildMatchQuery 无长度上限，OR 可打爆。
