# น้ำเสียง · Water Voices

**ศูนย์แจ้งเหตุและติดตามการแก้ไขมลพิษทางน้ำ** — เว็บแอปสำหรับชุมชน ใช้แจ้งปัญหาน้ำเสียพร้อมรูปและตำแหน่ง ติดตามสถานะการแก้ไข ดูแผนที่จุดเสี่ยง และให้ผู้ดูแลดูข้อมูลแยกตามผู้ส่งแต่ละคนได้ในที่เดียว

ออกแบบแบบ mobile-first ตัวหนังสือใหญ่ พื้นหลังขาว ตัวอักษรเข้ม ใช้งานง่ายสำหรับเด็กและผู้สูงอายุ โดยแสดงเมนูหลักทั้ง 3 อย่างบนหน้าจอแรกโดยไม่ต้องเลื่อน

## ฟีเจอร์

### 1) แจ้งเหตุน้ำเสียทันที

- ถ่ายรูปหรือเลือกรูปจากมือถือ (ระบบย่อขนาดรูปก่อนส่ง)
- ดึงตำแหน่ง GPS อัตโนมัติ พร้อมช่องจุดสังเกต/ชื่อสถานที่
- เลือกอาการที่พบได้ 4 อย่าง: **น้ำดำ / กลิ่นเหม็น / ปลาตาย / สารเคมี**
- พิมพ์รายละเอียด หรือใช้ **พูดแทนการพิมพ์** (Web Speech API ภาษาไทย)
- เลือกหน่วยงานปลายทาง: **อบต./เทศบาล, กรมควบคุมมลพิษ, อุตสาหกรรมจังหวัด, เอกชน/อาสาสมัคร**
- ระบุชื่อ เบอร์โทร และช่องทางติดต่ออื่น (ไม่บังคับ) — แสดงเฉพาะผู้ดูแลระบบ
- ได้รับรหัสติดตามทันที เช่น `NS-ABC123`

### 2) ติดตามสถานะเรื่องที่แจ้ง

- ค้นหาด้วยรหัสเรื่อง ชื่อสถานที่ หรือคำในรายละเอียด
- กรองตามสถานะ: **รอรับเรื่อง / ส่งต่อหน่วยงานแล้ว / กำลังแก้ไข / แก้ไขเสร็จสิ้น**
- แสดงแถบความคืบหน้า 4 ขั้น และช่องทางติดต่อหน่วยงานที่รับผิดชอบ
- ปุ่มโทร/อีเมลพร้อมรหัสเรื่องสำหรับแจ้งเจ้าหน้าที่
- มีแผง “สำหรับเจ้าหน้าที่” สำหรับอัปเดตสถานะ (ใช้รหัส PIN) และลิงก์เข้าหน้าผู้ดูแล

### 3) แผนที่จุดเสี่ยงมลพิษทางน้ำ

- แสดงหมุดของจุดที่เคยมีผู้แจ้ง (ใช้ OpenStreetMap + Leaflet)
- สีหมุดตรงกับสถานะ และมีคำอธิบายสี
- คลิกหมุดเพื่อดูอาการ สถานะ และลิงก์ไปหน้าติดตาม
- มีปุ่ม “ตำแหน่งฉัน” และสลับแสดง/ซ่อนจุดตัวอย่าง
- หากโหลดแผนที่ไม่ได้ จะแสดงรายการจุดเสี่ยงด้านล่างแทน

### 4) หน้าผู้ดูแล — ข้อมูลผู้แจ้งแยกตามรายคน

เปิดที่เมนู **“สำหรับผู้ดูแลระบบ”** หรือ `#admin` แล้วใส่ PIN เดียวกับรหัสอัปเดตสถานะ (ค่าเริ่มต้น `1234`)

