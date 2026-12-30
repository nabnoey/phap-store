import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, backfillMoves } from './lib/db.js';
import { hashPassword, DAY } from './lib/auth.js';
import { saveSettings } from './lib/settings.js';
import { placeManual, placeOrder, moveOrder, moveStock, askReturn, answerReturn, closeReturn, refundOrder, returnable, refundValue, ShopError } from './lib/store.js';

const root = path.dirname(fileURLToPath(import.meta.url));
export const photos = JSON.parse(fs.readFileSync(path.join(root, 'photos.json'), 'utf8'));
const accounts = JSON.parse(fs.readFileSync(path.join(root, 'demo-accounts.json'), 'utf8'));

const CATS = [['tops', 'เสื้อ'], ['knits', 'คาร์ดิแกนและฮู้ด'], ['bottoms', 'กระโปรงและกางเกง'], ['dresses', 'เดรสและเอี๊ยม'], ['bags', 'กระเป๋า'], ['shoes', 'รองเท้าและถุงเท้า'], ['hair', 'โบว์และหมวก']];
const SML = ['S', 'M', 'L'], SXL = ['S', 'M', 'L', 'XL'], ONE = ['ฟรีไซซ์'], SHOE = ['36', '37', '38', '39', '40'];
const TEE = 'ซักเครื่องได้ กลับด้านก่อนซัก ตากในที่ร่ม', KNIT = 'ซักมือน้ำเย็น บีบน้ำออก ตากราบ', JEAN = 'กลับด้านก่อนซัก แยกสีครั้งแรก';
// [slug, ชื่อ, หมวด, ราคา, ราคาเต็ม, ต้นทุน, รูป, ไซซ์, สี, เนื้อผ้า, การดูแล, คำอธิบาย, แนะนำ]
const PRODUCTS = [
  ['wildflower-tee', 'เสื้อยืดลายดอกไม้ป่า', 'tops', 290, null, 118, 'flowertee', SXL, [['ขาวลายดอก', '#f4efe6']], 'ฝ้าย 100% พิมพ์ลายเต็มตัว', TEE, 'ดอกไม้กระจายทั้งตัวเหมือนเพิ่งเดินผ่านทุ่ง ทรงตรงใส่สบาย จับคู่กับยีนส์สีไหนก็ได้', 1],
  ['orange-bloom-skirt', 'กระโปรงบานลายดอกสีส้ม', 'bottoms', 490, null, 205, 'orangeskirt', SML, [['ส้มแดง', '#d1452c']], 'วิสโคสผสมฝ้าย เอวยางยืดด้านหลัง', 'ซักมือแยกสี รีดไฟอ่อน', 'บานพอให้หมุนแล้วสวย ยาวเหนือเข่า มีกระเป๋าซ่อนสองข้าง', 1],
  ['crochet-backpack', 'เป้ถักโครเชต์ฝาหนัง', 'bags', 890, null, 410, 'crochetpack', ONE, [['เขียวอ่อน', '#a9b98a']], 'เชือกฝ้ายถัก ฝาหนังเทียม ซับในผ้า', 'เช็ดด้วยผ้าหมาด ไม่ซักเครื่อง', 'ใส่สมุด ขวดน้ำ และเสื้อคลุมได้ครบ ฝาปิดด้วยสายคาดสองเส้น', 1],
  ['leaf-green-cardigan', 'คาร์ดิแกนสีเขียวใบไม้', 'knits', 690, null, 310, 'greencardi', SML, [['เขียวใบไม้', '#2f6a55']], 'อะคริลิกผสมวูล เนื้อหนาปานกลาง', KNIT, 'ใส่เป็นเสื้อคลุม หรือผูกไหล่แบบในรูปก็ได้ สีเขียวที่เข้ากับทุกอย่างในตู้', 1],
  ['cream-hair-ribbon', 'โบว์ผูกผมสีครีม', 'hair', 129, null, 38, 'creambow', ONE, [['ครีม', '#efe3cf']], 'ผ้าซาตินหลังด้าน ยาว 60 ซม. มีกิ๊บติดในตัว', 'ซักมือ รีดไฟอ่อนผ่านผ้า', 'ชายยาวพอให้พลิ้ว ติดด้วยกิ๊บจึงไม่ต้องผูกเอง', 1],
  ['mint-sneakers', 'ผ้าใบสีมินต์', 'shoes', 790, null, 365, 'mintshoes', SHOE, [['มินต์', '#a9d8c8']], 'ผ้าใบ พื้นยาง', 'แปรงด้วยน้ำสบู่อ่อน ผึ่งในที่ร่ม', 'ผ้าใบสีหวานที่ยังใส่ไปเรียนได้ พื้นนุ่ม เดินทั้งวันไม่เมื่อย', 1],
  ['sage-slip-dress', 'เดรสสายเดี่ยวสีเซจ', 'dresses', 690, null, 290, 'sagedress', SML, [['เซจอ่อน', '#cdd0ac']], 'โพลีเอสเตอร์ซาติน ตัดเฉลียง', 'ซักมือ แขวนตาก', 'คอถ่วงเบาๆ ใส่เดี่ยวหรือทับเสื้อยืดขาวก็น่ารัก ปรับสายได้', 1],
  ['ribbon-straw-hat', 'หมวกสานคาดริบบิ้น', 'hair', 390, null, 165, 'strawhat', ONE, [['ธรรมชาติ', '#b98d5b']], 'ฟางสาน ริบบิ้นผ้าฝ้าย', 'เช็ดด้วยผ้าแห้ง ไม่ให้โดนน้ำ', 'ปีกกำลังดี บังแดดได้โดยไม่บังหน้า พับไม่ได้แต่เบามาก', 1],
  ['pastel-hoodie', 'ฮู้ดดี้สีพาสเทล', 'knits', 690, null, 320, 'pastelhoodie', SXL, [['เหลืองเนย', '#e9da9a'], ['เขียวเซจ', '#b5c79b'], ['ฟ้าหม่น', '#a9b7cf']], 'ฝ้ายผสมโพลีเอสเตอร์ ด้านในขูดขน', TEE, 'ทรงโคร่งใส่สบาย มีสามสีให้เลือก แขนยาวพอดึงคลุมมือได้', 1],
  ['white-button-skirt', 'กระโปรงยีนส์ขาวกระดุมหน้า', 'bottoms', 450, null, 190, 'whiteskirt', SML, [['ขาวนวล', '#ece8df']], 'เดนิมฝ้ายผสมสแปนเด็กซ์', JEAN, 'กระดุมหน้าหกเม็ดปลดได้จริง ผ้าหนาพอจนไม่ต้องใส่ซับ', 0],
  ['bow-flats', 'รองเท้าส้นแบนติดโบว์', 'shoes', 690, null, 300, 'bowflats', SHOE, [['แดงแอปเปิล', '#b5362a']], 'หนังเทียม บุผ้านิ่ม', 'เช็ดด้วยผ้าหมาด', 'สายรัดหลังเท้ากันหลุด โบว์หน้าเท้าชิ้นเดียวก็เปลี่ยนชุดเรียบให้หวานได้', 1],
  ['satin-scrunchies', 'ยางรัดผมผ้าซาติน', 'hair', 69, null, 18, 'scrunchies', ONE, [['ชมพู', '#e9a7bf'], ['เขียวน้ำทะเล', '#0f7a78'], ['มินต์', '#a4d6c8'], ['ม่วงอ่อน', '#b9a3dd']], 'ผ้าซาติน ยางยืดด้านใน', 'ซักมือ', 'วงใหญ่ รัดแล้วไม่ทิ้งรอย ใส่ที่ข้อมือรอมัดผมก็น่ารัก', 1],
  ['sage-tee', 'เสื้อยืดสีเซจ', 'tops', 250, null, 98, 'sagetee2', SXL, [['เซจเข้ม', '#5f7a70']], 'ฝ้าย 100% เนื้อหนา 210 แกรม', TEE, 'สีเขียวหม่นที่ไม่ฉูดฉาด คอกระชับไม่ย้วย ใส่ได้ทุกวัน', 0],
  ['light-denim-shorts', 'ขาสั้นยีนส์ฟอก', 'bottoms', 420, null, 175, 'shorts', SXL, [['ฟ้าฟอก', '#a8c3d9']], 'เดนิมฝ้าย 100%', JEAN, 'เอวสูง ปลายพับ รอยขาดบางจุดเย็บกันลุ่ยไว้แล้ว', 1],
  ['sailor-stripe-tee', 'เสื้อยืดลายทางกะลาสี', 'tops', 290, null, 115, 'stripetee', SML, [['ขาวกรมท่า', '#2f4f7d']], 'ฝ้าย 100%', TEE, 'ลายทางกรมท่าบนพื้นขาว แขนล้ำเล็กน้อย ใส่กับกระโปรงยีนส์ขาวแล้วเหมือนไปทะเล', 0],
  ['puff-sleeve-sweater', 'สเวตเตอร์ไหมพรมแขนพอง', 'knits', 590, 750, 270, 'puffknit', ONE, [['ครีม', '#dcc3a5']], 'ไหมพรมผสมโมแฮร์ เนื้อโปร่ง', KNIT, 'แขนพองปลายจั๊ม เนื้อฟูแต่เบา ใส่ในห้องแอร์ได้ทั้งวัน', 1],
  ['denim-overalls', 'เอี๊ยมยีนส์ฟอก', 'dresses', 790, null, 350, 'overalls', SML, [['ฟ้าฟอก', '#8fa9c4']], 'เดนิมฝ้าย 100%', JEAN, 'สายปรับได้สองระดับ กระเป๋าหน้าใหญ่ใส่มือถือได้ สวมทับเสื้อยืดตัวไหนก็เข้า', 1],
  ['mini-backpack', 'เป้ใบเล็กสีพาสเทล', 'bags', 690, null, 315, 'minipack', ONE, [['ฟ้า', '#9cc3ea'], ['เซจ', '#97a192']], 'หนังเทียม ซิปโลหะ', 'เช็ดด้วยผ้าหมาด', 'ใบเล็กแต่ใส่แท็บเล็ตได้ มีช่องซิปด้านหน้าและช่องลับด้านหลัง', 1],
  ['lilac-tee', 'เสื้อยืดสีไลแลค', 'tops', 250, null, 98, 'lilactee', SML, [['ไลแลค', '#a999b4']], 'ฝ้ายผสมโมดัล เนื้อนิ่ม', TEE, 'ม่วงอ่อนที่ใส่แล้วหน้าไม่หมอง เนื้อผ้าทิ้งตัว ไม่ต้องรีดก็ใส่ได้', 0],
  ['gingham-mary-janes', 'แมรี่เจนลายตารางแดง', 'shoes', 750, null, 330, 'ginghamshoes', SHOE, [['แดงขาว', '#b8322c']], 'ผ้าฝ้ายลายตาราง สายหนังเทียม พื้นยาง', 'เช็ดเฉพาะจุด', 'ลายตารางเหมือนผ้าปูปิกนิก สายคาดปรับได้ ใส่กับถุงเท้าลูกไม้แล้วน่ารักมาก', 1],
  ['granny-square-cardigan', 'คาร์ดิแกนโครเชต์ลายดอก', 'knits', 990, null, 520, 'granny', ONE, [['น้ำตาลแดง', '#8d3f35']], 'ไหมพรมอะคริลิกถักมือ', KNIT, 'ดอกไม้ในตารางถักทีละช่องแล้วต่อเป็นตัว ใส่ทับชุดเรียบแล้วเด่นขึ้นทันที', 1],
  ['librarian-tote', 'กระเป๋าผ้า LIBRARIAN', 'bags', 250, null, 92, 'libtote', ONE, [['เขียวหม่น', '#7d9077']], 'แคนวาสฝ้าย', 'ซักมือ แยกสี', 'สำหรับคนที่มีหนังสือติดตัวเสมอ หูยาวสะพายไหล่ได้', 0],
  ['teal-plaid-skirt', 'กระโปรงพลีทลายสก๊อต', 'bottoms', 520, 650, 230, 'plaidskirt', SML, [['เขียวน้ำทะเล', '#2f5f6b']], 'โพลีเอสเตอร์ผสมวิสโคส จีบถาวร', 'ซักเครื่องในถุงตาข่าย', 'จีบคมไม่ต้องรีด ยาวคลุมเข่า ใส่กับถุงเท้าขาวและรองเท้าโลฟเฟอร์', 0],
  ['lace-socks', 'ถุงเท้าขอบลูกไม้', 'shoes', 89, null, 26, 'lacesocks', ONE, [['ครีม', '#e8dfcc']], 'ฝ้ายผสมไนลอน ขอบลูกไม้', 'ซักเครื่องในถุงตาข่าย', 'ขอบลูกไม้ระบายพอดีข้อเท้า เนื้อบางใส่กับรองเท้าส้นแบนได้', 1],
  ['white-fitted-tee', 'เสื้อยืดขาวทรงพอดีตัว', 'tops', 220, null, 85, 'whitetee', SXL, [['ขาว', '#f7f7f4']], 'ฝ้าย 100% เนื้อหนา 200 แกรม', TEE, 'เสื้อขาวที่ใส่ได้กับทุกอย่างในร้าน เนื้อหนาไม่บางจนเห็นข้างใน', 0],
  ['chain-mini-bag', 'กระเป๋าสายโซ่ใบจิ๋ว', 'bags', 390, null, 160, 'chainbag', ONE, [['มินต์', '#a8dccf'], ['ชมพู', '#f0b9bd']], 'หนังเทียม สายโซ่โลหะ', 'เช็ดด้วยผ้าแห้ง', 'ใส่ลิปกับบัตรได้พอดี เหมาะกับวันที่อยากถือน้อยที่สุด', 0],
  ['milk-hoodie', 'ฮู้ดดี้สีขาวนม', 'knits', 650, null, 300, 'milkhoodie', SXL, [['ขาวนม', '#f1efea']], 'ฝ้ายผสมโพลีเอสเตอร์ ด้านในขูดขน', TEE, 'ฮู้ดทรงสวยไม่ล้มพับ กระเป๋าหน้าใหญ่ ใส่กับกระโปรงหรือยีนส์ก็ได้', 0],
  ['straight-jeans', 'ยีนส์ทรงตรง', 'bottoms', 690, null, 315, 'jeans', SXL, [['ยีนส์กลาง', '#3f6396']], 'เดนิมฝ้ายผสมสแปนเด็กซ์ 2%', JEAN, 'ขาตรงยาวคลุมข้อ เอวกลาง พับปลายขึ้นหนึ่งทบก็ได้อีกลุค', 0],
  ['big-white-bow', 'โบว์ใหญ่สีขาว', 'hair', 149, null, 45, 'bigbow', ONE, [['ขาว', '#f5f3ee']], 'ผ้าฝ้ายอัดกาว กิ๊บโลหะ', 'เช็ดเฉพาะจุด', 'โบว์ทรงอยู่ตัวกว้าง 16 ซม. ติดครึ่งหัวแล้วเห็นชัดจากด้านหลัง', 0],
  ['pink-dotted-dress', 'เดรสสีชมพูผูกเอว', 'dresses', 650, 790, 280, 'pinkdress', SML, [['ชมพู', '#e2b3b3']], 'ฝ้ายผสมลินิน', 'ซักมือ แขวนตาก', 'กระโปรงบาน ผูกโบว์ที่เอว ผ้าโปร่งใส่วันร้อนได้สบาย', 0],
  ['knit-socks', 'ถุงเท้าไหมพรม', 'shoes', 99, null, 32, 'knitsocks', ONE, [['ม่วง', '#9b3fa6'], ['เทา', '#b9b6b3'], ['เหลือง', '#c9b132']], 'ฝ้ายผสมอะคริลิก', 'ซักเครื่องในถุงตาข่าย', 'เนื้อหนานุ่ม ลายถักทั้งคู่ ใส่กับผ้าใบให้ขอบโผล่ออกมานิดหน่อย', 0],
  ['nordic-cardigan', 'คาร์ดิแกนลายหิมะ', 'knits', 890, 1090, 430, 'nordic', SML, [['แดงเบอร์กันดี', '#6d3440']], 'วูลผสมอะคริลิก', KNIT, 'ลายหิมะรอบไหล่ กระดุมหน้าเต็มแถว เก็บไว้ใส่ตอนไปเที่ยวเหนือ', 0],
  ['plain-tote', 'กระเป๋าผ้าดิบ', 'bags', 190, null, 62, 'plaintote', ONE, [['ผ้าดิบ', '#d9d5cc']], 'แคนวาสฝ้ายดิบ', 'ซักมือ ตากในที่ร่ม', 'ใบเรียบไว้ติดเข็มกลัดหรือวาดเอง ก้นกว้างวางตั้งได้', 0],
];
const LOOK = ['sailor-stripe-tee', 'white-button-skirt', 'gingham-mary-janes'];

