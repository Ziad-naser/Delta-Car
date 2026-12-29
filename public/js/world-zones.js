/* ============================================================================
 * Delta Drive — Named World Zones & Landmarks Registry
 * المرجع الرسمي الموحّد لأسماء وحدود جميع المناطق والمعالم داخل العالم.
 *
 * الغرض:
 *   توحيد مسميات المناطق (منطقة الميناء، وسط المدينة/العمارات، المنطقة السكنية،
 *   منطقة الكراج والمعرض، الجبال والأطراف، البحر) داخل الكود مع إحداثياتها الفعلية
 *   المطابقة تماماً للمشهد، لتسهيل التعديلات المستقبلية بدقة.
 *
 * World scale note: CAR_S = 4.70 (~22.5u car length), so 1 real meter ≈ 4.5 units.
 *
 * Quick Reference Map (XZ plane):
 *   - PORT_ZONE           : x [-3150 .. -828],  z [-920 .. 680]   (منطقة الميناء والنفق والأرصفة)
 *   - DOWNTOWN_CITY       : x [-831.3 .. 831.3], z [-745.9 .. 745.9] (وسط المدينة / العمارات)
 *   - RESIDENTIAL_ZONE    : x [-520 .. 520],    z [744 .. 2975]   (المنطقة السكنية / البيوت)
 *   - GARAGE_DEALER_ZONE  : x [-420 .. -240],   z [3050 .. 3180]  (منطقة الكراج والمعرض)
 *   - MOUNTAIN_OUTSKIRTS  : x [-2350 .. 2350],  z [745.89 .. 4650] (الجبال والأطراف الخارجية)
 *   - OCEAN_ZONE          : x [-4200 .. -832],  z [-2200 .. 2200] (البحر / المحيط الغربي)
 * ============================================================================ */