- จัดกลุ่มเรื่องทั้งหมด **แยกตามผู้ส่งแต่ละคน** (จับคู่ด้วยเบอร์โทร → token ในเบราว์เซอร์ → ชื่อ → รหัสเรื่อง)
- การ์ดผู้ส่งแสดงชื่อ เบอร์โทร ช่องทางติดต่อ รหัสผู้ส่ง จำนวนครั้งที่ส่ง วันที่-เวลาส่งล่าสุด สถานะล่าสุด พื้นที่/อาการ/พิกัด และรูป thumbnail
- ค้นหาด้วยชื่อ เบอร์ รหัสผู้ส่ง หรือพื้นที่ และกรองตามสถานะได้
- กดผู้ส่งเพื่อดูเรื่องทั้งหมดของคนนั้น กดเรื่องเพื่อเปิด **รายละเอียดเคสครบในที่เดียว**: ข้อมูลติดต่อ อาการ รายละเอียด จุดสังเกต พิกัด ลิงก์แผนที่ รูปภาพ และประวัติการดำเนินการ
- ปุ่มเปลี่ยนสถานะทั้ง 4 สถานะ และปุ่ม **ส่งต่อหน่วยงานทันที** ทั้ง 4 หน่วยงาน
- แสดงสถานะระบบจัดเก็บข้อมูล (Supabase / Google Sheets / ไฟล์สำรอง) และเวลาซิงก์ล่าสุด
- ปุ่ม **ดาวน์โหลดข้อมูลทั้งหมด** เป็น CSV (เปิดใน Excel ได้) หรือ JSON (รวมรูปเป็น data URL)
- PIN ถูกเก็บใน `sessionStorage` ของแท็บนั้น และหายเมื่อปิดแท็บ

## การเก็บข้อมูลให้อยู่ถาวร

ระบบเก็บข้อมูล 2 ชั้นเสมอ:

1. **ไฟล์หลักในเครื่อง** ที่ `data/reports.jsonl` และสำเนาสำรองแบบหมุนเวียนใน `data/backups/`
2. **ฐานข้อมูลภายนอก** (ถ้าตั้งค่าไว้) — Supabase หรือ Google Sheets Webhook

เมื่อตั้งค่าฐานข้อมูลภายนอก ระบบจะ:

- โหลดข้อมูลจากฐานข้อมูลภายนอกมาตอนเริ่มทำงาน แล้ว merge กับไฟล์ในเครื่อง (ใช้รายการที่อัปเดตล่าสุด)
- เขียนขึ้นฐานข้อมูลภายนอกทุกครั้งที่แจ้งเรื่องใหม่ เปลี่ยนสถานะ หรือส่งต่อ
- ถ้าฐานข้อมูลภายนอกล่ม ยังบันทึกไฟล์ในเครื่องได้และแสดงคำเตือน โดยไม่ทำให้ผู้ใช้แจ้งเหตุไม่ได้
- สำรองไฟล์อัตโนมัติทุก `BACKUP_INTERVAL_MINUTES` นาที เก็บล่าสุด `BACKUP_KEEP` ชุด
- ถ้าไฟล์หลักหายหรือว่าง แต่ยังมีไฟล์สำรอง ระบบจะกู้คืนจากไฟล์สำรองล่าสุดให้อัตโนมัติตอนเริ่มทำงาน

> **สำคัญสำหรับ Render ฟรี:** `data/` เป็นดิสก์ชั่วคราวและหายเมื่อ redeploy/รีสตาร์ท จึงควรตั้ง Supabase หรือ Google Sheets Webhook เพื่อให้ข้อมูลอยู่ถาวร (หรือใช้ Persistent Disk ในแผนเสียเงิน)

## โครงสร้างไฟล์

```
server.js          เซิร์ฟเวอร์ Node.js ไม่มี dependency ภายนอก
package.json       คำสั่ง start/dev
render.yaml        Blueprint สำหรับ Render
site/index.html    หน้าเว็บทั้งหมด (SPA 4 มุมมอง)
site/styles.css    ดีไซน์ mobile-first + หน้าผู้ดูแล
site/app.js        ตรรกะแจ้งเหตุ / ติดตาม / แผนที่ / ผู้ดูแล / ส่งออกข้อมูล
README.md
```

ข้อมูลและไฟล์สำรองไม่ขึ้น GitHub (อยู่ใน `.gitignore`) — รูปถูกเก็บเป็น data URL ภายในรายการเดียวกัน

## รันในเครื่อง

ต้องมี **Node.js 20 ขึ้นไป** ไม่ต้อง `npm install`

```bash
npm start
# หรือ
node server.js
```

เปิด http://localhost:8080

### ตัวแปรสภาพแวดล้อม