// ลูกค้าสมมติ นามสกุล "ตัวอย่าง" ทุกคน เพื่อไม่ให้ปนกับลูกค้าจริง
const PEOPLE = [
  ['มะลิ', '12/3 ซอยตัวอย่าง 4 แขวงตัวอย่าง', 'บางนา', 'กรุงเทพมหานคร', '10260'], ['ใบเตย', '88 หมู่ 5 ต.ตัวอย่าง', 'เมืองเชียงใหม่', 'เชียงใหม่', '50000'],
  ['น้ำผึ้ง', '45 ถนนตัวอย่าง ต.ตัวอย่าง', 'เมืองขอนแก่น', 'ขอนแก่น', '40000'], ['ฝ้าย', '9 หอพักตัวอย่าง ห้อง 204', 'ปากเกร็ด', 'นนทบุรี', '11120'],
  ['ข้าวหอม', '301 คอนโดตัวอย่าง ชั้น 7', 'ศรีราชา', 'ชลบุรี', '20110'], ['พลอย', '27/8 ซอยตัวอย่าง ต.ตัวอย่าง', 'หาดใหญ่', 'สงขลา', '90110'],
  ['ต้นกล้า', '5 หมู่บ้านตัวอย่าง', 'เมืองนครราชสีมา', 'นครราชสีมา', '30000'], ['เนย', '66 ถนนตัวอย่าง', 'เมืองภูเก็ต', 'ภูเก็ต', '83000'],
  ['อันนา', '19 ตึกตัวอย่าง ชั้น 3', 'ห้วยขวาง', 'กรุงเทพมหานคร', '10310'], ['พิมพ์', '102 หมู่ 2 ต.ตัวอย่าง', 'เมืองลำปาง', 'ลำปาง', '52000'],
];
const MEMBERS = 7, DEMO = 9;  // คนสุดท้ายคือบัญชีลูกค้าทดลอง คนที่เหลือสั่งแบบไม่สมัครสมาชิก

