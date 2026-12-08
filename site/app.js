/* ============================================================
   น้ำเสียง · Water Voices — client application
   ทำงานได้ทั้งโหมดเชื่อมต่อเซิร์ฟเวอร์ และโหมดออฟไลน์
   ============================================================ */

'use strict';

/* ---------------- ข้อมูลพื้นฐาน ---------------- */

const ISSUES = {
  all:         { label: 'ทุกประเภท',        icon: 'waves',   color: '#0f766e' },
  community:   { label: 'น้ำเสียชุมชน',      icon: 'drop',    color: '#0e8c82' },
  agriculture: { label: 'เกษตรและปศุสัตว์',  icon: 'sprout',  color: '#a9822f' },
  industry:    { label: 'อุตสาหกรรม',        icon: 'factory', color: '#c4654f' },
  waste:       { label: 'ขยะและพลาสติก',     icon: 'trash',   color: '#6c7f9e' },
  erosion:     { label: 'ตะกอนและกัดเซาะ',   icon: 'waves',   color: '#8a74a8' },
  ecosystem:   { label: 'ระบบนิเวศ',          icon: 'fish',    color: '#3f8b6a' }
};

const SEVERITIES = {
  low:      { label: 'เริ่มสังเกต', short: 'เบา',    color: '#6aa877' },
  medium:   { label: 'น่ากังวล',    short: 'กลาง',   color: '#d9a43a' },
  high:     { label: 'รุนแรง',      short: 'รุนแรง', color: '#de7d4d' },
  critical: { label: 'วิกฤต',       short: 'วิกฤต',  color: '#d6505d' }
};

const REGIONS = {
  north: {
    label: 'ภาคเหนือ', short: 'เหนือ', color: '#4c8d7a',
    desc: 'เสียงจากแม่น้ำปิง วัง ยม น่าน แม่น้ำกก และลุ่มน้ำบนภูเขา ที่เผชิญตะกอน น้ำป่า และการเปลี่ยนทางเดินของน้ำ'
  },
  northeast: {
    label: 'ภาคตะวันออกเฉียงเหนือ', short: 'อีสาน', color: '#b98a3b',
    desc: 'เสียงจากแม่น้ำชี มูล และลำน้ำสาขา ที่ผูกชีวิตผู้คนเข้ากับการเกษตร ปลา และแหล่งน้ำชุมชน'
  },
  central: {
    label: 'ภาคกลาง', short: 'กลาง', color: '#0f766e',
    desc: 'เสียงจากเจ้าพระยา ท่าจีน คลองสายหลัก และพื้นที่เมืองที่ต้องรับน้ำทิ้งจากชุมชนและอุตสาหกรรมพร้อมกัน'
  },
  east: {
    label: 'ภาคตะวันออก', short: 'ตะวันออก', color: '#3b82a0',
    desc: 'เสียงจากชายฝั่งระยอง จันทบุรี ตราด คลองในนิคม และปากแม่น้ำที่เชื่อมกับเศรษฐกิจชายฝั่ง'
  },
  west: {
    label: 'ภาคตะวันตก', short: 'ตะวันตก', color: '#8a7f5c',
    desc: 'เสียงจากแม่น้ำแคว แม่กลอง และลุ่มน้ำตะวันตก ที่พึ่งพาป่า ต้นน้ำ และการท่องเที่ยวอย่างใกล้ชิด'
  },
  south: {
    label: 'ภาคใต้', short: 'ใต้', color: '#5a8fa8',
    desc: 'เสียงจากทะเลสาบสงขลา ชายฝั่งอันดามัน และอ่าวไทย ที่เชื่อมกับประมง ชุมชนริมน้ำ และการท่องเที่ยว'
  }
};

const PROVINCES = [
  ['เชียงราย','north'],['เชียงใหม่','north'],['น่าน','north'],['พะเยา','north'],['แพร่','north'],
  ['แม่ฮ่องสอน','north'],['ลำปาง','north'],['ลำพูน','north'],['อุตรดิตถ์','north'],
  ['กาฬสินธุ์','northeast'],['ขอนแก่น','northeast'],['ชัยภูมิ','northeast'],['นครพนม','northeast'],
  ['นครราชสีมา','northeast'],['บึงกาฬ','northeast'],['บุรีรัมย์','northeast'],['มหาสารคาม','northeast'],
  ['มุกดาหาร','northeast'],['ยโสธร','northeast'],['ร้อยเอ็ด','northeast'],['เลย','northeast'],
  ['ศรีสะเกษ','northeast'],['สกลนคร','northeast'],['สุรินทร์','northeast'],['หนองคาย','northeast'],
  ['หนองบัวลำภู','northeast'],['อำนาจเจริญ','northeast'],['อุดรธานี','northeast'],['อุบลราชธานี','northeast'],
  ['กรุงเทพมหานคร','central'],['กำแพงเพชร','central'],['ชัยนาท','central'],['นครนายก','central'],
  ['นครปฐม','central'],['นครสวรรค์','central'],['นนทบุรี','central'],['ปทุมธานี','central'],
  ['พระนครศรีอยุธยา','central'],['พิจิตร','central'],['พิษณุโลก','central'],['เพชรบูรณ์','central'],
  ['ลพบุรี','central'],['สมุทรปราการ','central'],['สมุทรสาคร','central'],['สมุทรสงคราม','central'],
  ['สระบุรี','central'],['สิงห์บุรี','central'],['สุโขทัย','central'],['สุพรรณบุรี','central'],
  ['อ่างทอง','central'],['อุทัยธานี','central'],
  ['จันทบุรี','east'],['ฉะเชิงเทรา','east'],['ชลบุรี','east'],['ตราด','east'],['ปราจีนบุรี','east'],
  ['ระยอง','east'],['สระแก้ว','east'],
  ['กาญจนบุรี','west'],['ตาก','west'],['ประจวบคีรีขันธ์','west'],['เพชรบุรี','west'],['ราชบุรี','west'],
  ['กระบี่','south'],['ชุมพร','south'],['ตรัง','south'],['นครศรีธรรมราช','south'],['นราธิวาส','south'],
  ['ปัตตานี','south'],['พังงา','south'],['พัทลุง','south'],['ภูเก็ต','south'],['ยะลา','south'],
  ['ระนอง','south'],['สงขลา','south'],['สตูล','south'],['สุราษฎร์ธานี','south']
];

const QUESTIONS = [
  {
    q: 'เกิดอะไรขึ้นกับแหล่งน้ำในพื้นที่ของคุณ',
    why: 'เล่าเหตุการณ์ที่คุณเห็นหรือประสบด้วยตัวเอง ไม่ต้องสรุปสาเหตุ ถ้ายังไม่แน่ใจก็บอกได้ว่าไม่แน่ใจ',
    ph: 'เช่น ตั้งแต่ต้นฝนปีนี้ น้ำในคลองหน้าโรงเรียนเปลี่ยนเป็นสีเทาและมีฟอง กลิ่นแรงขึ้นเรื่อย ๆ…'
  },
  {
    q: 'สิ่งนี้กระทบชีวิตคุณและคนรอบข้างอย่างไร',
    why: 'ผลกระทบอาจเป็นเรื่องสุขภาพ รายได้ การเรียน หรือความรู้สึกในแต่ละวัน — ทุกเรื่องสำคัญเท่ากัน',
    ph: 'เช่น แม่ต้องซื้อน้ำบรรจุขวดทุกวัน ลูกมีผื่นคัน ปลาในกระชังตาย และเรากลัวว่าจะขายผักไม่ได้…'
  },
  {
    q: 'ใครหรือหน่วยงานที่เกี่ยวข้อง และคุณได้ลองทำอะไรไปแล้ว',
    why: 'เล่าอย่างตรงไปตรงมาและเลี่ยงการกล่าวหาบุคคลหรือบริษัทโดยไม่มีหลักฐาน',
    ph: 'เช่น แจ้ง อบต. ไปแล้วสองครั้ง เข้ามาถ่ายรูปแต่ยังไม่แจ้งผล ชาวบ้านรวมตัวกันเก็บขยะทุกวันอาทิตย์…'
  },
  {
    q: 'คุณอยากให้เกิดอะไรขึ้นต่อไป',
    why: 'ความหวังหรือข้อเสนอเล็ก ๆ ของคุณช่วยให้คนอื่นเห็นทางออกที่ทำได้จริง',
    ph: 'เช่น อยากให้มีจุดเก็บขยะก่อนถึงปากคลอง และอยากให้หน่วยงานประกาศผลตรวจน้ำให้ชุมชนรู้…'
  },
  {
    q: 'ฝากอะไรถึงคนที่กำลังเจอปัญหาเหมือนกัน',
    why: 'ประโยคสั้น ๆ ของคุณอาจเป็นกำลังใจให้คนที่ยังไม่กล้าเริ่มเล่า',
    ph: 'เช่น อย่าเพิ่งท้อคนเดียว ให้จดบันทึกและถ่ายรูปไว้ ทุกเสียงเล็ก ๆ รวมกันได้…'
  }
];

const ROOMS = {
  lobby: { name: 'คุยกันทั่วไป', icon: 'chat', desc: 'พูดคุยเรื่องน้ำใกล้ตัว หรือแค่มาให้กำลังใจกัน' },
  river: { name: 'แม่น้ำและคลอง', icon: 'waves', desc: 'เจ้าพระยา ท่าจีน แม่น้ำสายหลัก และคลองในเมือง' },
  coast: { name: 'ทะเลและชายฝั่ง', icon: 'fish', desc: 'น้ำทะเลเปลี่ยนสี ขยะชายหาด และปากแม่น้ำ' },
  lake:  { name: 'ทะเลสาบและหนองน้ำ', icon: 'drop', desc: 'ทะเลสาบสงขลา บึงบอระเพ็ด และแหล่งน้ำในชุมชน' },
  help:  { name: 'ขอความช่วยเหลือ', icon: 'shield', desc: 'ปรึกษาการร้องเรียน เก็บหลักฐาน และช่องทางช่วยเหลือ' }
};

