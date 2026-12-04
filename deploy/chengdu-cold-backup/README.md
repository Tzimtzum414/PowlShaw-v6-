# Chengdu cold backup node (04:00 Asia/Shanghai)

Read-only disaster copy of the daily `disaster-YYYYMMDD.tar.zst.age` artifact,
its `manifest-YYYYMMDD.json`, and the shared encrypted CAS media pool
(`cas/<hmac_sha256>.age`). The primary region is never written from here.

## Layout

```
/srv/powlshaw-cold/
  cas/<hmac_sha256>.age   # shared across dates, incremental, age-encrypted
  YYYYMMDD/
    disaster-YYYYMMDD.tar.zst.age
    manifest-YYYYMMDD.json
    verified.json
```

## Install

```bash
sudo useradd --system --home /srv/powlshaw-cold --shell /usr/sbin/nologin powlshaw
sudo install -d -o powlshaw -g powlshaw /srv/powlshaw-cold /etc/powlshaw
sudo install -m 600 rclone.conf.example /etc/powlshaw/rclone.conf
sudo install -m 600 cold-backup.env.example /etc/powlshaw/cold-backup.env
sudo install -m 755 pull.sh /opt/powlshaw/deploy/chengdu-cold-backup/pull.sh
sudo install -m 644 powlshaw-cold-backup.timer /etc/systemd/system/powlshaw-cold-backup.timer
sudo systemctl daemon-reload
sudo systemctl enable --now powlshaw-cold-backup.timer
```

## Verify

```bash
sudo -u powlshaw /opt/powlshaw/deploy/chengdu-cold-backup/pull.sh 20260101
systemctl list-timers powlshaw-cold-backup.timer
cat /srv/powlshaw-cold/20260101/verified.json
```

The script fails closed on a missing manifest, missing artifact, sha256
mismatch, or a manifest media reference without a non-zero CAS object, so
`verified.json` only appears for a complete pull. It also records `casObjects`.

## Restore

The cold node never holds the age identity. On an isolated restore host with
the offline identity loaded as `AGE_SECRET_KEY`, point restore at both the
artifact and the cold CAS directory:

```bash
node --import ./scripts/ts-run.mjs apps/web/scripts/restore-verify.ts \
  --artifact /srv/powlshaw-cold/20260101/disaster-20260101.tar.zst.age \
  --cas-dir /srv/powlshaw-cold/cas \
  --work-dir /tmp/powlshaw-restore \
  --media-dir /tmp/powlshaw-restore-media
```
