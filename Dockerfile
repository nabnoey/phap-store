# ร้านทั้งร้านไม่มีแพ็กเกจต้องติดตั้ง มีแค่ Litestream ไว้ส่งฐานข้อมูลไปเก็บข้างนอก
FROM litestream/litestream:0.5.21 AS litestream

FROM node:22-slim
COPY --from=litestream /usr/local/bin/litestream /usr/local/bin/litestream
WORKDIR /app
COPY . .
# ฟังทุกหมายเลขเครื่องในคอนเทนเนอร์ และคุกกี้ส่งผ่าน HTTPS เท่านั้น
ENV NODE_ENV=production HOST=0.0.0.0 SECURE_COOKIE=1
EXPOSE 3000
CMD ["sh", "start.sh"]