const SAMPLES = [
  {
    id: 'seed-north-1', ago: 2, hearts: 34, type: 'interview',
    name: 'ป้าแสงเดือน', province: 'เชียงราย', region: 'north',
    issue: 'erosion', severity: 'high',
    title: 'ทรายทับไร่หลังน้ำป่า — แม่น้ำกกไม่เคยเป็นแบบนี้มาก่อน',
    body: 'ปีนี้ทรายจากแม่น้ำกกไหลเข้าท่วมพื้นที่ทำกินมากกว่าทุกปี ไร่ข้าวโพดเสียหายเกือบทั้งหมด และเราไม่รู้ว่าจะเริ่มต้นขอความช่วยเหลือจากตรงไหน',
    answers: [
      'ช่วงต้นฝน น้ำป่าไหลแรงกว่าทุกปี ทรายกับตะกอนพัดเข้าท่วมไร่ทางด้านหลังหมู่บ้าน ต้นข้าวโพดที่เพิ่งปลูกถูกฝังจนมิด ต้องใช้รถแบคโฮของคนในหมู่บ้านช่วยกันขุดออกเป็นสัปดาห์',
      'รายได้ทั้งปีของครอบครัวอยู่ในไร่นี้ พอไร่เสียก็ต้องกู้เงินมาใช้จ่าย ลูกที่เรียนอยู่เริ่มคิดว่าจะหยุดเรียน แต่ที่หนักกว่านั้นคือน้ำในบ่อที่ใช้กินใช้ดื่มก็ขุ่น ต้องซื้อน้ำบรรจุขวดทุกวัน',
      'เราไปแจ้ง อบต. แล้ว เขาบอกว่าจะลงมาดู แต่ยังไม่เห็นอะไรคืบหน้า เพื่อนบ้านบางคนบอกให้ไปหาเจ้าหน้าที่ป่าไม้ แต่เราไม่รู้ว่าต้องเริ่มที่ไหน',
      'อยากให้มีคนมาตรวจว่าทรายที่ทับไร่มาจากไหน และมีมาตรการป้องกันตลิ่งที่ชัดเจน ไม่ใช่ปล่อยให้ชาวบ้านแก้กันเองทุกปี',
      'ถ้าคุณกำลังเจอเรื่องแบบนี้ อย่าเพิ่งท้อคนเดียว ให้จดบันทึกทุกครั้งที่น้ำหลากและถ่ายรูปไว้ เพราะวันหนึ่งมันจะเป็นหลักฐานให้เราพูดได้'
    ]
  },
  {
    id: 'seed-central-1', ago: 1, hearts: 51, type: 'story',
    name: 'พี่แนน', province: 'กรุงเทพมหานคร', region: 'central',
    issue: 'community', severity: 'high',
    title: 'คลองหลังบ้านกลายเป็นที่ระบายน้ำเสียของทั้งซอย',
    body: 'ทุกเย็นจะมีน้ำสีเทามีฟองไหลออกมาจากท่อใกล้สะพาน กลิ่นแรงจนเปิดหน้าต่างไม่ได้ ลูกสาวเริ่มมีผื่นคันหลังลงไปเล่นน้ำช่วงสงกรานต์ ชาวบ้านรวมตัวกันถ่ายรูปส่งให้เขต แต่ก็ยังไม่มีความชัดเจนว่าตรวจสอบถึงไหนแล้ว'
  },
  {
    id: 'seed-east-1', ago: 3, hearts: 47, type: 'story',
    name: 'ผู้ไม่ระบุชื่อ', province: 'ระยอง', region: 'east',
    issue: 'industry', severity: 'critical',
    title: 'กลิ่นและคราบน้ำมันกลับมาอีกครั้งในคลองใกล้บ้าน',
    body: 'เมื่อวานนี้เห็นคราบเหลือบน้ำมันลอยเป็นทางยาวในคลอง ปลาตายเป็นแพใกล้ปากคลอง ชาวบ้านไม่กล้าใช้น้ำล้างจานหรือรดผักอีกแล้ว เราอยากให้หน่วยงานมาตรวจคุณภาพน้ำและแจ้งผลให้ชุมชนรู้อย่างตรงไปตรงมา โดยไม่ต้องรอให้เรื่องเงียบไปก่อน'
  },
  {
    id: 'seed-south-1', ago: 4, hearts: 28, type: 'interview',
    name: 'น้องฟ้า', province: 'สงขลา', region: 'south',
    issue: 'waste', severity: 'medium',
    title: 'ขยะเต็มปากคลองก่อนถึงทะเลสาบสงขลา',
    body: 'ทุกครั้งที่ฝนตกหนัก ขยะจากในเมืองจะไหลลงมาที่ปากคลองแห่งหนึ่งก่อนออกสู่ทะเลสาบ ชาวบ้านเก็บเท่าไรก็ไม่ทัน',
    answers: [
      'ช่วงปลายฝน ขยะพลาสติกและโฟมจำนวนมากลอยมาติดอยู่ตรงปากคลองที่เชื่อมกับทะเลสาบ กลิ่นเริ่มเหม็นและมีปลาตายเกยตื้นเป็นระยะ',
      'ร้านอาหารเล็ก ๆ ริมคลองขายของได้น้อยลง เพราะลูกค้าถ่ายรูปไปลงโซเชียลแล้วบอกว่าน้ำสกปรก ครอบครัวเราก็หากินกับตรงนี้มายี่สิบปี',
      'พวกเราเริ่มเก็บขยะทุกเช้าวันอาทิตย์ และเคยแจ้งเทศบาลไปแล้ว แต่ขยะใหม่ก็ไหลมาเรื่อย ๆ เพราะต้นทางยังไม่ได้ถูกจัดการ',
      'อยากให้มีตะแกรงดักขยะที่ปากคลอง และรณรงค์ให้ร้านค้าในเมืองลดโฟมกับถุงพลาสติกจริงจัง ไม่ใช่แค่ติดป้าย',
      'ถ้าคุณอยู่ต้นน้ำ ลองคิดถึงปลายน้ำดูนะคะ ขยะที่คุณทิ้งวันนี้อาจมาอยู่หน้าบ้านเราอีกไม่กี่วัน'
    ]
  },
  {
    id: 'seed-northeast-1', ago: 5, hearts: 19, type: 'story',
    name: 'คุณอ้อม', province: 'ขอนแก่น', region: 'northeast',
    issue: 'community', severity: 'medium',
    title: 'ลำน้ำชีหน้าแล้งมีฟองขาวและกลิ่นผิดปกติ',
    body: 'ช่วงหน้าแล้ง น้ำในลำชีตรงบ้านเรานิ่งมากและมีฟองขาวเกาะตามกอผักบุ้ง กลิ่นเหมือนน้ำเน่า ชาวบ้านที่เลี้ยงปลาในกระชังสูญปลาไปหลายตัว เราอยากรู้ว่าคุณภาพน้ำยังอยู่ในเกณฑ์ที่ปลอดภัยหรือไม่ และควรแจ้งใครเพื่อให้ตรวจอย่างเป็นทางการ'
  },
  {
    id: 'seed-west-1', ago: 6, hearts: 22, type: 'interview',
    name: 'ลุงสมบัติ', province: 'กาญจนบุรี', region: 'west',
    issue: 'erosion', severity: 'low',
    title: 'ตลิ่งแควน้อยถูกกัดเซาะทุกปี บ้านขยับเข้าใกล้ตลิ่งขึ้นเรื่อย ๆ',
    body: 'ทุกฤดูน้ำหลาก ตลิ่งหลังบ้านจะถูกกัดเซาะจนต้องขนของขึ้นที่สูง ครอบครัวเราอยู่ที่นี่มาสามรุ่นแล้ว',
    answers: [
      'น้ำในแควน้อยมาแรงขึ้นและเร็วขึ้นกว่าสมัยก่อน ตลิ่งหลังบ้านถูกกัดหายไปปีละประมาณครึ่งเมตร บางปีมากกว่านั้น',
      'เราต้องย้ายยุ้งข้าวและเล้าไก่เข้ามาใกล้ตัวบ้านทุกปี กลัวว่าวันหนึ่งจะไม่มีที่อยู่ แต่ก็ไม่อยากย้ายออกจากที่ที่บรรพบุรุษอยู่มา',
      'เคยแจ้งกำนันและ อบต. แล้ว เขาบอกว่าต้องรอสำรวจหน้าแล้ง แต่พอหน้าแล้งก็ยังไม่มีใครมา',
      'อยากให้มีมาตรการป้องกันตลิ่งที่เหมาะกับพื้นที่จริง และอยากให้หน่วยงานอธิบายให้ชาวบ้านเข้าใจว่าจะช่วยอะไรได้บ้าง',
      'ถ้าบ้านคุณอยู่ใกล้ตลิ่ง อย่ารอให้น้ำท่วมก่อน ให้ถ่ายรูปตลิ่งไว้ทุกปี จะได้เห็นว่ามันเปลี่ยนไปแค่ไหน'
    ]
  },
  {
    id: 'seed-central-2', ago: 7, hearts: 26, type: 'story',
    name: 'ลุงประเสริฐ', province: 'นครปฐม', region: 'central',
    issue: 'agriculture', severity: 'high',
    title: 'ผักในแปลงเริ่มตาย เพราะน้ำในคลองส่งกลิ่น',
    body: 'สวนผักของครอบครัวใช้น้ำจากคลองรดแปลงมานานหลายปี แต่ช่วงสองเดือนนี้ น้ำมีสีดำและกลิ่นเหมือนน้ำเน่า ใบผักเริ่มเหลืองและตายเป็นแถบ เรากลัวว่าจะขายไม่ได้และกลัวว่าสารอะไรบางอย่างจะตกค้างในดิน'
  },
  {
    id: 'seed-east-2', ago: 9, hearts: 17, type: 'story',
    name: 'คุณเมย์', province: 'ชลบุรี', region: 'east',
    issue: 'ecosystem', severity: 'medium',
    title: 'ปลาเล็กปลาน้อยหายไปจากปากคลอง',
    body: 'เมื่อก่อนช่วงน้ำขึ้นจะเห็นปลาเล็กว่ายกันเต็มปากคลอง เดี๋ยวนี้แทบไม่เหลือ ชาวบ้านที่หาปลาอยู่ชายฝั่งบอกว่าได้น้อยลงมาก เราไม่รู้ว่าเกี่ยวกับคุณภาพน้ำหรือการขุดลอกหรือเปล่า แต่รู้ว่ามันเปลี่ยนไปชัดเจน'
  }
];

SAMPLES.forEach(function (s) {
  s.sample = true;
  s.hearts = s.hearts || 0;
  s.createdAt = new Date(Date.now() - s.ago * 86400000 - 3 * 3600000).toISOString();
});

/* ---------------- เครื่องมือช่วยเหลือ ---------------- */

function $(sel, root) { return (root || document).querySelector(sel); }
function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function icon(name, cls) {
  return '<svg class="icon ' + (cls || '') + '" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
}

function timeAgo(iso) {
  var diff = Date.now() - new Date(iso).getTime();
  if (!isFinite(diff) || diff < 0) diff = 0;
  var mins = Math.floor(diff / 60000);
  if (mins < 1) return 'เมื่อสักครู่';
  if (mins < 60) return mins + ' นาทีที่แล้ว';
  var hours = Math.floor(mins / 60);
  if (hours < 24) return hours + ' ชั่วโมงที่แล้ว';
  var days = Math.floor(hours / 24);
  if (days < 7) return days + ' วันที่แล้ว';
  return formatThaiDate(iso);
}