| ตัวแปร | ค่าเริ่มต้น | ความหมาย |
| --- | --- | --- |
| `PORT` | `8080` | พอร์ตเซิร์ฟเวอร์ (Render กำหนดให้อัตโนมัติ) |
| `HOST` | `0.0.0.0` | อินเทอร์เฟซที่ผูกพอร์ต |
| `DATA_DIR` | `./data` | ที่เก็บ `reports.jsonl` และโฟลเดอร์ `backups/` |
| `SITE_DIR` | `./site` | โฟลเดอร์เว็บ |
| `SEED_DATA` | `1` | ตั้งเป็น `0` เพื่อไม่สร้างข้อมูลตัวอย่างเมื่อไฟล์ว่าง |
| `STAFF_PIN` | `1234` | รหัสอัปเดตสถานะ + เข้าหน้าผู้ดูแล — **ต้องเปลี่ยนเมื่อใช้งานจริง** |
| `SUPABASE_URL` | — | URL โปรเจกต์ Supabase เช่น `https://xxxx.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | — | Service role key (แนะนำ) ใช้ฝั่งเซิร์ฟเวอร์เท่านั้น |
| `SUPABASE_KEY` / `SUPABASE_ANON_KEY` | — | ทางเลือกสำรองถ้าไม่มี service role key |
| `SUPABASE_TABLE` | `reports` | ชื่อตารางใน Supabase |
| `SHEETS_WEBHOOK_URL` | — | URL Webhook ของ Google Apps Script (ใช้เมื่อไม่ตั้ง Supabase) |
| `SHEETS_WEBHOOK_TOKEN` | — | token ตรวจสอบฝั่ง Webhook (ไม่บังคับ แต่แนะนำ) |
| `BACKUP_KEEP` | `8` | จำนวนไฟล์สำรองในเครื่องที่เก็บไว้ (1–50) |
| `BACKUP_INTERVAL_MINUTES` | `10` | ความถี่ในการสำรองไฟล์ (1–1440 นาที) |

ถ้าตั้งทั้ง Supabase และ Webhook ระบบจะเลือก **Supabase** ก่อน

ตัวอย่างการรันแบบไม่กระทบข้อมูลจริง:

```powershell
$env:PORT=8099
$env:DATA_DIR="$env:TEMP\namsiang-test"
$env:SEED_DATA=1
node server.js
```

## ตั้งค่า Supabase

1. สร้างโปรเจกต์ที่ [supabase.com](https://supabase.com) แล้วเปิด **SQL Editor** รัน:

```sql
create table if not exists public.reports (
  code text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.reports enable row level security;
-- ไม่ต้องสร้าง policy สาธารณะ เพราะเซิร์ฟเวอร์ใช้ service role key
```

2. คัดลอก **Project URL** และ **service_role key** จาก Project Settings → API
3. ตั้งตัวแปรบน Render (Environment):

```
SUPABASE_URL=https://xxxxxxxx.supabase.co
SUPABASE_SERVICE_ROLE_KEY=eyJ...
SUPABASE_TABLE=reports
```

4. Deploy ใหม่ เปิดหน้า `/api/health` จะเห็น `storage.mode = "supabase"`

> service role key มีสิทธิ์เต็มในฐานข้อมูล อย่าใส่ในโค้ดฝั่งเบราว์เซอร์หรือ commit ลง Git — ระบบนี้อ่านจาก environment variable ฝั่งเซิร์ฟเวอร์เท่านั้น

## ตั้งค่า Google Sheets Webhook

ตั้ง `SHEETS_WEBHOOK_URL` เป็น URL ของ Apps Script Web App ที่รองรับสัญญา:

- `GET <url>?action=list&token=...` → ตอบ JSON เป็น array ของ report หรือ `{ "reports": [...] }`
- `POST <url>` body JSON `{ "action": "upsert", "token": "...", "report": {...} }` → บันทึก/อัปเดตแถวตาม `code`

ตัวอย่าง Apps Script (วางใน Extensions → Apps Script แล้ว Deploy เป็น Web App, Execute as Me, Who has access: Anyone):

```javascript
const TOKEN = 'เปลี่ยนเป็นรหัสลับ';
const SHEET_NAME = 'reports';

function sheet_() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    sh.appendRow(['code', 'payload', 'updated_at']);
  }
  return sh;
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  if ((e.parameter.token || '') !== TOKEN) return json_({ ok: false });
  const rows = sheet_().getDataRange().getValues().slice(1);
  const reports = rows.filter(r => r[0]).map(r => JSON.parse(r[1]));
  return json_({ ok: true, reports: reports });
}

