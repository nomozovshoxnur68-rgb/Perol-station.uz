// Video qo'llanma ssenariylari. Har bir qadam:
//   say — ovoz chiqarib o'qiladigan va ekran pastida yoziladigan matn;
//   do  — shu paytda bajariladigan harakatlar: ['click', joy], ['type', joy, matn], ['key', tugma];
//   at  — yoritib ko'rsatiladigan joy.
// Joy: 'btn=nomi' (ochiq oynada, bo'lmasa sahifada), 'btnx=' (aynan shu nom), 'card=sarlavha'
// (shu sarlavhali karta), 'label=', 'ph=' (maydon), 'nav=' (chap menyu), 'text=' (shu yozuvli kichik karta),
// 'row=' (shu karta turgan butun qator),
// 'head=0' (sahifa sarlavhasi), 'css='.
// Oxiriga "|2" yozilsa — uchinchisi (0 dan sanaladi).
//
// key — src/features/qollanma/content.ts dagi GUIDE_VIDEOS bilan bir xil bo'lishi shart.
const s = (say, at, ...acts) => ({ say, at, do: acts })
const click = (target) => ['click', target]
const type = (target, text) => ['type', target, text]
const esc = ['key', 'Escape']

const AI_STEP = s(
  'Oʻng pastdagi yashil tugma — AI yordamchi. Unga yozib yoki gapirib savol bering. U yozuvni tayyorlab beradi, siz tekshirib tasdiqlaysiz.',
  'css=.ai-launcher',
)
const HELP_STEP = s(
  'Biror joyi tushunarsiz boʻlsa, menyudan Qoʻllanmani oching: u yerda faqat sizga tegishli videolar turadi. Ishingizga omad!',
  'nav=Qoʻllanma',
)
const MENU = 'css=aside, nav[aria-label="Asosiy menyu"]'
const DUTIES = 'card=Bugungi ishlarim'