function formatThaiDate(iso) {
  try {
    return new Date(iso).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch (e) {
    return new Date(iso).toLocaleDateString();
  }
}

function dayKey(iso) {
  var d = new Date(iso);
  return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate();
}

function dayLabel(iso) {
  var key = dayKey(iso);
  if (key === dayKey(new Date().toISOString())) return 'วันนี้';
  var y = new Date(); y.setDate(y.getDate() - 1);
  if (key === dayKey(y.toISOString())) return 'เมื่อวาน';
  return formatThaiDate(iso);
}

function clockTime(iso) {
  try {
    return new Date(iso).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
  } catch (e) {
    return '';
  }
}

var AVA_COLORS = [
  ['#dcf7f0', '#0f766e'], ['#fdf0d9', '#996a1e'], ['#f7e3df', '#b4503f'],
  ['#e4ecf7', '#3c6389'], ['#eee7f6', '#6b5596'], ['#e7f1e3', '#4a7a50']
];

function avatarColors(name) {
  var hash = 0;
  String(name || '?').split('').forEach(function (ch) { hash = (hash * 31 + ch.charCodeAt(0)) % 9973; });
  return AVA_COLORS[hash % AVA_COLORS.length];
}

function initialOf(name) {
  var n = String(name || '').trim();
  if (!n || n.indexOf('ไม่ระบุ') === 0) return '?';
  return n.charAt(0).toUpperCase();
}

function avatarHTML(name, cls) {
  var c = avatarColors(name);
  return '<span class="ava ' + (cls || '') + '" style="background:' + c[0] + ';color:' + c[1] + '">' + esc(initialOf(name)) + '</span>';
}

/* ---------------- ที่เก็บข้อมูล ---------------- */

var LS = {
  get: function (key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  },
  set: function (key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }
};

var state = {
  mode: 'offline',
  serverStories: [],
  localStories: LS.get('nv.stories', []),
  stories: [],
  filters: { region: 'all', issue: 'all', query: '', sort: 'new' },
  visible: 9,
  name: LS.get('nv.name', ''),
  loved: new Set(LS.get('nv.loved', [])),
  seedHearts: LS.get('nv.seedHearts', {}),
  chat: { room: 'lobby', messages: [], ownIds: new Set(), es: null, loading: false, pending: null, connected: false, polling: false, pollTimer: null, watchdog: null, lastEventAt: 0 }
};

var OWN_KEY = 'nv.ownIds';

function loadOwnIds() {
  try { return new Set(JSON.parse(sessionStorage.getItem(OWN_KEY) || '[]')); }
  catch (e) { return new Set(); }
}

function saveOwnIds() {
  try { sessionStorage.setItem(OWN_KEY, JSON.stringify(Array.from(state.chat.ownIds).slice(-400))); }
  catch (e) {}
}

state.chat.ownIds = loadOwnIds();

var syncChannel = null;
try { if ('BroadcastChannel' in window) syncChannel = new BroadcastChannel('namsiang-water-voices'); } catch (e) { syncChannel = null; }

/* ---------------- API ---------------- */

var API = {
  detect: function () {
    var self = this;
    return new Promise(function (resolve) {
      if (!('fetch' in window) || !/^https?:$/.test(location.protocol)) { resolve(false); return; }
      var ctrl = null, timer = null;
      try { ctrl = new AbortController(); timer = setTimeout(function () { ctrl.abort(); }, 2500); } catch (e) {}
      fetch('api/stories', { headers: { Accept: 'application/json' }, signal: ctrl ? ctrl.signal : undefined })
        .then(function (res) {
          var type = res.headers.get('content-type') || '';
          if (!res.ok || type.indexOf('json') === -1) throw new Error('no api');
          return res.json();
        })
        .then(function (data) {
          state.serverStories = Array.isArray(data.stories) ? data.stories : [];
          state.mode = 'live';
          resolve(true);
        })
        .catch(function () { state.mode = 'offline'; resolve(false); })
        .then(function () { if (timer) clearTimeout(timer); });
    });
  },
  stories: function () {
    if (state.mode !== 'live') return Promise.resolve(state.localStories);
    return fetch('api/stories').then(function (r) { return r.json(); }).then(function (d) {
      state.serverStories = Array.isArray(d.stories) ? d.stories : [];
      return state.serverStories;
    });
  },
  addStory: function (payload) {
    var body = new URLSearchParams();
    Object.keys(payload).forEach(function (k) {
      if (Array.isArray(payload[k])) {
        var prefix = k === 'answers' ? 'a' : k;
        payload[k].forEach(function (v, i) { body.set(prefix + i, v); });
      } else {
        body.set(k, payload[k]);
      }
    });
    return fetch('api/stories', { method: 'POST', body: body }).then(function (r) {
      if (!r.ok) throw new Error('send failed');
      return r.json();
    });
  },
  heart: function (id) {
    return fetch('api/stories/' + encodeURIComponent(id) + '/heart', { method: 'POST' }).then(function (r) {
      if (!r.ok) throw new Error('heart failed');
      return r.json();
    });
  }
};

/* ---------------- รวมข้อมูล ---------------- */

function rebuildStories() {
  var map = {};
  SAMPLES.forEach(function (s) { map[s.id] = s; });
  state.serverStories.forEach(function (s) { if (s && s.id) map[s.id] = s; });
  state.localStories.forEach(function (s) { if (s && s.id) map[s.id] = s; });
  state.stories = Object.keys(map).map(function (k) { return map[k]; });
}

function getStory(id) {
  for (var i = 0; i < state.stories.length; i++) if (state.stories[i].id === id) return state.stories[i];
  return null;
}

function heartsOf(story) {
  if (!story) return 0;
  var base = Number(story.hearts) || 0;
  if (story.sample) base += Number(state.seedHearts[story.id]) || 0;
  return base;
}

function filteredStories() {
  var f = state.filters;
  var q = f.query.trim().toLowerCase();
  var list = state.stories.filter(function (s) {
    if (f.region !== 'all' && s.region !== f.region) return false;
    if (f.issue !== 'all' && s.issue !== f.issue) return false;
    if (!q) return true;
    var hay = [s.title, s.body, s.name, s.province, (s.answers || []).join(' '),
      (REGIONS[s.region] || {}).label, (REGIONS[s.region] || {}).short,
      (ISSUES[s.issue] || {}).label].join(' ').toLowerCase();
    return hay.indexOf(q) !== -1;
  });
  list.sort(function (a, b) {
    if (f.sort === 'loved') return heartsOf(b) - heartsOf(a) || new Date(b.createdAt) - new Date(a.createdAt);
    return new Date(b.createdAt) - new Date(a.createdAt);
  });
  return list;
}

/* ---------------- เรนเดอร์เรื่องเล่า ---------------- */

function storyCardHTML(s) {
  var issue = ISSUES[s.issue] || ISSUES.community;
  var sev = SEVERITIES[s.severity] || SEVERITIES.medium;
  var region = REGIONS[s.region] || REGIONS.central;
  var isInterview = s.type === 'interview' && (s.answers || []).filter(Boolean).length;
  var preview = isInterview
    ? '<p class="story-quote">“' + esc((s.answers || []).filter(Boolean)[0] || '').slice(0, 160) + (String((s.answers || []).filter(Boolean)[0] || '').length > 160 ? '…' : '') + '”</p>'
    : '<p class="story-excerpt">' + esc(s.body || '') + '</p>';
  var hearts = heartsOf(s);
  var loved = state.loved.has(s.id);

  return '' +
    '<article class="story-card' + (s.sample ? ' is-seed' : '') + (isInterview ? ' is-interview' : '') + '" data-id="' + esc(s.id) + '">' +
      '<div class="story-top">' +
        '<span class="issue-pill" style="--accent:' + issue.color + '">' + icon(issue.icon) + esc(issue.label) + '</span>' +
        '<span class="severity sev-' + esc(s.severity || 'medium') + '">' + esc(sev.short) + '</span>' +
      '</div>' +
      (isInterview ? '<span class="story-kind">' + icon('mic') + 'บทสัมภาษณ์</span>' : '') +
      '<h3>' + esc(s.title) + '</h3>' +
      preview +
      '<div class="story-meta">' +
        '<span>' + icon('pin') + ' ' + esc(s.province) + '</span>' +
        '<span class="dotsep"></span>' +
        '<span>' + esc(region.short) + '</span>' +
        '<span class="dotsep"></span>' +
        '<time datetime="' + esc(s.createdAt) + '">' + esc(timeAgo(s.createdAt)) + '</time>' +
      '</div>' +
      '<div class="story-foot">' +
        '<div class="story-author">' + avatarHTML(s.name) + '<span>' + esc(s.name || 'ผู้ไม่ระบุชื่อ') + '</span>' +
          (s.sample ? '<span class="sample-badge">ตัวอย่าง</span>' : '') +
        '</div>' +
        '<div class="story-actions">' +
          '<button class="heart-btn' + (loved ? ' is-loved' : '') + '" type="button" data-heart="' + esc(s.id) + '" aria-pressed="' + (loved ? 'true' : 'false') + '">' +
            icon('heart') + '<span class="sr-only">ให้กำลังใจ </span><span data-heart-count="' + esc(s.id) + '">' + hearts + '</span>' +
          '</button>' +
          '<button class="story-read" type="button" data-read="' + esc(s.id) + '">อ่านต่อ ' + icon('arrow') + '</button>' +
        '</div>' +
      '</div>' +
    '</article>';
}

function renderStories() {
  var grid = $('#storyGrid');
  if (!grid) return;
  var list = filteredStories();
  var slice = list.slice(0, state.visible);
  grid.innerHTML = slice.map(storyCardHTML).join('');

  var empty = $('#feedEmpty');
  if (empty) empty.hidden = list.length !== 0;

  var more = $('#loadMore');
  if (more) more.hidden = list.length <= state.visible;

  renderActiveFilter(list.length);
}

function renderActiveFilter(count) {
  var box = $('#activeFilter');
  var text = $('#activeFilterText');
  if (!box || !text) return;
  var f = state.filters;
  var parts = [];
  if (f.region !== 'all') parts.push(REGIONS[f.region].label);
  if (f.issue !== 'all') parts.push(ISSUES[f.issue].label);
  if (f.query.trim()) parts.push('“' + f.query.trim() + '”');
  if (!parts.length) { box.hidden = true; return; }
  box.hidden = false;
  text.textContent = 'กำลังแสดง ' + count + ' เรื่อง · ' + parts.join(' · ');
}

function renderIssueChips() {
  var wrap = $('#issueChips');
  if (!wrap) return;
  wrap.innerHTML = Object.keys(ISSUES).map(function (key) {
    var it = ISSUES[key];
    return '<button type="button" class="filter-chip' + (key === 'all' ? ' is-active' : '') + '" data-issue="' + key + '">' +
      icon(it.icon) + esc(key === 'all' ? 'ทั้งหมด' : it.label) + '</button>';
  }).join('');
}

function updateChipState() {
  $$('#issueChips .filter-chip').forEach(function (btn) {
    var on = btn.dataset.issue === state.filters.issue;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}

function updateHeartButtons(id) {
  var story = getStory(id);
  if (!story) return;
  var hearts = heartsOf(story);
  var loved = state.loved.has(id);
  $$('[data-heart="' + id + '"]').forEach(function (btn) {
    var count = btn.querySelector('[data-heart-count]');
    if (count) count.textContent = hearts;
    btn.classList.toggle('is-loved', loved);
    btn.setAttribute('aria-pressed', loved ? 'true' : 'false');
  });
}

function loveStory(id) {
  if (state.loved.has(id)) {
    showToast('คุณให้กำลังใจเรื่องนี้แล้ว ขอบคุณนะ');
    return;
  }
  var story = getStory(id);
  if (!story) return;

  state.loved.add(id);
  LS.set('nv.loved', Array.from(state.loved));

  if (story.sample) {
    state.seedHearts[id] = (Number(state.seedHearts[id]) || 0) + 1;
    LS.set('nv.seedHearts', state.seedHearts);
  } else if (story.local || state.mode !== 'live') {
    story.hearts = (Number(story.hearts) || 0) + 1;
    var idx = state.localStories.findIndex(function (s) { return s.id === id; });
    if (idx > -1) { state.localStories[idx].hearts = story.hearts; LS.set('nv.stories', state.localStories); }
  } else {
    story.hearts = (Number(story.hearts) || 0) + 1;
    API.heart(id).then(function (data) {
      if (data && typeof data.hearts === 'number') {
        story.hearts = data.hearts;
        updateHeartButtons(id);
      }
    }).catch(function () {});
  }

  updateHeartButtons(id);
  updateStats();

  var modalCount = $('[data-heart-count="' + id + '"]');
  if (modalCount) modalCount.textContent = heartsOf(story);
}

/* ---------------- รายละเอียดเรื่องเล่า ---------------- */

function openStory(id) {
  var s = getStory(id);
  if (!s) return;
  var issue = ISSUES[s.issue] || ISSUES.community;
  var sev = SEVERITIES[s.severity] || SEVERITIES.medium;
  var region = REGIONS[s.region] || REGIONS.central;
  var answers = (s.answers || []).filter(function (a) { return String(a).trim(); });
  var isInterview = s.type === 'interview' && answers.length;

  var bodyHTML = '';
  if (isInterview) {
    bodyHTML = '<div class="qa-list">' + answers.map(function (a, i) {
      return '<div class="qa"><p class="qa-q">คำถามที่ ' + (i + 1) + ' · ' + esc(QUESTIONS[i] ? QUESTIONS[i].q : 'เรื่องเล่าของคุณ') + '</p>' +
        '<p class="qa-a">' + esc(a) + '</p></div>';
    }).join('') + '</div>';
    if (s.body && s.body !== answers[0]) {
      bodyHTML = '<p>' + esc(s.body) + '</p>' + bodyHTML;
    }
  } else {
    bodyHTML = '<p>' + esc(s.body) + '</p>';
  }

  $('#storyModalBody').innerHTML = '' +
    '<div class="story-detail-head">' +
      '<div class="story-top">' +
        '<span class="issue-pill" style="--accent:' + issue.color + '">' + icon(issue.icon) + esc(issue.label) + '</span>' +
        '<span class="severity sev-' + esc(s.severity || 'medium') + '">' + esc(sev.label) + '</span>' +
      '</div>' +
      (isInterview ? '<span class="story-kind">' + icon('mic') + 'บทสัมภาษณ์</span>' : '') +
      '<h2 id="storyDetailTitle">' + esc(s.title) + '</h2>' +
      '<div class="story-detail-meta">' +
        '<span>' + icon('pin') + ' ' + esc(s.province) + ' · ' + esc(region.label) + '</span>' +
        '<span class="dotsep"></span>' +
        '<time datetime="' + esc(s.createdAt) + '">' + esc(formatThaiDate(s.createdAt)) + '</time>' +
        (s.sample ? '<span class="sample-badge">เรื่องตัวอย่าง</span>' : '') +
      '</div>' +
    '</div>' +
    '<div class="story-detail-body">' + bodyHTML + '</div>' +
    '<div class="story-detail-foot">' +
      '<div class="story-detail-author">' + avatarHTML(s.name) + '<span>เล่าโดย <strong>' + esc(s.name || 'ผู้ไม่ระบุชื่อ') + '</strong></span></div>' +
      '<div class="story-detail-tools">' +
        '<button class="heart-btn' + (state.loved.has(s.id) ? ' is-loved' : '') + '" type="button" data-heart="' + esc(s.id) + '" aria-pressed="' + (state.loved.has(s.id) ? 'true' : 'false') + '">' +
          icon('heart') + '<span data-heart-count="' + esc(s.id) + '">' + heartsOf(s) + '</span> ให้กำลังใจ</button>' +
        '<button class="share-btn" type="button" data-share="' + esc(s.id) + '">' + icon('link') + ' คัดลอกลิงก์</button>' +
      '</div>' +
    '</div>' +
    '<p class="story-detail-note">' + icon('shield') + ' เรื่องเล่านี้เป็นความคิดเห็นของผู้เล่า ไม่ใช่ข้อเท็จจริงที่ผ่านการตรวจสอบ และไม่ใช่ช่องทางร้องเรียนอย่างเป็นทางการ</p>';

  var dlg = $('#storyModal');
  if (dlg && !dlg.open) dlg.showModal();
  syncBodyLock();
}

function shareStory(id) {
  var url = new URL(location.href);
  url.searchParams.set('story', id);
  url.hash = '';
  var link = url.toString();
  var done = function () { showToast('คัดลอกลิงก์เรื่องเล่าแล้ว'); };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(link).then(done).catch(function () { window.prompt('คัดลอกลิงก์นี้', link); });
  } else {
    window.prompt('คัดลอกลิงก์นี้', link);
  }
}

/* ---------------- Dialog, toast ---------------- */

function syncBodyLock() {
  var any = $$('dialog[open]').length > 0;
  document.body.classList.toggle('modal-open', any);
}

function showToast(message) {
  var stack = $('#toastStack');
  if (!stack) return;
  var el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = icon('spark') + '<span>' + esc(message) + '</span>';
  stack.appendChild(el);
  setTimeout(function () {
    el.classList.add('is-out');
    setTimeout(function () { el.remove(); }, 260);
  }, 3200);
}

function closeDialog(dlg) {
  if (dlg && dlg.open) dlg.close();
  syncBodyLock();
}

/* ---------------- ตัวเลขสถิติ ---------------- */

function animateNumber(el, target) {
  if (!el) return;
  var from = parseInt(String(el.textContent).replace(/[^0-9]/g, ''), 10) || 0;
  target = Number(target) || 0;
  if (from === target) { el.textContent = target; return; }
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) { el.textContent = target; return; }
  var start = performance.now();
  var dur = 700;
  function tick(now) {
    var p = Math.min(1, (now - start) / dur);
    var eased = 1 - Math.pow(1 - p, 3);
    el.textContent = Math.round(from + (target - from) * eased);
    if (p < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

function updateStats() {
  var stories = state.stories.length;
  var provinces = {};
  var regions = {};
  state.stories.forEach(function (s) {
    if (s.province) provinces[s.province] = 1;
    if (s.region && REGIONS[s.region]) regions[s.region] = 1;
  });
  animateNumber($('[data-stat="stories"]'), stories);
  animateNumber($('[data-stat="provinces"]'), Object.keys(provinces).length);
  animateNumber($('[data-stat="rooms"]'), Object.keys(ROOMS).length);
  animateNumber($('[data-stat="regions"]'), Object.keys(regions).length);
}

/* ---------------- เมนู, reveal, hero ---------------- */

function initNav() {
  var nav = $('#nav');
  var burger = $('#navBurger');
  var links = $('#navLinks');

  function onScroll() {
    if (!nav) return;
    nav.classList.toggle('is-solid', window.scrollY > 40);
    var current = '';
    ['why', 'map', 'stories', 'chat', 'help'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el && el.getBoundingClientRect().top <= 190) current = id;
    });
    $$('#navLinks a').forEach(function (a) {
      a.classList.toggle('is-active', a.getAttribute('href') === '#' + current);
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  if (burger && links) {
    burger.addEventListener('click', function () {
      var open = links.classList.toggle('is-open');
      burger.setAttribute('aria-expanded', open ? 'true' : 'false');
      burger.setAttribute('aria-label', open ? 'ปิดเมนู' : 'เปิดเมนู');
    });
    links.addEventListener('click', function (e) {
      if (e.target.closest('a')) {
        links.classList.remove('is-open');
        burger.setAttribute('aria-expanded', 'false');
      }
    });
  }
}

function initReveal() {
  var els = $$('.reveal');
  if (!('IntersectionObserver' in window)) {
    els.forEach(function (el) { el.classList.add('in'); });
    return;
  }
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        entry.target.classList.add('in');
        io.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
  els.forEach(function (el) { io.observe(el); });
}

function initVoiceRotation() {
  var cards = $$('#voiceCards .voice-card');
  if (cards.length < 2) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var i = 0;
  setInterval(function () {
    cards[i].classList.remove('is-active');
    i = (i + 1) % cards.length;
    cards[i].classList.add('is-active');
  }, 5600);
}

/* ---------------- แผนที่เสียง ---------------- */

function regionCounts() {
  var counts = { all: state.stories.length };
  Object.keys(REGIONS).forEach(function (k) { counts[k] = 0; });
  state.stories.forEach(function (s) {
    if (counts[s.region] != null) counts[s.region]++;
  });
  return counts;
}

function renderRegionList() {
  var wrap = $('#regionList');
  if (!wrap) return;
  var counts = regionCounts();
  var max = Math.max.apply(null, Object.keys(REGIONS).map(function (k) { return counts[k]; }).concat([1]));
  var rows = [{
    key: 'all', name: 'ทุกพื้นที่', color: '#0f766e', count: counts.all,
    desc: 'เสียงจากทุกภาคของประเทศไทย เลือกภาคจากแผนที่หรือรายการด้านล่างเพื่อเจาะลึก'
  }];
  Object.keys(REGIONS).forEach(function (k) {
    rows.push({ key: k, name: REGIONS[k].short, color: REGIONS[k].color, count: counts[k], desc: REGIONS[k].desc });
  });

  wrap.innerHTML = rows.map(function (r) {
    var active = state.filters.region === r.key;
    var width = Math.max(r.count ? 6 : 0, Math.round((r.count / max) * 100));
    return '<button type="button" class="region-row' + (active ? ' is-active' : '') + '" data-region="' + r.key + '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
      '<span class="region-row-main"><span class="region-swatch" style="background:' + r.color + '"></span><span class="region-name">' + esc(r.name) + '</span></span>' +
      '<span class="region-count">' + r.count + ' เรื่อง</span>' +
      '<span class="region-bar"><span style="width:' + width + '%;background:' + r.color + '"></span></span>' +
    '</button>';
  }).join('');
}

function updateMapUI() {
  var region = state.filters.region;
  $$('.map-node').forEach(function (node) {
    node.classList.toggle('is-active', node.dataset.region === region);
  });
  $$('#regionList .region-row').forEach(function (row) {
    var on = row.dataset.region === region;
    row.classList.toggle('is-active', on);
    row.setAttribute('aria-pressed', on ? 'true' : 'false');
  });

  var title = $('#regionTitle');
  var desc = $('#regionDesc');
  if (!title || !desc) return;
  if (region === 'all') {
    title.textContent = 'ทุกพื้นที่';
    desc.textContent = 'เสียงจากทุกภาคของประเทศไทย เลือกภาคจากแผนที่หรือรายการด้านล่างเพื่อเจาะลึก';
  } else {
    title.textContent = REGIONS[region].label;
    desc.textContent = REGIONS[region].desc;
  }

  var latest = state.stories
    .filter(function (s) { return region === 'all' || s.region === region; })
    .sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); })[0];
  var latestTitle = $('#latestTitle');
  if (latestTitle) latestTitle.textContent = latest ? latest.title : 'ยังไม่มีเรื่องเล่าในพื้นที่นี้ — มาเป็นคนแรกกันไหม';
}

function updateMapCounts() {
  var counts = regionCounts();
  $$('.map-canvas .map-node').forEach(function (node) {
    var badge = node.querySelector('[data-count]');
    if (!badge) return;
    var count = counts[badge.dataset.count] != null ? counts[badge.dataset.count] : 0;
    badge.textContent = count;
    var label = node.querySelector('.node-label');
    if (label) {
      node.setAttribute('aria-label', 'เลือกภาค' + label.textContent.trim() + ' · ' + count + ' เรื่อง');
    }
  });
}

function renderMap() {
  renderRegionList();
  updateMapCounts();
  updateMapUI();
}

function applyRegion(region, options) {
  state.filters.region = region;
  state.visible = 9;
  renderStories();
  updateMapUI();
  if (options && options.scroll) {
    var target = $('#stories');
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function initMap() {
  var canvas = $('.map-canvas');
  if (canvas) {
    canvas.addEventListener('click', function (e) {
      var node = e.target.closest('.map-node');
      if (node) applyRegion(node.dataset.region);
    });
    canvas.addEventListener('keydown', function (e) {
      var node = e.target.closest('.map-node');
      if (node && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        applyRegion(node.dataset.region);
      }
    });
  }

  var list = $('#regionList');
  if (list) {
    list.addEventListener('click', function (e) {
      var row = e.target.closest('.region-row');
      if (row) applyRegion(row.dataset.region);
    });
  }

  var seeAll = $('#regionSeeAll');
  if (seeAll) {
    seeAll.addEventListener('click', function () {
      var target = $('#stories');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }
}

/* ---------------- ตัวกรองฟีด ---------------- */

var searchTimer = null;

function initFeed() {
  renderIssueChips();

  var chips = $('#issueChips');
  if (chips) {
    chips.addEventListener('click', function (e) {
      var btn = e.target.closest('.filter-chip');
      if (!btn) return;
      state.filters.issue = btn.dataset.issue;
      state.visible = 9;
      updateChipState();
      renderStories();
    });
  }

  var search = $('#storySearch');
  if (search) {
    search.addEventListener('input', function () {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        state.filters.query = search.value;
        state.visible = 9;
        renderStories();
      }, 180);
    });
  }

  var sort = $('#storySort');
  if (sort) {
    sort.addEventListener('change', function () {
      state.filters.sort = sort.value;
      state.visible = 9;
      renderStories();
    });
  }

  var clear = $('#clearFilter');
  if (clear) {
    clear.addEventListener('click', function () {
      state.filters = { region: 'all', issue: 'all', query: '', sort: 'new' };
      state.visible = 9;
      if (search) search.value = '';
      if (sort) sort.value = 'new';
      updateChipState();
      renderStories();
      updateMapUI();
    });
  }

  var more = $('#loadMore');
  if (more) {
    more.addEventListener('click', function () {
      state.visible += 9;
      renderStories();
    });
  }

  var grid = $('#storyGrid');
  if (grid) {
    grid.addEventListener('click', function (e) {
      if (e.target.closest('[data-heart]')) return;
      var read = e.target.closest('[data-read]');
      if (read) { openStory(read.dataset.read); return; }
      var card = e.target.closest('.story-card');
      if (card) openStory(card.dataset.id);
    });
    grid.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (e.target.closest('button')) return;
      var card = e.target.closest('.story-card');
      if (card) {
        e.preventDefault();
        openStory(card.dataset.id);
      }
    });
  }

  updateChipState();
}

/* ---------------- บทสัมภาษณ์ / เล่าเรื่อง ---------------- */

var wizard = {
  dlg: null,
  body: null,
  state: null,
  steps: [],
  submitting: false,

  open: function (mode) {
    this.dlg = $('#wizardModal');
    this.body = $('#wizardBody');
    this.submitting = false;
    this.state = {
      mode: mode === 'quick' ? 'quick' : 'interview',
      step: 0,
      name: state.name || '',
      anon: false,
      province: '',
      region: '',
      issue: 'community',
      severity: 'medium',
      title: '',
      body: '',
      answers: ['', '', '', '', ''],
      consent: false
    };
    this.buildSteps();
    if (this.dlg && !this.dlg.open) this.dlg.showModal();
    syncBodyLock();
    this.render();
  },

  buildSteps: function () {
    this.steps = this.state.mode === 'quick'
      ? ['basic', 'story', 'review']
      : ['basic', 'q0', 'q1', 'q2', 'q3', 'q4', 'review'];
    if (this.state.step >= this.steps.length) this.state.step = this.steps.length - 1;
  },

  close: function () {
    if (this.dlg && this.dlg.open) this.dlg.close();
    syncBodyLock();
  },

  updateChrome: function () {
    var total = this.steps.length;
    var idx = this.state.step + 1;
    var label = $('#wizardStepLabel');
    var bar = $('#wizardProgressBar');
    var back = $('#wizardBack');
    var next = $('#wizardNext');
    var hint = $('#wizardHint');
    if (label) label.textContent = 'ขั้นที่ ' + idx + ' จาก ' + total;
    if (bar) bar.style.width = Math.round((idx / total) * 100) + '%';
    if (back) {
      back.style.visibility = this.state.step === 0 ? 'hidden' : 'visible';
      back.disabled = this.submitting;
    }
    if (next) {
      next.disabled = this.submitting;
      next.innerHTML = this.state.step === total - 1
        ? icon('send') + ' ส่งเรื่องเล่า'
        : 'ถัดไป ' + icon('arrow');
    }
    if (hint) {
      hint.textContent = this.state.step === 0
        ? 'ใช้เวลาประมาณ 3–5 นาที'
        : (this.state.step === total - 1 ? 'ตรวจสอบอีกครั้งก่อนส่ง' : 'เขียนเท่าที่อยากเล่า ไม่ต้องสมบูรณ์แบบ');
    }
    var kicker = $('#wizardKicker');
    var title = $('#wizardTitle');
    if (kicker) kicker.textContent = this.state.mode === 'quick' ? 'เล่าสั้น ๆ' : 'บทสัมภาษณ์';
    if (title) title.textContent = this.state.mode === 'quick' ? 'เล่าเรื่องน้ำในพื้นที่ของคุณ' : 'ให้เราสัมภาษณ์คุณทีละคำถาม';
  },

  render: function () {
    if (!this.body) return;
    var key = this.steps[this.state.step];
    var html = '';
    if (key === 'basic') html = this.basicHTML();
    else if (key === 'story') html = this.storyHTML();
    else if (key === 'review') html = this.reviewHTML();
    else if (key.indexOf('q') === 0) html = this.questionHTML(parseInt(key.slice(1), 10));

    this.body.innerHTML = html;
    this.updateChrome();

    var focusEl = this.body.querySelector('textarea, input[type="text"], select');
    if (focusEl && key !== 'review') {
      try { focusEl.focus({ preventScroll: true }); } catch (e) {}
    }
    var scrollBox = this.dlg ? this.dlg.querySelector('.modal-inner') : null;
    if (scrollBox) scrollBox.scrollTop = 0;
  },

  basicHTML: function () {
    var st = this.state;
    var issueOpts = Object.keys(ISSUES).filter(function (k) { return k !== 'all'; }).map(function (k) {
      var it = ISSUES[k];
      return '<label class="issue-opt"><input type="radio" name="wizIssue" value="' + k + '"' + (st.issue === k ? ' checked' : '') + '>' +
        icon(it.icon) + '<span>' + esc(it.label) + '</span></label>';
    }).join('');
    var sevOpts = Object.keys(SEVERITIES).map(function (k) {
      return '<label class="sev-opt"><input type="radio" name="wizSeverity" value="' + k + '"' + (st.severity === k ? ' checked' : '') + '>' +
        '<span class="sev-dot" style="background:' + SEVERITIES[k].color + '"></span><strong>' + esc(SEVERITIES[k].short) + '</strong></label>';
    }).join('');

    return '' +
      '<div class="wizard-mode-toggle" role="group" aria-label="รูปแบบการเล่า">' +
        '<button type="button" data-wiz-mode="interview" class="' + (st.mode === 'interview' ? 'is-active' : '') + '">' + icon('mic') + 'บทสัมภาษณ์ 5 คำถาม</button>' +
        '<button type="button" data-wiz-mode="quick" class="' + (st.mode === 'quick' ? 'is-active' : '') + '">' + icon('doc') + 'เล่าสั้น</button>' +
      '</div>' +
      '<h3 class="wizard-step-title">เริ่มจากตัวคุณก่อน</h3>' +
      '<p class="wizard-step-sub">ใช้ชื่อเล่นหรือชื่อสมมติก็ได้ เราไม่ต้องการชื่อจริง และไม่ควรใช้ชื่อของคนอื่น</p>' +
      '<div class="field" data-field="name">' +
        '<span>ชื่อที่อยากให้เรียก <em>*</em></span>' +
        '<input id="wizName" type="text" maxlength="40" value="' + esc(st.name) + '" placeholder="เช่น แม่น้ำน้อย, เพื่อนบ้าน, ผู้มาเยือน" autocomplete="nickname">' +
        '<p class="field-error"></p>' +
      '</div>' +
      '<label class="anon-toggle"><input type="checkbox" id="wizAnon"' + (st.anon ? ' checked' : '') + '> ไม่ระบุชื่อ (แสดงเป็น “ผู้ไม่ระบุชื่อ”)</label>' +
      '<div class="field" data-field="province">' +
        '<span>จังหวัดของคุณ <em>*</em></span>' +
        '<select id="wizProvince">' + this.provinceOptions(st.province) + '</select>' +
        '<p class="field-note" id="wizRegionHint">' + (st.region ? 'จังหวัดนี้จะแสดงในแผนที่' + REGIONS[st.region].label : 'เลือกจังหวัดเพื่อให้เรื่องของคุณปรากฏบนแผนที่เสียง') + '</p>' +
        '<p class="field-error"></p>' +
      '</div>' +
      '<div class="field" data-field="issue">' +
        '<span>ปัญหานี้เกี่ยวกับอะไร <em>*</em></span>' +
        '<div class="issue-options">' + issueOpts + '</div>' +
      '</div>' +
      '<div class="field" data-field="severity">' +
        '<span>ตอนนี้คุณรู้สึกว่ามันรุนแรงแค่ไหน</span>' +
        '<div class="sev-options">' + sevOpts + '</div>' +
        '<p class="field-note">เลือกตามความรู้สึกของคุณได้เลย ไม่มีคำตอบที่ผิด</p>' +
      '</div>';
  },

  provinceOptions: function (selected) {
    var groups = {};
    Object.keys(REGIONS).forEach(function (k) { groups[k] = []; });
    PROVINCES.forEach(function (p) { if (groups[p[1]]) groups[p[1]].push(p[0]); });
    var html = '<option value="">เลือกจังหวัด…</option>';
    Object.keys(REGIONS).forEach(function (k) {
      html += '<optgroup label="' + esc(REGIONS[k].label) + '">';
      groups[k].sort().forEach(function (name) {
        html += '<option value="' + esc(name) + '" data-region="' + k + '"' + (name === selected ? ' selected' : '') + '>' + esc(name) + '</option>';
      });
      html += '</optgroup>';
    });
    return html;
  },

  storyHTML: function () {
    var st = this.state;
    return '' +
      '<h3 class="wizard-step-title">เล่าเรื่องในแบบของคุณ</h3>' +
      '<p class="wizard-step-sub">ไม่ต้องเรียบเรียงให้สวยหรู เขียนอย่างที่คุณจะเล่าให้เพื่อนฟังก็พอ</p>' +
      '<div class="field" data-field="title">' +
        '<span>ตั้งชื่อเรื่อง (ไม่บังคับ)</span>' +
        '<input id="wizTitle" type="text" maxlength="90" value="' + esc(st.title) + '" placeholder="เช่น คลองหลังบ้านไม่เหมือนเดิมแล้ว">' +
        '<p class="field-error"></p>' +
      '</div>' +
      '<div class="field" data-field="body">' +
        '<span>เกิดอะไรขึ้นกับน้ำในพื้นที่ของคุณ <em>*</em></span>' +
        '<textarea id="wizBody" maxlength="1200" placeholder="เล่าเหตุการณ์ ผลกระทบ และสิ่งที่คุณอยากให้เกิดขึ้น…">' + esc(st.body) + '</textarea>' +
        '<p class="field-note"><span data-charcount>0</span>/1200 ตัวอักษร · เขียนอย่างน้อย 20 ตัวอักษร</p>' +
        '<p class="field-error"></p>' +
      '</div>' +
      '<div class="example-hint">' + icon('spark') + '<span>ลองเริ่มจาก: “ช่วงนี้…” “ทุกครั้งที่…” “ตั้งแต่…” — รายละเอียดเล็ก ๆ เช่น กลิ่น สี เวลา และผลต่อคนในบ้าน ช่วยให้คนอื่นเข้าใจได้มากขึ้น</span></div>';
  },

  questionHTML: function (index) {
    var q = QUESTIONS[index] || { q: '', why: '', ph: '' };
    var value = this.state.answers[index] || '';
    var required = index < 2;
    return '' +
      '<p class="panel-kicker">คำถามที่ ' + (index + 1) + ' จาก 5</p>' +
      '<h3 class="question-label">' + esc(q.q) + (required ? ' <em class="req-mark">*</em>' : '') + '</h3>' +
      '<p class="question-why">' + esc(q.why) + '</p>' +
      '<div class="field" data-field="answer">' +
        '<textarea id="wizAnswer" maxlength="1500" placeholder="' + esc(q.ph) + '">' + esc(value) + '</textarea>' +
        '<p class="field-note"><span data-charcount>0</span>/1500 ตัวอักษร' + (required ? ' · อย่างน้อย ' + (index === 0 ? 15 : 10) + ' ตัวอักษร' : '') + '</p>' +
        '<p class="field-error"></p>' +
      '</div>' +
      '<div class="example-hint">' + icon('quote') + '<span>ไม่ต้องตอบครบทุกประเด็นก็ได้ เล่าเฉพาะสิ่งที่คุณสะดวกใจจะเล่า</span></div>';
  },

  reviewHTML: function () {
    var st = this.state;
    var issue = ISSUES[st.issue] || ISSUES.community;
    var sev = SEVERITIES[st.severity] || SEVERITIES.medium;
    var title = st.title.trim() || deriveTitle(st.mode === 'quick' ? st.body : st.answers[0], st.province);
    var bodyText = st.mode === 'quick' ? st.body : st.answers[0];
    var qa = '';
    if (st.mode === 'interview') {
      qa = '<div class="review-qa">' + st.answers.map(function (a, i) {
        if (!String(a).trim()) return '';
        return '<div><strong>คำถามที่ ' + (i + 1) + ' · ' + esc(QUESTIONS[i].q) + '</strong>' + esc(a) + '</div>';
      }).join('') + '</div>';
    }

    return '' +
      '<h3 class="wizard-step-title">ตรวจสอบก่อนส่ง</h3>' +
      '<p class="wizard-step-sub">คุณแก้ไขย้อนกลับได้ทุกขั้น และเลือกไม่ส่งได้ตลอดเวลา</p>' +
      '<div class="review-card">' +
        '<div class="review-top">' +
          '<span class="issue-pill" style="--accent:' + issue.color + '">' + icon(issue.icon) + esc(issue.label) + '</span>' +
          '<span class="severity sev-' + st.severity + '">' + esc(sev.label) + '</span>' +
          '<span class="sample-badge" style="background:#eef5ee;color:#4a6d58">' + esc(st.province || 'ไม่ระบุจังหวัด') + '</span>' +
        '</div>' +
        '<div class="review-body">' +
          '<h4>' + esc(title) + '</h4>' +
          '<p>' + esc(bodyText || '') + '</p>' +
          qa +
        '</div>' +
      '</div>' +
      '<div class="field consent-box" data-field="consent">' +
        '<label class="check-line"><input type="checkbox" id="wizConsent"' + (st.consent ? ' checked' : '') + '>' +
          '<span><strong>ฉันยินยอมให้เผยแพร่เรื่องนี้ในพื้นที่สาธารณะของน้ำเสียง</strong>' +
          '<small>เรื่องเล่าจะแสดงชื่อที่คุณตั้ง จังหวัด และข้อความ โดยไม่แสดงข้อมูลส่วนตัวอื่น ฉันยืนยันว่าเรื่องนี้เป็นประสบการณ์ของฉัน และจะไม่กล่าวหาบุคคลหรือองค์กรโดยไม่มีหลักฐาน</small></span>' +
        '</label>' +
        '<p class="field-error"></p>' +
      '</div>' +
      '<p class="review-note">' + icon('shield') + ' ผู้ดูแลอาจซ่อนข้อความที่เปิดเผยข้อมูลส่วนบุคคลหรือสร้างความเสียหายโดยไม่มีหลักฐาน หากต้องการความช่วยเหลือเร่งด่วน โปรดโทร 1669 หรือ 1650</p>';
  },

  read: function () {
    var key = this.steps[this.state.step];
    var st = this.state;
    if (key === 'basic') {
      var nameEl = $('#wizName');
      var anonEl = $('#wizAnon');
      var provEl = $('#wizProvince');
      var issueEl = this.body.querySelector('input[name="wizIssue"]:checked');
      var sevEl = this.body.querySelector('input[name="wizSeverity"]:checked');
      st.anon = !!(anonEl && anonEl.checked);
      st.name = st.anon ? '' : (nameEl ? nameEl.value.trim() : st.name);
      st.province = provEl ? provEl.value : st.province;
      var opt = provEl && provEl.selectedOptions && provEl.selectedOptions[0];
      st.region = opt && opt.dataset.region ? opt.dataset.region : '';
      st.issue = issueEl ? issueEl.value : st.issue;
      st.severity = sevEl ? sevEl.value : st.severity;
    } else if (key === 'story') {
      st.title = ($('#wizTitle') || {}).value || '';
      st.body = ($('#wizBody') || {}).value || '';
    } else if (key.indexOf('q') === 0) {
      st.answers[parseInt(key.slice(1), 10)] = ($('#wizAnswer') || {}).value || '';
    } else if (key === 'review') {
      st.consent = !!($('#wizConsent') && $('#wizConsent').checked);
    }
  },

  clearError: function () {
    $$('.has-error', this.body).forEach(function (el) { el.classList.remove('has-error'); });
  },

  error: function (field, message) {
    this.clearError();
    var wrap = this.body.querySelector('[data-field="' + field + '"]');
    if (wrap) {
      wrap.classList.add('has-error');
      var slot = wrap.querySelector('.field-error');
      if (slot) slot.textContent = message;
      wrap.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    showToast(message);
  },

  validate: function () {
    var st = this.state;
    var key = this.steps[st.step];
    if (key === 'basic') {
      if (!st.anon && !st.name) return { field: 'name', message: 'ใส่ชื่อเล่นก่อน หรือเลือก “ไม่ระบุชื่อ”' };
      if (!st.province) return { field: 'province', message: 'เลือกจังหวัดของพื้นที่ที่คุณกำลังเล่า' };
      return null;
    }
    if (key === 'story') {
      if (st.body.trim().length < 20) return { field: 'body', message: 'ลองเล่าเพิ่มอีกนิด อย่างน้อย 20 ตัวอักษร' };
      return null;
    }
    if (key === 'q0' && st.answers[0].trim().length < 15) return { field: 'answer', message: 'เล่าเหตุการณ์อย่างน้อย 15 ตัวอักษร' };
    if (key === 'q1' && st.answers[1].trim().length < 10) return { field: 'answer', message: 'เล่าผลกระทบอย่างน้อย 10 ตัวอักษร' };
    if (key === 'review' && !st.consent) return { field: 'consent', message: 'กรุณายืนยันความยินยอมก่อนส่งเรื่องเล่า' };
    return null;
  },

  next: function () {
    if (this.submitting) return;
    this.read();
    var err = this.validate();
    if (err) { this.error(err.field, err.message); return; }
    if (this.state.step === this.steps.length - 1) { this.submit(); return; }
    this.state.step++;
    this.render();
  },

  back: function () {
    if (this.submitting || this.state.step === 0) return;
    this.read();
    this.state.step--;
    this.render();
  },

  submit: function () {
    var self = this;
    var st = this.state;
    this.read();
    var err = this.validate();
    if (err) { this.error(err.field, err.message); return; }

    this.submitting = true;
    this.updateChrome();

    var title = st.title.trim() || deriveTitle(st.mode === 'quick' ? st.body : st.answers[0], st.province);
    var answers = st.mode === 'interview' ? st.answers.map(function (a) { return String(a).trim(); }) : [];
    var story = {
      id: 'local-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7),
      type: st.mode,
      name: st.anon ? 'ผู้ไม่ระบุชื่อ' : (st.name || 'ผู้ไม่ระบุชื่อ'),
      anonymous: st.anon,
      province: st.province,
      region: st.region,
      issue: st.issue,
      severity: st.severity,
      title: title,
      body: st.mode === 'quick' ? st.body.trim() : st.answers[0].trim(),
      answers: answers,
      createdAt: new Date().toISOString(),
      hearts: 0,
      sample: false,
      local: state.mode !== 'live'
    };

    function finish(saved) {
      self.submitting = false;
      if (saved && saved.id) story.id = saved.id;
      if (state.mode === 'live') state.serverStories.unshift(story);
      else {
        state.localStories.unshift(story);
        LS.set('nv.stories', state.localStories);
        if (syncChannel) syncChannel.postMessage({ type: 'story' });
      }
      rebuildStories();
      state.filters = { region: story.region || 'all', issue: 'all', query: '', sort: 'new' };
      state.visible = 9;
      var search = $('#storySearch'); if (search) search.value = '';
      var sortEl = $('#storySort'); if (sortEl) sortEl.value = 'new';
      updateChipState();
      renderStories();
      renderMap();
      updateStats();
      self.close();
      showToast('ขอบคุณที่เล่าเรื่องนี้ให้เราฟัง');
      setTimeout(function () {
        var target = $('#stories');
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        var card = document.querySelector('.story-card[data-id="' + story.id + '"]');
        if (card) {
          card.classList.add('is-new');
          setTimeout(function () { card.classList.remove('is-new'); }, 1600);
        }
      }, 180);
    }

    if (state.mode === 'live') {
      API.addStory({
        name: story.name, anon: st.anon ? '1' : '', province: story.province,
        region: story.region, issue: story.issue, severity: story.severity,
        title: story.title, body: story.body, type: story.type, answers: answers
      }).then(function (data) {
        finish(data && data.story ? data.story : null);
      }).catch(function () {
        self.submitting = false;
        self.updateChrome();
        showToast('ส่งไม่สำเร็จ กรุณาลองอีกครั้ง');
      });
    } else {
      setTimeout(function () { finish(null); }, 250);
    }
  }
};

function deriveTitle(text, province) {
  var t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!t) return 'เรื่องเล่าจาก' + (province || 'พื้นที่ของฉัน');
  if (t.length > 66) t = t.slice(0, 64) + '…';
  return t;
}

function updateCharCounts(scope) {
  $$('[data-charcount]', scope).forEach(function (el) {
    var field = el.closest('.field');
    var input = field ? field.querySelector('textarea') : null;
    if (input) el.textContent = input.value.length;
  });
}

function initWizard() {
  var body = $('#wizardBody');
  var next = $('#wizardNext');
  var back = $('#wizardBack');
  if (next) next.addEventListener('click', function () { wizard.next(); });
  if (back) back.addEventListener('click', function () { wizard.back(); });
  if (!body) return;

  body.addEventListener('click', function (e) {
    var modeBtn = e.target.closest('[data-wiz-mode]');
    if (modeBtn) {
      wizard.read();
      if (modeBtn.dataset.wizMode !== wizard.state.mode) {
        wizard.state.mode = modeBtn.dataset.wizMode;
        wizard.state.step = 0;
        wizard.buildSteps();
        wizard.render();
      }
    }
  });

  body.addEventListener('input', function (e) {
    if (e.target.matches('textarea[maxlength]')) updateCharCounts(body);
  });

  body.addEventListener('change', function (e) {
    if (e.target.id === 'wizAnon') {
      var name = $('#wizName');
      if (name) {
        name.disabled = e.target.checked;
        if (e.target.checked) name.value = '';
        else name.focus();
      }
    }
    if (e.target.id === 'wizProvince') {
      var opt = e.target.selectedOptions && e.target.selectedOptions[0];
      var hint = $('#wizRegionHint');
      if (hint) {
        hint.textContent = opt && opt.dataset.region
          ? 'จังหวัดนี้จะแสดงในแผนที่' + REGIONS[opt.dataset.region].label
          : 'เลือกจังหวัดเพื่อให้เรื่องของคุณปรากฏบนแผนที่เสียง';
      }
    }
  });
}

/* ---------------- ห้องคุยสด ---------------- */

var chat = {
  log: null,
  form: null,
  input: null,
  countEl: null,
  sendBtn: null,

  init: function () {
    var self = this;
    this.log = $('#chatLog');
    this.form = $('#chatForm');
    this.input = $('#chatInput');
    this.countEl = $('#chatCount');
    this.sendBtn = this.form ? this.form.querySelector('.chat-send') : null;

    this.renderRooms();
    this.updateNameUI();

    var savedRoom = LS.get('nv.room', 'lobby');
    if (!ROOMS[savedRoom]) savedRoom = 'lobby';
    this.switchRoom(savedRoom);

    if (this.form) {
      this.form.addEventListener('submit', function (e) {
        e.preventDefault();
        self.send();
      });
    }

    if (this.input) {
      this.input.addEventListener('input', function () {
        self.autosize();
        if (self.countEl) self.countEl.textContent = self.input.value.length + '/600';
      });
      this.input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          self.send();
        }
      });
    }

    if (this.form) {
      this.form.addEventListener('click', function (e) {
        var quick = e.target.closest('[data-quick]');
        if (quick) {
          e.preventDefault();
          self.send(quick.dataset.quick);
        }
        if (e.target.closest('#nameChip')) {
          e.preventDefault();
          openNameModal();
        }
      });
    }

    var nameForm = $('#nameForm');
    if (nameForm) {
      nameForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var input = $('#nameInput');
        var value = input ? input.value.trim() : '';
        if (!value) {
          showToast('ใส่ชื่อเล่นก่อนนะ');
          if (input) input.focus();
          return;
        }
        state.name = value.slice(0, 30);
        LS.set('nv.name', state.name);
        self.updateNameUI();
        var dlg = $('#nameModal');
        if (dlg && dlg.open) dlg.close();
        syncBodyLock();
        showToast('เรียกคุณว่า ' + state.name + ' แล้ว');
        if (state.chat.pending) {
          var pending = state.chat.pending;
          state.chat.pending = null;
          setTimeout(function () { self.send(pending); }, 120);
        }
      });
    }

    var nameModal = $('#nameModal');
    if (nameModal) {
      nameModal.addEventListener('close', function () {
        state.chat.pending = null;
        syncBodyLock();
      });
    }

    this.setModeUI();
  },

  renderRooms: function () {
    var wrap = $('#roomList');
    if (!wrap) return;
    wrap.innerHTML = Object.keys(ROOMS).map(function (key) {
      var room = ROOMS[key];
      var active = state.chat.room === key;
      return '<button type="button" class="room-btn' + (active ? ' is-active' : '') + '" data-room="' + key + '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
        icon(room.icon) +
        '<span><strong>' + esc(room.name) + '</strong><small>' + esc(room.desc) + '</small></span>' +
      '</button>';
    }).join('');
    wrap.onclick = function (e) {
      var btn = e.target.closest('.room-btn');
      if (btn) chat.switchRoom(btn.dataset.room);
    };
  },

  switchRoom: function (room) {
    if (!ROOMS[room]) room = 'lobby';
    this.disconnect();
    state.chat.room = room;
    state.chat.messages = [];
    LS.set('nv.room', room);

    $$('#roomList .room-btn').forEach(function (btn) {
      var on = btn.dataset.room === room;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    var roomData = ROOMS[room];
    var nameEl = $('#chatRoomName');
    var descEl = $('#chatRoomDesc');
    var iconEl = $('#chatRoomIcon');
    if (nameEl) nameEl.textContent = roomData.name;
    if (descEl) descEl.textContent = roomData.desc;
    if (iconEl) iconEl.innerHTML = icon(roomData.icon);

    this.renderChat();
    this.setModeUI();
    this.loadHistory(room);
    if (state.mode === 'live') this.connect(room);
  },

  loadHistory: function (room) {
    var self = this;
    if (state.mode !== 'live') {
      var stored = LS.get('nv.chat.' + room, []);
      if (state.chat.room !== room) return;
      state.chat.messages = Array.isArray(stored) ? stored.slice(-200) : [];
      this.renderChat(true);
      return;
    }
    fetch('api/chat/' + room + '/history?limit=120')
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (state.chat.room !== room) return;
        state.chat.messages = Array.isArray(data.messages) ? data.messages : [];
        self.renderChat(true);
        if (typeof data.online === 'number') self.setOnline(data.online);
      })
      .catch(function () { /* keep whatever is on screen */ });
  },

  connect: function (room) {
    this.disconnect();
    var self = this;
    if (!('EventSource' in window)) { this.startPolling(room); return; }
    var es = new EventSource('api/chat/' + room + '/stream');
    state.chat.es = es;
    state.chat.connected = false;
    state.chat.lastEventAt = Date.now();

    function touch() {
      state.chat.lastEventAt = Date.now();
    }

    function armWatchdog() {
      if (state.chat.watchdog) clearTimeout(state.chat.watchdog);
      state.chat.watchdog = setTimeout(function () {
        if (state.chat.es !== es || state.chat.room !== room || state.chat.polling) return;
        if (Date.now() - state.chat.lastEventAt < 6500) { armWatchdog(); return; }
        // บางเครือข่าย/อุโมงค์สาธารณะบัฟเฟอร์สตรีมไว้ ไม่ส่งข้อมูลจนกว่าจะปิด
        // สลับไปดึงข้อความเป็นรอบ ๆ แทน เพื่อให้คุยข้ามเครื่องได้จริง
        self.startPolling(room);
      }, 7000);
    }

    es.addEventListener('open', function () {
      if (state.chat.es !== es) return;
      state.chat.connected = true;
      touch();
      self.setLiveBadge(true);
      armWatchdog();
    });

    es.addEventListener('hello', function () {
      if (state.chat.es !== es) return;
      touch();
    });

    es.addEventListener('ping', function () {
      if (state.chat.es !== es) return;
      touch();
    });

    es.addEventListener('message', function (e) {
      if (state.chat.es !== es) return;
      touch();
      try {
        var msg = JSON.parse(e.data);
        self.addMessage(msg, state.chat.ownIds.has(msg.id));
      } catch (err) {}
    });

    es.addEventListener('presence', function (e) {
      if (state.chat.es !== es) return;
      touch();
      try {
        var data = JSON.parse(e.data);
        self.setOnline(data.count);
      } catch (err) {}
    });

    es.addEventListener('error', function () {
      if (state.chat.es !== es) return;
      touch();
      state.chat.connected = false;
      if (state.chat.polling) return;
      self.setLiveBadge(false);
      var count = $('#onlineCount');
      if (count) count.textContent = '—';
      var pill = $('#onlinePill');
      if (pill) pill.classList.remove('is-live');
    });

    armWatchdog();
  },

  // สำรองสำหรับเครือข่ายที่บัฟเฟอร์ SSE (เช่นลิงก์ Cloudflare):
  // ดึงประวัติห้องทุก 4 วินาที แล้วรวมข้อความใหม่เข้าจอ
  startPolling: function (room) {
    if (state.mode !== 'live') return;
    if (state.chat.polling && state.chat.room === room) return;
    this.stopPolling();
    if (state.chat.watchdog) {
      clearTimeout(state.chat.watchdog);
      state.chat.watchdog = null;
    }
    if (state.chat.es) {
      try { state.chat.es.close(); } catch (e) {}
      state.chat.es = null;
    }

    var self = this;
    state.chat.polling = true;
    state.chat.connected = true;

    var badge = $('#chatModeBadge');
    if (badge) {
      badge.className = 'mode-badge is-live';
      badge.innerHTML = '<span class="dot"></span>เชื่อมต่อสด · อัปเดตทุก 4 วินาที';
    }
    var pill = $('#onlinePill');
    if (pill) pill.classList.add('is-live');

    function tick() {
      if (!state.chat.polling || state.chat.room !== room || state.mode !== 'live') {
        self.stopPolling();
        return;
      }
      fetch('api/chat/' + room + '/history?limit=120', { cache: 'no-store' })
        .then(function (r) {
          if (!r.ok) throw new Error('history failed');
          return r.json();
        })
        .then(function (data) {
          if (!state.chat.polling || state.chat.room !== room) return;
          if (!state.chat.connected) {
            state.chat.connected = true;
            var b = $('#chatModeBadge');
            if (b) {
              b.className = 'mode-badge is-live';
              b.innerHTML = '<span class="dot"></span>เชื่อมต่อสด · อัปเดตทุก 4 วินาที';
            }
            var p = $('#onlinePill');
            if (p) p.classList.add('is-live');
          }
          self.mergeHistory(Array.isArray(data.messages) ? data.messages : []);
          if (typeof data.online === 'number') self.setOnline(data.online);
        })
        .catch(function () {
          state.chat.connected = false;
          self.setLiveBadge(false);
        })
        .then(function () {
          if (!state.chat.polling || state.chat.room !== room) return;
          state.chat.pollTimer = setTimeout(tick, 4000);
        });
    }

    tick();
  },

  stopPolling: function () {
    state.chat.polling = false;
    if (state.chat.pollTimer) {
      clearTimeout(state.chat.pollTimer);
      state.chat.pollTimer = null;
    }
  },

  mergeHistory: function (list) {
    if (!Array.isArray(list) || !list.length) return;
    var known = {};
    state.chat.messages.forEach(function (m) { if (m && m.id) known[m.id] = true; });
    var log = this.log;
    var nearBottom = !log || (log.scrollHeight - log.scrollTop - log.clientHeight < 130);
    var added = 0;
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (!m || !m.id || !m.text || known[m.id]) continue;
      known[m.id] = true;
      state.chat.messages.push(m);
      added++;
    }
    if (!added) return;
    state.chat.messages.sort(function (a, b) {
      var x = String(a.createdAt || '');
      var y = String(b.createdAt || '');
      return x < y ? -1 : (x > y ? 1 : 0);
    });
    if (state.chat.messages.length > 200) state.chat.messages = state.chat.messages.slice(-200);
    this.renderChat(nearBottom);
  },

  disconnect: function () {
    if (state.chat.watchdog) {
      clearTimeout(state.chat.watchdog);
      state.chat.watchdog = null;
    }
    this.stopPolling();
    if (state.chat.es) {
      try { state.chat.es.close(); } catch (e) {}
      state.chat.es = null;
    }
    state.chat.connected = false;
  },

  setModeUI: function () {
    var badge = $('#chatModeBadge');
    var note = $('#chatOfflineNote');
    var pill = $('#onlinePill');
    var count = $('#onlineCount');
    if (state.mode === 'live') {
      if (badge) {
        badge.className = 'mode-badge is-live';
        badge.innerHTML = '<span class="dot"></span>เชื่อมต่อสด · คุยได้ทุกอุปกรณ์';
      }
      if (note) note.hidden = true;
      if (pill) pill.classList.add('is-live');
    } else {
      if (badge) {
        badge.className = 'mode-badge is-offline';
        badge.innerHTML = '<span class="dot"></span>โหมดออฟไลน์ · ซิงก์เฉพาะแท็บนี้';
      }
      if (note) note.hidden = false;
      if (pill) pill.classList.remove('is-live');
      if (count) count.textContent = '—';
    }
  },

  setLiveBadge: function (live) {
    var badge = $('#chatModeBadge');
    var pill = $('#onlinePill');
    if (!badge) return;
    if (live) {
      badge.className = 'mode-badge is-live';
      badge.innerHTML = '<span class="dot"></span>เชื่อมต่อสด · คุยได้ทุกอุปกรณ์';
      if (pill) pill.classList.add('is-live');
    } else {
      badge.className = 'mode-badge';
      badge.innerHTML = '<span class="dot"></span>กำลังเชื่อมต่อใหม่…';
      if (pill) pill.classList.remove('is-live');
    }
  },

  setOnline: function (count) {
    var el = $('#onlineCount');
    var pill = $('#onlinePill');
    var n = Number(count) || 0;
    if (el) el.textContent = n;
    if (pill) pill.classList.toggle('is-live', n > 0);
  },

  renderChat: function (keepScroll) {
    var log = this.log;
    if (!log) return;
    var room = ROOMS[state.chat.room];
    var html = '<div class="chat-system">ยินดีต้อนรับสู่ “' + esc(room.name) + '” — พื้นที่คุยกันด้วยความเคารพ ไม่เปิดเผยข้อมูลส่วนตัวของผู้อื่น และไม่กล่าวหาโดยไม่มีหลักฐาน</div>';

    if (!state.chat.messages.length) {
      html += '<div class="chat-empty"><strong>ยังไม่มีข้อความในห้องนี้</strong>มาเป็นคนแรกที่ทักทาย หรือชวนคุยเรื่องน้ำใกล้บ้านคุณกัน</div>';
    }

    var lastDay = '';
    state.chat.messages.forEach(function (m) {
      if (!m || !m.text) return;
      var dk = dayKey(m.createdAt);
      if (dk !== lastDay) {
        html += '<div class="chat-day">' + esc(dayLabel(m.createdAt)) + '</div>';
        lastDay = dk;
      }
      html += chatMessageHTML(m);
    });

    log.innerHTML = html;
    if (keepScroll !== false) log.scrollTop = log.scrollHeight;
  },

  addMessage: function (msg, own) {
    if (!msg || !msg.id || !msg.text) return;
    var exists = state.chat.messages.some(function (m) { return m.id === msg.id; });
    if (exists) {
      if (own) { state.chat.ownIds.add(msg.id); saveOwnIds(); this.renderChat(true); }
      return;
    }
    var log = this.log;
    var nearBottom = !log || (log.scrollHeight - log.scrollTop - log.clientHeight < 110);
    state.chat.messages.push(msg);
    if (state.chat.messages.length > 200) state.chat.messages = state.chat.messages.slice(-200);
    if (own) { state.chat.ownIds.add(msg.id); saveOwnIds(); }
    this.renderChat(nearBottom || own);
    if (own) {
      var last = this.log ? this.log.lastElementChild : null;
      if (last) last.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  },

  send: function (textOverride) {
    var self = this;
    var room = state.chat.room;
    var text = (textOverride != null ? textOverride : (this.input ? this.input.value : '')).trim();
    if (!text) return;
    if (text.length > 600) text = text.slice(0, 600);

    if (!state.name) {
      state.chat.pending = text;
      openNameModal();
      return;
    }

    if (state.mode === 'live') {
      if (this.sendBtn) this.sendBtn.disabled = true;
      fetch('api/chat/' + room, { method: 'POST', body: new URLSearchParams({ name: state.name, text: text }) })
        .then(function (r) {
          if (!r.ok) throw new Error('send failed');
          return r.json();
        })
        .then(function (data) {
          if (state.chat.room !== room) return;
          if (data && data.message) self.addMessage(data.message, true);
          self.clearInput();
        })
        .catch(function () { showToast('ส่งข้อความไม่สำเร็จ ลองอีกครั้งนะ'); })
        .then(function () { if (self.sendBtn) self.sendBtn.disabled = false; });
    } else {
      var msg = {
        id: 'local-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7),
        name: state.name,
        text: text,
        createdAt: new Date().toISOString()
      };
      var stored = LS.get('nv.chat.' + room, []);
      if (!Array.isArray(stored)) stored = [];
      stored.push(msg);
      LS.set('nv.chat.' + room, stored.slice(-200));
      state.chat.messages.push(msg);
      state.chat.ownIds.add(msg.id);
      saveOwnIds();
      this.renderChat(true);
      if (syncChannel) syncChannel.postMessage({ type: 'chat', room: room, message: msg });
      this.clearInput();
      var log = this.log;
      if (log) log.scrollTop = log.scrollHeight;
    }
  },

  clearInput: function () {
    if (!this.input) return;
    this.input.value = '';
    if (this.countEl) this.countEl.textContent = '0/600';
    this.autosize();
    this.input.focus();
  },

  autosize: function () {
    if (!this.input) return;
    this.input.style.height = 'auto';
    this.input.style.height = Math.min(110, this.input.scrollHeight) + 'px';
  },

  updateNameUI: function () {
    var nameText = $('#nameText');
    var nameAva = $('#nameAva');
    if (nameText) nameText.textContent = state.name || 'ตั้งชื่อเล่น';
    if (nameAva) {
      var c = avatarColors(state.name || '?');
      nameAva.textContent = state.name ? initialOf(state.name) : '?';
      nameAva.style.background = c[0];
      nameAva.style.color = c[1];
    }
  }
};