(function (root) {
  'use strict';

  var WORLD_ZONES = [
    // =========================================================================
    // 1. PORT_ZONE — منطقة الميناء (Port & Harbor District)
    //    Controlled by: public/js/port-zone.js, public/js/world-props.js
    // =========================================================================
    {
      id: 'PORT_WAREHOUSE_1',
      parent: 'PORT_ZONE',
      nameAr: 'مستودع الميناء 1 (منطقة مهمة التوصيل)',
      nameEn: 'Port Warehouse #1',
      category: 'port',
      bounds: { xMin: -1560, xMax: -1340, zMin: 280, zMax: 570 },
      notes: 'يحتوي على مستودع المهمات ونقاط تحميل الصناديق (WAREHOUSE_SPAWNS) وشخصية شايب الميناء.',
    },
    {
      id: 'PORT_CONTAINERS',
      parent: 'PORT_ZONE',
      nameAr: 'ساحة الحاويات (الميناء)',
      nameEn: 'Port Container Yard',
      category: 'port',
      bounds: { xMin: -2420, xMax: -1340, zMin: -780, zMax: -420 },
      notes: 'صفوف الحاويات ومنصات الشحن في الجزء الشمالي-الغربي من الميناء.',
    },
    {
      id: 'PORT_NORTH_PIER',
      parent: 'PORT_ZONE',
      nameAr: 'الرصيف البحري الشمالي (الميناء)',
      nameEn: 'North Jetty Pier',
      category: 'port',
      bounds: { xMin: -3150, xMax: -2550, zMin: 160, zMax: 580 },
      notes: 'الرصيف الغربي الشمالي الممتد داخل البحر.',
    },
    {
      id: 'PORT_SOUTH_PIER',
      parent: 'PORT_ZONE',
      nameAr: 'الرصيف البحري الجنوبي (الميناء)',
      nameEn: 'South Jetty Pier',
      category: 'port',
      bounds: { xMin: -3150, xMax: -2550, zMin: -820, zMax: -400 },
      notes: 'الرصيف الغربي الجنوبي الممتد داخل البحر.',
    },
    {
      id: 'PORT_BASIN',
      parent: 'PORT_ZONE',
      nameAr: 'حوض البحر بين الأرصفة (الميناء)',
      nameEn: 'Port Ocean Basin',
      category: 'water',
      bounds: { xMin: -3150, xMax: -2550, zMin: -400, zMax: 160 },
      notes: 'المياه المفتوحة المحصورة بين الرصيف الشمالي والرصيف الجنوبي.',
    },
    {
      id: 'PORT_TUNNEL',
      parent: 'PORT_ZONE',
      nameAr: 'نفق الميناء',
      nameEn: 'Port Access Tunnel',
      category: 'port',
      bounds: { xMin: -1042, xMax: -828, zMin: -163.2, zMax: -118.9 },
      notes: 'النفق الرابط بين الشارع العرضي في وسط المدينة (z: -141.05) وساحة الميناء.',
    },
    {
      id: 'PORT_TERMINAL',
      parent: 'PORT_ZONE',
      nameAr: 'الساحة الرئيسية للميناء',
      nameEn: 'Port Terminal Yard',
      category: 'port',
      bounds: { xMin: -2550, xMax: -1031.3, zMin: -920, zMax: 680 },
      notes: 'أرضية الميناء الإسفلتية الرئيسية (ارتفاع Y_ROAD = 1.75).',
    },
    {
      id: 'PORT_ZONE',
      parent: null,
      nameAr: 'منطقة الميناء',
      nameEn: 'Port & Harbor District',
      category: 'port',
      bounds: { xMin: -3150, xMax: -828, zMin: -920, zMax: 680 },
      notes: 'المنطقة الكاملة للميناء شاملة النفق والساحة الرئيسية والمستودع والحاويات والأرصفة.',
    },

    // =========================================================================
    // 2. DOWNTOWN_CITY — منطقة وسط المدينة / العمارات (Central Buildings District)
    //    Controlled by: index.html (city columns, cross-streets, border buildings)
    // =========================================================================
    {
      id: 'DOWNTOWN_WEST',
      parent: 'DOWNTOWN_CITY',
      nameAr: 'وسط المدينة - القطاع الغربي (مدخل نفق الميناء)',
      nameEn: 'Downtown West',
      category: 'downtown',
      bounds: { xMin: -831.3, xMax: -277.1, zMin: -745.9, zMax: 745.9 },
      notes: 'النسخة الغربية من العمارات، ويوجد على حدها الغربي مدخل نفق الميناء (z: -171.74..-114.66).',
    },
    {
      id: 'DOWNTOWN_CENTER',
      parent: 'DOWNTOWN_CITY',
      nameAr: 'وسط المدينة - القلب المركزي (العمارات الأساسية)',
      nameEn: 'Downtown Center',
      category: 'downtown',
      bounds: { xMin: -277.1, xMax: 277.1, zMin: -745.9, zMax: 745.9 },
      notes: 'المربع الأصلي للعمارات والشوارع الرئيسية في منتصف المدينة (COLW = 554.2).',
    },
    {
      id: 'DOWNTOWN_EAST',
      parent: 'DOWNTOWN_CITY',
      nameAr: 'وسط المدينة - القطاع الشرقي',
      nameEn: 'Downtown East',
      category: 'downtown',
      bounds: { xMin: 277.1, xMax: 831.3, zMin: -745.9, zMax: 745.9 },
      notes: 'النسخة الشرقية من العمارات والشوارع.',
    },
    {
      id: 'DOWNTOWN_CITY',
      parent: null,
      nameAr: 'منطقة وسط المدينة (العمارات)',
      nameEn: 'Central Buildings District',
      category: 'downtown',
      bounds: { xMin: -831.3, xMax: 831.3, zMin: -745.9, zMax: 745.9 },
      notes: 'منطقة الربط بالمنتصف بين الميناء والحي السكني (3 أعمدة: غربي، أوسط، شرقي) — تمت إزالة جميع العمارات والمباني ومباني الحدود مع الإبقاء على الشوارع والأرصفة والإنارة والأشجار.',
    },

    // =========================================================================
    // 3. RESIDENTIAL_ZONE — المنطقة السكنية (Residential Houses District)
    //    Controlled by: index.html + public/js/assets-world.js (FBX_BUILDINGS)
    //    8 symmetrical meadow lawn blocks flanking main road (x in [-35, 35])
    // =========================================================================
    {
      id: 'RESIDENTIAL_NORTH_WEST',
      parent: 'RESIDENTIAL_NORTH',
      nameAr: 'الحي السكني الشمالي - غرب',
      nameEn: 'North District (West)',
      category: 'residential',
      bounds: { xMin: -520, xMax: -35, zMin: 744, zMax: 1034 },
      notes: 'بلوك سكني عشبي يضم بيوتاً ومطعم ماكدونالدز الشمالي.',
    },
    {
      id: 'RESIDENTIAL_NORTH_EAST',
      parent: 'RESIDENTIAL_NORTH',
      nameAr: 'الحي السكني الشمالي - شرق',
      nameEn: 'North District (East)',
      category: 'residential',
      bounds: { xMin: 35, xMax: 520, zMin: 744, zMax: 1034 },
      notes: 'بلوك سكني عشبي يضم بيوتاً ومحطة الوقود الشمالية.',
    },
    {
      id: 'RESIDENTIAL_NORTH',
      parent: 'RESIDENTIAL_ZONE',
      nameAr: 'الحي السكني الشمالي',
      nameEn: 'North District',
      category: 'residential',
      bounds: { xMin: -520, xMax: 520, zMin: 744, zMax: 1034 },
      notes: 'أول صف من المنطقة السكنية مباشرة جنوب وسط المدينة/العمارات.',
    },
    {
      id: 'RESIDENTIAL_MID_NORTH_WEST',
      parent: 'RESIDENTIAL_MID_NORTH',
      nameAr: 'الحي السكني الأوسط الشمالي - غرب (منطقة المجرم)',
      nameEn: 'Central Residential North (West)',
      category: 'residential',
      bounds: { xMin: -520, xMax: -35, zMin: 1103, zMax: 1397 },
      notes: 'بلوك سكني غربي يتواجد فيه المجرم (CRIMINAL_ZONE عند -300.16, 1232.52).',
    },
    {
      id: 'RESIDENTIAL_MID_NORTH_EAST',
      parent: 'RESIDENTIAL_MID_NORTH',
      nameAr: 'الحي السكني الأوسط الشمالي - شرق',
      nameEn: 'Central Residential North (East)',
      category: 'residential',
      bounds: { xMin: 35, xMax: 520, zMin: 1103, zMax: 1397 },
      notes: 'بلوك سكني شرقي.',
    },
    {
      id: 'RESIDENTIAL_MID_NORTH',
      parent: 'RESIDENTIAL_ZONE',
      nameAr: 'الحي السكني الأوسط الشمالي',
      nameEn: 'Central Residential North',
      category: 'residential',
      bounds: { xMin: -520, xMax: 520, zMin: 1103, zMax: 1397 },
      notes: 'الصف الثاني في المنطقة السكنية.',
    },
    {
      id: 'RESIDENTIAL_MID_SOUTH_WEST',
      parent: 'RESIDENTIAL_MID_SOUTH',
      nameAr: 'الحي السكني الأوسط الجنوبي - غرب',
      nameEn: 'Central Residential South (West)',
      category: 'residential',
      bounds: { xMin: -520, xMax: -35, zMin: 1466, zMax: 1760 },
      notes: 'بلوك سكني غربي يضم محطة الوقود الوسطى.',
    },
    {
      id: 'RESIDENTIAL_MID_SOUTH_EAST',
      parent: 'RESIDENTIAL_MID_SOUTH',
      nameAr: 'الحي السكني الأوسط الجنوبي - شرق',
      nameEn: 'Central Residential South (East)',
      category: 'residential',
      bounds: { xMin: 35, xMax: 520, zMin: 1466, zMax: 1760 },
      notes: 'بلوك سكني شرقي يضم مطعم ماكدونالدز الأوسط.',
    },
    {
      id: 'RESIDENTIAL_MID_SOUTH',
      parent: 'RESIDENTIAL_ZONE',
      nameAr: 'الحي السكني الأوسط الجنوبي',
      nameEn: 'Central Residential South',
      category: 'residential',
      bounds: { xMin: -520, xMax: 520, zMin: 1466, zMax: 1760 },
      notes: 'الصف الثالث في المنطقة السكنية.',
    },
    {
      id: 'GREEN_VALLEY',
      parent: 'RESIDENTIAL_ZONE',
      nameAr: 'الحي السكني - وادي الأخضر',
      nameEn: 'Green Valley',
      category: 'residential',
      bounds: { xMin: -520, xMax: 520, zMin: 1829, zMax: 2600 },
      notes: 'الجزء الشمالي من البلوك السكني الجنوبي الكبير (مطابق لتصنيف getHouseDistrict).',
    },
    {
      id: 'SOUTH_PALMS',
      parent: 'RESIDENTIAL_ZONE',
      nameAr: 'الحي السكني الجنوبي (منطقة بيت اللاعب والشقة)',
      nameEn: 'South Palms',
      category: 'residential',
      bounds: { xMin: -520, xMax: 520, zMin: 2600, zMax: 2975 },
      notes: 'يضم شقة اللاعب (APT_DOOR) وكراج المنزل ونقطة البداية (SPAWN) وماكدونالدز ومحطة الوقود الجنوبية.',
    },
    {
      id: 'RESIDENTIAL_ZONE',
      parent: null,
      nameAr: 'المنطقة السكنية (الفلل والبيوت)',
      nameEn: 'Residential Houses District',
      category: 'residential',
      bounds: { xMin: -520, xMax: 520, zMin: 744, zMax: 2975 },
      notes: 'كامل منطقة البيوت والفلل والمحطات والمطاعم (8 بلوكات خضراء على جانبي الشارع الرئيسي).',
    },

    // =========================================================================
    // 4. GARAGE_DEALER_ZONE — منطقة الكراج والمعرض (Garage & Dealership)
    //    Controlled by: index.html (garage forecourt, T-junction road, rings)
    // =========================================================================
    {
      id: 'GARAGE_DEALER_ZONE',
      parent: null,
      nameAr: 'منطقة الكراج والمعرض',
      nameEn: 'Garage & Dealership District',
      category: 'commercial',
      bounds: { xMin: -420, xMax: -240, zMin: 3050, zMax: 3180 },
      notes: 'تقع جنوب المنطقة السكنية مباشرة؛ تضم كراج التعديل ومعرض شراء السيارات وتقاطع T.',
    },

    // =========================================================================
    // 5. MOUNTAIN_OUTSKIRTS & OCEAN_ZONE — الأطراف والجبال والبحر
    // =========================================================================
    {
      id: 'MOUNTAIN_OUTSKIRTS',
      parent: null,
      nameAr: 'الأطراف والجبال الخارجية',
      nameEn: 'Mountains & Outskirts',
      category: 'nature',
      bounds: { xMin: -2350, xMax: 2350, zMin: 745.89, zMax: 4650 },
      notes: 'الأرض الممتدة وحلقة الجبال (32 جبلاً من FBX_NATURE.mtns) المحيطة بالمنطقة السكنية.',
    },
    {
      id: 'OCEAN_ZONE',
      parent: null,
      nameAr: 'البحر / المحيط الغربي',
      nameEn: 'Western Ocean',
      category: 'water',
      bounds: { xMin: -4200, xMax: -832, zMin: -2200, zMax: 2200 },
      notes: 'المسطح المائي الغربي خارج حدود الميناء والأرصفة (منسوب الماء Y_SEA = -0.55).',
    },
  ];

  var WORLD_LANDMARKS = [
    // Port landmarks
    { id: 'port_job',       zoneId: 'PORT_WAREHOUSE_1',          nameAr: 'مكتب عمل الميناء',           nameEn: 'Port Job Terminal',     x: -1474.33, z: 301.19, r: 3.25 },
    { id: 'port_elder',     zoneId: 'PORT_WAREHOUSE_1',          nameAr: 'شايب الميناء',               nameEn: 'Port Elder NPC',        x: -1474.28, z: 306.66 },
    // Residential & Player home landmarks
    { id: 'player_spawn',   zoneId: 'SOUTH_PALMS',               nameAr: 'نقطة بداية اللاعب',          nameEn: 'Player Spawn',          x: -368.46,  z: 2951.5 },
    { id: 'home_garage',    zoneId: 'SOUTH_PALMS',               nameAr: 'كراج المنزل',                nameEn: 'Home Garage',           x: -358.65,  z: 2942.28, r: 3.4 },
    { id: 'home_apartment', zoneId: 'SOUTH_PALMS',               nameAr: 'باب الشقة المنزلية',         nameEn: 'Apartment Door',        x: -328.0,   z: 2964.2,  r: 4.8 },
    // Criminal landmark
    { id: 'criminal_npc',   zoneId: 'RESIDENTIAL_MID_NORTH_WEST', nameAr: 'موقع المجرم',               nameEn: 'Criminal NPC',          x: -300.16,  z: 1232.52 },
    // Garage & Dealership landmarks
    { id: 'garage_main',    zoneId: 'GARAGE_DEALER_ZONE',        nameAr: 'الكراج الرئيسي',             nameEn: 'Main Racing Garage',    x: -322.0,   z: 3134.5,  r: 11.5 },
    { id: 'dealership',     zoneId: 'GARAGE_DEALER_ZONE',        nameAr: 'معرض السيارات',              nameEn: 'Car Dealership',        x: -290.63,  z: 3115.04, r: 4.4 },
    // McDonald's restaurants
    { id: 'mcd_north',      zoneId: 'RESIDENTIAL_NORTH_WEST',    nameAr: 'ماكدونالدز الشمالي',         nameEn: "McDonald's North",      x: -120.5,   z: 866.0,   r: 5.2 },
    { id: 'mcd_central',    zoneId: 'RESIDENTIAL_MID_SOUTH_EAST', nameAr: 'ماكدونالدز الأوسط',        nameEn: "McDonald's Central",    x: 438.6,    z: 1609.8,  r: 5.2 },
    { id: 'mcd_south',      zoneId: 'SOUTH_PALMS',               nameAr: 'ماكدونالدز الجنوبي',         nameEn: "McDonald's South",      x: -145.5,   z: 2894.8,  r: 6.0 },
    // Gas stations
    { id: 'gas_north',      zoneId: 'RESIDENTIAL_NORTH_EAST',    nameAr: 'محطة الوقود الشمالية',       nameEn: 'Gas Station North',     x: 95.79,    z: 863.72,  r: 12.0 },
    { id: 'gas_central',    zoneId: 'RESIDENTIAL_MID_SOUTH_WEST', nameAr: 'محطة الوقود الوسطى',      nameEn: 'Gas Station Central',   x: -96.11,   z: 1619.57, r: 12.0 },
    { id: 'gas_south',      zoneId: 'SOUTH_PALMS',               nameAr: 'محطة الوقود الجنوبية',       nameEn: 'Gas Station South',     x: 147.46,   z: 2917.3,  r: 12.0 },
  ];

  // Cross-street Z bands in DOWNTOWN_CITY (for quick reference & road alignment)
  var DOWNTOWN_CROSS_STREETS = [
    [-745.92, -688.84],
    [-458.74, -401.65],
    [-171.74, -114.66], // leads straight west into PORT_TUNNEL
    [115.4, 172.48],
    [402.39, 459.47],
    [688.84, 745.89],
  ];

  var _byId = Object.create(null);
  for (var i = 0; i < WORLD_ZONES.length; i++) {
    _byId[WORLD_ZONES[i].id] = WORLD_ZONES[i];
  }

  var _landmarksById = Object.create(null);
  for (var j = 0; j < WORLD_LANDMARKS.length; j++) {
    _landmarksById[WORLD_LANDMARKS[j].id] = WORLD_LANDMARKS[j];
  }

  function inBounds(x, z, b) {
    return x >= b.xMin && x <= b.xMax && z >= b.zMin && z <= b.zMax;
  }

  function boundsArea(b) {
    return Math.max(0, b.xMax - b.xMin) * Math.max(0, b.zMax - b.zMin);
  }

  function getZoneById(id) {
    return _byId[id] || null;
  }

  function getLandmarkById(id) {
    return _landmarksById[id] || null;
  }

  function getZonesAt(x, z) {
    var matches = [];
    for (var k = 0; k < WORLD_ZONES.length; k++) {
      var zn = WORLD_ZONES[k];
      if (inBounds(x, z, zn.bounds)) {
        matches.push(zn);
      }
    }
    matches.sort(function (a, b) {
      return boundsArea(a.bounds) - boundsArea(b.bounds);
    });
    return matches;
  }

  function getZoneAt(x, z) {
    var matches = getZonesAt(x, z);
    return matches.length ? matches[0] : null;
  }

  function isInZone(x, z, id) {
    var zn = _byId[id];
    if (!zn) return false;
    return inBounds(x, z, zn.bounds);
  }

  // Matches index.html's existing house district label format for delivery missions
  function getDistrictLabel(hx, hz) {
    var zName =
      hz < 1100
        ? 'North District'
        : hz < 1900
          ? 'Central City'
          : hz < 2600
            ? 'Green Valley'
            : 'South Palms';
    var xName = hx < -150 ? 'West' : hx > 150 ? 'East' : 'Midtown';
    return zName + ' (' + xName + ')';
  }

  var api = {
    ZONES: WORLD_ZONES,
    LANDMARKS: WORLD_LANDMARKS,
    DOWNTOWN_CROSS_STREETS: DOWNTOWN_CROSS_STREETS,
    getZoneById: getZoneById,
    getLandmarkById: getLandmarkById,
    getZonesAt: getZonesAt,
    getZoneAt: getZoneAt,
    isInZone: isInZone,
    getDistrictLabel: getDistrictLabel,
  };

  if (root && typeof root === 'object') {
    root.WORLD_ZONES = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