function doPost(e) {
  const body = JSON.parse(e.postData.contents || '{}');
  if (body.token !== TOKEN || body.action !== 'upsert' || !body.report) {
    return json_({ ok: false });
  }
  const sh = sheet_();
  const rows = sh.getDataRange().getValues();
  const report = body.report;
  const line = [report.code, JSON.stringify(report), report.updatedAt || new Date().toISOString()];
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(report.code)) {
      sh.getRange(i + 1, 1, 1, 3).setValues([line]);
      return json_({ ok: true });
    }
  }
  sh.appendRow(line);
  return json_({ ok: true });
}
```

แล้วตั้ง `SHEETS_WEBHOOK_URL` และ `SHEETS_WEBHOOK_TOKEN` ให้ตรงกัน

> Google Sheets เหมาะกับงานเล็กถึงกลางและตั้งค่าง่าย แต่มีข้อจำกัดจำนวนเซลล์/ความเร็ว และเก็บข้อมูลส่วนตัวในสเปรดชีต — ควรจำกัดสิทธิ์การเข้าถึงไฟล์ หากใช้งานจริงจังแนะนำ Supabase
>
> ข้อจำกัดสำคัญ: เซลล์ Google Sheets เก็บได้ไม่เกิน 50,000 ตัวอักษร ระบบจะละรูปภาพออกจาก payload ที่ส่งขึ้น Sheets เมื่อใหญ่เกินกำหนด โดยยังเก็บรูปไว้ในไฟล์สำรองในเครื่อง — ถ้าต้องให้รูปอยู่ถาวรด้วย ให้ใช้ Supabase หรือ Persistent Disk

## API

| Method | Path | ใช้ทำอะไร |
| --- | --- | --- |
| `GET` | `/api/health` | ตรวจสุขภาพเซิร์ฟเวอร์ + สถานะระบบจัดเก็บ |
| `GET` | `/api/meta` | รายการสถานะ/อาการ/หน่วยงานและช่องทางติดต่อ |
| `GET` | `/api/reports?status=&limit=` | รายการเรื่อง + สถิติ (ไม่รวมชื่อ/เบอร์ผู้แจ้ง) |
| `POST` | `/api/reports` | สร้างเรื่องใหม่ (JSON) |
| `GET` | `/api/reports/:code` | รายละเอียดเรื่องเดียว |
| `GET` | `/api/reports/:code/photo` | รูปหลักฐานของเรื่อง |
| `POST` | `/api/reports/status` | อัปเดตสถานะด้วย `{ code, pin, status }` |
| `POST` | `/api/reports/forward` | ส่งต่อหน่วยงานด้วย `{ code, pin, route, note? }` |
| `POST` | `/api/admin/reports` | ข้อมูลผู้ดูแล (ต้องมี `{ pin }`) — จัดกลุ่มผู้ส่ง + ข้อมูลติดต่อ |
| `POST` | `/api/admin/export` | ดาวน์โหลดทั้งหมดด้วย `{ pin, format }` โดย `format` เป็น `csv` หรือ `json` |

ตัวอย่างการแจ้งเหตุ:

```json
{
  "symptoms": ["dark", "smell"],
  "note": "น้ำดำไหลออกจากท่อ มีกลิ่นแรง",
  "lat": 13.7563,
  "lng": 100.5018,
  "accuracy": 25,
  "locationText": "คลองบางกะปิ ใกล้ตลาด",
  "route": "pcd",
  "reporterName": "ผู้แจ้ง",
  "reporterPhone": "08xxxxxxxx",
  "reporterContact": "line: somchai",
  "senderToken": "token-สุ่มจากเบราว์เซอร์",
  "photo": "data:image/jpeg;base64,..."
}
```

`route` ใช้ค่า `local`, `pcd`, `industry` หรือ `ngo`
`symptoms` ใช้ค่า `dark`, `smell`, `fishkill`, `chemical`

## Deploy บน Render

1. Push repo นี้ขึ้น GitHub (public)
2. ที่ Render เลือก **New → Blueprint** แล้วเลือก repo (อ่าน `render.yaml`)
   หรือ **New → Web Service**:
   - Runtime: **Node**
   - Build command: `npm install`
   - Start command: `npm start`
   - Health check path: `/api/health`
3. ตั้ง Environment Variables อย่างน้อย `STAFF_PIN` และตัวแปรฐานข้อมูล (`SUPABASE_*` หรือ `SHEETS_WEBHOOK_*`)
4. Deploy แล้วเปิด URL ที่ Render ให้

> Render ฟรีจะ sleep เมื่อไม่มีคนใช้ (คำขอแรกอาจช้า) และ `data/` เป็นดิสก์ชั่วคราว — ใช้ Supabase/Sheets ตามด้านบนเพื่อให้ข้อมูลรอดจากการรีสตาร์ทหรือ redeploy ถ้าเลือกใช้ Persistent Disk (แผนเสียเงิน) ให้ mount เช่น `/var/data` แล้วตั้ง `DATA_DIR=/var/data`

## ความเป็นส่วนตัวและความปลอดภัย

- ชื่อ เบอร์โทร และช่องทางติดต่อของผู้แจ้ง **ไม่ถูกส่งออกใน API สาธารณะ** — เปิดให้เฉพาะคำขอที่ใส่ PIN ผู้ดูแลถูกต้อง
- ข้อมูลที่เผยแพร่สาธารณะคือ อาการ จุดสังเกต/พิกัด สถานะ และรูปหลักฐาน เพื่อเตือนภัยชุมชน
- ไฟล์ CSV/JSON ที่ส่งออกมีข้อมูลส่วนตัว ควรเก็บอย่างปลอดภัยและลบเมื่อไม่ใช้
- PIN เป็นรหัสเดียวของระบบ (ทั้งอัปเดตสถานะและหน้าผู้ดูแล) ไม่มีบัญชีผู้ใช้แยกหรือบันทึกว่าใครทำรายการ — ควรใช้ PIN ที่เดายากและเปลี่ยนเป็นระยะ
- ระบบไม่มี moderation อัตโนมัติหรือการลบเนื้อหาผ่านหน้าเว็บ

## ข้อจำกัดที่ควรทราบ

- การพูดเป็นข้อความใช้ Web Speech API ซึ่งทำงานได้ดีบน Chrome/Edge/Safari รุ่นใหม่ และต้องใช้ HTTPS (หรือ localhost)
- แผนที่ใช้ Leaflet + OpenStreetMap ผ่าน CDN ต้องต่ออินเทอร์เน็ต หากโหลดไม่ได้ระบบจะแสดงรายการจุดเสี่ยงแทน
- ข้อมูลตัวอย่าง (`NS-DEMO1`–`NS-DEMO6`, `sample: true`) มีไว้สาธิต ไม่ใช่เหตุการณ์จริง และไม่ถูกนับในสถิติหรือแสดงในหน้าผู้ดูแล แต่จะถูกรวมในไฟล์ส่งออกทั้งหมด
- การจัดกลุ่มผู้ส่งใช้เบอร์โทรก่อน ถ้าไม่มีเบอร์จะใช้ token ที่เบราว์เซอร์สร้างให้ต่อเครื่อง/ต่อเบราว์เซอร์ ถ้าผู้แจ้งเปลี่ยนเครื่องหรือล้างข้อมูลเบราว์เซอร์และไม่ให้เบอร์ จะกลายเป็นผู้ส่งใหม่
- ระบบยังไม่มีผู้ดูแลลบเนื้อหา/รูปภาพ หรือ moderation อัตโนมัติ

## หมายเหตุสำหรับ repository นี้

ชุดที่อัปโหลดเป็นชุดสำหรับ **Node.js + Render** เท่านั้น ไม่ได้รวม `server.cs`, `server.exe`, ไฟล์ `.bat`/`.vbs`, โฟลเดอร์ `tools/`, `node_modules/` หรือข้อมูลใน `data/` ตามคำขอ (อยู่ใน `.gitignore`)
