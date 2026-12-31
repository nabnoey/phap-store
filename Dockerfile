# ร้านทั้งร้านไม่มีแพ็กเกจต้องติดตั้ง คัดลอกแล้วเปิดได้เลย
FROM node:22-slim
WORKDIR /app
COPY . .
# ฟังทุกหมายเลขเครื่องในคอนเทนเนอร์ และคุกกี้ส่งผ่าน HTTPS เท่านั้น
ENV NODE_ENV=production HOST=0.0.0.0 SECURE_COOKIE=1
EXPOSE 3000
CMD ["node", "--disable-warning=ExperimentalWarning", "server.js"]
