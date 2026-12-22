// ข้อมูลผังโรงพยาบาลสันทราย (หน่วย: เมตร)
// แกน: -z = ทิศเหนือ (ด้านหลังโรงพยาบาล), +z = ทิศใต้ (ด้านหน้า/ถนนสาธารณะ), +x = ทิศตะวันออก, -x = ทิศตะวันตก
// จุด (0,0) อยู่ตรงทางเข้าหลัก (ประมาณกึ่งกลางด้านหน้าของพื้นที่) — ไฟล์นี้เป็นข้อมูลล้วน แยกจากโค้ดเรนเดอร์ 3D
// ผังนี้แปลงมาจากแบบจำลองโรงพยาบาลของระบบ SAND tools (1 หน่วยแบบเดิม = 4.5 ม.)
// ผู้ดูแลสามารถปรับแก้ผ่านตัวแก้ไขผัง 3D (บันทึกเฉพาะส่วนต่างลง data/layout-overrides.json) โดยไม่ต้องแก้ไฟล์นี้

export const SITE_NAME = 'โรงพยาบาลสันทราย';
export const SITE = {"x0":-60.3,"x1":60.3,"z0":-127.8,"z1":57.6};
export const WORLD = {"x0":-64.8,"x1":76.5,"z0":-132.3,"z1":69.3};
export const ROAD_W = 7;

export const ROADS = [
  { "id": "public-front", "name": "ถนนหน้าโรงพยาบาล (ถนนสาธารณะ)", "pts": [ [ -64.8, 63.5 ], [ 76.5, 63.5 ] ], "w": 9.9, "kind": "public" },
  { "id": "public-east", "name": "ถนนด้านตะวันออก (ถนนสาธารณะ)", "pts": [ [ 67.1, -132.3 ], [ 67.1, 68.4 ] ], "w": 9.9, "kind": "public" },
  { "id": "front-lane", "name": "ถนนภายในหน้าอาคาร", "pts": [ [ -20.7, 52.2 ], [ 54, 52.2 ] ], "w": 6.3, "kind": "internal" },
  { "id": "entrance", "name": "ทางเข้าหลัก", "pts": [ [ 0, 52.2 ], [ 0, 63.5 ] ], "w": 5.4, "kind": "internal" },
  { "id": "west-road", "name": "ถนนภายในฝั่งตะวันตก", "pts": [ [ -20.7, 52.2 ], [ -20.7, -107.5 ] ], "w": 7.2, "kind": "internal" },
  { "id": "east-road", "name": "ถนนภายในฝั่งตะวันออก", "pts": [ [ 54, 52.2 ], [ 54, -127.8 ] ], "w": 7.2, "kind": "internal" },
  { "id": "back-road", "name": "ถนนด้านหลัง", "pts": [ [ -20.7, -107.5 ], [ 54, -107.5 ] ], "w": 5.4, "kind": "internal" }
];

export const BUILDING_ZONES = ['บริการ', 'ผู้ป่วยใน', 'สวัสดิการ', 'สนับสนุน', 'ก่อสร้าง'];