export const CLIPS = [
  // ——— Har bir rol uchun kirish ———
  {
    key: 'startCashier',
    title: 'Kassir: ish kuni boshidan oxirigacha',
    url: '/?demo=kassir',
    steps: [
      s(
        'Assalomu alaykum! Bu videoda kassir saytda bir kunni qanday oʻtkazishini koʻramiz. Saytga kirsangiz, Mening ishim sahifasi ochiladi.',
        'css=.ish-head',
      ),
      s(
        'Ishga kelganda Ishni boshladim tugmasini bosing. Tanaffusga chiqsangiz — Tanaffus, ketayotganda — Ishni tugatdim. Oyligingiz shu vaqtdan hisoblanadi.',
        'css=.ish-shift',
      ),
      s(
        'Bu yerda bugungi ishlaringiz: kun boshida, kun davomida va kun oxirida nima qilish kerak. Ish bajarilsa, tizim oʻzi belgilab qoʻyadi.',
        DUTIES,
      ),
      s('Yonidagi strelkani bossangiz, oʻsha ish qilinadigan boʻlim ochiladi.', 'css=.ish-duty a'),
      s(
        'Rahbar bergan vazifalar shu yerda chiqadi. Bajargach, katakchani belgilang.',
        'card=Vazifalar',
      ),
      s(
        'Chapda — sizga ochiq boʻlimlar. Kun davomida Kunlik sotuv, Terminal va Nasiya, kun oxirida Naqd pul boʻlimida ishlaysiz.',
        MENU,
      ),
      s(
        'Yuqoridagi qoʻngʻiroqchada ogohlantirishlar turadi. Uning yonida tilni va kunduzgi yoki tungi rangni almashtirasiz.',
        'css=header',
      ),
      AI_STEP,
      HELP_STEP,
    ],
  },
  {
    key: 'startOperator',
    title: 'Operator: ish kuni boshidan oxirigacha',
    url: '/?demo=operator',
    steps: [
      s(
        'Assalomu alaykum! Bu videoda operator, yaʼni yoqilgʻi quyuvchi saytda qanday ishlashini koʻramiz.',
        'css=.ish-head',
      ),
      s(
        'Ishga kelganda Ishni boshladim, tanaffusda Tanaffus, ketayotganda Ishni tugatdim tugmasini bosing. Oyligingiz shu vaqtdan hisoblanadi.',
        'css=.ish-shift',
      ),
      s(
        'Kun boshida kolonkalarni koʻzdan kechirasiz va rezervuarni oʻlchaysiz. Yoqilgʻi kelsa — qabul qilasiz, biror narsa buzilsa — darhol yozasiz.',
        DUTIES,
      ),
      s('Rahbar bergan vazifalar shu yerda. Bajargach, katakchani belgilang.', 'card=Vazifalar'),
      s(
        'Tezkor amallar: eng koʻp ishlatiladigan ishlar bitta bosishda ochiladi.',
        'card=Tezkor amallar',
      ),
      s(
        'Kolonkalar roʻyxatida har birining bosimi va holati koʻrinadi: tayyor, quymoqda yoki nosoz.',
        'card=Kolonkalar',
      ),
      s(
        'Pastda zapravkaning jonli koʻrinishi. Kolonka yoki rezervuarni bossangiz, uning boʻlimi ochiladi.',
        'card=Zapravka hozir',
      ),
      AI_STEP,
      HELP_STEP,
    ],
  },
  {
    key: 'startManager',
    title: 'Menejer: jamoa va yoqilgʻi nazorati',
    url: '/?demo=menejer',
    steps: [
      s(
        'Assalomu alaykum! Bu videoda menejer saytda qanday ishlashini koʻramiz. Sizning ishingiz — jamoa, yoqilgʻi zaxirasi va uskunalar.',
        'css=.ish-head',
      ),
      s(
        'Bugungi ishlarim roʻyxatida kim ishga kelgani, rezervuar oʻlchovi, yoqilgʻi qabuli va ochiq nosozliklar turadi. Bajarilganini tizim oʻzi belgilaydi.',
        DUTIES,
      ),
      s('Strelkani bossangiz, kerakli boʻlim ochiladi.', 'css=.ish-duty a'),
      s(
        'Kolonkalar va rezervuarlarning hozirgi holati shu yerda. Yoqilgʻi kam qolsa, rangi oʻzgaradi.',
        'card=Rezervuarlar',
      ),
      s(
        'Chapdagi menyuda Rezervuar, Yoqilgʻi qabuli, Smenalar, Vazifalar va Nosozliklar — asosiy ish joylaringiz.',
        MENU,
      ),
      AI_STEP,
      HELP_STEP,
    ],
  },
  {
    key: 'startAccountant',
    title: 'Buxgalter: kunlik tekshiruv tartibi',
    url: '/?demo=buxgalter',
    steps: [
      s(
        'Assalomu alaykum! Bu videoda buxgalter saytda qanday ishlashini koʻramiz. Siz butun shoxobchaning pul hisobini koʻrasiz va tekshirasiz.',
        'css=.ish-head',
      ),
      s(
        'Tepada bugungi asosiy raqamlar: kirim, sotilgan yoqilgʻi, kolonkalar va oʻrtacha chek.',
        'row=Bugungi kirim',
      ),
      s(
        'Bugungi ishlarim: kechagi kun yopilganini tekshirish, tasdiqlanmagan yozuvlarni tasdiqlash, kassa farqi, muddati oʻtgan nasiya va oyliklar.',
        DUTIES,
      ),
      s(
        'Chapdagi menyuda ish tartibingiz: avval Kunlik hisobot, keyin Kirimlar, Xarajatlar, Terminal va Nasiya. Oxirida Hisob markazida hammasi mosligini tekshirasiz.',
        MENU,
      ),
      s(
        'Pastda bugungi raqamlar grafiklar bilan. Davrni bir kun, yetti kun yoki oʻttiz kunga almashtirsa boʻladi.',
        'card=Kunlik statistika',
      ),
      AI_STEP,
      HELP_STEP,
    ],
  },
  {
    key: 'startOwner',
    title: 'Ega: zapravkani bir qarashda boshqarish',
    url: '/?demo=ega',
    steps: [
      s(
        'Assalomu alaykum! Bu videoda zapravka egasi saytdan qanday foydalanishini koʻramiz. Bosh sahifada hamma narsa bir qarashda.',
        'css=.ish-head',
      ),
      s(
        'Bugungi kirim, sotilgan yoqilgʻi, ishlayotgan kolonkalar va oʻrtacha chek. Foiz — oldingi kunga nisbatan oʻzgarish.',
        'row=Bugungi kirim',
      ),
      s(
        'Kolonkalar jadvalida har birining bosimi, bugungi sotuvi va holati koʻrinadi. Nosozi qizil rangda turadi.',
        'card=Kolonkalar',
      ),
      s(
        'Rezervuarlarda qancha yoqilgʻi qolgani. Kam qolsa, tizim oldindan ogohlantiradi.',
        'card=Rezervuarlar',
      ),
      s(
        'Zapravkani ishga tushirish roʻyxati hali kiritilmagan maʼlumotlarni eslatadi. Hammasi toʻlsa, bu oyna yoʻqoladi.',
        'card=Zapravkani ishga tushirish',
      ),
      s(
        'Bugungi ishlarim: ogohlantirishlar, kechagi kun, smenalar, nasiya va nosozliklar.',
        DUTIES,
      ),
      s(
        'Bir nechta shoxobchangiz boʻlsa, yuqoridagi shoxobcha nomini bosib, boshqasiga oʻting.',
        'css=header',
      ),
      s(
        'Chapda Rahbar paneli, Kunlik hisobot, Hisob markazi va Nazorat — har kuni qaraladigan boʻlimlar.',
        MENU,
      ),
      AI_STEP,
      HELP_STEP,
    ],
  },
  {
    key: 'startAdmin',
    title: 'Administrator: sayt va admin panel',
    url: '/admin?demo=1',
    steps: [
      s(
        'Assalomu alaykum! Bu videoda administrator ishini koʻramiz. Admin panel — odamlar, ruxsatlar, shoxobchalar va qurilmalar sozlanadigan joy.',
        'head=0',
      ),
      s(
        'Yuqorida oxirgi yetti kunning asosiy raqamlari: mashinalar, savdo, foydalanuvchilar va oʻzgarishlar.',
        'row=Mashinalar (7 kun)',
      ),
      s(
        'Eʼtibor talab qiladi oynasida hal qilinishi kerak boʻlgan ishlar turadi. Masalan, tasdiqlanmagan foydalanuvchi.',
        'card=Eʼtibor talab qiladi',
      ),
      s(
        'Soʻnggi oʻzgarishlar: kim, qachon, nimani oʻzgartirgani. Toʻliq roʻyxat Faollik jurnalida.',
        'card=Soʻnggi oʻzgarishlar',
      ),
      s(
        'Chapda admin boʻlimlari. Eng keraklisi: Foydalanuvchilar, Rollar va ruxsatlar, Shoxobchalar, Qurilmalar va Xavfsizlik. Har biri uchun alohida video bor.',
        MENU,
      ),
      s(
        'Ilovaga qaytish tugmasi asosiy saytga olib oʻtadi. U yerda siz hamma panelni koʻrasiz.',
        'nav=Ilovaga qaytish',
      ),
    ],
  },

  // ——— Savdo ———
  {
    key: 'kassa',
    title: 'Kunlik sotuv: kolonka hisoblagichini yozish',
    url: '/kassa?demo=kassir',
    steps: [
      s(
        'Kunlik sotuv — kolonkalardan sotilgan yoqilgʻi yoziladigan joy. Tepada smenangiz ochiqligi koʻrinadi: yozuvni faqat smenadagi kassir kiritadi.',
        'head=0',
      ),
      s(
        'Bu toʻrtta raqam: bugungi sotuv, terminal orqali tushgan pul, kassadagi naqd va smena holati. Naqd summasi sizdan yashirilgan, shunda sanoq halol boʻladi.',
        'row=Terminal (karta, QR)',
      ),
      s(
        'Har bir kolonka — alohida karta. Unda oxirgi koʻrsatkich, kun jami va summa yozilgan.',
        'text=Oxirgi koʻrsatkich',
      ),
      s(
        'Yangi yozuv uchun kolonka kartasidagi Qoʻshish tugmasini bosing.',
        'css=.drawer, [role=dialog]',
        click('btnx=Qoʻshish|1'),
      ),
      s(
        'Kolonka hisoblagichidagi raqamni xuddi oʻzidek yozing. Boshlangʻich koʻrsatkich oldingi yozuvdan oʻzi olinadi.',
        'label=Yakuniy koʻrsatkich',
        type('label=Yakuniy koʻrsatkich', '199900'),
      ),
      s(
        'Litr yoki kub va summa narx boʻyicha oʻzi hisoblanadi. Kun davomida narx oʻzgargan boʻlsa, oʻsha soatdagi raqam ham soʻraladi. Bilmasangiz, Taxminiy hisoblash tugmasini bosing.',
        'css=.drawer',
        click('btn=Taxminiy hisoblash'),
      ),
      s(
        'Tekshirib, Saqlash va qulflash tugmasini bosing. Keyingi kolonkaga oʻtish uchun — Saqlash va keyingisi. Saqlangan yozuvni kassir oʻzgartira olmaydi, xato boʻlsa rahbarga ayting.',
        'btn=Saqlash va qulflash',
      ),
      s(
        'Kassa hisobi: jami sotuvdan terminal va naqd xarajat ayiriladi. Terminal toʻlovi yoki xarajatni shu yerning oʻzidan qoʻshsa boʻladi.',
        'card=Kassa hisobi',
        esc,
      ),
      s(
        'Smena yozuvlari jadvalida har bir yozuvni kim va qachon kiritgani turadi.',
        'card=Smena yozuvlari',
      ),
      s(
        'Tez kirim: yuvish, moy almashtirish yoki suv sotilsa, bitta bosishda yoziladi.',
        'card=Tez kirim',
      ),
    ],
  },
  {
    key: 'kassaRahbar',
    title: 'Kunlik sotuv: eski kunlar, narx va tuzatish',
    url: '/kassa?demo=ega',
    steps: [
      s(
        'Bu video ega va administrator uchun: Kunlik sotuvda eski kunni toʻldirish, narxni oʻzgartirish va xatoni tuzatish.',
        'head=0',
      ),
      s(
        'Sana tanlash yoki Oldingi kun tugmasi bilan istalgan oʻtgan kunga oʻting. Kassir esa faqat bugungi kunni yozadi.',
        'btn=Oldingi kun',
      ),
      s(
        'Narx oʻzgarganda, shu yerda Narxni oʻzgartirish tugmasini bosing.',
        'css=.modal, [role=dialog]',
        click('btn=Narxni oʻzgartirish'),
      ),
      s(
        'Yangi narxni yozing, kolonkalarning shu paytdagi raqamini ham kiriting. Unga qadar sotilgani eski narxda, keyingisi yangi narxda hisoblanadi.',
        'css=.modal, [role=dialog]',
      ),
      s(
        'Yozuv qoʻshishda sana va vaqtni oʻzingiz tanlaysiz. Daftardagi boshlangʻich raqamni Qoʻlda yozish tugmasi bilan kiritsa ham boʻladi.',
        'css=.drawer, [role=dialog]',
        esc,
        click('btnx=Qoʻshish|1'),
      ),
      s(
        'Saqlangan yozuv qulflanadi. Uni faqat siz sababini yozib ochasiz yoki oʻchirasiz. Sabab jurnalda saqlanib qoladi.',
        'card=Smena yozuvlari',
        esc,
      ),
      s(
        'Sizga kassada boʻlishi kerak boʻlgan naqd pul ham koʻrinadi. Uni kassir sanagan pul bilan Naqd pul boʻlimida solishtirasiz.',
        'card=Kassa hisobi',
      ),
    ],
  },
  {
    key: 'cash',
    title: 'Naqd pul: kassani kupyuralar boʻyicha sanash',
    url: '/naqd-pul?demo=kassir',
    steps: [
      s(
        'Naqd pul — kassadagi pulni sanash boʻlimi. U smenadagi xodimga ochiladi va kuniga bir marta toʻldiriladi.',
        'head=0',
      ),
      s(
        'Pulni kupyuralar boʻyicha ajrating. Har biridan nechta borligini yozing.',
        'label=200 000 soʻmlik kupyuralar soni',
        type('label=200 000 soʻmlik kupyuralar soni', '12'),
      ),
      s(
        'Raqamni yozish yoki plyus va minus tugmalarini bosish mumkin.',
        'label=100 000 soʻmlik kupyuralar soni',
        type('label=100 000 soʻmlik kupyuralar soni', '25'),
        click('btn=100 000 soʻmlikdan bittaga koʻpaytirish'),
      ),
      s(
        'Jami summani tizim oʻzi hisoblaydi. Yozganingiz avtomatik saqlanib boradi, shuning uchun sahifani yopsangiz ham yoʻqolmaydi.',
        'text=Sanalgan naqd pul',
      ),
      s(
        'Kassada qancha boʻlishi kerakligi sizga koʻrsatilmaydi. Bu koʻr sanoq deyiladi: qancha chiqsa, shuni yozing.',
        'card=Koʻr sanoq',
      ),
      s(
        'Yirtiq kupyura yoki boshqa gap boʻlsa, izohga yozing. Keyin Saqlash va qulflash tugmasini bosing.',
        'btn=Saqlash va qulflash',
      ),
      s(
        'Qulflangach, sanoqni faqat administrator oʻzgartiradi. Esdan chiqsa, smena tugaganda oʻzi qulflanadi.',
        'card=Oxirgi kunlar',
      ),
    ],
  },
  {
    key: 'cashRahbar',
    title: 'Naqd pul: kassa farqini tekshirish',
    url: '/naqd-pul?demo=ega',
    steps: [
      s('Bu yerda kassir sanagan pul tizim hisoblagan pul bilan solishtiriladi.', 'head=0'),
      s(
        'Kassa solishtiruvi: kun boshidagi qoldiqqa naqd tushum qoʻshiladi, naqd xarajat va olingan pul ayiriladi. Natija — kassada boʻlishi kerak boʻlgan summa.',
        'card=Kassa solishtiruvi',
      ),
      s(
        'Farq qatoriga qarang. Kamomad — pul yetishmayapti, ortiqcha — pul koʻp chiqqan. Farq nol boʻlsa, hammasi toʻgʻri.',
        'text=Farq',
      ),
      s(
        'Oxirgi kunlar jadvalida har kunning sanogʻi, kutilgan summasi va farqi turadi. Kunni bossangiz, oʻsha kun ochiladi.',
        'card=Oxirgi kunlar',
      ),
      s(
        'Farq koʻp chiqsa, avval terminal toʻlovlari, nasiya va naqd xarajatlar toʻliq yozilganini tekshiring. Koʻpincha sabab shu yerda boʻladi.',
        'card=Kassa solishtiruvi',
      ),
    ],
  },
  {
    key: 'kolonka',
    title: 'Kolonkalar: hisoblagich, bosim va tarix',
    url: '/kolonkalar?demo=operator',
    steps: [
      s(
        'Kolonkalar boʻlimida har bir kolonkaning yoqilgʻi turi, hisoblagichi, bosimi va bugungi sotuvi koʻrinadi.',
        'head=0',
      ),
      s(
        'Kolonka kartasiga qarang: holati va oxirgi maʼlumot qachon kelgani yozilgan.',
        'card=1-kolonka',
      ),
      s(
        'Ochish tugmasini bossangiz, shu kolonkaning tarixi chiqadi.',
        'css=.modal, [role=dialog]',
        click('btn=Ochish'),
      ),
      s(
        'Tepada hajm, summa va bosim. Pastda har bir yozuv: vaqti, hajmi, bosimi va hisoblagichi. Qurilma belgisi — maʼlumot oʻzi kelgan, Qoʻlda belgisi — xodim yozgan.',
        'css=.modal table, [role=dialog] table',
      ),
      s(
        'Davrni yetti yoki oʻttiz kunga almashtirib, oldingi kunlarni ham koʻrasiz.',
        'btnx=7 kun',
        click('btnx=7 kun'),
      ),
      s(
        'Bosim birdan tushsa yoki kolonka ishlamasa, Nosozliklar boʻlimida darhol yozib qoʻying. Kolonka qoʻshish va sozlashni ega yoki administrator qiladi.',
        'css=main',
        esc,
      ),
    ],
  },
  {
    key: 'sotuv',
    title: 'Sotuvlar: mashina raqami bilan sotuv yozish',
    url: '/sotuvlar?demo=ega',
    steps: [
      s('Sotuvlar boʻlimida har bir mashinaga quyilgan yoqilgʻi alohida yoziladi.', 'head=0'),
      s(
        'Yangi sotuv uchun Sotuv qoʻshish tugmasini bosing.',
        'css=.modal, [role=dialog]',
        click('btn=Sotuv qoʻshish'),
      ),
      s(
        'Avval yoqilgʻi turini tanlang. Narxi va qoldigʻi yonida yozilgan.',
        'css=.modal, [role=dialog]',
        click('btn=Propan'),
      ),
      s(
        'Keyin miqdorni yozing — summa oʻzi chiqadi. Mijoz pulga quydirsa, Summa boʻyicha usulini tanlang, shunda litr oʻzi hisoblanadi.',
        'label=Miqdor',
        type('label=Miqdor', '40'),
      ),
      s(
        'Mashina raqami, turi va toʻlov usulini kiriting. Kamera ulangan boʻlsa, raqam oʻzi tushadi.',
        'ph=01 A 123 BC',
        type('ph=01 A 123 BC', '01A777AA'),
      ),
      s(
        'Saqlash tugmasini bossangiz, yozuv roʻyxatga tushadi va rezervuardagi yoqilgʻi kamayadi.',
        'btnx=Saqlash',
      ),
      s(
        'Roʻyxatdan mashina raqami boʻyicha qidiring yoki toʻlov turi boʻyicha ajrating.',
        'ph=Qidirish',
        esc,
      ),
      s(
        'Hech qaysi yozuv izsiz yoʻqolmaydi: bekor qilinsa, sababi bilan nazoratda saqlanadi.',
        'card=Yozuvlar',
      ),
    ],
  },
  {
    key: 'nasiya',
    title: 'Nasiya: qarzga berish va qarzni qaytarish',
    url: '/nasiya?demo=ega',
    steps: [
      s('Nasiya boʻlimida qarzga yoqilgʻi oladigan mijozlar yuritiladi.', 'head=0'),
      s('Tepada jami qarz, muddati oʻtgani, bugun berilgani va bugun qaytgani.', 'row=Jami qarz'),
      s(
        'Yangi mijozga Mijoz qoʻshish tugmasi bilan karta oching.',
        'css=.modal, [role=dialog]',
        click('btn=Mijoz qoʻshish'),
      ),
      s(
        'Ismi, telefoni, avtomobil raqamlari, qarz limiti va qaytarish muddatini yozing. Limit va muddat keyin oʻzi nazorat qilinadi.',
        'css=.modal, [role=dialog]',
      ),
      s(
        'Yoqilgʻi berganda mijoz qatoridagi Berish tugmasini bosing: yoqilgʻini tanlab, miqdorini yoki summasini yozing.',
        'css=.modal, [role=dialog]',
        esc,
        click('btnx=Berish'),
      ),
      s(
        'Mijoz qarzini qaytarsa, Toʻlov tugmasini bosing. Summa va naqd, karta yoki oʻtkazma ekanini kiriting. Naqd boʻlsa, kassa hisobiga oʻzi qoʻshiladi.',
        'css=.modal, [role=dialog]',
        esc,
        click('btnx=Toʻlov'),
      ),
      s(
        'Qarzi bor va Muddati oʻtgan tugmalari kimga eslatish kerakligini koʻrsatadi.',
        'btnx=Muddati oʻtgan',
        esc,
        click('btnx=Muddati oʻtgan'),
      ),
      s(
        'Soat belgisi mijozning butun tarixini ochadi: qachon oldi, qachon toʻladi.',
        'btn=tarix',
        click('btnx=Hammasi'),
      ),
    ],
  },
  {
    key: 'terminal',
    title: 'Terminal: karta toʻlovi va cheklarni kiritish',
    url: '/terminal?demo=kassir',
    steps: [
      s(
        'Terminal — karta va QR orqali olingan pul boʻlimi. Uzcard, Humo, Visa, Click va boshqalar alohida karta boʻlib turadi.',
        'row=Umumiy',
      ),
      s(
        'Yangi toʻlovda bankni va karta turini tanlang, chekdagi summani yozing.',
        'card=Yangi toʻlov',
        type('label=Summa, soʻm', '250000'),
      ),
      s(
        'Chek raqamini ham yozsangiz, bitta chek ikki marta kirib qolmaydi. Keyin Qoʻshish tugmasini bosing.',
        'btnx=Qoʻshish',
      ),
      s(
        'Eng osoni — Suratga olish. AI chekdagi summa, sana va kartani oʻqib, toʻlovni oʻzi yozadi. Aniq oʻqilmagan joyi boʻlsa, sizdan soʻraydi.',
        'card=Chekni suratga oling',
      ),
      s(
        'Kechagi chek qolib ketgan boʻlsa, Eski chekni tanlab, sana va soatini yozing.',
        'btnx=Eski chek',
      ),
      s(
        'Kiritilgan toʻlovlar roʻyxatda koʻrinadi. Pul mijozga qaytarilgan boʻlsa, Qaytarish turini tanlang.',
        'card=Toʻlovlar roʻyxati',
      ),
      s(
        'Kun oxirida terminaldan Z-hisobot chiqaring va undagi summalarni shu yerga yozib saqlang. Tizim farq bor-yoʻqligini oʻzi tekshiradi.',
        'card=Kun oxiridagi Z-hisobot',
      ),
      s(
        'Cheklar boʻlimida hamma chek saqlanadi. Istalganini topib, ochib koʻrsa boʻladi.',
        'btnx=Cheklar',
        click('btnx=Cheklar'),
      ),
    ],
  },
  {
    key: 'terminalBank',
    title: 'Terminal: bank bilan solishtirish',
    url: '/terminal?demo=ega',
    steps: [
      s(
        'Bu videoda kassaga kiritilgan karta pulini bankdan kelgan pul bilan solishtiramiz.',
        'head=0',
      ),
      s(
        'Har bir karta turida davrdagi summa va toʻlovlar soni bor. Sariq belgi — shuncha kunda farq borligini bildiradi.',
        'row=Umumiy',
      ),
      s(
        'Bitta kartani bossangiz, hamma raqam faqat shu karta boʻyicha chiqadi.',
        'text=Humo',
        click('btn=Humo'),
      ),
      s(
        'Kunma-kun boʻlimida har kuni kassaga kiritilgan summa va bank summasi yonma-yon turadi.',
        'card=Kunlik tushum',
        click('btn=Umumiy'),
      ),
      s(
        'Bank bergan Excel faylni Bank koʻchirmasi tugmasi bilan yuklang. Takror toʻlovlar oʻzi tashlab ketiladi.',
        'css=.modal, [role=dialog]',
        click('btn=Bank koʻchirmasi'),
      ),
      s(
        'Bank puli boʻlimida pul hisobga tushganini belgilang. Kelgan pul kam boʻlsa, farqi bank komissiyasi hisoblanadi va foydadan ayiriladi.',
        'card=Bankdan tushgan pul',
        esc,
        click('btnx=Bank puli'),
      ),
      s(
        'Farq chiqsa, oʻsha kunni ochib, qaysi chek kiritilmaganini toping.',
        'btnx=Kunma-kun',
        click('btnx=Kunma-kun'),
      ),
    ],
  },

  // ——— Yoqilg'i ———
  {
    key: 'rezervuar',
    title: 'Rezervuar: qoldiq, oʻlchov va tekshiruv',
    url: '/rezervuar?demo=operator',
    steps: [
      s(
        'Rezervuar boʻlimida har bir idishda qancha yoqilgʻi borligi, bosimi, harorati va tubidagi suv koʻrinadi.',
        'head=0',
      ),
      s(
        'Rezervuarni tanlang. Foizi va hajmi yonida yozilgan. Undov belgisi boʻlsa, eʼtibor kerak.',
        'btn=AI-92 №1',
        click('btn=AI-92 №1'),
      ),
      s(
        'Hozirgi hajm shunday hisoblanadi: oxirgi oʻlchovga keyin kelgan yoqilgʻi qoʻshiladi, keyin sotilgani ayiriladi. Yaʼni har bir sotuv bilan oʻzi kamayadi.',
        'row=Hozirgi hajm',
      ),
      s(
        'Oʻlchov yozish uchun Oʻlchov kiritish tugmasini bosing.',
        'css=.modal, [role=dialog]',
        click('btn=Oʻlchov kiritish'),
      ),
      s(
        'Reyka bilan oʻlchagan boʻlsangiz, balandligini millimetrda yozing. Foiz yoki tayyor hajmni ham yozsa boʻladi. Bosim, harorat va suvni ham kiriting.',
        'label=Yoqilgʻi balandligi',
        type('label=Yoqilgʻi balandligi', '1240'),
      ),
      s(
        'Saqlasangiz, oʻlchov hisob bilan solishtiriladi. Farq katta boʻlsa, ogohlantirish chiqadi — qayta oʻlchang.',
        'btnx=Saqlash',
      ),
      s(
        'Tekshiruvlar oynasida tizim topgan kamchiliklar, pastda esa hamma oʻlchovlar tarixi turadi.',
        'card=Tekshiruvlar',
        esc,
      ),
      s(
        'Sensor ulangan boʻlsa, yoqilgʻi kelganini oʻzi sezadi. Shunda tepadagi Qabulni yozish tugmasini bosib tasdiqlaysiz.',
        'btn=Qabulni yozish',
      ),
    ],
  },
  {
    key: 'qabul',
    title: 'Yoqilgʻi qabuli: kelgan yoqilgʻini yozish',
    url: '/yoqilgi-qabuli?demo=ega',
    steps: [
      s('Yoqilgʻi mashinasi kelganda, kelgan yoqilgʻi shu boʻlimda yoziladi.', 'head=0'),
      s(
        'Qabul qoʻshish tugmasini bosing va yoqilgʻi turini tanlang.',
        'css=.modal, [role=dialog]',
        click('btn=Qabul qoʻshish'),
        click('btn=Propan'),
      ),
      s(
        'Uch xil usul bor: miqdorni oʻzingiz yozasiz, rezervuarni quyishdan oldin va keyin oʻlchaysiz yoki sensor sezganini tanlaysiz.',
        'btn=Oldin / keyin',
      ),
      s(
        'Qabul qilingan miqdorni va yuk xatidagi miqdorni yozing. Kam kelgan boʻlsa, farqi darhol koʻrinadi.',
        'label=Qabul qilindi',
        type('label=Qabul qilindi', '5000'),
        type('label=Yuk xatida', '5050'),
      ),
      s(
        'Xarid narxini toʻgʻri yozing: birlik narxi yoki jami narx, ikkinchisi oʻzi hisoblanadi. Foyda aynan shu narxdan chiqadi.',
        'label=Birlik narxi',
        type('label=Birlik narxi', '6000'),
      ),
      s(
        'Yetkazib beruvchi va hujjat raqamini ham yozib qoʻying. Saqlasangiz, yoqilgʻi rezervuarga qoʻshiladi.',
        'btnx=Saqlash',
      ),
      s(
        'Hamma qabullar roʻyxatda turadi. Oʻtgan sanaga faqat ega va administrator yozadi.',
        'card=Yozuvlar',
        esc,
      ),
    ],
  },
  {
    key: 'yoqilgi',
    title: 'Yoqilgʻi turlari: narxni oʻzgartirish',
    url: '/yoqilgi-turlari?demo=ega',
    steps: [
      s('Bu yerda sotiladigan yoqilgʻi turlari va ularning narxi turadi.', 'head=0'),
      s(
        'Narx oʻzgarsa, shu yoqilgʻining Narxni oʻzgartirish tugmasini bosing.',
        'css=.modal, [role=dialog]',
        click('btn=Narxni oʻzgartirish: Metan'),
      ),
      s(
        'Yangi narxni yozing. Hozirdan yoki boshqa vaqtdan boshlab ishlashini tanlang.',
        'css=.modal, [role=dialog]',
        type('ph=4500', '4700'),
      ),
      s(
        'Kolonkadagi shu paytdagi raqamni ham yozing. Shunda eski va yangi narxda sotilgani aniq ajraladi.',
        'css=.modal, [role=dialog]',
      ),
      s(
        'Narxlar tarixida har bir oʻzgarishning sanasi, soati va kim qilgani saqlanadi. Eski kunlarning hisobi oʻzgarmaydi.',
        'card=Narxlar tarixi',
        esc,
      ),
      s(
        'Yangi yoqilgʻi sotmoqchi boʻlsangiz, Tur qoʻshish tugmasini bosing: nomi, birligi va narxini yozing.',
        'btn=Tur qoʻshish',
      ),
    ],
  },

  // ——— Pul va hisobot ———
  {
    key: 'rahbar',
    title: 'Rahbar paneli: sof foyda va pul harakati',
    url: '/rahbar?demo=ega',
    steps: [
      s('Rahbar paneli biznesingiz foyda yoki zarar qilayotganini koʻrsatadi.', 'head=0'),
      s(
        'Avval davrni tanlang: yetti kun, oʻttiz kun, shu oy, oʻtgan oy yoki shu yil.',
        'btnx=30 kun',
        click('btnx=30 kun'),
      ),
      s(
        'Tushum — savdodan kelgan pul. Jami chiqim — hamma sarflangan pul. Yalpi foyda — savdodan yoqilgʻining tannarxi ayirilgani.',
        'row=Yalpi foyda',
      ),
      s(
        'Kunlik foyda grafigida qaysi kun foyda, qaysi kun zarar boʻlgani koʻrinadi.',
        'card=Kunlik foyda',
      ),
      s(
        'Foyda qanday hosil boʻldi: savdodan tannarx, xarajat va bank komissiyasi birma-bir ayirilib, sof foyda chiqadi.',
        'card=Foyda qanday hosil boʻldi',
      ),
      s(
        'Pul nimaga sarflandi va qaysi yoqilgʻi koʻproq foyda keltirgani shu yerda.',
        'card=Pul nimaga sarflandi',
      ),
      s(
        'Partiyalar boʻlimida har bir olib kelingan yoqilgʻining qoldigʻi va foydasi alohida koʻrinadi.',
        'css=main',
        click('btnx=Partiyalar'),
      ),
      s(
        'Umumiy boʻlimida naqd va karta puli, ishdagi xodimlar va har bir kun savdosi turadi.',
        'css=main',
        click('btnx=Umumiy'),
      ),
    ],
  },
  {
    key: 'kunlik',
    title: 'Kunlik hisobot: kunni tekshirish va yopish',
    url: '/kunlik-hisobot?demo=ega',
    steps: [
      s(
        'Kunlik hisobotda bir kunning hamma puli bitta sahifada: savdo, kirim, xarajat va kassa.',
        'head=0',
      ),
      s(
        'Kunni strelkalar yoki sana bilan tanlang. Davr tugmasi bir necha kunni birga koʻrsatadi.',
        'btn=Oldingi kun',
      ),
      s(
        'Tepada yoqilgʻi savdosi, boshqa kirim, xarajatlar va taxminiy foyda.',
        'row=Taxminiy foyda',
      ),
      s(
        'Kassa sxemasi naqd pul yoʻlini koʻrsatadi: kun boshidagi pulga tushum qoʻshiladi, xarajat ayiriladi va kassada qancha boʻlishi kerakligi chiqadi.',
        'card=Kassa sxemasi',
      ),
      s(
        'Kun tekshiruvi roʻyxatini tepadan pastga koʻring. Yashil — joyida, sariq — eʼtibor kerak, savol belgisi — hali kiritilmagan.',
        'card=Kun tekshiruvi',
      ),
      s(
        'Kassa harakatida kun boshidagi pulni yozing, kassaga solingan yoki bankka olingan pulni ham shu yerda qayd eting.',
        'card=Kassa harakati',
      ),
      s(
        'Hammasi toʻgʻri boʻlsa, Kunni yopish tugmasini bosing. Yopilgan kun raqamlari saqlanib qoladi.',
        'btn=Kunni yopish',
      ),
    ],
  },
  {
    key: 'hisob',
    title: 'Hisob markazi: raqamlar qayerdan keladi',
    url: '/hisob-markazi?demo=ega',
    steps: [
      s('Hisob markazi saytdagi hamma raqam bir-biriga mosligini tekshiradi.', 'head=0'),
      s(
        'Hisoblash sxemasi. Chapda maʼlumot kiritiladigan joylar, oʻrtada hisob, oʻngda natija koʻrinadigan panellar.',
        'card=Hisoblash sxemasi',
      ),
      s(
        'Formulalarda har bir raqam qanday qoʻshilgani yozilgan. Masalan, kassada boʻlishi kerak boʻlgan pul: savdodan terminal va nasiya ayiriladi, naqd qaytgan qarz qoʻshiladi.',
        'card=Kassada boʻlishi kerak',
      ),
      s('Sof foyda ham xuddi shunday bosqichma-bosqich ochib berilgan.', 'card=Sof foyda'),
      s(
        'Tekshiruvlarda sariq yoki qizil qator boʻlsa, yonidagi Tuzatish havolasi kerakli boʻlimni ochadi.',
        'card=Tekshiruvlar',
      ),
      s(
        'Pastdagi Atamalar boʻlimida tannarx, yalpi foyda kabi soʻzlar oddiy tilda tushuntirilgan.',
        'card=Atamalar',
      ),
    ],
  },
  {
    key: 'kirim',
    title: 'Kirimlar: yoqilgʻidan boshqa tushumlar',
    url: '/kirimlar?demo=ega',
    steps: [
      s(
        'Kirimlar — yoqilgʻidan boshqa tushumlar: avtomoyka, doʻkon, xizmatlar va ijara.',
        'head=0',
      ),
      s(
        'Tez kirim: xizmat nomini bossangiz, uning narxi bilan kirim oʻzi yoziladi.',
        'card=Tez kirim',
      ),
      s(
        'Boshqa kirim uchun Kirim yozish tugmasini bosing.',
        'css=.modal, [role=dialog]',
        click('btn=Kirim yozish'),
      ),
      s(
        'Toifani tanlang, summani yozing, naqd, karta yoki oʻtkazma ekanini belgilang. Chekni suratga olsangiz, AI oʻzi toʻldiradi.',
        'css=.modal, [role=dialog]',
        click('btn=Doʻkon'),
        type('ph=0', '85000'),
      ),
      s(
        'Saqlash tugmasini bosing. Ketma-ket yozish uchun — Saqlab, yana qoʻshish.',
        'btn=Saqlab, yana qoʻshish',
      ),
      s(
        'Roʻyxatni davr, toifa va toʻlov turi boʻyicha ajrating. Excel tugmasi uni faylga yuklab beradi.',
        'card=Yozuvlar',
        esc,
      ),
      s(
        'Toifalar boʻyicha oynasida qaysi xizmat qancha keltirgani koʻrinadi.',
        'card=Toifalar boʻyicha',
      ),
    ],
  },
  {
    key: 'chiqim',
    title: 'Xarajatlar: har bir sarflangan soʻmni yozish',
    url: '/xarajatlar?demo=ega',
    steps: [
      s('Xarajatlar boʻlimida zapravkadan chiqqan har bir soʻm yoziladi.', 'head=0'),
      s(
        'Xarajat yozish tugmasini bosing.',
        'css=.modal, [role=dialog]',
        click('btn=Xarajat yozish'),
      ),
      s(
        'Avval qanday toʻlanganini tanlang: naqd, karta yoki oʻtkazma. Naqd boʻlsa, kassadagi puldan ayiriladi.',
        'btnx=Karta',
        click('btnx=Karta'),
      ),
      s(
        'Chek boʻlsa, rasmini qoʻshing: AI summa, sana va kimga berilganini oʻzi toʻldiradi.',
        'btn=Rasmga olish',
      ),
      s(
        'Summani yozing, kimga berilganini kiriting va toifani tanlang.',
        'css=.modal, [role=dialog]',
        type('ph=0', '180000'),
        type('ph=Masalan: Usta', 'Usta Botir'),
      ),
      s('Oxirida Saqlash tugmasini bosing.', 'btnx=Saqlash'),
      s(
        'Elektr yoki internet kabi doimiy toʻlovlar Tasdiq kutmoqda oynasida oʻzi chiqadi. Summasini tekshirib, tasdiqlaysiz.',
        'card=Tasdiq kutmoqda',
        esc,
      ),
      s(
        'Pastda hamma yozuvlar va toifalar. Qaysi ishga koʻp pul ketayotganini shu yerdan bilasiz.',
        'card=Toifalar boʻyicha',
      ),
    ],
  },
  {
    key: 'reports',
    title: 'Hisobotlar: davr boʻyicha tahlil',
    url: '/reports?demo=ega',
    steps: [
      s(
        'Hisobotlar boʻlimi tanlangan davrdagi savdo, kirim va chiqimni grafiklarda koʻrsatadi.',
        'head=0',
      ),
      s(
        'Bugun, hafta, oy yoki yilni tanlang. Aniq kunlar kerak boʻlsa, boshlanish va tugash sanasini yozing.',
        'btnx=Oy',
        click('btnx=Oy'),
      ),
      s(
        'Tepada davr natijasi: avtomobillar soni, sotilgan yoqilgʻi, umumiy kirim va chiqim.',
        'row=Umumiy kirim',
      ),
      s(
        'Bu grafik qaysi yoqilgʻi qaysi kuni koʻproq sotilganini koʻrsatadi.',
        'card=Yoqilgʻi savdosi grafigi',
      ),
      s(
        'Kirim va chiqim ustunlarini solishtiring: chiqim baland kunlarning sababini Xarajatlardan toping.',
        'card=Kirim va chiqim',
      ),
      s('Hisobotni PDF qilib chop eting yoki Excel faylga yuklab oling.', 'btnx=Excel'),
    ],
  },

  // ——— Jamoa ———
  {
    key: 'employees',
    title: 'Xodimlar: yangi xodim va uning kartasi',
    url: '/employees?demo=ega',
    steps: [
      s(
        'Xodimlar boʻlimida har bir ishchining kartasi turadi: lavozimi, telefoni, ish staji va hujjatlari.',
        'head=0',
      ),
      s(
        'Yangi odam ishga kelsa, Xodim qoʻshish tugmasini bosing.',
        'css=.modal, .drawer, [role=dialog]',
        click('btn=Xodim qoʻshish'),
      ),
      s(
        'Lavozimini tanlang, ism-sharifini va telefonini yozing. Ism majburiy, qolganini keyin toʻldirsa ham boʻladi.',
        'ph=Masalan: Karimov',
        type('ph=Masalan: Karimov', 'Karimov Anvar'),
      ),
      s(
        'Pastroqda ish haqi turi: oylik, kunlik, smenaga yoki soatbay. Oylik shu stavkadan hisoblanadi.',
        'btnx=Soatbay',
      ),
      s(
        'Eng muhimi — Saytdagi akkaunti. Xodim kartasi akkauntiga bogʻlansa, u smenasini oʻzi boshlaydi va oʻz oyligini koʻradi.',
        'label=Saytdagi akkaunti',
      ),
      s(
        'Xodim kartasini bossangiz, uning smenalari, hujjatlari va hisob-kitobi ochiladi.',
        'css=.drawer, .modal, [role=dialog]',
        esc,
        click('btn=Akmal Namunov'),
      ),
      s(
        'Ishdan ketgan xodim oʻchirilmaydi, Ishdan boʻshagan roʻyxatiga oʻtadi va tarixi saqlanadi.',
        'btnx=Ishdan boʻshagan',
        esc,
      ),
    ],
  },
  {
    key: 'shifts',
    title: 'Smenalar: jadval tuzish va davomat',
    url: '/shifts?demo=ega',
    steps: [
      s('Smenalar boʻlimi kim qachon ishlashini va kim ishga kelganini koʻrsatadi.', 'head=0'),
      s('Bugun: kim hozir ishda, kim kechikyapti va kim hali kutilmoqda.', 'row=Hozir ishda'),
      s('Jadval boʻlimida haftalik reja tuziladi.', 'css=main', click('btnx=Jadval')),
      s(
        'Kerakli xodim va kun katagini bossangiz, smena qoʻshiladi. Jadval tuzish bir necha kunni birdan toʻldiradi, Oldingi haftadan nusxa esa oʻtgan haftani takrorlaydi.',
        'btn=Jadval tuzish',
      ),
      s(
        'Bu juda muhim: kassirga smena qoʻyilmasa, Kunlik sotuv va Naqd pulni toʻldira olmaydi.',
        'css=main',
      ),
      s(
        'Davomatda har kimning kelgan va ketgan vaqti, tanaffusi va kechikishi turadi.',
        'css=main',
        click('btnx=Davomat'),
      ),
      s(
        'Vaqt notoʻgʻri boʻlsa, Tuzatish tugmasini bosib, sababini yozing. Oylik shu vaqtdan hisoblanadi.',
        'btn=Tuzatish',
      ),
    ],
  },
  {
    key: 'myShift',
    title: 'Smenalar: mening ish vaqtim',
    url: '/shifts?demo=kassir',
    steps: [
      s('Bu yerda qachon ishlashingizni bilib olasiz va ish vaqtingizni belgilaysiz.', 'head=0'),
      s(
        'Ishga kelganda Ishni boshladim tugmasini bosing. Hozir smena ochiq, shuning uchun Tanaffus va Ishni tugatdim tugmalari turibdi.',
        'btn=Tanaffus',
      ),
      s(
        'Tanaffus vaqti ish soatiga kirmaydi. Qaytganda Ishga qaytdim tugmasini bosishni unutmang.',
        'btn=Tanaffus',
      ),
      s(
        'Jadval boʻlimida hafta kunlari boʻyicha smenalaringiz koʻrinadi.',
        'css=main',
        click('btnx=Jadval'),
      ),
      s(
        'Jadvalda xato boʻlsa yoki kela olmasangiz, rahbaringizga oldindan ayting: jadvalni u oʻzgartiradi.',
        'css=main',
      ),
    ],
  },
  {
    key: 'myPay',
    title: 'Mening oyligim: qancha ishladim va qancha oldim',
    url: '/oylik?demo=kassir',
    steps: [
      s(
        'Bu sahifada faqat sizning oyligingiz. Boshqa xodimlar buni koʻrmaydi, siz ham ularnikini koʻrmaysiz.',
        'head=0',
      ),
      s(
        'Tepada shu oy uchun bugungacha hisoblangan pul, berilgani va hali beriladigani. Oldingi oyni strelka bilan ochasiz.',
        'text=Bugungacha hisoblandi',
      ),
      s(
        'Ish vaqtim: nechta smena va necha soat ishlaganingiz, kechikish va kelinmagan kunlar.',
        'card=Ish vaqtim',
      ),
      s(
        'Hisoblash sxemasida oylik qaysi qismlardan yigʻilgani yozilgan: maosh, ustama, foiz, mukofot va jarima.',
        'card=Hisoblash sxemasi',
      ),
      s('Mukofot, jarima va berilgan pullar sanasi bilan turadi.', 'card=Berilgan pullar'),
      s(
        'Kunma-kun jadvalida har bir ish kuningizni tekshiring. Vaqt notoʻgʻri boʻlsa, darhol rahbarga ayting.',
        'card=Kunma-kun',
      ),
    ],
  },
  {
    key: 'oylik',
    title: 'Oylik: hisoblash, tekshirish va pul berish',
    url: '/oylik?demo=ega',
    steps: [
      s(
        'Oylik panelida har bir xodimga qancha hisoblangani va qancha berilgani koʻrinadi.',
        'head=0',
      ),
      s(
        'Tepada jamoa boʻyicha jami hisoblangan, berilgan va qolgan pul.',
        'text=Bugungacha hisoblandi',
      ),
      s(
        'Oylikka ajratilgan pulni yozib qoʻying. Tizim oy oxirigacha yetishini oldindan aytadi.',
        'card=Oylikka ajratilgan pul',
      ),
      s(
        'Avval Stavkalar boʻlimida har kimga oylik, kunlik, smenaga yoki soatbay ish haqini belgilang.',
        'card=Stavkalar',
        click('btnx=Stavkalar'),
      ),
      s(
        'Tabel boʻlimida kim qaysi kuni necha soat ishlagani katakchalarda turadi. Kunni bossangiz, tafsiloti ochiladi.',
        'card=tabel',
        click('btnx=Tabel'),
      ),
      s(
        'Tekshiruv boʻlimida tizim xatolarni topadi: yopilmagan smena yoki belgilanmagan stavka. Pul berishdan oldin ularni tuzating.',
        'card=Tekshiruv',
        click('btn=Tekshiruv'),
      ),
      s(
        'Hisob-kitob boʻlimida xodim qatoridagi Berish tugmasini bosing.',
        'css=.modal, [role=dialog]',
        click('btnx=Hisob-kitob'),
        click('btnx=Berish'),
      ),
      s(
        'Summani va toʻlov turini tanlab tasdiqlang. Bu pul xarajatlarga oʻzi yoziladi, qayta kiritish shart emas.',
        'css=.modal, [role=dialog]',
      ),
    ],
  },
  {
    key: 'vazifa',
    title: 'Vazifalar: xodimga ish topshirish',
    url: '/vazifalar?demo=ega',
    steps: [
      s('Vazifalar boʻlimida xodimlarga ish topshirasiz va bajarilganini kuzatasiz.', 'head=0'),
      s('Vazifa berish tugmasini bosing.', 'css=.modal, [role=dialog]', click('btn=Vazifa berish')),
      s(
        'Nima qilish kerakligini qisqa va aniq yozing.',
        'ph=Masalan: Kolonkalar',
        type('ph=Masalan: Kolonkalar', 'Kolonkalar atrofini yuvish'),
      ),
      s(
        'Kimga ekanini, bir martami, har kunimi yoki har haftami — shuni tanlang. Shoshilinch belgisi vazifani roʻyxat boshiga chiqaradi.',
        'label=Kimga',
      ),
      s(
        'Saqlasangiz, vazifa xodimning Mening ishim sahifasida paydo boʻladi. U bajargach, belgilaydi va vaqti sizga koʻrinadi.',
        'btnx=Saqlash',
      ),
      s(
        'Kim nima qiladi boʻlimida har bir rolning kunlik majburiyatlari yozilgan.',
        'css=main',
        esc,
        click('btn=Kim nima qiladi'),
      ),
    ],
  },

  // ——— Nazorat ———
  {
    key: 'ai',
    title: 'AI nazorat: ogohlantirishlar va savol-javob',
    url: '/ai?demo=ega',
    steps: [
      s(
        'AI nazorat zapravkani kechayu kunduz kuzatadi: pul, foyda, kolonkalar, bosim va terminal.',
        'head=0',
      ),
      s(
        'AI xulosasida bugungi kun oddiy tilda tushuntiriladi: nima yaxshi, nimaga eʼtibor berish kerak.',
        'card=AI xulosasi',
      ),
      s(
        'Ogohlantirishlar: har birida nima boʻlgani va nima qilish kerakligi yozilgan. Koʻrib chiqqach, Koʻrdim tugmasini bosing.',
        'card=Ogohlantirishlar',
      ),
      s(
        'Terminal solishtiruvi kassir yozgan karta pulini bank maʼlumoti bilan taqqoslaydi.',
        'card=Terminal solishtiruvi',
      ),
      s(
        'AI bilan suhbat boʻlimida savol bering. Masalan: bugun qaysi yoqilgʻi koʻp sotildi?',
        'ph=Yozing yoki ayting',
        click('btn=AI bilan suhbat'),
        type('ph=Yozing yoki ayting', 'Bugun qaysi yoqilgʻi koʻp sotildi?'),
      ),
      s(
        'AI ham xato qilishi mumkin. Muhim qarordan oldin raqamni oʻz panelida tekshiring.',
        'css=main',
      ),
    ],
  },
  {
    key: 'nazorat',
    title: 'Nazorat: muhr va bekor qilingan yozuvlar',
    url: '/nazorat?demo=ega',
    steps: [
      s('Nazorat boʻlimi raqamlar yashirincha oʻzgartirilmaganini koʻrsatadi.', 'head=0'),
      s(
        'Har bir sotuv, toʻlov va oʻlchov saqlanganda muhrlanadi. Kimdir bazaning oʻzida oʻzgartirsa, shu yerda qizil boʻlib chiqadi.',
        'card=Yozuvlar muhri',
      ),
      s(
        'Toʻrtta oyna: qiymati oʻzgargan, muhrsiz, yoʻqolgan yozuvlar va bazaga toʻgʻridan-toʻgʻri kirish. Hammasi nol boʻlishi kerak.',
        'row=Qiymati oʻzgargan',
      ),
      s(
        'Bekor qilingan yozuvlar: kim kiritgan, kim bekor qilgan va sababi nima. Bitta odam koʻp bekor qilsa, sababini soʻrang.',
        'card=Bekor qilingan yozuvlar',
      ),
      s(
        'Istalgan payt Qayta tekshirish tugmasi bilan muhrlarni yangidan tekshirasiz.',
        'btn=Qayta tekshirish',
      ),
    ],
  },
  {
    key: 'nosozlik',
    title: 'Nosozliklar: buzilgan uskunani yozish',
    url: '/nosozliklar?demo=operator',
    steps: [
      s(
        'Kolonka, nasos yoki boshqa uskuna buzilsa, uni shu yerda yozing. Rahbar darhol koʻradi.',
        'head=0',
      ),
      s(
        'Nosozlik yozish tugmasini bosing.',
        'css=.modal, [role=dialog]',
        click('btn=Nosozlik yozish'),
      ),
      s(
        'Qaysi uskuna va qaysi kolonka ekanini tanlang, nima boʻlganini qisqa yozing.',
        'ph=Masalan: 2-kolonka',
        type('ph=Masalan: 2-kolonka', '2-kolonka shlangi oqyapti'),
      ),
      s(
        'Qanchalik jiddiyligini belgilang. Yoqilgʻi oqsa yoki xavf boʻlsa, avval kolonkani toʻxtating, keyin yozing.',
        'label=Qanchalik jiddiy',
      ),
      s(
        'Usta ish boshlasa — Ishga olish, tuzatib boʻlsa — Tuzatildi tugmasi bosiladi.',
        'btn=Tuzatildi',
        esc,
      ),
      s(
        'Tuzatilganlar tarixda qoladi: qaysi uskuna tez-tez buzilayotgani koʻrinib turadi.',
        'btn=Tuzatilgan',
        click('btn=Tuzatilgan'),
      ),
    ],
  },
  {
    key: 'hujjat',
    title: 'Hujjatlar: litsenziya va muddatlar',
    url: '/hujjatlar?demo=ega',
    steps: [
      s(
        'Bu yerda zapravkaning hujjatlari saqlanadi: litsenziya, sertifikat, sugʻurta va shartnomalar.',
        'head=0',
      ),
      s(
        'Tepada nechta hujjatning muddati oʻtgani, nechtasiniki tugayotgani koʻrinadi. Muddat yaqinlashsa, sayt oʻzi eslatadi.',
        'btn=Muddati tugayapti',
      ),
      s(
        'Yangi hujjat uchun Hujjat qoʻshish tugmasini bosing.',
        'css=.modal, [role=dialog]',
        click('btn=Hujjat qoʻshish'),
      ),
      s(
        'Turini, raqamini, berilgan va tugash sanasini yozing. Pastda PDF yoki rasmini yuklang.',
        'css=.modal, [role=dialog]',
      ),
      s(
        'Hujjat yangilansa, Uzaytirish tugmasini bosib, yangi nusxani yuklang. Eskisi tarixda qoladi.',
        'btn=Uzaytirish',
        esc,
      ),
      s(
        'Bular hali kiritilmagan roʻyxati qaysi hujjat yetishmayotganini eslatadi.',
        'card=Bular hali kiritilmagan',
      ),
    ],
  },
  {
    key: 'cameras',
    title: 'Kameralar: kirgan mashinalarni koʻrish',
    url: '/cameras?demo=ega',
    steps: [
      s(
        'Kameralar boʻlimida qaysi kamera ishlayotgani va bugun qanday mashinalar kirgani koʻrinadi.',
        'head=0',
      ),
      s(
        'Har bir kamera kartasida holati va oxirgi marta qachon xabar bergani yozilgan. Ulanmagan boʻlsa, internet va tokini tekshiring.',
        'row=Kolonka oldi',
      ),
      s(
        'Bugungi mashinalar: AI oʻqigan raqam, qaysi kameradan, nechanchi tashrifi va vaqti.',
        'card=Bugungi mashinalar',
      ),
      s(
        'Bu raqamlar sotuv yozganda oʻzi taklif qilinadi va doimiy mijozlarni bilishga yordam beradi.',
        'card=Bugungi mashinalar',
      ),
      s(
        'Yangi kamerani administrator qoʻshadi. Hatto eski telefonni ham kamera qilsa boʻladi.',
        'head=0',
      ),
    ],
  },
  {
    key: 'avto',
    title: 'Avtomatika: nima oʻzi, nima qoʻlda bajariladi',
    url: '/avtomatika?demo=ega',
    steps: [
      s(
        'Avtomatika boʻlimida har bir ishni tizim oʻzi bajaradimi yoki xodim qoʻlda kiritadimi — shuni tanlaysiz.',
        'head=0',
      ),
      s(
        'Tepada qurilmalar holati: kolonkalar, rezervuar datchiklari, terminallar va kameralar.',
        'row=Rezervuar datchiklari',
      ),
      s(
        'Kolonka savdosi: qurilma ulangan boʻlsa, Avtomatik rejimni tanlang va savdo oʻzi yoziladi. Ulanmagan boʻlsa, Qoʻlda qoldiring.',
        'card=Kolonka savdosi',
      ),
      s(
        'Yoqilgʻi qabuli avtomatik boʻlsa, datchik yoqilgʻi kelganini sezadi, siz esa faqat tasdiqlaysiz.',
        'card=Yoqilgʻi qabuli',
      ),
      s(
        'Kunni yopish avtomatik boʻlsa, har kecha yarim tundan keyin kechagi kun oʻzi yopiladi.',
        'card=Kunni yopish',
      ),
      s('Rejimni faqat ega va administrator oʻzgartiradi, menejer esa koʻradi.', 'head=0'),
    ],
  },

  // ——— Vositalar ———
  {
    key: 'excel',
    title: 'Excel: jadvalda ishlash va yuklab olish',
    url: '/excel?demo=ega',
    steps: [
      s('Excel boʻlimida sayt raqamlari tayyor jadval boʻlib turadi.', 'head=0'),
      s(
        'Pastdagi varaqlardan kunlik yoki oylik hisobotni tanlang.',
        'btnx=Oylik hisobot',
        click('btnx=Oylik hisobot'),
      ),
      s(
        'Katakni bosib, qiymat yoki formula yozing. Formula tenglik belgisidan boshlanadi, xuddi Excel dasturidagidek.',
        'label=katagi: qiymat yoki formula',
      ),
      s(
        'Eksport jadvalni kompyuteringizga Excel fayl qilib yuklaydi. Import esa tayyor faylni shu yerda ochadi.',
        'btn=Eksport',
      ),
      s(
        'Muhimi: bu yerdagi oʻzgarish faqat shu oynada turadi va sayt hisobini oʻzgartirmaydi. Kerakli jadvalni eksport qilib saqlang.',
        'head=0',
      ),
    ],
  },
  {
    key: 'settings',
    title: 'Sozlamalar: profil, parol va til',
    url: '/settings?demo=kassir',
    steps: [
      s('Sozlamalarda oʻz maʼlumotlaringiz va parolingizni yangilaysiz.', 'head=0'),
      s(
        'Ism va telefon raqamingizni tekshiring, oʻzgartirsangiz, Saqlash tugmasini bosing.',
        'card=Shaxsiy maʼlumotlar',
      ),
      s(
        'Birinchi marta kirgach, parolni oʻzgartiring. Kamida oʻnta belgi, harf va raqam aralash boʻlsin. Parolni hech kimga aytmang.',
        'card=Parolni oʻzgartirish',
      ),
      s('Til, kunduzgi yoki tungi rang yuqoridagi panelda almashtiriladi.', 'css=header'),
      s(
        'Umumiy kompyuterda ishlasangiz, ish oxirida oʻng yuqoridagi ismingiz belgisini bosib, akkauntdan chiqing.',
        'css=header',
      ),
    ],
  },

  // ——— Admin panel ———
  {
    key: 'adminUsers',
    title: 'Admin: xodimga akkaunt ochish va ruxsat berish',
    url: '/admin/users?demo=1',
    steps: [
      s('Foydalanuvchilar boʻlimida saytga kiradigan har bir odamning akkaunti turadi.', 'head=0'),
      s(
        'Yangi foydalanuvchi qoʻshish tugmasini bosing.',
        'css=.modal, [role=dialog]',
        click('btn=Yangi foydalanuvchi qoʻshish'),
      ),
      s('Ismi va emailini yozing. Parolni Yaratish tugmasi oʻzi tuzib beradi.', 'btnx=Yaratish'),
      s(
        'Rolini tanlang: kassir, operator, menejer, buxgalter yoki ega. Xodim faqat shu rolga tegishli panellarni va videolarni koʻradi.',
        'label=Rol',
      ),
      s(
        'Qaysi zapravka va shoxobchada ishlashini belgilang. Keyin email, STIR va parolni xodimning oʻziga ayting.',
        'label=Zapravka',
      ),
      s(
        'Tasdiqlanmagan yoki ishdan ketgan odamni Ochish tugmasi orqali faollashtirasiz yoki toʻxtatasiz.',
        'btn=Ochish',
        esc,
      ),
      s(
        'Ruxsatlarni Rollar va ruxsatlar boʻlimida oʻzgartirasiz.',
        'nav=Rollar va ruxsatlar',
        click('nav=Rollar va ruxsatlar'),
      ),
      s(
        'Rolni tanlang va har bir boʻlim uchun koʻrish, qoʻshish, oʻzgartirish va oʻchirishni belgilang. Hammasini koʻradi belgisi boshqalar kiritgan yozuvlarni ham ochadi.',
        'card=Rol ruxsatlari',
        click('btnx=Kassir'),
      ),
    ],
  },
  {
    key: 'adminBranches',
    title: 'Admin: zapravka va shoxobchalar',
    url: '/admin/branches?demo=1',
    steps: [
      s(
        'Shoxobchalar boʻlimida har bir zapravka va uning filiallari yuritiladi. Har birining maʼlumoti va xodimlari alohida.',
        'head=0',
      ),
      s(
        'Yangi zapravka tugmasi bilan zapravka ochasiz: nomi, STIR, manzili, egasi va yoqilgʻi turlari.',
        'btn=Yangi zapravka',
      ),
      s(
        'Bu zapravkaning asosiy maʼlumotlari. Xodimlar saytga kirishda shu STIR raqamni yozadi.',
        'card=Chilonzor Gaz',
      ),
      s('Shoxobcha qoʻshish — shu zapravkaga yangi filial ochadi.', 'btn=Shoxobcha qoʻshish'),
      s(
        'Shoxobchaning ish vaqti, ochiq yoki yopiqligi mijozlarga ham koʻrinadi.',
        'card=Markaziy shoxobcha',
      ),
      s(
        'Xodimlarni biriktirish tugmasi bilan kim shu shoxobchada ishlashini tanlaysiz.',
        'btn=Xodimlarni biriktirish',
      ),
      s(
        'Yoqilgʻi narxlari yonida Avtomatik belgisi tursa, narx oʻzgarganda mijozlar sahifasi ham oʻzi yangilanadi.',
        'card=Yoqilgʻi narxlari va bosimi',
      ),
    ],
  },
  {
    key: 'adminDevices',
    title: 'Admin: kamera, terminal va sensorlarni ulash',
    url: '/admin/devices?demo=1',
    steps: [
      s(
        'Qurilmalar boʻlimida kolonka, rezervuar sensori, kamera va terminal saytga ulanadi.',
        'head=0',
      ),
      s(
        'Tepada qaysi qurilma ishlayotgani, qaysi biri jim turgani koʻrinadi.',
        'row=Rezervuar sensorlari|2',
      ),
      s(
        'Shoxobcha sxemasida hamma qurilma oʻz joyida. Birortasini bossangiz, sozlamasi ochiladi.',
        'card=Shoxobcha sxemasi',
      ),
      s(
        'Kamera qoʻshish uchun Kameralar boʻlimini oching. Eski telefonni kamera qilish mumkin: QR kodni oʻsha telefon bilan skanerlaysiz.',
        'css=main',
        click('btnx=Kameralar'),
      ),
      s(
        'Toʻlov terminallari boʻlimida bitta chek suratini bersangiz, bank va terminal raqamini AI oʻzi yozadi.',
        'css=main',
        click('btnx=Toʻlov terminallari'),
      ),
      s(
        'Har bir qurilmaning oʻz maxfiy kaliti bor. Uni faqat qurilmani ulaydigan ustaga bering, hech qayerda ochiq yozmang.',
        'card=Yangi qurilmani ulash',
        click('btnx=Umumiy koʻrinish'),
      ),
    ],
  },
  {
    key: 'adminSecurity',
    title: 'Admin: xavfsizlik va QR kod bilan kirish',
    url: '/admin/security?demo=1',
    steps: [
      s('Xavfsizlik boʻlimi administrator akkauntini va butun saytni himoya qiladi.', 'head=0'),
      s(
        'QR kod bilan kirish: telefoningizni bir marta ulang. Keyin kompyuterda paroldan soʻng chiqqan QR kodni skanerlab, ruxsat berasiz.',
        'card=QR kod bilan kirish',
      ),
      s(
        'Ikki bosqichli tasdiq — olti xonali kod beradigan ilova. Zaxira uchun ikkinchi telefonni ham ulab qoʻying.',
        'card=Ikki bosqichli tasdiq',
      ),
      s(
        'Avtomatik chiqish: kompyuter ochiq qolib ketsa, belgilangan daqiqadan keyin sayt oʻzi yopiladi.',
        'card=Avtomatik chiqish',
      ),
      s(
        'Kirishlar tarixida kim, qachon kirgani va notoʻgʻri kodlar koʻrinadi. Notanish kirishni sezsangiz, darhol parolni almashtiring.',
        'card=Kirishlar tarixi',
      ),
      s('Telefon yoʻqolsa, shu sahifada uni darhol uzing.', 'card=QR kod bilan kirish'),
    ],
  },
]
