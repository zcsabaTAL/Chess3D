export interface PuzzleHuTranslation {
  title: string;
  explanation: string;
  notes: readonly string[];
}

export const PUZZLES_HU: Record<string, PuzzleHuTranslation> = {
  // =========================================================================
  // Beginner (20 puzzles: beg_13 .. beg_12)
  // =========================================================================
  beg_13_back_rank_queen: {
    title: 'Alapsori vezérmatt',
    explanation:
      'Sötét előretolta az a-gyalogot, és védtelenül hagyta az alapsort. A Vd8# azonnali sakk-mattot ad.',
    notes: [
      'Törj be a nyolcadik sorra, miközben Sötét saját gyalogjai zárják el a király útját.',
    ],
  },
  beg_01_back_rank: {
    title: 'Alapsori bástyamatt',
    explanation:
      'Sötét elhanyagolta az alapsor biztonságát az a-gyalog előretolásával. A Bd8# azonnali alapsori mattot ad.',
    notes: [
      'Hatolj be a nyolcadik sorra, amíg a sötét gyalogok csapdába ejtik a saját királyukat.',
    ],
  },
  beg_02_queen_kiss: {
    title: 'A vezér halálos csókja',
    explanation:
      'A b7-es futó átlósan védi g2-t a tábla túloldaláról, így a sötét vezér a g2 mezőről mattot adhat.',
    notes: [
      'Helyezd a vezért közvetlenül a király elé a b7 futó támogatásával.',
    ],
  },
  beg_14_black_arabian_mate: {
    title: 'Fordított arab matt',
    explanation:
      'A bástya és a huszár klasszikus arab mattot alkot. Az f3 huszár védi h2-t, és lezárja a g1 menekülőmezőt.',
    notes: [
      'Csúsztasd a bástyát h2-re, ahol az f3 huszár egyszerre védi és fedezi g1-et.',
    ],
  },
  beg_03_scholars_battery: {
    title: 'Vezér és futó üteg',
    explanation:
      'Sötét nem figyelt az f7-re irányzott ütegre. A Vxf7# befejezi a klasszikus átlós sakk-mattot.',
    notes: [
      'Üsd le a sebezhető f7 gyalogot a c4 futó teljes támogatásával.',
    ],
  },
  beg_15_bishop_rook_battery: {
    title: 'Futó-bástya operamatt',
    explanation:
      'A g5 futó védi d8-at és ellenőrzi e7-et, míg Sötét saját bástyája f8-on elzárja a király utolsó menekülőmezőjét.',
    notes: [
      'Adj mattot d8-on a g5 futó biztos átlós fedezetével.',
    ],
  },
  beg_04_black_back_rank: {
    title: 'Első sori betörés',
    explanation:
      'Menekülőmező nélkül a világos király azonnal elbukik az alapsori Be1# bástyacsapás nyomán.',
    notes: [
      'Ejtsd le a bástyát az első sorra, hogy csapdába ejtsd a világos királyt a saját gyalogjai mögött.',
    ],
  },
  beg_16_black_smothered_mate: {
    title: 'Első sori fojtott matt',
    explanation:
      'Világos bástyája és gyalogjai teljesen körülzárják a h1 királyt, így a Hf2# tiszta fojtott mattot ad.',
    notes: [
      'Ugorj f2-re, és mattold be a sarokba szorított világos királyt.',
    ],
  },
  beg_05_arabian_corner: {
    title: 'Arab sarokmatt',
    explanation:
      'A bástya és a huszár tökéletesen együttműködik az arab mattban. Az f6 huszár védi h7-et, és lezárja g8-at.',
    notes: [
      'Lendítsd a bástyát h7-re, amelyet a g8-at is fedező huszár véd.',
    ],
  },
  beg_17_discovered_rook_mate: {
    title: 'Felfedett g-vonalas matt',
    explanation:
      'A futó f6-ra lépése felszabadítja a Bg1 halálos sakkját, miközben egyszerre elzárja a h8 menekülőmezőt.',
    notes: [
      'Lépj le a g-vonalról a g1 bástya szabaddá tételéhez, és zárd le a h8 sarkot.',
    ],
  },
  beg_06_ladder_mate: {
    title: 'Kétbástyás lépcsőmatt',
    explanation:
      'A b2 bástya elvágja a teljes második sort, így a Ba1# befejezi a klasszikus kétbástyás lépcsőmattot.',
    notes: [
      'Adj sakkot az első soron, miközben a b2 bástya lezárja a második sort.',
    ],
  },
  beg_07_smothered_corner: {
    title: 'Fojtott sarokhuszár',
    explanation:
      'Sötétet teljesen körülveszik a saját bástyája és gyalogjai, így a Hf7# megállíthatatlan fojtott matt.',
    notes: [
      'Ugorj be f7-re, és mattold le a bezárt sötét királyt.',
    ],
  },
  beg_18_black_promotion_mate: {
    title: 'Első sori átváltozásos matt',
    explanation:
      'Világos gyalogjai h1-en tartják a királyt, így az e2 gyalog vezérré változtatása e1-en azonnal véget vet a játszmának.',
    notes: [
      'Koronázd vezérré az e-gyalogot az első soron azonnali sakk-mattért.',
    ],
  },
  beg_08_knight_queen_mate: {
    title: 'Vezér és huszár roham',
    explanation:
      'A g4 huszár védi h2-t, Világos pedig nem tud menekülni, mert saját bástyája és gyalogja elzárja az f-vonalat.',
    notes: [
      'Csapj le h2-re a vezérrel, amíg a g4 huszár őrködik felette.',
    ],
  },
  beg_09_promotion_mate: {
    title: 'Átváltozásos matt',
    explanation:
      'Az e-gyalog e8-ra tolása és vezérré koronázása sakk-mattot ad a védtelen nyolcadik soron.',
    notes: [
      'Változtasd át a gyalogot vezérré az alapsoron azonnali sakk-mattért.',
    ],
  },
  beg_19_knight_rook_mate: {
    title: 'Anasztázia szélső matt',
    explanation:
      'Az e7 huszár ellenőrzi g8-at és g6-ot, miközben Sötét saját gyalogja foglalja g7-et, így a Bh3# tankönyvi Anasztázia-matt.',
    notes: [
      'Vidd a bástyát a h-vonalra, amíg az e7 huszár lezárja g8-at és g6-ot.',
    ],
  },
  beg_10_dark_square_battery: {
    title: 'Sötét mezejű sakk-matt',
    explanation:
      'A g3 lépés meggyengítette a király körüli sötét mezőket. Sötét azonnal befejezi a Vg2# lépéssel.',
    notes: [
      'Törj be a meggyengült g2 mezőre a h3 futó támogatásával.',
    ],
  },
  beg_11_opposition_rook: {
    title: 'Oppozíciós bástyamatt',
    explanation:
      'Ha a világos király szemben áll e6-on, fedezi d7-et, e7-et és f7-et, így a Ba8# lezárja a játszmát.',
    notes: [
      'Használd ki az e6-os királyoppozíciót az alapsori sakk-matthoz.',
    ],
  },
  beg_20_black_queen_battery: {
    title: 'Vezér és bástya h-vonalas matt',
    explanation:
      'A h6 bástya támogatásával a sötét vezér h2-re érkezve mattot ad, miközben f1, f2 és g2 elzárja a királyt.',
    notes: [
      'Hatolj be h2-re a vezérrel a nyílt h-vonalon álló bástya fedezetében.',
    ],
  },
  beg_12_fools_mate: {
    title: 'Meggyengített átlós matt',
    explanation:
      'Mind az f-, mind a g-gyalog elmozdítása minden védelmet elvesz a király elől, lehetővé téve a klasszikus bolondmattot.',
    notes: [
      'Használd ki a védtelen e1-h4 átlót a sakk leggyorsabb mattjához.',
    ],
  },

  // =========================================================================
  // Tactical (20 puzzles: tac_13 .. tac_12)
  // =========================================================================
  tac_13_queen_double_attack: {
    title: 'Vezérsakk és bástyavilla',
    explanation:
      'A Vd8+ kényszerítő kettős támadást indít a g8 király és a védtelen a5 bástya ellen, tisztán bástyát nyerve.',
    notes: [
      'Adj sakkot a sötét királynak a nyolcadik soron, miközben támadod a szabadon álló a5 bástyát.',
      'Sötét kénytelen kilépni a sakkból.',
      'Gyűjtsd be a védtelen sötét bástyát a hosszú átlón.',
    ],
  },
  tac_14_black_queen_fork: {
    title: 'Átlós vezér kettős támadás',
    explanation:
      'A Vd1+ egyszerre támadja a királyt az első soron és a szabad a4 bástyát a d1-a4 átlón, teljes bástyát nyerve.',
    notes: [
      'Ejtsd le a vezért az első sorra sakkal, villázva a királyt és az a4 bástyát.',
      'Világosnak csak egyetlen szabályos menekülőmezője van.',
      'Üsd le tisztán a védtelen világos bástyát.',
    ],
  },
  tac_01_royal_knight_fork: {
    title: 'Királyi huszárvilla',
    explanation:
      'A huszár e7-es ugrása egyszerre támadja a királyt és a vezért, ellenérték nélkül megnyerve a sötét vezért.',
    notes: [
      'Villázd meg egyszerre a g8 sötét királyt és a c8 vezért.',
      'Sötétnek ki kell lépnie a királlyal a sakkból.',
      'Üsd le tisztán a védtelen sötét vezért.',
    ],
  },
  tac_15_diagonal_pin_win: {
    title: 'Abszolút átlós kötés',
    explanation:
      'A g7 gyalog hiányában az Fd4 biztos c3 támogatással a h8 királyhoz köti Sötét vezérét, vezért nyerve futóért.',
    notes: [
      'Kösd le a sötét vezért közvetlenül a királyához az a1-h8 átlón.',
      'Sötét lecseréli a lekötött vezért a futóra.',
      'Üss vissza a c-gyaloggal, így vezérrel kerülsz előnybe egy futóért.',
    ],
  },
  tac_02_black_royal_fork: {
    title: 'Ellentámadó királyi villa',
    explanation:
      'A He2+ királyi villát ad a világos király és vezér ellen, rögtön a következő lépésben megnyerve a vezért.',
    notes: [
      'Ugorj e2-re, hogy sakkot adj a királynak és megtámadd a c1 világos vezért.',
      'Világos kilép a királlyal a sakkból.',
      'Gyűjtsd be a világos vezért a döntő anyagi előnyhöz.',
    ],
  },
  tac_03_bishop_skewer: {
    title: 'Átlós futónyárs',
    explanation:
      'Mivel a sötét király és vezér ugyanazon az a2-g8 átlón áll, az Fc4+ felnyársalja őket és tisztán vezért nyer.',
    notes: [
      'Adj sakkot a királynak az a2-g8 átlón, hogy felnyársald a mögötte álló vezért.',
      'Sötét kénytelen lelépni a királlyal az átlóról.',
      'Üsd le a védtelenül maradt vezért g8-on.',
    ],
  },
  tac_16_black_rook_skewer: {
    title: 'Első sori vezérnyárs',
    explanation:
      'Világos egy vonalban hagyta a királyát és a vezérét az első soron. A Ba1+ elűzi a királyt, és ingyen nyeri a vezért.',
    notes: [
      'Adj sakkot a világos királynak az első soron, hogy felnyársald a g1 vezért.',
      'Világosnak el kell mozdítania a királyt az első sorról.',
      'Üsd le tisztán a védtelen világos vezért.',
    ],
  },
  tac_04_file_pin_queen: {
    title: 'Abszolút vonalkötés',
    explanation:
      'A nyílt e-vonalra lépve Sötét a Be8 lépéssel a királyhoz köti a vezért, vezért nyerve bástyáért.',
    notes: [
      'Kösd le a világos vezért közvetlenül a királyához a nyílt e-vonalon.',
      'Világos csak a bástyára tudja cserélni a lekötött vezért.',
      'Üss vissza a királlyal, így vezér-bástya cserével kerülsz előnybe.',
    ],
  },
  tac_05_back_rank_skewer: {
    title: 'Nyolcadik sori bástyanyárs',
    explanation:
      'Mivel a király és a bástya egy sorban áll az alapsoron, a Ba8+ elűzi a királyt és megnyeri a h8 bástyát.',
    notes: [
      'Adj sakkot a nem sáncolt sötét királynak, hogy felnyársald a h8 bástyát.',
      'A sötét királynak el kell hagynia a nyolcadik sort.',
      'Nyerd meg a teljes sötét bástyát a sarokban.',
    ],
  },
  tac_17_trapped_queen: {
    title: 'Csapdába esett vezér a szélen',
    explanation:
      'Sötét saját gyalogjai és a b5 huszár minden visszavonulást elzár. A b4 tolás teljesen bezárja a vezért biztonságos mező nélkül.',
    notes: [
      'Told előre a b-gyalogot, hogy megtámadd a sötét vezért, miközben minden menekülőmező zárva van.',
      'Sötét csak egy gyalogért tudja feladni a csapdába esett vezért.',
      'Üss vissza az a-gyaloggal a döntő vezér-gyalog előnyért.',
    ],
  },
  tac_06_center_pawn_fork: {
    title: 'Középső gyalogvilla',
    explanation:
      'Még egy szerény gyalog is nyerhet teljes tisztet. A d4 előretolás villázza a bástyát és a huszárt, anyagvesztésre kényszerítve Világost.',
    notes: [
      'Told előre a középső gyalogot, egyszerre támadva a c3 bástyát és az e3 huszárt.',
      'Világos megmenti az értékesebb bástyát.',
      'Üsd le tisztán a csapdába esett huszárt, visszaütés nélkül.',
    ],
  },
  tac_07_discovered_check_queen: {
    title: 'Felfedett sakkos lesvetés',
    explanation:
      'Az Fxg7+ kényszerítő sakkal tisztítja meg a d-vonalat, így Sötétnek nem marad ideje a d8 vezér megmentésére.',
    notes: [
      'Tisztítsd meg a d-vonalat sakkal, hogy a világos vezér felfedje a támadást d8 ellen.',
      'Sötétnek először a sakkra kell válaszolnia a vezér mentése helyett.',
      'Üsd le a védtelen sötét vezért a nyílt d-vonalon.',
    ],
  },
  tac_18_black_discovered_attack: {
    title: 'Felfedett sakkos bástyarablás',
    explanation:
      'A huszár d4-ről való elmozdítása felszabadítja az Fb6 átlós sakkját, így Sötét tempóval üti le a c2 bástyát.',
    notes: [
      'Üsd le a világos bástyát, miközben felfedett sakkot szabadítasz fel a b6 futóval.',
    ],
  },
  tac_08_deflect_queen_defender: {
    title: 'Az egyetlen védő elterelése',
    explanation:
      'A d1 bástya volt az egyetlen tiszt, amely védte d5-öt. A Be1+ kényszerítő sakkal eltereli, megnyerve a világos vezért.',
    notes: [
      'Csalogasd el a d1 bástyát a világos vezér mögötti védőszerepéből.',
      'Világos kénytelen leütni a sakkot adó bástyát.',
      'Üsd le a védtelenül maradt világos vezért, vezért nyerve bástyáért.',
    ],
  },
  tac_09_discovered_rook_grab: {
    title: 'Felfedett sakkos ütés',
    explanation:
      'A huszár d5-ről történő ellépése felfedi a futó sakkját az a2-g8 átlón, így Világos ingyen üti le a c7 bástyát.',
    notes: [
      'Üsd le a bástyát, miközben felfedett sakkot szabadítasz fel a b3 futóval.',
    ],
  },
  tac_19_promotion_breakthrough: {
    title: 'Lekötött bástyás átváltozás',
    explanation:
      'A Bd8 a királyhoz köti a sötét bástyát. A d8-as csere lehetővé teszi az e7 gyalog számára az ütést és a sakkal történő vezérátváltozást.',
    notes: [
      'Kösd le az e8 bástyát a királyhoz, és fenyegesd a leütését a nyolcadik soron.',
      'Sötét bástyát cserél d8-on, hogy ne veszítse el tisztán a bástyát.',
      'Üss vissza és változz vezérré sakkal a nyerő anyagi áttöréshez.',
    ],
  },
  tac_10_knight_underpromotion: {
    title: 'Alulkoronázásos királyi villa',
    explanation:
      'A vezérré változás azonnal elveszne a Vxf1 miatt. A huszárrá való alulkoronázás királyi villát ad és megnyeri a világos vezért.',
    notes: [
      'Változz huszárrá, hogy azonnali királyi villát adj h2-re és d2-re.',
      'A világos királynak el kell lépnie a huszársakk elől.',
      'Üsd le a világos vezért a döntő anyagi győzelemhez.',
    ],
  },
  tac_11_family_fork: {
    title: 'A családi villa',
    explanation:
      'A vezér centralizálása beleszaladt egy klasszikus családi villába. A Hxc7+ egyszerre támadja a királyt, a vezért és a bástyát.',
    notes: [
      'Csapj le c7-re sakkal, egyszerre villázva a királyt, a vezért és a bástyát.',
      'Sötét kilép a királlyal a sakkból.',
      'Üsd le a sötét vezért az elsöprő anyagi előnyért.',
    ],
  },
  tac_20_black_decoy_deflection: {
    title: 'Alapsori vezércsali',
    explanation:
      'Mivel Világos királyának nincs menekülőmezője, a Be1+ kikényszeríti a Vf1 lépést, és Sötét vezért nyer bástyáért.',
    notes: [
      'Törj be az első sorra sakkal, kényszerítve Világos vezérét, hogy a király elé álljon.',
      'Világos egyetlen szabályos válasza a sakk fedése a vezérrel.',
      'Üsd le a világos vezért sakkal, vezért nyerve bástyáért.',
    ],
  },
  tac_12_bishop_sac_discovery: {
    title: 'Felfedett támadásos áldozat',
    explanation:
      'Világos a d-vonalra lépett Sötét vezérével szemben. Az Fxh2+ sakkal nyitja meg a vonalat és megnyeri a világos vezért.',
    notes: [
      'Áldozd fel a futót sakkal, hogy megnyisd a d-vonalat a világos vezér ellen.',
      'Világos leüti a sakkot adó futót.',
      'Üsd le a védtelen világos vezért, vezért és gyalogot nyerve futóért.',
    ],
  },

  // =========================================================================
  // Club (20 puzzles: clb_13 .. clb_20)
  // =========================================================================
  clb_13_arabian_sac_white: {
    title: 'Arab huszárhajsza',
    explanation:
      'A Hf6+ a sarokba kényszeríti a sötét királyt, mert a Ba7 fedezi g7-et és h7-et, előkészítve a megállíthatatlan Bh7# mattot.',
    notes: [
      'Űzd a sötét királyt a h8 sarokba, miközben lezárod g8-at.',
      'Az a7 bástya elvágja a hetedik sort, így Kh8 kényszerű.',
      'Lendítsd a bástyát h7-re egy tankönyvi arab sakk-matthoz.',
    ],
  },
  clb_01_back_rank_sac: {
    title: 'Kettőzött bástya alapsori matt',
    explanation:
      'A kettőzött bástyák legyűrik az egyetlen alapsori védőt. A Be8+ kikényszeríti a Bxe8-at, a Bxe8# pedig lezárja a játszmát.',
    notes: [
      'Áldozd fel az elöl álló bástyát a nyolcadik soron a védő kiiktatásához.',
      'Sötét kénytelen ütni e8-on.',
      'Üss vissza a második bástyával a kényszerített alapsori matthoz.',
    ],
  },
  clb_14_black_battery_sac: {
    title: 'Lekötött bástya vezéráldozat',
    explanation:
      'A Vxg2+ a hosszú átlóra csalja a g1 bástyát, ahol az Fb7 a h1 királyhoz köti, így a Be1# matt lesz.',
    notes: [
      'Áldozd fel a vezért g2-n, hogy abszolút átlós kötésbe húzd a világos bástyát.',
      'Világosnak a bástyával kell ütnie, mert a b7 futó védi g2-t.',
      'Adj mattot az első soron, amíg a lekötött g2 bástya nem tud közbelépni.',
    ],
  },
  clb_02_black_double_rook: {
    title: 'Első sori bástyaüteg matt',
    explanation:
      'Világos magányos első sori bástyája nem tudja tartani a frontot Sötét d-vonalon kettőzött bástyáival szemben.',
    notes: [
      'Törj át az első soron az elöl álló bástyával.',
      'Világosnak bástyát kell cserélnie d1-en.',
      'Kövesd a hátsó bástyával a sakk-matt beviteléhez.',
    ],
  },
  clb_03_queen_sac_back_rank: {
    title: 'Alapsori vezéráldozat',
    explanation:
      'Soha ne habozz feláldozni a vezért, ha kényszerített matt következik. A Ve8+ eltakarítja a védőt a Bxe8# előtt.',
    notes: [
      'Áldozd fel a vezért e8-on, hogy elvond az egyetlen alapsori védőt.',
      'Sötétnek nincs más választása, mint leütni a vezért.',
      'Az e1 bástya visszaüt az azonnali sakk-matthoz.',
    ],
  },
  clb_15_discovered_double_check: {
    title: 'Kettős sakkos h-vonalas matt',
    explanation:
      'A Hxf7+ kényszerítő kettős sakkot szabadít fel a huszártól és a Bh1-től, g8-ra űzve a királyt, ahol a Bh8# befejezi a partit.',
    notes: [
      'Adj kettős sakkot a huszárral és a h1 bástyával, g8-ra kényszerítve a királyt.',
      'Sötétnek csak egyetlen szabályos lépése van a kettős sakk ellen.',
      'Ejtsd le a bástyát h8-ra, amíg a c4 futó védi az f7 huszárt.',
    ],
  },
  clb_04_black_smothered_sac: {
    title: 'Fojtott vezéráldozat',
    explanation:
      'A Vg1+ arra kényszeríti Világost, hogy saját bástyájával zárja el a király utolsó menekülőmezőjét, előkészítve a Hf2# lépést.',
    notes: [
      'Áldozd fel a vezért g1-en, kényszerítve a bástyát, hogy bezárja saját királyát.',
      'A h3 huszár védi g1-et, így csak a bástya üthet.',
      'Ugorj f2-re egy tankönyvi fojtott matthoz.',
    ],
  },
  clb_05_bodens_mate_white: {
    title: 'Boden keresztező mattja',
    explanation:
      'A Vxc6+ eltávolítja a b7 gyalogot az átlóról, így a két futó beviszi a klasszikus Boden-mattot.',
    notes: [
      'Áldozd fel a vezért c6-on, hogy felszakítsd az a6-c8 átlót.',
      'Sötét kénytelen a b-gyaloggal visszaütni, mert az Ff4 fedezi b8-at.',
      'Vidd be a Boden-mattot a két keresztező futóval.',
    ],
  },
  clb_16_black_opera_mate: {
    title: 'Fordított operaáldozat',
    explanation:
      'Paul Morphy híres operajátszmáját tükrözve a Vb1+ elcsalja a d2 huszárt, így a Bd1# az Fg4 fedezetében mattot ad.',
    notes: [
      'Áldozd fel a vezért b1-en, hogy eltereld a d2 huszárt a d-vonalról.',
      'Világos kénytelen leütni a sakkot adó vezért a huszárral.',
      'Törj be d1-re a g4 futó támogatásával a sakk-matthoz.',
    ],
  },
  clb_06_anastasia_mate_black: {
    title: 'Anasztázia vezéráldozat',
    explanation:
      'Az Anasztázia-mattban az e2 huszár lezárja a g-vonal menekülőmezőit, így a Vxh2+ a Bh6# matthoz vezet.',
    notes: [
      'Áldozd fel a vezért h2-n, hogy a nyílt h-vonalra húzd a világos királyt.',
      'Világosnak ütnie kell, mert az e2 huszár lezárja g1-et.',
      'Lendítsd a bástyát h6-ra, amíg az e2 huszár ellenőrzi g1-et és g3-at.',
    ],
  },
  clb_07_opera_mate: {
    title: 'Morphy operamattja',
    explanation:
      'Paul Morphy híres operajátszmája ihlette: a Vb8+ megtisztítja a d-vonalat, így a Bd8# matt.',
    notes: [
      'Áldozd fel a vezért b8-on, hogy eltereld a d7 huszárt a d-vonalról.',
      'Sötét kénytelen ütni a huszárral.',
      'Adj mattot d8-on a g5 futó támogatásával.',
    ],
  },
  clb_17_epaulette_queen_sac: {
    title: 'Váll-lapos bástyaáldozat',
    explanation:
      'A Bxe6+ eltávolítja az e6 védőt, így a Vxe6# tankönyvi váll-lapos mattot ad Sötét d8 és f8 bástyái között.',
    notes: [
      'Áldozd fel a bástyát e6-on, hogy szabaddá tedd az utat a váll-lapos matthoz.',
      'Sötét kénytelen az f-gyaloggal visszaütni.',
      'Üss vissza a vezérrel, miközben Sötét saját bástyái fogják közre és zárják be a királyt.',
    ],
  },
  clb_08_rook_sac_h3_black: {
    title: 'Sarokbástya-áldozat',
    explanation:
      'A Bxh3+ letépi a h1-et védő utolsó gyalogot, és Világos saját g1 bástyája minden menekülést elzár.',
    notes: [
      'Zúzd szét a h3 gyalogot a bástyával a királyvédő gyalogpajzs szétveréséhez.',
      'Világos kénytelen a g-gyaloggal visszaütni.',
      'Üss vissza a vezérrel egy tiszta sarokmatthoz.',
    ],
  },
  clb_09_h_file_clearance: {
    title: 'Anasztázia h-vonalas áldozat',
    explanation:
      'A Vxh7+ a h-vonalra húzza a királyt, ahol az e7 huszár lezárja a g-vonal menekülőmezőit a Bh3# előtt.',
    notes: [
      'Áldozd fel a vezért h7-en, hogy a nyílt h-vonalra húzd a sötét királyt.',
      'Az e7 huszár lezárja g8-at, így Sötét kénytelen leütni a vezért.',
      'Lendítsd a bástyát h3-ra a matthoz, miközben He7 fedezi g8-at és g6-ot.',
    ],
  },
  clb_18_black_back_rank_deflection: {
    title: 'Túlterhelt vezér elterelése',
    explanation:
      'Világos g4 vezére túlterhelt, mert egyszerre védi d1-et és g2-t. A Bd1+ kikényszeríti a Vxd1-et, és védtelenül hagyja g2-t a Vxg2# előtt.',
    notes: [
      'Áldozd fel a bástyát d1-en, hogy eltereld Világos vezérét g2 védelmétől.',
      'Világos kénytelen leütni a sakkot adó bástyát a vezérrel.',
      'Adj mattot g2-n a távolból támogató b7 futóval.',
    ],
  },
  clb_10_promotion_back_rank: {
    title: 'Átváltozásos alapsori matt',
    explanation:
      'Az e-gyalog sakkal történő koronázása túlterheli Világos egyetlen első sori védőjét, egyenesen a Bxe1# matthoz vezetve.',
    notes: [
      'Változz vezérré sakkal a védő bástya eltereléséhez.',
      'Világos kénytelen leütni az újonnan koronázott vezért.',
      'Üss vissza az e8 bástyával a kényszerített alapsori matthoz.',
    ],
  },
  clb_11_white_smothered_sac: {
    title: 'Sarokba fojtó áldozat',
    explanation:
      'Mivel a h6 huszár fedezi g8-at, a Vg8+ kikényszeríti a Bxg8-at és bezárja a sötét királyt a Hf7# előtt.',
    notes: [
      'Kínáld fel a vezért g8-on, ahol a huszár megakadályozza, hogy a király üssön.',
      'Sötétnek a bástyával kell ütnie, bezárva saját királyát.',
      'Ugorj f7-re a fojtott matt beviteléhez.',
    ],
  },
  clb_19_promotion_sac_mate2: {
    title: 'Vezéráldozatos átváltozási matt',
    explanation:
      'A Vd8+ d8-ra húzza a védő bástyát, így az e7 gyalog leütheti és azonnali alapsori mattot adó vezérré változhat.',
    notes: [
      'Áldozd fel a vezért d8-on, hogy a gyalog ütőmezőjére csald Sötét bástyáját.',
      'Sötét kénytelen leütni a sakkot adó vezért a bástyával.',
      'Üsd le a bástyát és változz mattot adó vezérré d8-on.',
    ],
  },
  clb_12_black_bodens_mate: {
    title: 'Sötét Boden-mattja',
    explanation:
      'A Vxc3+ megnyitja a sötét átlót, így az f8 és f5 futók összefognak egy klasszikus Boden-matthoz.',
    notes: [
      'Áldozd fel a vezért c3-on az a3-c1 átló megtisztításához.',
      'Világosnak vissza kell ütnie, mert az f5 futó ellenőrzi b1-et és c2-t.',
      'Fejezd be a Boden-mattot a két metsző futóval.',
    ],
  },
  clb_20_black_greco_sac_mate2: {
    title: 'Greco bástyaáldozata',
    explanation:
      'Mivel az Fc5 lezárja a g1 mezőt, a Bxh2+ a nyílt térbe húzza a világos királyt, ahol a Vh4# azonnal befejezi a játszmát.',
    notes: [
      'Áldozd fel a bástyát h2-n, hogy a nyílt h-vonalra húzd a világos királyt.',
      'A c5 futó fedezi g1-et, így Világos kénytelen leütni a bástyát.',
      'Csúsztasd a vezért h4-re egy klasszikus Greco-matthoz.',
    ],
  },

  // =========================================================================
  // Master (20 puzzles: mst_01 .. mst_20)
  // =========================================================================
  mst_01_philidor_legacy: {
    title: 'Philidor öröksége',
    explanation:
      'Philidor öröksége egy kettős sakkot párosít egy vezéráldozattal, arra kényszerítve az ellenfelet, hogy maga fojtsa meg a saját királyát.',
    notes: [
      'Szabadíts fel kettős sakkot a huszárral és a vezérrel, hogy a sarokba űzd a királyt.',
      'Sötét visszavonul h8-ra (Kf8 azonnal megengedné a Vf7# mattot).',
      'Áldozd fel a vezért g8-on, amíg a huszár védi.',
      'Sötét kénytelen a bástyával elzárni a király útját.',
      'Fejezd be Philidor örökségét egy tankönyvi fojtott mattal.',
    ],
  },
  mst_13_reti_opera_sac: {
    title: 'Réti kettős sakkos mattja',
    explanation:
      'A Réti-Tartakower (Bécs, 1910) játszma ihlette: a Vd8+ a d-vonalra húzza a királyt az Fg5+ kettős sakk és a Bd8# előtt.',
    notes: [
      'Áldozd fel a vezért d8-on, hogy a nyílt d-vonalra húzd a sötét királyt.',
      'Sötét kénytelen a királlyal leütni a vezért.',
      'Szabadíts fel pusztító kettős sakkot a futóval és a d1 bástyával.',
      'Mivel c8 és c7 foglalt, Sötétnek e8-ra kell visszavonulnia.',
      'Zárd le Réti Richárd halhatatlan mintázatát d8-as mattal.',
    ],
  },
  mst_02_philidor_black: {
    title: 'Fordított Philidor fojtott matt',
    explanation:
      'A Hh3+ kettős sakk a sarokba kényszeríti a királyt, előkészítve az ikonikus Vg1+ Bxg1 Hf2# fojtott mattot.',
    notes: [
      'Adj kényszerítő kettős sakkot a huszárral és a vezérrel.',
      'Világos a sarokba lép (Kf1 azonnal megengedné a Vf2# mattot).',
      'Áldozd fel a vezért g1-en, kikényszerítve a Bxg1-et.',
      'A világos bástyának ütnie kell, bezárva a királyt.',
      'Vidd be a klasszikus fojtott mattot f2-ről.',
    ],
  },
  mst_03_damiano_mate_3: {
    title: 'Damiano bástyaáldozata',
    explanation:
      'A Bh8+ a sarokba csalja a királyt, így a vezér betörhet a Vh5+ lépéssel, és az Fd3 fedezetében a Vh7# lépéssel mattol.',
    notes: [
      'Áldozd fel a bástyát h8-on, hogy a sarokba húzd a sötét királyt.',
      'Sötét kénytelen leütni a bástyát a sarokban.',
      'Lendítsd a vezért a h-vonalra sakkal.',
      'A királynak csak egyetlen mezője maradt.',
      'Adj mattot h7-en a d3 futó támogatásával.',
    ],
  },
  mst_14_black_anastasia_full: {
    title: 'Sötét teljes Anasztázia-mattja',
    explanation:
      'A He2+ h1-re űzi a királyt és lezárja a g-vonalat, előkészítve a klasszikus Anasztázia vezéráldozatot a Vxh2+ és Bh6# lépésekkel.',
    notes: [
      'Ugorj e2-re sakkal, hogy a h1 sarokba űzd a világos királyt.',
      'Világos a sarokba kényszerül.',
      'Áldozd fel a vezért h2-n, hogy megnyisd a h-vonalat a bástyának.',
      'Az e2 huszár lezárja g1-et, így Kxh2 kényszerű.',
      'Lendítsd a bástyát h6-ra, amíg He2 fedezi g1-et és g3-at a matthoz.',
    ],
  },
  mst_04_damiano_black: {
    title: 'Sötét Damiano-áldozat',
    explanation:
      'Világos saját gyalogjai zárják be a királyt, így a Bh1+ Kxh1 Vh4+ Kg1 Vh2# kényszerített matt három lépésben.',
    notes: [
      'Áldozd fel a bástyát h1-en, hogy a sarokba húzd a világos királyt.',
      'Világos kénytelen leütni a bástyát.',
      'Hozd a vezért h4-re egy kényszerítő sakkal.',
      'A világos király kénytelen visszatérni g1-re.',
      'Fejezd be a Damiano-támadást h2-n a d6 futó fedezetében.',
    ],
  },
  mst_05_full_anastasia: {
    title: 'Teljes Anasztázia-matt',
    explanation:
      'A He7+ felállítja a csapdát, a Vxh7+ a nyílt vonalra húzza a királyt, a Bh3# pedig teljessé teszi az Anasztázia-mattot.',
    notes: [
      'Ugorj e7-re, hogy a sarokba űzd a sötét királyt és lezárd a g-vonalat.',
      'Sötét a h8 sarokba kényszerül.',
      'Áldozd fel a vezért h7-en, hogy megnyisd a h-vonalat a bástyának.',
      'Sötétnek vissza kell ütnie, mert He7 fedezi g8-at.',
      'Adj mattot a h-vonalon, amíg a huszár fedezi g8-at és g6-ot.',
    ],
  },
  mst_15_greco_bishop_rook_mate3: {
    title: 'Huszáráldozatos g-vonalas roham',
    explanation:
      'A Hf6+ kikényszeríti a gxf6-ot a Vxh7# elkerülésére, megnyitva a g-vonalat a Bg3+ Kh8 és a döntő átlós Vxf6# matt előtt.',
    notes: [
      'Áldozd fel a huszárt f6-on, hogy szétverd Sötét királyszárnyi gyalogpajzsát.',
      'Sötét üt f6-on (Kh8 azonnal megengedné a Vxh7# mattot).',
      'Lendítsd a bástyát az újonnan megnyitott g-vonalra sakkal.',
      'A sötét király a h8 sarokba kényszerül.',
      'Törj be a meggyengült a1-h8 átlóra a matthoz, amíg Bg3 lezárja a g-vonalat.',
    ],
  },
  mst_06_triple_back_rank: {
    title: 'Hármas üteg túlterhelés',
    explanation:
      'Az e-vonalon felsorakozott három nehéztiszt egymást követő alapsori áldozatokkal gyűri le a két védőt.',
    notes: [
      'Vesd be a vezért e1-re, hogy túlterheld Világos két első sori védőjét.',
      'Világos visszaüt e1-en (Bxe1 ugyanoda vezet).',
      'Kövesd az első bástyával az utolsó védő kiiktatásához.',
      'Világosnak vissza kell ütnie a megmaradt bástyával.',
      'Az e-vonalon álló harmadik nehéztiszt beviszi a sakk-mattot.',
    ],
  },
  mst_07_double_check_sac: {
    title: 'Szélmalom kettős sakkos matt',
    explanation:
      'A Bg8+ kettős sakkal kényszeríti ki a Kxg8-at és megtisztítja a g-vonalat, így a Vg4# és az Fb2 összhangban fejezi be a partit.',
    notes: [
      'Üsd le g7-et sakkal a b2-es távolsági futó támogatásával.',
      'Sötét a sarokba kényszerül.',
      'Áldozd fel a bástyát kettős sakkal, amely megnyitja a g-vonalat.',
      'Mivel kettős sakk, csak a király üthet.',
      'Csúsztasd a vezért g4-re, amíg a b2 futó lezárja h8-at.',
    ],
  },
  mst_16_black_back_rank_deflect3: {
    title: 'Átlós támogatású folyosómatt',
    explanation:
      'A Ve1+ eltakarítja a védő huszárt, így a Bxe1+ kikényszeríti az Ff1-et, lehetővé téve az Fa6 által támogatott Bxf1# mattot.',
    notes: [
      'Áldozd fel a vezért e1-en a védő huszár eltereléséhez.',
      'Világos üt e1-en (Ff1 azonnal megengedné a Vxf1# mattot Fa6 fedezetében).',
      'Kövesd a bástyával, hogy f1-re kényszerítsd a futót.',
      'Világosnak már csak egyetlen szabályos közbelépése maradt.',
      'Üss f1-en az a6 futó teljes támogatásával a sakk-matthoz.',
    ],
  },
  mst_08_double_check_arabian: {
    title: 'Fordított szélmalomáldozat',
    explanation:
      'A Bxg2+ és a Bg1+ kettős sakkos áldozat kényszerítően tisztítja meg a g-vonalat, így a Vg5# és az Fb7 mattot ad.',
    notes: [
      'Üsd le g2-t sakkal a b7 hosszú átlós futó támogatásával.',
      'Világosnak h1-en kívül nincs menekülőmezője.',
      'Áldozd fel a bástyát kettős sakkal, amely megtisztítja a g-vonalat.',
      'Mivel kettős sakk, csak a király üthet g1-en.',
      'Lendítsd a vezért g5-re, amíg a b7 futó lezárja h1-et.',
    ],
  },
  mst_09_promotion_overload: {
    title: 'Koronázási alapsori finálé',
    explanation:
      'Világos feláldozza mind a vezért, mind a bástyát d8-on, hogy a c7 gyalog leütve mattot adó vezérré koronázódhasson.',
    notes: [
      'Áldozd fel a vezért d8-on az alapsori védők lebontásának megkezdéséhez.',
      'Sötét kénytelen a c8 bástyával visszaütni.',
      'Áldozd fel a bástyát is, d8-ra kényszerítve a második sötét bástyát.',
      'Sötétnek nincs más választása, vissza kell ütnie.',
      'Üss és változz vezérré azonnali sakk-mattal.',
    ],
  },
  mst_17_opera_mate_3: {
    title: 'Nagy opera kettős áldozat',
    explanation:
      'A Vb8+ eltakarítja a huszárt, a Bd8+ elvonja Sötét vezérét az átlóról, a Bxd8# pedig befejezi a kettős áldozatos operamattot.',
    notes: [
      'Áldozd fel a vezért b8-on, hogy eltereld a d7 huszárt a d-vonalról.',
      'Sötét kénytelen b8-on ütni a huszárral.',
      'Áldozd fel az elöl álló bástyát d8-on az a5 vezér védelmének kiiktatásához.',
      'Sötétnek a vezérrel kell leütnie a sakkot adó bástyát.',
      'Üss vissza a második bástyával az Fg5 fedezetében egy nagyszabású operamatthoz.',
    ],
  },
  mst_10_bishop_knight_storm: {
    title: 'Futó és huszár vihar',
    explanation:
      'Az Fxf2+ csapdába ejti a királyt h1-en, a Hg3+ áldozattal nyitja meg a h-vonalat, a Vh6# pedig mattol, amíg g2 elzárja az Ff1-et.',
    notes: [
      'Űzd a sarokba a világos királyt, miközben lezárod g1-et.',
      'Világos nem tudja leütni f2-t és f1 foglalt, így Kh1 kényszerű.',
      'Áldozd fel a huszárt, hogy felszakítsd a h-vonalat a vezér számára.',
      'Az f2 futó fedezi g1-et, így hxg3 kényszerű.',
      'Lendítsd át a vezért a hatodik soron a sakk-matt beviteléhez.',
    ],
  },
  mst_11_bishop_rook_corner: {
    title: 'Átlós támogatású áldozat',
    explanation:
      'A Vxh7+ matthálóba húzza a királyt, ahol az f5 gyalog, a b2 futó és a bástya összefonja a Bh3+ és Bh8# lépéseket.',
    notes: [
      'Áldozd fel a vezért h7-en, hogy a h-vonalra húzd a sötét királyt.',
      'A b2 futó védi g7-et, így Kxh7 kényszerű.',
      'Űzd vissza a királyt g8-ra, amíg az f5 gyalog fedezi g6-ot.',
      'Sötétnek csak egyetlen szabályos mezője maradt.',
      'Adj mattot h8-on az Fb2 hosszú átlós támogatásával.',
    ],
  },
  mst_18_black_pin_corridor_mate3: {
    title: 'Kötéses folyosóáldozat',
    explanation:
      'A Bh1+ h1-re csalja a királyt, így az Fb7 leköti a g2 gyalogot. Ez lehetővé teszi Sötétnek a biztonságos Vh3+ lépést a Vxg2# matt előtt.',
    notes: [
      'Áldozd fel a bástyát h1-en, hogy a b7-h1 átlóra húzd a világos királyt.',
      'Világos kénytelen leütni a bástyát, amivel a királyhoz köti a g2 gyalogot.',
      'Használd ki a lekötött g2 gyalogot, és lendítsd a vezért h3-ra sakkal.',
      'Mivel g2-t köti az Fb7, Világos csak g1-re tud visszavonulni.',
      'Fejezd be a támadást g2-n a b7 futó támogatásával.',
    ],
  },
  mst_12_queenside_grand_sac: {
    title: 'Vezérszárnyi nagy finálé',
    explanation:
      'A Vxa2+ erővel megnyitja az a-vonalat. Mivel He2 fedezi c1-et és Fe5 támogatja a1-et, a Ba8+ és Ba1# megállíthatatlan.',
    notes: [
      'Áldozd fel a vezért a2-n, amíg az e2 huszár elzárja c1-et.',
      'Világos kénytelen leütni a vezért.',
      'Lendítsd a bástyát az újonnan megnyitott a-vonalra sakkal.',
      'Világos saját b3 gyalogja foglalja b3-at, visszakényszerítve a királyt b1-re.',
      'Hatolj be a1-re az e5 futó támogatásával a sakk-matthoz.',
    ],
  },
  mst_19_white_pinned_rook_sac3: {
    title: 'Alapsori vezér és futó finálé',
    explanation:
      'A Vxf7+ eltávolítja az alapsori védőt, így a Be8+ kikényszeríti a Bf8-at, lehetővé téve a Bxf8# mattot, miközben Fb4 védi f8-at és Hg5 fedezi f7-et.',
    notes: [
      'Áldozd fel a vezért f7-en a g5 huszár fedezetében az f8 bástya eltereléséhez.',
      'Sötét üt f7-en (Kh8 azonnal megengedné a Vxf8# mattot).',
      'Törj be az alapsorra sakkal, visszakényszerítve a bástyát f8-ra.',
      'Sötét csak a bástyával tud közbelépni f8-on.',
      'Üsd le a bástyát f8-on a b4 futó hosszú átlós támogatásával.',
    ],
  },
  mst_20_black_coronation_mate3: {
    title: 'Sötét koronázási finálé',
    explanation:
      'Sötét feláldozza mind a vezért, mind a bástyát d1-en, hogy a c2 gyalog leütve azonnali mattot adó vezérré koronázódhasson.',
    notes: [
      'Áldozd fel a vezért d1-en Világos első sori védőinek lebontásához.',
      'Világos kénytelen a c1 bástyával visszaütni.',
      'Áldozd fel a bástyát is, d1-re húzva a második világos bástyát.',
      'Világosnak nincs más választása, vissza kell ütnie d1-en.',
      'Üss és változtasd a c-gyalogot mattot adó vezérré d1-en.',
    ],
  },
};
