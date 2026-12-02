# Chengdu cold backup node (04:00 Asia/Shanghai)

Read-only disaster copy of the daily `disaster-YYYYMMDD.tar.zst.age` artifact and
its `manifest-YYYYMMDD.json`. The primary region is never written from here.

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

The script fails closed on a missing manifest, missing artifact, or sha256
mismatch, so `verified.json` only appears for a complete pull.