export const DEFAULT_LAYOUT = {
  buildings: [
    {"id":"main","name":"อาคารผู้ป่วยนอก","x":33.3,"z":25.9,"w":32.4,"d":20.3,"h":20,"floors":5,"roofType":"flat","color":"#8fd3cf","rotation":0,"zone":"บริการ"},
    {"id":"er","name":"อาคารอุบัติเหตุฉุกเฉิน","x":4.9,"z":5.4,"w":24.3,"d":13.5,"h":14,"floors":3,"roofType":"flat","color":"#f1f5f9","rotation":0,"zone":"บริการ"},
    {"id":"ipd1","name":"ตึกสายลม","x":39.2,"z":2,"w":18.9,"d":11.3,"h":30,"floors":8,"roofType":"flat","color":"#e0b987","rotation":0,"zone":"ผู้ป่วยใน"},
    {"id":"ipd2","name":"ตึกแสงเดือน","x":38.2,"z":-49.3,"w":22.5,"d":14.8,"h":33,"floors":9,"roofType":"flat","color":"#ead9b8","rotation":0,"zone":"ผู้ป่วยใน"},
    {"id":"ward","name":"วอร์ดเด็ก (ตึกเก่า)","x":11.7,"z":-87.1,"w":39.6,"d":22.1,"h":8,"floors":2,"roofType":"flat","color":"#f7f5ee","rotation":0,"zone":"ผู้ป่วยใน"},
    {"id":"dorm","name":"หอพัก","x":14,"z":-119.9,"w":53.1,"d":11.3,"h":11,"floors":3,"roofType":"pitched","color":"#d9d4f2","rotation":0,"zone":"สวัสดิการ"},
    {"id":"coop-back","name":"สหกรณ์โคนมแม่โจ้ จำกัด","x":-44.1,"z":-87.1,"w":26.1,"d":11.3,"h":7,"floors":1,"roofType":"gable","color":"#f4f8fc","rotation":0,"zone":"สวัสดิการ"},
    {"id":"site","name":"อาคารกำลังก่อสร้าง","x":-1.8,"z":-31.3,"w":21.6,"d":23.9,"h":20,"floors":5,"roofType":"flat","color":"#a8b0ba","rotation":0,"zone":"ก่อสร้าง","construction":true},
    {"id":"coop-house","name":"สหกรณ์การเกษตร (บ้านเก่า)","x":-51.5,"z":24.8,"w":9,"d":5.9,"h":7,"floors":2,"roofType":"pitched","color":"#eadfc4","rotation":0,"zone":"สวัสดิการ"},
    {"id":"coop-shop","name":"ร้านสหกรณ์","x":-39.1,"z":23.9,"w":10.8,"d":3.6,"h":4,"floors":1,"roofType":"flat","color":"#f2f0ea","rotation":0,"zone":"สวัสดิการ"},
    {"id":"shed-1","name":"โรงเก็บของ 1","x":45,"z":-92.7,"w":7.2,"d":9,"h":4,"floors":1,"roofType":"flat","color":"#8d97a3","rotation":0,"zone":"สนับสนุน"},
    {"id":"shed-2","name":"โรงเก็บของ 2","x":44.6,"z":-80.1,"w":7.2,"d":7.2,"h":4,"floors":1,"roofType":"flat","color":"#7f8c9b","rotation":0,"zone":"สนับสนุน"},
    {"id":"shed-3","name":"โรงเก็บของ 3","x":45.2,"z":-67,"w":6.8,"d":6.3,"h":4,"floors":1,"roofType":"flat","color":"#9aa3ad","rotation":0,"zone":"สนับสนุน"},
    {"id":"shed-4","name":"โรงเก็บของ 4","x":-17.5,"z":-120.8,"w":6.3,"d":6.8,"h":4,"floors":1,"roofType":"flat","color":"#a4acb5","rotation":0,"zone":"สนับสนุน"}
  ],
  landmarks: [
    {"id":"park-er","type":"parking","name":"ที่จอดรถอาคารอุบัติเหตุ","x":-1.4,"z":29.5,"w":27.9,"d":18,"rotation":0},
    {"id":"park-ipd","type":"parking","name":"ที่จอดรถหน้าตึกแสงเดือน","x":37.1,"z":-22.8,"w":24.8,"d":35.3,"rotation":0},
    {"id":"park-gravel","style":"gravel","type":"parking","name":"ลานจอดรถลูกรัง","x":-41.4,"z":-22.5,"w":28.8,"d":57.6,"rotation":0},
    {"id":"park-back","type":"parking","name":"ลานจอดรถด้านหลัง","x":12.2,"z":-67.7,"w":51.3,"d":7.7,"rotation":0},
    {"id":"pond-1","type":"pond","name":"บ่อน้ำ 1","x":-46.8,"z":-110.7,"w":21.6,"d":11.7,"rotation":0},
    {"id":"pond-2","type":"pond","name":"บ่อน้ำ 2","x":-30.6,"z":-118.8,"w":10.8,"d":7.2,"rotation":0},
    {"id":"pond-3","type":"pond","name":"บ่อน้ำ 3","x":-49.5,"z":-122.4,"w":12.6,"d":6.3,"rotation":0},
    {"id":"field-1","type":"field","name":"แปลงหญ้า/ผัก 1","x":-42.1,"z":-64.4,"w":32,"d":12.6,"rotation":0},
    {"id":"field-2","type":"field","name":"แปลงหญ้า/ผัก 2","x":-48.8,"z":-75.1,"w":18.5,"d":5.4,"rotation":0},
    {"id":"field-3","type":"field","name":"แปลงหญ้า/ผัก 3","x":-30.8,"z":-75.1,"w":10.4,"d":5.4,"rotation":0},
    {"id":"guard-entrance","type":"guard","name":"ป้อมยามทางเข้าหลัก","x":9.9,"z":61.2,"w":3,"d":3,"rotation":0},
    {"id":"guard-exit","type":"guard","name":"ป้อมยามทางออกด้านหลัง","x":60.7,"z":-118.3,"w":3,"d":3,"rotation":0},
    {"id":"guard-east","type":"guard","name":"ป้อมยามประตูตะวันออก","x":58.3,"z":-37.3,"w":3,"d":3,"rotation":0},
    {"id":"gate-main","type":"gate","name":"ทางเข้าโรงพยาบาล","x":0,"z":57.6,"w":9,"d":1,"rotation":0},
    {"id":"gate-back","type":"gate","name":"ทางออกด้านหลัง (ไม้กั้น)","x":54,"z":-120.6,"w":7,"d":1,"rotation":90},
    {"id":"gate-east","type":"gate","name":"ประตูตะวันออก (ไม้กั้น)","x":54,"z":-37.3,"w":6,"d":1,"rotation":90},
    {"id":"sign-main","type":"sign","name":"ป้ายโรงพยาบาลสันทราย","x":-13,"z":56,"w":6.5,"d":0.6,"rotation":0},
    {"id":"pavilion","type":"pavilion","name":"ศาลาไทย","x":-1.4,"z":44.1,"w":8,"d":4.5,"rotation":0},
    {"id":"fountain","type":"fountain","name":"น้ำพุ","x":9,"z":44.1,"w":4,"d":4,"rotation":0},
    {"id":"flag","type":"flag","name":"เสาธง","x":7.2,"z":55.8,"w":1,"d":1,"rotation":0},
    {"id":"market","style":"market","type":"parking","name":"ตลาดนัดสันทราย (หน้าสหกรณ์)","x":-42.7,"z":40.1,"w":26,"d":14,"rotation":0,"cars":0},
    {"id":"park-bike","style":"bike","type":"parking","name":"ที่จอดรถจักรยานยนต์","x":-15.7,"z":56.7,"w":9,"d":2.5,"rotation":0,"cars":0}
  ],
  servicePoints: [
    { id: 'sp-entrance', name: 'ทางเข้าหลัก', x: 0, z: 57.6, kind: 'entrance' },
    { id: 'sp-exit-back', name: 'ทางออกด้านหลัง', x: 54, z: -120.6, kind: 'exit' },
    { id: 'sp-exit-east', name: 'ประตูตะวันออก', x: 54, z: -37.3, kind: 'exit' }
  ]
};