export async function seed(db) {
  const now = Date.now(), H = 36e5;
  const pass = Object.fromEntries(await Promise.all(['admin', 'manager', 'packer', 'customer'].map(async (k) => [k, await hashPassword(accounts[k].password)])));
  const ids = {};
  db.tx(() => {
    const user = (email, name, pw, role = 'customer', ago = 0) => Number(db.run('INSERT INTO users (email,name,phone,pass,role,created_at) VALUES (?,?,?,?,?,?)', email, name, '0800000000', pw, role, now - ago * DAY).lastInsertRowid);
    ids.owner = user(accounts.admin.email, accounts.admin.name, pass.admin, 'admin', 90);
    ids.customer = user(accounts.customer.email, accounts.customer.name, pass.customer, 'customer', 66);
    ids.manager = user(accounts.manager.email, accounts.manager.name, pass.manager, 'admin', 80);
    ids.packer = user(accounts.packer.email, accounts.packer.name, pass.packer, 'admin', 45);
    for (const role of ['owner', 'manager', 'packer']) db.run('INSERT INTO staff (user_id,role) VALUES (?,?)', ids[role], role);
    // ลูกค้าตัวอย่างไม่มีรหัสผ่าน จึงเข้าสู่ระบบไม่ได้
    PEOPLE.slice(0, MEMBERS).forEach(([name], i) => { ids[`p${i}`] = user(`sample${i + 1}@example.com`, `${name} ตัวอย่าง`, '', 'customer', 70 - i * 8); });
    db.run("INSERT INTO addresses (user_id,name,phone,line,district,province,postcode,is_default) VALUES (?,?,'0800000000',?,?,?,?,1)", ids.customer, accounts.customer.name, ...PEOPLE[DEMO].slice(1));
    CATS.forEach(([slug, name], i) => db.run('INSERT INTO categories (slug,name,sort) VALUES (?,?,?)', slug, name, i));
    PRODUCTS.forEach(([slug, name, cat, price, compare, cost, key, sizes, colors, material, care, desc, feat], n) => {
      const p = photos[key];
      const id = Number(db.run(`INSERT INTO products (slug,name,category_id,price,compare_at,cost,description,material,care,image,credit,credit_url,featured,created_at)
        VALUES (?,?,(SELECT id FROM categories WHERE slug=?),?,?,?,?,?,?,?,?,?,?,?)`, slug, name, cat, price, compare, cost, desc, material, care, p.src, p.by, p.page, feat, now - 62 * DAY - n * 3 * H).lastInsertRowid);
      colors.forEach(([color, hex], ci) => sizes.forEach((size, si) => {
        const k = (n * 7 + ci * 5 + si * 3) % 13;
        db.run('INSERT INTO variants (product_id,size,color,hex,sku,stock) VALUES (?,?,?,?,?,?)', id, size, color, hex, `P${String(id).padStart(3, '0')}-${ci + 1}${String(si + 1).padStart(2, '0')}`, (sizes === ONE ? 26 : 9) + k * 2);
      }));
    });
    db.run("INSERT INTO coupons (code,type,value,min_total) VALUES ('PHAP10','percent',10,600)");
    db.run("INSERT INTO coupons (code,type,value,min_total,max_uses,once) VALUES ('WELCOME50','fixed',50,300,100,1)");
    db.run("INSERT INTO coupons (code,type,value) VALUES ('FREESHIP','shipping',0)");
  });
  saveSettings(db, { look: LOOK.join(',') });

  // ออเดอร์ตัวอย่าง 60 วันย้อนหลัง สร้างผ่านกติกาเดียวกับหน้าร้าน แล้วค่อยย้อนวันที่
  let r = 20261230; const rnd = (n) => { r = (r + 0x6d2b79f5) | 0; let t = Math.imul(r ^ (r >>> 15), 1 | r); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; };
  const slip = fs.readFileSync(path.join(root, 'seed-slip.png')), made = [];
  const plan = []; for (let day = 59; day >= 0; day--) for (let k = (day < 30 ? 1 + rnd(2) : rnd(3)) + (day % 7 === 3 ? 1 : 0); k > 0; k--) plan.push(day);
  // ออเดอร์ท้ายสุดค้างอยู่คนละขั้น หน้า “งานวันนี้” จะได้มีงานครบทุกแบบ (นับจากใหม่สุด)
  const queue = ['pending', 'processing', 'review', 'review', 'processing', 'shipped', 'processing', 'shipped', 'processing', 'shipped', 'processing'];
  for (const [i, day] of plan.entries()) {
    const n = rnd(3) ? rnd(PEOPLE.length) : rnd(4), [name, line, district, province, postcode] = PEOPLE[n], email = n === DEMO ? accounts.customer.email : n < MEMBERS ? `sample${n + 1}@example.com` : `guest${n + 1}@example.com`;
    // ลูกค้าทดลองมีออเดอร์ที่เพิ่งได้รับหนึ่งใบ ไว้ลองขอคืนสินค้าและเขียนรีวิว
    const lost = i % 17 === 9 && day > 9, due = queue[plan.length - 1 - i] || (day > 5 ? 'delivered' : 'shipped'), to = lost ? 'cancelled' : n === DEMO && due === 'shipped' ? 'delivered' : due;
    const method = to === 'pending' ? 'promptpay' : to === 'review' ? 'transfer' : ['promptpay', 'promptpay', 'cod', 'transfer', 'card'][rnd(5)], stock = db.all('SELECT v.id FROM variants v JOIN products p ON p.id = v.product_id WHERE v.stock >= 4 ORDER BY p.featured DESC, v.id');
    const lines = [...new Map(Array.from({ length: 1 + rnd(3) }, () => { const id = stock[Math.min(rnd(stock.length), rnd(stock.length))].id; return [id, { variantId: id, qty: rnd(6) ? 1 : 2 }]; })).values()];
    const place = (coupon) => { const shipMethod = rnd(5) ? 'standard' : 'express', channel = ['web', 'web', 'web', 'line', 'instagram'][rnd(5)]; return placeManual(db, { lines, coupon, userId: n === DEMO ? ids.customer : n < MEMBERS ? ids[`p${n}`] : null, email, shipMethod, method, channel, by: channel === 'web' ? null : ids.manager, address: { name: n === DEMO ? accounts.customer.name : `${name} ตัวอย่าง`, phone: '0800000000', line, district, province, postcode } }); };
    // บางคนใช้โค้ด ถ้ายอดไม่ถึงเงื่อนไขก็สั่งแบบไม่ใช้โค้ด
    let o; try { o = place(['PHAP10', 'PHAP10', 'FREESHIP', 'WELCOME50'][rnd(9)]); } catch (e) { if (!(e instanceof ShopError)) throw e; o = place(); }
    if (method !== 'cod' && !['pending', 'review', 'cancelled'].includes(to)) moveOrder(db, o.id, 'processing', { note: 'ชำระเงินแล้ว', last4: method === 'card' ? '4242' : undefined, userId: method === 'transfer' ? ids.manager : null });
    if (to === 'review') { db.run("INSERT INTO slips VALUES (?,'image/png',?,?)", o.id, slip, now - 2 * H); moveOrder(db, o.id, 'review', { note: 'แนบสลิปแล้ว' }); }
    if (to === 'shipped' || to === 'delivered') moveOrder(db, o.id, 'shipped', { tracking: `DEMO${100000 + i}TH`, carrier: ['ไปรษณีย์ไทย', 'Flash Express'][i % 2], userId: ids.packer });
    if (to === 'delivered') moveOrder(db, o.id, 'delivered');
    if (to === 'cancelled') moveOrder(db, o.id, 'cancelled', { note: 'ลูกค้ายกเลิก' });
    const at = Math.min(now - day * DAY - (1 + rnd(9)) * H - rnd(60) * 6e4, now - (12 + i % 7) * 6e4), step = { processing: 0.6 * H, review: 0.4 * H, shipped: 22 * H, delivered: 40 * H, cancelled: 3 * H };
    const number = `PH${new Date(at + 7 * H).toISOString().slice(2, 10).replaceAll('-', '')}${o.number.slice(8)}`; // เลขออเดอร์ขึ้นต้นด้วยวันที่สั่ง
    db.run('UPDATE orders SET created_at = ?, number = ? WHERE id = ?', at, number, o.id);
    let t = at; for (const [k, e] of db.all('SELECT id, status FROM order_events WHERE order_id = ? ORDER BY id', o.id).entries()) { if (k) t += step[e.status]; db.run('UPDATE order_events SET at = ? WHERE id = ?', Math.min(t, now - (9 - k) * 6e4), e.id); if (e.status === 'review') db.run('UPDATE slips SET at = ? WHERE order_id = ?', t, o.id); }
    made.push({ id: o.id, number, day, to, n });
  }
  // วันที่ของออเดอร์ตัวอย่างถูกย้อนไปแล้ว จึงสร้างประวัติสต็อกใหม่ให้ตรงกับวันนั้น
  db.run('DELETE FROM stock_moves'); backfillMoves(db);

  // งานประจำวันของร้าน: ของเข้า ของเสีย โน้ต ป้าย คำขอคืน และรีวิว
  const v = (slug, n = 0) => db.get('SELECT v.id FROM variants v JOIN products p ON p.id = v.product_id WHERE p.slug = ? ORDER BY v.id LIMIT 1 OFFSET ?', slug, n).id;
  const empty = (id, left) => { const s = db.get('SELECT stock FROM variants WHERE id = ?', id).stock; if (s > left) moveStock(db, id, left - s, 'loss', { note: 'ย้ายไปขายหน้าร้าน', userId: ids.manager }); };
  db.tx(() => {
    for (const [slug, n, left] of [['mint-sneakers', 1, 2], ['mint-sneakers', 2, 0], ['wildflower-tee', 1, 3], ['bow-flats', 2, 1], ['big-white-bow', 0, 0], ['denim-overalls', 0, 2]]) empty(v(slug, n), left);
    for (const [slug, n, q] of [['cream-hair-ribbon', 0, 20], ['pastel-hoodie', 1, 8], ['sage-tee', 1, 12]]) moveStock(db, v(slug, n), q, 'receive', { note: 'ใบส่งของ SP-018', userId: ids.packer });
    moveStock(db, v('lace-socks'), -1, 'loss', { note: 'ขอบลุ่ย', userId: ids.packer });
  });
  const done = made.filter((o) => o.to === 'delivered'), recent = done.filter((o) => o.day <= 9 && o.n !== DEMO).slice(-4), pack = made.filter((o) => o.to === 'processing');
  const ask = (o, reason, note) => { const all = returnable(db, o.id).filter((x) => x.rest > 0), i = (reason === 'size' && all.find((x) => !x.size.startsWith('ฟรี'))) || all[0]; return { id: askReturn(db, o.id, { items: [{ id: i.id, qty: 1 }], reason, note }), item: i }; };
  const stories = [['size', 'ลองแล้วไม่พอดี อยากเปลี่ยนไซซ์'], ['damaged', 'มีรอยด้ายหลุดตรงตะเข็บ ประมาณ 2 ซม.'], ['wrong', 'สีไม่ตรงกับที่สั่ง'], ['mind', '']];
  recent.forEach((o, i) => {
    const a = ask(o, ...stories[i]); if (i === 2) answerReturn(db, a.id, 'approved', { reply: 'ส่งกลับมาได้เลยค่ะ ร้านออกค่าส่งให้', userId: ids.manager });
    if (i === 3) closeReturn(db, a.id, { amount: refundValue(db.get('SELECT * FROM orders WHERE id = ?', o.id), a.item.price), restock: [a.item.id], userId: ids.manager });
    db.run('UPDATE returns SET created_at = ? WHERE id = ?', now - (30 - i * 6) * H, a.id);
  });
  const old = done.find((o) => o.day < 25 && db.get('SELECT total FROM orders WHERE id = ?', o.id).total > 300);
  if (old) refundOrder(db, old.id, { amount: 50, reason: 'damaged', note: 'ชดเชยกล่องบุบ', userId: ids.manager });
  const note = (o, who, body, ago) => o && db.run('INSERT INTO order_notes (order_id,user_id,body,at) VALUES (?,?,?,?)', o.id, who, body, now - ago * H);
  const tag = (o, t) => o && db.run('INSERT OR IGNORE INTO order_tags VALUES (?,?)', o.id, t);
  note(pack[0], ids.manager, 'ลูกค้าขอห่อเป็นของขวัญ ไม่ต้องใส่ใบเสร็จ', 5); tag(pack[0], 'ห่อของขวัญ'); note(pack[1], ids.packer, 'รอไซซ์ M จากหน้าร้าน พรุ่งนี้ส่ง', 3); tag(pack[1], 'รอของ'); tag(pack[2], 'ห่อของขวัญ');
  if (pack[0]) db.run("UPDATE orders SET note = 'ฝากเขียนการ์ดว่า สุขสันต์วันเกิดนะ' WHERE id = ?", pack[0].id);
  if (pack[1]) db.run('UPDATE orders SET printed_at = ? WHERE id = ?', now - 2 * H, pack[1].id);
  db.run("INSERT INTO customer_notes VALUES ('sample1@example.com','ชอบสีเขียว ใส่ไซซ์ S ส่งก่อนบ่ายสองจะสะดวกที่สุด',?)", now - 9 * DAY);
  // รีวิวหมวดละหนึ่ง ข้อความจะได้ตรงกับของ
  const says = { tops: [5, 'ผ้านิ่มกว่าที่คิด ใส่ไปเรียนมาแล้ว'], knits: [4, 'น่ารักมาก แต่สีจริงเข้มกว่าในรูปนิดหน่อย'], shoes: [2, 'ไซซ์เล็กกว่าตาราง ต้องแลกใหม่'], bottoms: [5, 'ใส่กับเสื้อยืดแล้วเข้ากันพอดี'], bags: [4, 'ใช้ทุกวันเลย ใส่ของได้เยอะ'], dresses: [5, 'ทรงสวยเหมือนในรูป ส่งไวด้วย'] }; let nth = 0;
  for (const o of done.filter((x) => x.n < MEMBERS).reverse()) {
    const i = db.all('SELECT i.product_id, k.slug FROM order_items i JOIN products p ON p.id = i.product_id JOIN categories k ON k.id = p.category_id WHERE i.order_id = ? ORDER BY i.id', o.id).find((x) => says[x.slug]); if (!i) continue;
    const [stars, body] = says[i.slug]; delete says[i.slug]; nth += 1;
    db.run('INSERT INTO reviews (product_id,user_id,rating,body,created_at,reply,replied_at) VALUES (?,?,?,?,?,?,?)', i.product_id, ids[`p${o.n}`], stars, `(รีวิวตัวอย่าง) ${body}`, now - nth * 31 * H, nth === 3 ? 'ขอบคุณค่ะ ดีใจที่เล่าให้ฟังนะคะ' : '', nth === 3 ? now - 20 * H : null);
  }
  const act = (who, action, target, href, ago) => db.run('INSERT INTO activity (user_id,action,target,href,at) VALUES (?,?,?,?,?)', who, action, target, href, now - ago * H);
  act(ids.packer, 'รับของเข้า', '3 ตัวเลือก +40 ชิ้น', '/admin/stock/history?reason=receive', 30);
  for (const o of made.filter((x) => x.to === 'shipped').slice(-3)) act(ids.packer, 'แจ้งจัดส่ง', o.number, `/admin/orders/${o.number}`, 20);
  if (old) act(ids.manager, 'คืนเงิน ฿50', old.number, `/admin/orders/${old.number}`, 8);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = path.join(root, 'data', 'shop.db');
  if (process.argv.includes('--reset')) for (const s of ['', '-wal', '-shm']) fs.rmSync(file + s, { force: true });
  const db = openDb(file);
  if (db.get('SELECT COUNT(*) n FROM products').n) console.log('มีข้อมูลอยู่แล้ว ใช้ npm run reset ถ้าต้องการเริ่มใหม่');
  else { await seed(db); console.log('สร้างข้อมูลตัวอย่างแล้ว'); }
  db.close();
}
