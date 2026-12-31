#!/bin/sh
# เปิดร้านบนโฮสต์ ถ้าตั้งที่เก็บสำเนาไว้ ดึงข้อมูลล่าสุดกลับมาก่อน แล้วส่งทุกการแก้ไขไปเก็บระหว่างที่ร้านเปิด
set -e
RUN="node --disable-warning=ExperimentalWarning server.js"
export DB_PATH="${DATA_DIR:-/app/data}/shop.db"
mkdir -p "$(dirname "$DB_PATH")"

if [ -z "$BACKUP_BUCKET$BACKUP_ENDPOINT$BACKUP_KEY_ID$BACKUP_KEY" ]; then exec $RUN; fi
if [ -z "$BACKUP_BUCKET" ] || [ -z "$BACKUP_ENDPOINT" ] || [ -z "$BACKUP_KEY_ID" ] || [ -z "$BACKUP_KEY" ]; then
  echo "ตั้งค่าที่เก็บสำเนาไม่ครบ ต้องมี BACKUP_BUCKET, BACKUP_ENDPOINT, BACKUP_KEY_ID และ BACKUP_KEY ทั้งสี่ตัว" >&2; exit 1
fi
export LITESTREAM_ACCESS_KEY_ID="$BACKUP_KEY_ID" LITESTREAM_SECRET_ACCESS_KEY="$BACKUP_KEY"
case "$BACKUP_ENDPOINT" in http://*|https://*) ;; *) export BACKUP_ENDPOINT="https://$BACKUP_ENDPOINT" ;; esac
# ที่อยู่ของ Backblaze มีชื่อเขตอยู่ข้างใน เช่น s3.us-west-004.backblazeb2.com ส่วน Supabase ต้องบอกเขตเอง
if [ -z "$BACKUP_REGION" ]; then
  case "$BACKUP_ENDPOINT" in *.supabase.co/*) echo "ที่เก็บของ Supabase ต้องมี BACKUP_REGION ด้วย เช่น ap-southeast-1 ดูได้ที่ Storage > S3" >&2; exit 1 ;; esac
  BACKUP_REGION=$(echo "$BACKUP_ENDPOINT" | sed -n 's#^https://s3\.\(.*\)\.backblazeb2\.com/*$#\1#p')
fi
export BACKUP_REGION="${BACKUP_REGION:-us-east-1}"

node lib/takeover.js
# ติดต่อที่เก็บไม่ได้ต้องไม่เปิดร้าน ไม่อย่างนั้นข้อมูลตัวอย่างจะไปทับข้อมูลจริง
if ! litestream restore -config litestream.yml -if-db-not-exists -if-replica-exists "$DB_PATH"; then
  echo "ดึงข้อมูลจากที่เก็บสำเนาไม่ได้ จึงยังไม่เปิดร้าน ตรวจค่า BACKUP_ ทุกตัว ถ้าใช้ Supabase ให้ดูด้วยว่าโปรเจกต์ไม่ได้ถูกพักไว้ (Paused) แล้ว deploy ใหม่" >&2; exit 1
fi
exec litestream replicate -config litestream.yml -exec "$RUN"