function chatMessageHTML(m) {
  var own = state.chat.ownIds.has(m.id);
  var c = avatarColors(m.name);
  return '<div class="msg' + (own ? ' is-own' : '') + '">' +
    '<span class="ava" style="background:' + c[0] + ';color:' + c[1] + '">' + esc(initialOf(m.name)) + '</span>' +
    '<div class="msg-body">' +
      '<div class="msg-meta"><span class="msg-name">' + esc(m.name || 'ผู้มาเยือน') + '</span><span class="msg-time">' + esc(clockTime(m.createdAt)) + '</span></div>' +
      '<div class="msg-text">' + esc(m.text) + '</div>' +
    '</div>' +
  '</div>';
}

function openNameModal() {
  var dlg = $('#nameModal');
  var input = $('#nameInput');
  if (!dlg) return;
  if (input) input.value = state.name || '';
  if (!dlg.open) dlg.showModal();
  syncBodyLock();
  setTimeout(function () { if (input) input.focus(); }, 60);
}

function initChat() {
  chat.init();
}

/* ---------------- เริ่มการทำงาน ---------------- */

function bindGlobalEvents() {
  document.addEventListener('click', function (e) {
    var heart = e.target.closest('[data-heart]');
    if (heart) {
      e.preventDefault();
      e.stopPropagation();
      loveStory(heart.dataset.heart);
      return;
    }
    var share = e.target.closest('[data-share]');
    if (share) {
      e.preventDefault();
      shareStory(share.dataset.share);
      return;
    }
    var close = e.target.closest('[data-close-dialog]');
    if (close) {
      e.preventDefault();
      closeDialog(close.closest('dialog'));
      return;
    }
    var openWizard = e.target.closest('[data-open-wizard]');
    if (openWizard) {
      e.preventDefault();
      wizard.open(openWizard.dataset.openWizard || 'interview');
      return;
    }
    var openChat = e.target.closest('[data-open-chat]');
    if (openChat) {
      e.preventDefault();
      var target = document.getElementById('chat');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    var policy = e.target.closest('[data-show-policy]');
    if (policy) {
      e.preventDefault();
      var dlg = $('#policyModal');
      if (dlg && !dlg.open) dlg.showModal();
      syncBodyLock();
    }
  });

  $$('dialog.modal').forEach(function (dlg) {
    dlg.addEventListener('close', syncBodyLock);
    dlg.addEventListener('click', function (e) {
      if (e.target === dlg) {
        dlg.close();
        syncBodyLock();
      }
    });
  });

  window.addEventListener('storage', function (e) {
    if (e.key === 'nv.stories') {
      state.localStories = LS.get('nv.stories', []);
      rebuildStories();
      renderStories();
      renderMap();
      updateStats();
    }
    if (e.key === 'nv.chat.' + state.chat.room) {
      var stored = LS.get('nv.chat.' + state.chat.room, []);
      state.chat.messages = Array.isArray(stored) ? stored.slice(-200) : [];
      chat.renderChat(true);
    }
  });

  if (syncChannel) {
    syncChannel.onmessage = function (e) {
      var data = e.data || {};
      if (data.type === 'chat' && data.room === state.chat.room && data.message) {
        chat.addMessage(data.message, false);
      }
      if (data.type === 'story') {
        state.localStories = LS.get('nv.stories', []);
        rebuildStories();
        renderStories();
        renderMap();
        updateStats();
      }
    };
  }
}

async function initApp() {
  await API.detect();
  rebuildStories();
  initNav();
  initReveal();
  initVoiceRotation();
  initFeed();
  initMap();
  initWizard();
  initChat();
  bindGlobalEvents();
  renderMap();
  renderStories();
  updateStats();

  var year = $('#year');
  if (year) year.textContent = new Date().getFullYear() + 543;

  if (state.mode !== 'live') {
    document.documentElement.setAttribute('data-mode', 'offline');
  } else {
    document.documentElement.setAttribute('data-mode', 'live');
  }

  var params = new URLSearchParams(location.search);
  var storyId = params.get('story');
  if (storyId) {
    setTimeout(function () {
      if (getStory(storyId)) openStory(storyId);
    }, 260);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}



