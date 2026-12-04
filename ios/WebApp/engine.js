'use strict';

/**
 * MAGI 三賢人决策引擎
 * 純函数實現：輸入 -> 三套权重模型評分 -> 議事記錄 -> 多数决裁决。
 * 同一輸入必定得到同一輸出，便于復盤与驗算。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MAGIEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const DIMENSIONS = [
    { key: 'benefit', label: '收益', code: 'BEN' },
    { key: 'risk', label: '風險', code: 'RSK' },
    { key: 'relation', label: '人際', code: 'REL' },
    { key: 'growth', label: '成長', code: 'GRW' },
    { key: 'intuition', label: '直覺', code: 'INT' }
  ];

  const ADVISORS = [
    {
      id: 'MELCHIOR-1',
      name: 'MELCHIOR-1',
      title: '科学家',
      domain: '客觀真理 / 邏輯完備 / 技術效率',
      color: '#7df9ff',
      weights: { benefit: 0.45, relation: 0.1, growth: 0.35, intuition: 0.1 },
      riskWeight: 0.8,
      focus: 'benefit',
      watch: 'risk'
    },
    {
      id: 'BALTHASAR-2',
      name: 'BALTHASAR-2',
      title: '母親',
      domain: '秩序 / 倫理 / 長期穩定',
      color: '#ff6fae',
      weights: { benefit: 0.16, relation: 0.44, growth: 0.22, intuition: 0.18 },
      riskWeight: 0.45,
      focus: 'relation',
      watch: 'relation'
    },
    {
      id: 'CASPER-3',
      name: 'CASPER-3',
      title: '女人',
      domain: '感性 / 直覺 / 情感与欲望',
      color: '#c9a2ff',
      weights: { benefit: 0.14, relation: 0.14, growth: 0.26, intuition: 0.46 },
      riskWeight: 0.35,
      focus: 'intuition',
      watch: 'growth'
    }
  ];

  /**
   * 字形映射表：Matisse Pro EB 字体包里没有的简体字 → 字库中确实存在的同源字形
   * （繁体或日文新字体）。用于把动态文本（用户输入、AI 发言）统一转成字体能渲染的字形。
   */
  const GLYPH_MAP = {
    '专': '專',    '业': '業',    '丛': '叢',    '东': '東',    '丝': '絲',    '丢': '丟',    '两': '兩',    '严': '嚴',    '丧': '喪',    '临': '臨',    '为': '爲',    '丽': '麗',    '举': '舉',    '义': '義',    '乌': '烏',    '乐': '樂',    '乔': '喬',    '习': '習',    '书': '書',    '买': '買',    '亏': '虧',    '亚': '亞',    '产': '產',    '亩': '畝',    '亲': '親',    '亵': '褻',    '亿': '億',    '仅': '僅',    '仑': '侖',    '仓': '倉',    '仪': '儀',    '们': '們',    '众': '衆',    '优': '優',    '伙': '夥',    '伛': '傴',    '伞': '傘',    '伟': '偉',    '传': '傳',    '伤': '傷',    '伥': '倀',    '伦': '倫',    '伧': '傖',    '伪': '僞',    '伫': '佇',    '佣': '傭',    '佥': '僉',    '侣': '侶',    '侥': '僥',    '侦': '偵',    '侧': '側',    '侨': '僑',    '侩': '儈',    '侪': '儕',    '侬': '儂',    '俦': '儔',    '俨': '儼',    '俩': '倆',    '俪': '儷',    '俭': '儉',    '债': '債',    '值': '値',    '倾': '傾',    '偻': '僂',    '偿': '償',    '傥': '儻',    '傧': '儐',    '储': '儲',    '傩': '儺',    '兑': '兌',    '兰': '蘭',    '关': '關',    '兴': '興',    '养': '養',    '兽': '獸',    '冈': '岡',    '军': '軍',    '农': '農',    '冯': '馮',    '冻': '凍',    '净': '淨',    '减': '減',    '凑': '湊',    '凤': '鳳',    '凫': '鳧',    '凯': '凱',    '击': '擊',    '凿': '鑿',    '刍': '芻',    '划': '劃',    '刘': '劉',    '则': '則',    '刚': '剛',    '创': '創',    '删': '刪',    '别': '別',    '刭': '剄',    '剀': '剴',    '剂': '劑',    '剑': '劍',    '剧': '劇',    '劝': '勸',    '办': '辦',    '务': '務',    '动': '動',    '劲': '勁',    '劳': '勞',    '势': '勢',    '勋': '勳',    '匮': '匱',    '华': '華',    '协': '協',    '单': '單',    '卖': '賣',    '卢': '盧',    '卤': '滷',    '卧': '臥',    '卫': '衛',    '厅': '廳',    '历': '歷',    '压': '壓',    '厌': '厭',    '厕': '廁',    '厢': '廂',    '县': '縣',    '发': '發',    '变': '變',    '叠': '疊',    '叹': '嘆',    '吓': '嚇',    '吕': '呂',    '吨': '噸',    '启': '啓',    '吴': '吳',    '呐': '吶',    '呒': '嘸',    '呓': '囈',    '呗': '唄',    '员': '員',    '呙': '咼',    '呜': '嗚',    '咛': '嚀',    '哑': '啞',    '哕': '噦',    '哗': '譁',    '哙': '噲',    '唤': '喚',    '啧': '嘖',    '啬': '嗇',    '啭': '囀',    '啮': '齧',    '啸': '嘯',    '喷': '噴',    '嗫': '囁',    '嗳': '噯',    '嘤': '嚶',    '噜': '嚕',    '嚣': '囂',    '团': '團',    '园': '園',    '围': '圍',    '图': '圖',    '圆': '圓',    '圹': '壙',    '场': '場',    '块': '塊',    '坚': '堅',    '坛': '壇',    '坝': '壩',    '坞': '塢',    '坟': '墳',    '坠': '墜',    '垄': '壟',    '垆': '壚',    '垒': '壘',    '垦': '墾',    '垩': '堊',    '埘': '塒',    '埙': '壎',    '埚': '堝',    '堑': '塹',    '墙': '牆',    '壳': '殼',    '壶': '壺',    '处': '處',    '备': '備',    '复': '復',    '头': '頭',    '夺': '奪',    '奁': '奩',    '奂': '奐',    '奋': '奮',    '奖': '獎',    '妆': '妝',    '妇': '婦',    '妈': '媽',    '妪': '嫗',    '妫': '嬀',    '娅': '婭',    '娇': '嬌',    '娱': '娛',    '娲': '媧',    '娴': '嫺',    '婴': '嬰',    '婵': '嬋',    '媪': '媼',    '嫔': '嬪',    '嫱': '嬙',    '孙': '孫',    '孪': '孿',    '宁': '寧',    '实': '實',    '宠': '寵',    '审': '審',    '宪': '憲',    '宫': '宮',    '宽': '寬',    '宾': '賓',    '对': '對',    '寻': '尋',    '导': '導',    '尘': '塵',    '尝': '嘗',    '尧': '堯',    '层': '層',    '屿': '嶼',    '岁': '歲',    '岂': '豈',    '岖': '嶇',    '岗': '崗',    '岘': '峴',    '岚': '嵐',    '岛': '島',    '岭': '嶺',    '峤': '嶠',    '峥': '崢',    '崭': '嶄',    '嵘': '嶸',    '巩': '鞏',    '币': '幣',    '帅': '帥',    '师': '師',    '帏': '幃',    '帐': '帳',    '帜': '幟',    '带': '帶',    '帧': '幀',    '帱': '幬',    '帻': '幘',    '帼': '幗',    '幂': '冪',    '庆': '慶',    '庐': '廬',    '庑': '廡',    '库': '庫',    '应': '應',    '庞': '龐',    '废': '廢',    '廪': '廩',    '开': '開',    '异': '異',    '张': '張',    '弹': '彈',    '归': '歸',    '录': '錄',    '彻': '徹',    '徕': '徠',    '忆': '憶',    '忏': '懺',    '忧': '憂',    '忾': '愾',    '怀': '懷',    '态': '態',    '怂': '慫',    '怃': '憮',    '怅': '悵',    '怆': '愴',    '总': '總',    '怼': '懟',    '怿': '懌',    '恳': '懇',    '恶': '惡',    '恸': '慟',    '恺': '愷',    '恻': '惻',    '恼': '惱',    '恽': '惲',    '悫': '愨',    '悬': '懸',    '悭': '慳',    '悯': '憫',    '惊': '驚',    '惩': '懲',    '惫': '憊',    '惬': '愜',    '惭': '慚',    '惮': '憚',    '惯': '慣',    '愤': '憤',    '慑': '懾',    '懑': '懣',    '懒': '懶',    '懔': '懍',    '戋': '戔',    '戏': '戲',    '战': '戰',    '戬': '戩',    '户': '戶',    '执': '執',    '扩': '擴',    '扪': '捫',    '扫': '掃',    '扬': '揚',    '扰': '擾',    '抚': '撫',    '抟': '摶',    '抡': '掄',    '抢': '搶',    '护': '護',    '报': '報',    '拟': '擬',    '拣': '揀',    '拥': '擁',    '拦': '遮',    '拨': '撥',    '择': '擇',    '挚': '摯',    '挝': '撾',    '挞': '撻',    '挠': '撓',    '挤': '擠',    '挥': '揮',    '捞': '撈',    '损': '損',    '捡': '撿',    '换': '換',    '捣': '搗',    '掷': '擲',    '掺': '摻',    '揽': '攬',    '搀': '攙',    '搁': '擱',    '搅': '攪',    '摄': '攝',    '摅': '攄',    '摆': '擺',    '摇': '搖',    '摈': '擯',    '摊': '攤',    '撄': '攖',    '撷': '擷',    '擞': '擻',    '攒': '攢',    '敌': '敵',    '敛': '斂',    '斋': '齋',    '斩': '斬',    '时': '時',    '旷': '曠',    '昙': '曇',    '显': '顯',    '晓': '曉',    '晔': '曄',    '晕': '暈',    '晖': '暉',    '暂': '暫',    '暧': '曖',    '术': '術',    '杀': '殺',    '杂': '雜',    '杨': '楊',    '极': '極',    '构': '構',    '枞': '樅',    '枣': '棗',    '枥': '櫪',    '枨': '棖',    '枪': '槍',    '枫': '楓',    '枭': '梟',    '柜': '櫃',    '柠': '檸',    '查': '査',    '柽': '檉',    '栀': '梔',    '标': '標',    '栈': '棧',    '栉': '櫛',    '栋': '棟',    '栌': '櫨',    '栎': '櫟',    '栏': '欄',    '树': '樹',    '样': '樣',    '栾': '欒',    '桌': '卓',    '桠': '椏',    '桡': '橈',    '桢': '楨',    '桤': '榿',    '桥': '橋',    '桦': '樺',    '桩': '樁',    '检': '檢',    '棂': '欞',    '椠': '槧',    '椭': '橢',    '榄': '欖',    '榇': '櫬',    '榈': '櫚',    '槛': '檻',    '槟': '檳',    '槠': '櫧',    '樯': '檣',    '樱': '櫻',    '橹': '櫓',    '橼': '櫞',    '欢': '歡',    '歧': '岐',    '歼': '殲',    '殁': '歿',    '殇': '殤',    '殒': '殞',    '殚': '殫',    '殡': '殯',    '毁': '毀',    '毂': '轂',    '毕': '畢',    '毙': '斃',    '氲': '氳',    '汇': '匯',    '汉': '漢',    '污': '汚',    '汤': '湯',    '汹': '洶',    '沟': '溝',    '沤': '漚',    '沥': '瀝',    '沦': '淪',    '沧': '滄',    '泞': '濘',    '泷': '瀧',    '泸': '瀘',    '泻': '瀉',    '泼': '潑',    '泽': '澤',    '泾': '涇',    '洼': '窪',    '浃': '浹',    '浆': '漿',    '浇': '澆',    '浊': '濁',    '测': '測',    '济': '濟',    '浏': '瀏',    '浑': '渾',    '浒': '滸',    '浓': '濃',    '浔': '潯',    '涟': '漣',    '涡': '渦',    '涣': '渙',    '涤': '滌',    '润': '潤',    '涧': '澗',    '涨': '漲',    '涩': '澀',    '渍': '漬',    '渎': '瀆',    '渐': '漸',    '渔': '漁',    '渖': '瀋',    '渲': '染',    '溃': '潰',    '溅': '濺',    '滚': '滾',    '满': '滿',    '滢': '瀅',    '滤': '濾',    '滥': '濫',    '滨': '濱',    '滩': '灘',    '潇': '瀟',    '潋': '瀲',    '澜': '瀾',    '濑': '瀨',    '濒': '瀕',    '灏': '灝',    '灭': '滅',    '灵': '靈',    '灶': '竈',    '灿': '燦',    '炀': '煬',    '炖': '燉',    '炜': '煒',    '炼': '煉',    '炽': '熾',    '烁': '爍',    '烂': '爛',    '烛': '燭',    '烦': '煩',    '烧': '燒',    '烨': '燁',    '烬': '燼',    '热': '熱',    '焕': '煥',    '焘': '燾',    '爱': '愛',    '爷': '爺',    '牍': '牘',    '牵': '牽',    '牺': '犧',    '犊': '犢',    '犷': '獷',    '狈': '狽',    '狞': '獰',    '狮': '獅',    '狯': '獪',    '狱': '獄',    '猎': '獵',    '猕': '獼',    '猬': '蝟',    '獭': '獺',    '玑': '璣',    '玛': '瑪',    '玮': '瑋',    '环': '環',    '现': '現',    '珐': '琺',    '珑': '瓏',    '珲': '琿',    '琏': '璉',    '琐': '瑣',    '琼': '瓊',    '璎': '瓔',    '瓒': '瓚',    '电': '電',    '畅': '暢',    '疗': '療',    '疟': '瘧',    '疠': '癘',    '疡': '瘍',    '疬': '癧',    '疮': '瘡',    '疯': '瘋',    '痈': '癰',    '痉': '痙',    '痨': '癆',    '痫': '癇',    '瘗': '瘞',    '瘘': '瘻',    '瘫': '癱',    '瘿': '癭',    '癞': '癩',    '癣': '癬',    '癫': '癲',    '皑': '皚',    '皱': '皺',    '皲': '皸',    '盏': '盞',    '盐': '鹽',    '监': '監',    '盘': '盤',    '睁': '睜',    '睑': '瞼',    '瞒': '瞞',    '矫': '矯',    '矶': '磯',    '矾': '礬',    '矿': '礦',    '码': '碼',    '砖': '磚',    '砗': '硨',    '砚': '硯',    '砻': '礱',    '砾': '礫',    '础': '礎',    '硕': '碩',    '硖': '硤',    '硗': '磽',    '确': '確',    '碛': '磧',    '碱': '鹼',    '祯': '禎',    '祸': '禍',    '秃': '禿',    '秆': '稈',    '种': '種',    '积': '積',    '秽': '穢',    '稆': '穭',    '稣': '穌',    '稳': '穩',    '穑': '穡',    '穷': '窮',    '窍': '竅',    '窑': '窯',    '窜': '竄',    '窝': '窩',    '窥': '窺',    '窦': '竇',    '窭': '窶',    '竖': '豎',    '竞': '競',    '笃': '篤',    '笕': '筧',    '笺': '箋',    '笼': '籠',    '筚': '篳',    '筛': '篩',    '筹': '籌',    '签': '籤',    '简': '簡',    '箦': '簀',    '箧': '篋',    '箩': '籮',    '箫': '簫',    '篑': '簣',    '篓': '簍',    '篮': '籃',    '篱': '籬',    '籁': '籟',    '籴': '糴',    '粜': '糶',    '粝': '糲',    '粪': '糞',    '糁': '糝',    '紧': '緊',    '纠': '糾',    '纡': '紆',    '红': '紅',    '纣': '紂',    '纤': '纖',    '纥': '紇',    '约': '約',    '级': '級',    '纨': '紈',    '纩': '纊',    '纪': '紀',    '纫': '紉',    '纬': '緯',    '纭': '紜',    '纯': '純',    '纰': '紕',    '纱': '紗',    '纲': '綱',    '纳': '納',    '纵': '縱',    '纶': '綸',    '纷': '紛',    '纸': '紙',    '纹': '紋',    '纺': '紡',    '纽': '紐',    '纾': '紓',    '线': '線',    '绀': '紺',    '绁': '紲',    '练': '練',    '组': '組',    '绅': '紳',    '细': '細',    '织': '織',    '终': '終',    '绊': '絆',    '绍': '紹',    '绎': '繹',    '经': '經',    '绐': '紿',    '绑': '縛',    '绒': '絨',    '结': '結',    '绔': '絝',    '绕': '繞',    '绗': '絎',    '绘': '繪',    '给': '給',    '绚': '絢',    '绛': '絳',    '络': '絡',    '绝': '絶',    '绞': '絞',    '统': '統',    '绠': '綆',    '绢': '絹',    '绣': '繡',    '绥': '綏',    '绦': '絛',    '继': '繼',    '绩': '績',    '绪': '緒',    '绫': '綾',    '续': '續',    '绮': '綺',    '绯': '緋',    '绰': '綽',    '绳': '繩',    '维': '維',    '绵': '綿',    '绶': '綬',    '绷': '繃',    '绸': '綢',    '绻': '綣',    '综': '綜',    '绽': '綻',    '绾': '綰',    '绿': '綠',    '缀': '綴',    '缁': '緇',    '缄': '緘',    '缅': '緬',    '缆': '纜',    '缇': '緹',    '缈': '緲',    '缉': '緝',    '缋': '繢',    '缎': '緞',    '缑': '緱',    '缒': '縋',    '缓': '緩',    '缔': '締',    '缕': '縷',    '编': '編',    '缗': '緡',    '缘': '緣',    '缙': '縉',    '缚': '縛',    '缛': '縟',    '缝': '縫',    '缟': '縞',    '缠': '纏',    '缢': '縊',    '缣': '縑',    '缤': '繽',    '缥': '縹',    '缦': '縵',    '缧': '縲',    '缨': '纓',    '缩': '縮',    '缪': '繆',    '缬': '纈',    '缭': '繚',    '缮': '繕',    '缯': '繒',    '缰': '繮',    '缲': '繰',    '缴': '繳',    '缵': '纘',    '罂': '罌',    '罗': '羅',    '罚': '罰',    '罢': '罷',    '罴': '羆',    '羁': '羈',    '翘': '翹',    '耸': '聳',    '聂': '聶',    '聋': '聾',    '职': '職',    '聍': '聹',    '联': '聯',    '聩': '聵',    '聪': '聰',    '肃': '肅',    '肠': '腸',    '肤': '膚',    '肾': '腎',    '肿': '腫',    '胀': '脹',    '胁': '脅',    '胜': '勝',    '胧': '朧',    '胪': '臚',    '胫': '脛',    '胶': '膠',    '脍': '膾',    '脐': '臍',    '脑': '腦',    '脓': '膿',    '脔': '臠',    '脸': '臉',    '腭': '齶',    '腻': '膩',    '腼': '靦',    '腽': '膃',    '腾': '騰',    '膑': '臏',    '膻': '羶',    '舆': '輿',    '舣': '艤',    '舰': '艦',    '舱': '艙',    '舻': '艫',    '艰': '艱',    '艳': '豔',    '艺': '藝',    '节': '節',    '芜': '蕪',    '苇': '葦',    '苌': '萇',    '苍': '蒼',    '苎': '苧',    '苏': '蘇',    '茏': '蘢',    '茑': '蔦',    '茔': '塋',    '茕': '煢',    '茧': '繭',    '荆': '荊',    '荚': '莢',    '荛': '蕘',    '荜': '蓽',    '荞': '蕎',    '荟': '薈',    '荠': '薺',    '荡': '蕩',    '荣': '榮',    '荤': '葷',    '荥': '滎',    '荦': '犖',    '荧': '熒',    '荨': '蕁',    '荩': '藎',    '荪': '蓀',    '荫': '蔭',    '药': '藥',    '莲': '蓮',    '莳': '蒔',    '莴': '萵',    '获': '獲',    '莸': '蕕',    '莹': '瑩',    '莺': '鶯',    '莼': '蓴',    '萝': '蘿',    '萤': '螢',    '营': '營',    '萦': '縈',    '萧': '蕭',    '萨': '薩',    '蓝': '藍',    '蓟': '薊',    '蓣': '蕷',    '蓦': '驀',    '蔷': '薔',    '蔺': '藺',    '蔼': '藹',    '蕴': '蘊',    '藓': '蘚',    '虏': '虜',    '虑': '慮',    '虾': '蝦',    '虿': '蠆',    '蚀': '蝕',    '蚁': '蟻',    '蚝': '蠔',    '蚬': '蜆',    '蛊': '蠱',    '蛏': '蟶',    '蛰': '蟄',    '蛱': '蛺',    '蛲': '蟯',    '蜕': '蛻',    '蜗': '蝸',    '蜡': '蠟',    '蝇': '蠅',    '蝼': '螻',    '蝾': '蠑',    '衅': '釁',    '衔': '銜',    '补': '補',    '衬': '襯',    '衮': '袞',    '袄': '襖',    '袅': '嫋',    '袜': '襪',    '袭': '襲',    '褛': '褸',    '褴': '襤',    '见': '見',    '观': '觀',    '规': '規',    '觅': '覓',    '视': '視',    '觇': '覘',    '览': '覽',    '觉': '覺',    '觊': '覬',    '觋': '覡',    '觌': '覿',    '觎': '覦',    '觏': '覯',    '觐': '覲',    '觞': '觴',    '誊': '謄',    '讠': '訁',    '计': '計',    '订': '訂',    '讣': '訃',    '认': '認',    '讥': '譏',    '讦': '訐',    '讧': '訌',    '讨': '討',    '让': '讓',    '讪': '訕',    '讫': '訖',    '训': '訓',    '议': '議',    '讯': '訊',    '记': '記',    '讲': '講',    '讳': '諱',    '讴': '謳',    '讵': '詎',    '讶': '訝',    '讷': '訥',    '许': '許',    '讹': '訛',    '论': '論',    '讼': '訟',    '讽': '諷',    '设': '設',    '访': '訪',    '诀': '訣',    '证': '證',    '诂': '詁',    '诃': '訶',    '评': '評',    '诅': '詛',    '识': '識',    '诈': '詐',    '诉': '訴',    '诊': '診',    '诋': '詆',    '词': '詞',    '诏': '詔',    '译': '譯',    '诒': '詒',    '诔': '誄',    '试': '試',    '诖': '詿',    '诗': '詩',    '诘': '詰',    '诙': '詼',    '诚': '誠',    '诛': '誅',    '话': '話',    '诞': '誕',    '诟': '詬',    '诠': '詮',    '诡': '詭',    '询': '詢',    '诣': '詣',    '诤': '諍',    '该': '該',    '详': '詳',    '诧': '詫',    '诨': '諢',    '诫': '誡',    '诬': '誣',    '语': '語',    '诮': '誚',    '误': '誤',    '诰': '誥',    '诱': '誘',    '诲': '誨',    '诳': '誑',    '说': '說',    '诵': '誦',    '请': '請',    '诸': '諸',    '诹': '諏',    '诺': '諾',    '读': '讀',    '诽': '誹',    '课': '課',    '谀': '諛',    '谁': '誰',    '调': '調',    '谄': '諂',    '谅': '諒',    '谆': '諄',    '谈': '談',    '谊': '誼',    '谋': '謀',    '谌': '諶',    '谍': '諜',    '谏': '諫',    '谐': '諧',    '谑': '謔',    '谒': '謁',    '谓': '謂',    '谔': '諤',    '谕': '諭',    '谗': '讒',    '谘': '諮',    '谙': '諳',    '谚': '諺',    '谛': '諦',    '谜': '謎',    '谝': '諞',    '谟': '謨',    '谠': '讜',    '谡': '謖',    '谢': '謝',    '谣': '謠',    '谤': '謗',    '谥': '諡',    '谦': '謙',    '谧': '謐',    '谨': '謹',    '谩': '謾',    '谪': '謫',    '谬': '謬',    '谭': '譚',    '谮': '譖',    '谱': '譜',    '谲': '譎',    '谳': '讞',    '谴': '譴',    '谵': '譫',    '谶': '讖',    '贝': '貝',    '贞': '貞',    '负': '負',    '贡': '貢',    '财': '財',    '责': '責',    '贤': '賢',    '败': '敗',    '账': '帳',    '货': '貨',    '质': '質',    '贩': '販',    '贪': '貪',    '贫': '貧',    '贬': '貶',    '购': '購',    '贮': '貯',    '贯': '貫',    '贰': '貳',    '贱': '賤',    '贲': '賁',    '贳': '貰',    '贴': '貼',    '贵': '貴',    '贷': '貸',    '贸': '貿',    '费': '費',    '贺': '賀',    '贻': '貽',    '贼': '賊',    '贽': '贄',    '贾': '賈',    '贿': '賄',    '赀': '貲',    '赁': '賃',    '赂': '賂',    '赃': '贓',    '资': '資',    '赆': '贐',    '赈': '賑',    '赉': '賚',    '赋': '賦',    '赌': '賭',    '赍': '齎',    '赎': '贖',    '赏': '賞',    '赐': '賜',    '赓': '賡',    '赔': '賠',    '赖': '賴',    '赘': '贅',    '赙': '賻',    '赚': '賺',    '赛': '賽',    '赜': '賾',    '赞': '贊',    '赠': '贈',    '赡': '贍',    '赢': '贏',    '赣': '贛',    '赵': '趙',    '趋': '趨',    '跃': '躍',    '跄': '蹌',    '跞': '躒',    '跷': '蹺',    '跸': '蹕',    '跻': '躋',    '踌': '躊',    '踬': '躓',    '踯': '躑',    '蹑': '躡',    '蹒': '蹣',    '躏': '躪',    '车': '車',    '轧': '軋',    '轨': '軌',    '轩': '軒',    '轫': '軔',    '转': '轉',    '轭': '軛',    '轮': '輪',    '软': '軟',    '轰': '轟',    '轲': '軻',    '轳': '轤',    '轴': '軸',    '轵': '軹',    '轶': '軼',    '轸': '軫',    '轹': '轢',    '轻': '輕',    '轼': '軾',    '载': '載',    '轾': '輊',    '轿': '轎',    '辂': '輅',    '较': '較',    '辄': '輒',    '辅': '輔',    '辆': '輛',    '辇': '輦',    '辈': '輩',    '辉': '輝',    '辍': '輟',    '辎': '輜',    '辏': '輳',    '辐': '輻',    '辑': '輯',    '输': '輸',    '辔': '轡',    '辕': '轅',    '辖': '轄',    '辗': '輾',    '辘': '轆',    '辙': '轍',    '辩': '辯',    '辫': '辮',    '边': '邊',    '辽': '遼',    '达': '達',    '迁': '遷',    '过': '過',    '运': '運',    '还': '還',    '这': '這',    '进': '進',    '远': '遠',    '违': '違',    '连': '連',    '迟': '遲',    '迳': '逕',    '选': '選',    '逊': '遜',    '递': '遞',    '逻': '邏',    '遗': '遺',    '邓': '鄧',    '邝': '鄺',    '邮': '郵',    '邹': '鄒',    '邻': '鄰',    '郑': '鄭',    '郦': '酈',    '郸': '鄲',    '酝': '醞',    '酱': '醬',    '酿': '釀',    '释': '釋',    '鉴': '鑑',    '銮': '鑾',    '錾': '鏨',    '针': '針',    '钉': '釘',    '钊': '釗',    '钍': '釷',    '钏': '釧',    '钐': '釤',    '钓': '釣',    '钗': '釵',    '钜': '鉅',    '钝': '鈍',    '钞': '鈔',    '钟': '鍾',    '钢': '鋼',    '钣': '鈑',    '钤': '鈐',    '钥': '鑰',    '钦': '欽',    '钧': '鈞',    '钩': '鉤',    '钮': '鈕',    '钰': '鈺',    '钱': '錢',    '钲': '鉦',    '钳': '鉗',    '钴': '鈷',    '钵': '鉢',    '钶': '鈳',    '钹': '鈸',    '钺': '鉞',    '钻': '鑽',    '钾': '鉀',    '钿': '鈿',    '铁': '鐵',    '铂': '鉑',    '铃': '鈴',    '铄': '鑠',    '铅': '鉛',    '铆': '鉚',    '铉': '鉉',    '铊': '鉈',    '铍': '鈹',    '铎': '鐸',    '铗': '鋏',    '铙': '鐃',    '铛': '鐺',    '铜': '銅',    '铠': '鎧',    '铢': '銖',    '铣': '銑',    '铤': '鋌',    '铨': '銓',    '铩': '鎩',    '铫': '銚',    '铭': '銘',    '铮': '錚',    '铰': '鉸',    '铳': '銃',    '银': '銀',    '铸': '鑄',    '铺': '鋪',    '链': '鏈',    '铿': '鏗',    '销': '銷',    '锁': '鎖',    '锄': '鋤',    '锅': '鍋',    '锈': '鏽',    '锋': '鋒',    '锐': '銳',    '锓': '鋟',    '锖': '錆',    '错': '錯',    '锚': '錨',    '锟': '錕',    '锡': '錫',    '锢': '錮',    '锣': '鑼',    '锤': '錘',    '锥': '錐',    '锦': '錦',    '锬': '錟',    '锭': '錠',    '键': '鍵',    '锯': '鋸',    '锱': '錙',    '锲': '鍥',    '锴': '鍇',    '锵': '鏘',    '锷': '鍔',    '锹': '鍬',    '锺': '鍾',    '锻': '鍛',    '锾': '鍰',    '镀': '鍍',    '镂': '鏤',    '镇': '鎮',    '镊': '鑷',    '镌': '鐫',    '镐': '鎬',    '镒': '鎰',    '镖': '鏢',    '镘': '鏝',    '镛': '鏞',    '镜': '鏡',    '镝': '鏑',    '镞': '鏃',    '镡': '鐔',    '镢': '钁',    '镣': '鐐',    '镦': '鐓',    '镫': '鐙',    '镱': '鐿',    '镶': '鑲',    '长': '長',    '门': '門',    '闩': '閂',    '闪': '閃',    '闭': '閉',    '问': '問',    '闯': '闖',    '闰': '閏',    '闲': '閒',    '间': '間',    '闵': '閔',    '闷': '悶',    '闸': '閘',    '闹': '鬧',    '闺': '閨',    '闻': '聞',    '闼': '闥',    '闽': '閩',    '闾': '閭',    '阀': '閥',    '阁': '閣',    '阃': '閫',    '阄': '鬮',    '阅': '閱',    '阈': '閾',    '阉': '閹',    '阋': '鬩',    '阍': '閽',    '阎': '閻',    '阏': '閼',    '阐': '闡',    '阑': '闌',    '阒': '闃',    '阔': '闊',    '阖': '闔',    '阙': '闕',    '队': '隊',    '阳': '陽',    '阴': '陰',    '阵': '陣',    '阶': '階',    '际': '際',    '陆': '陸',    '陇': '隴',    '陈': '陳',    '陉': '陘',    '陕': '陝',    '陨': '隕',    '险': '險',    '隐': '隱',    '隽': '雋',    '难': '難',    '雏': '雛',    '雠': '讎',    '雳': '靂',    '雾': '霧',    '霁': '霽',    '霭': '靄',    '靓': '靚',    '靥': '靨',    '鞑': '韃',    '韦': '韋',    '韩': '韓',    '韪': '韙',    '韫': '韞',    '韬': '韜',    '页': '頁',    '顶': '頂',    '顷': '頃',    '项': '項',    '顺': '順',    '须': '須',    '顼': '頊',    '顽': '頑',    '顾': '顧',    '顿': '頓',    '颀': '頎',    '颁': '頒',    '颂': '頌',    '颃': '頏',    '预': '預',    '颅': '顱',    '领': '領',    '颇': '頗',    '颈': '頸',    '颉': '頡',    '颊': '頰',    '颍': '潁',    '颐': '頤',    '频': '頻',    '颓': '頹',    '颔': '頷',    '颖': '穎',    '颗': '顆',    '题': '題',    '颚': '顎',    '颛': '顓',    '颜': '顏',    '额': '額',    '颞': '顳',    '颠': '顛',    '颡': '顙',    '颢': '顥',    '颤': '顫',    '颥': '顬',    '颦': '顰',    '颧': '顴',    '风': '風',    '飒': '颯',    '飓': '颶',    '飘': '飄',    '飙': '飆',    '飚': '飈',    '飞': '飛',    '飨': '饗',    '餍': '饜',    '饣': '飠',    '饥': '飢',    '饧': '餳',    '饨': '飩',    '饫': '飫',    '饬': '飭',    '饭': '飯',    '饮': '飲',    '饯': '餞',    '饰': '飾',    '饱': '飽',    '饲': '飼',    '饴': '飴',    '饵': '餌',    '饶': '饒',    '饷': '餉',    '饺': '餃',    '饼': '餅',    '饿': '餓',    '馀': '餘',    '馁': '餒',    '馅': '餡',    '馆': '館',    '馈': '饋',    '馏': '餾',    '馑': '饉',    '馒': '饅',    '馔': '饌',    '马': '馬',    '驭': '馭',    '驮': '馱',    '驯': '馴',    '驰': '馳',    '驱': '驅',    '驳': '駁',    '驴': '驢',    '驶': '駛',    '驷': '駟',    '驹': '駒',    '驺': '騶',    '驻': '駐',    '驼': '駝',    '驽': '駑',    '驾': '駕',    '驿': '驛',    '骀': '駘',    '骁': '驍',    '骂': '罵',    '骄': '驕',    '骅': '驊',    '骆': '駱',    '骇': '駭',    '骈': '駢',    '骊': '驪',    '骋': '騁',    '验': '驗',    '骏': '駿',    '骐': '騏',    '骑': '騎',    '骓': '騅',    '骖': '驂',    '骗': '騙',    '骘': '騭',    '骚': '騷',    '骛': '騖',    '骝': '騮',    '骞': '騫',    '骟': '騸',    '骠': '驃',    '骡': '騾',    '骤': '驟',    '骥': '驥',    '骧': '驤',    '髅': '髏',    '鬓': '鬢',    '魇': '魘',    '魉': '魎',    '鱼': '魚',    '鲁': '魯',    '鲂': '魴',    '鲆': '鮃',    '鲇': '鮎',    '鲈': '鱸',    '鲋': '鮒',    '鲍': '鮑',    '鲑': '鮭',    '鲔': '鮪',    '鲛': '鮫',    '鲜': '鮮',    '鲞': '鯗',    '鲠': '鯁',    '鲣': '鰹',    '鲤': '鯉',    '鲧': '鯀',    '鲨': '鯊',    '鲩': '鯇',    '鲫': '鯽',    '鲭': '鯖',    '鲰': '鯫',    '鲱': '鯡',    '鲲': '鯤',    '鲳': '鯧',    '鲵': '鯢',    '鲶': '鯰',    '鲷': '鯛',    '鲸': '鯨',    '鲻': '鯔',    '鲽': '鰈',    '鳃': '鰓',    '鳄': '鱷',    '鳅': '鰍',    '鳆': '鰒',    '鳇': '鰉',    '鳌': '鰲',    '鳍': '鰭',    '鳏': '鰥',    '鳔': '鰾',    '鳕': '鱈',    '鳗': '鰻',    '鳞': '鱗',    '鳟': '鱒',    '鳢': '鱧',    '鸟': '鳥',    '鸠': '鳩',    '鸡': '雞',    '鸢': '鳶',    '鸣': '鳴',    '鸥': '鷗',    '鸦': '鴉',    '鸨': '鴇',    '鸩': '鴆',    '鸪': '鴣',    '鸫': '鶇',    '鸬': '鸕',    '鸭': '鴨',    '鸯': '鴦',    '鸱': '鴟',    '鸳': '鴛',    '鸵': '鴕',    '鸷': '鷙',    '鸺': '鵂',    '鸽': '鴿',    '鸾': '鸞',    '鸿': '鴻',    '鹂': '鸝',    '鹃': '鵑',    '鹄': '鵠',    '鹅': '鵝',    '鹈': '鵜',    '鹉': '鵡',    '鹊': '鵲',    '鹎': '鵯',    '鹏': '鵬',    '鹑': '鶉',    '鹗': '鶚',    '鹘': '鶻',    '鹜': '鶩',    '鹞': '鷂',    '鹤': '鶴',    '鹦': '鸚',    '鹧': '鷓',    '鹩': '鷯',    '鹪': '鷦',    '鹫': '鷲',    '鹬': '鷸',    '鹭': '鷺',    '鹰': '鷹',    '鹳': '鸛',    '麽': '麼',    '黉': '黌',    '黩': '黷',    '黾': '黽',    '齐': '齊',    '齑': '齏',    '齿': '齒',    '龀': '齔',    '龃': '齟',    '龄': '齡',    '龆': '齠',    '龈': '齦',    '龉': '齬',    '龊': '齪',    '龋': '齲',    '龌': '齷',    '龙': '龍',    '龚': '龔',    '龛': '龕',    '龟': '龜',
  };

  /** 把文本中的缺字替换为字体包内存在的字形；无对应字形者保持原样。 */
  function toFontGlyphs(text) {
    if (text == null) return '';
    return String(text).replace(/[\u3400-\u9FFF\uF900-\uFAFF]/g, (ch) => GLYPH_MAP[ch] || ch);
  }

  /**
   * 顯示層處理：只轉換 AI 產出的發言文字，轉成字體包內確實存在的字形。
   * 使用者自己輸入的議題、背景與方案名保持原樣（內容層用思源宋體，本身字全）。
   */
  function finalizeDisplay(result) {
    if (!result || typeof result !== 'object') return result;
    (result.transcript || []).forEach((line) => {
      if (!line || typeof line !== 'object') return;
      if (line.source === 'ai') line.text = toFontGlyphs(line.text);
    });
    return result;
  }

  const VERDICTS = {
    EXECUTE: { code: 'EXECUTE', label: '决議通過', labelEn: 'RESOLUTION ADOPTED' },
    CONDITIONAL: { code: 'CONDITIONAL', label: '附条件通過', labelEn: 'ADOPTED WITH RESERVATIONS' },
    DEBATE: { code: 'DEBATE', label: '三賢人分岐', labelEn: 'MAGI DISAGREEMENT' },
    SUSPEND: { code: 'SUSPEND', label: '議題暫緩', labelEn: 'PROPOSAL SUSPENDED' }
  };

  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  function labelOf(key) {
    const found = DIMENSIONS.find((d) => d.key === key);
    return found ? found.label : key;
  }

  function hashString(text) {
    let h = 2166136261;
    const str = String(text || '');
    for (let i = 0; i < str.length; i += 1) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function pick(variants, seed) {
    return variants[seed % variants.length];
  }

  function validateInput(input) {
    const errors = [];
    if (!input || typeof input !== 'object') return { ok: false, errors: ['缺少輸入對象'] };
    const question = String(input.question || '').trim();
    if (!question) errors.push('議題不能爲空');
    if (question.length > 200) errors.push('議題不能超過 200 字');
    if (String(input.context || '').length > 2000) errors.push('背景信息不能超過 2000 字');
    if (!Array.isArray(input.options) || input.options.length < 2 || input.options.length > 4) {
      errors.push('方案数量須爲 2 至 4 个');
    } else {
      const seen = new Set();
      input.options.forEach((opt, i) => {
        if (!opt || !String(opt.label || '').trim()) errors.push(`方案 ${i + 1} 缺少名称`);
        const id = String((opt && opt.id) || `O${i + 1}`);
        if (seen.has(id)) errors.push(`方案編号重復：${id}`);
        seen.add(id);
        DIMENSIONS.forEach((d) => {
          const value = opt && opt.scores ? opt.scores[d.key] : undefined;
          if (!Number.isInteger(value) || value < 1 || value > 5) {
            errors.push(`方案 ${i + 1} 的「${d.label}」評分須爲 1 至 5 的整数`);
          }
        });
      });
    }
    return { ok: errors.length === 0, errors };
  }

  function scoreOption(advisor, scores, weightsOverride) {
    const weights = (weightsOverride && weightsOverride[advisor.id]) || advisor.weights;
    const riskWeight = Number.isFinite(weights.riskWeight) ? weights.riskWeight : advisor.riskWeight;
    let positive = 0;
    DIMENSIONS.forEach((d) => {
      if (d.key === 'risk') return;
      const w = Number.isFinite(weights[d.key]) ? weights[d.key] : advisor.weights[d.key];
      positive += w * (scores[d.key] - 3);
    });
    const riskTerm = riskWeight * (scores.risk - 3);
    return clamp(Math.round(50 + (positive - riskTerm) * 16), 0, 100);
  }

  function stanceFor(score, margin, optionCount) {
    if (score >= 62 && (optionCount === 1 || margin >= 8)) return 'APPROVE';
    if (score >= 52) return 'CONDITIONAL';
    return 'OPPOSE';
  }

  function stanceLabel(stance) {
    if (stance === 'APPROVE') return '承認';
    if (stance === 'CONDITIONAL') return '保留';
    return '否決';
  }

  function buildAdvisorResults(input, weightsOverride, scoresByAdvisor) {
    const count = input.options.length;
    return ADVISORS.map((advisor) => {
      const scores = {};
      input.options.forEach((opt) => {
        const seatScores = scoresByAdvisor && scoresByAdvisor[advisor.id]
          ? scoresByAdvisor[advisor.id][opt.id]
          : null;
        scores[opt.id] = scoreOption(advisor, seatScores || opt.scores, weightsOverride);
      });
      const ranking = input.options
        .map((opt) => ({ id: opt.id, label: opt.label, score: scores[opt.id] }))
        .sort((a, b) => b.score - a.score || input.options.findIndex((o) => o.id === a.id) - input.options.findIndex((o) => o.id === b.id));
      const top = ranking[0];
      const second = ranking[1];
      const margin = second ? top.score - second.score : top.score - 50;
      const stance = stanceFor(top.score, margin, count);
      return {
        id: advisor.id,
        name: advisor.name,
        title: advisor.title,
        domain: advisor.domain,
        color: advisor.color,
        focus: advisor.focus,
        scores,
        ranking,
        vote: {
          choiceId: top.id,
          choiceLabel: top.label,
          score: top.score,
          margin: Math.max(0, margin),
          stance,
          stanceLabel: stanceLabel(stance),
          conviction: clamp(Math.round((top.score - 50) * 1.6 + margin), 0, 100)
        }
      };
    });
  }

  function directive(advisor, result, option) {
    const s = option.scores;
    const seed = hashString(advisor.id + option.id + option.label);
    if (advisor.id === 'MELCHIOR-1') {
      return pick([
        `收益 ${s.benefit}/5，風險 ${s.risk}/5，期望差 ${((result.vote.score - 50) / 10).toFixed(1)}。`,
        `把成本与風險折進同一張表后，${option.label}的淨値爲 ${result.vote.score}/100。`,
        `按現有数据，${option.label}的風險敞口爲 ${s.risk}/5；收益項 ${s.benefit}/5 能否覆盖，需復核。`
      ], seed);
    }
    if (advisor.id === 'BALTHASAR-2') {
      return pick([
        `關系項 ${s.relation}/5，成長項 ${s.growth}/5；人不会被数字替掉。`,
        `我在意的是執行之后誰会受傷：${option.label}的關系讀数爲 ${s.relation}/5。`,
        `${option.label}帶来的人際負荷爲 ${5 - s.relation + 1}/5，安穩項 ${s.relation}/5 尚可討論。`
      ], seed);
    }
    return pick([
      `長期共振 ${s.growth}/5，直覺讀数 ${s.intuition}/5；這个方向對味。`,
      `不解釋理由，只報讀数：${option.label}的直覺項 ${s.intuition}/5。`,
      `趨勢線指向${option.label}，成長 ${s.growth}/5；錯過窗口比選錯更貴。`
    ], seed);
  }

  function buildTranscript(input, advisorResults) {
    const transcript = [];
    const byId = {};
    advisorResults.forEach((a) => { byId[a.id] = a; });
    const optionById = {};
    input.options.forEach((o) => { optionById[o.id] = o; });

    advisorResults.forEach((advisor) => {
      const option = optionById[advisor.vote.choiceId];
      const focusValue = option.scores[advisor.focus];
      const riskValue = option.scores.risk;
      let opening;
      if (focusValue >= 4) {
        opening = `以${labelOf(advisor.focus)}爲第一判据，${option.label}讀数 ${focusValue}/5，在現有約束下是可執行解。`;
      } else if (focusValue === 3) {
        opening = `${option.label}的${labelOf(advisor.focus)}爲 ${focusValue}/5，属可接受而非優選；我保留修正意見。`;
      } else {
        opening = `${option.label}的${labelOf(advisor.focus)}僅 ${focusValue}/5，本不該進入我的首選，但其余選項更差。`;
      }
      opening += riskValue >= 4
        ? ` 風險 ${riskValue}/5 已越警戒線。`
        : ` 風險 ${riskValue}/5 尚在可管理区間。`;
      transcript.push({
        round: 1,
        advisorId: advisor.id,
        speaker: advisor.name,
        color: advisor.color,
        tag: '陳述 / OPENING',
        stance: advisor.vote.stance,
        text: opening + directive(advisor, advisor, option)
      });
    });

    advisorResults.forEach((advisor) => {
      const others = advisorResults.filter((a) => a.id !== advisor.id);
      let target = others[0];
      others.forEach((a) => {
        if (a.vote.margin > target.vote.margin) target = a;
      });
      const targetOption = optionById[target.vote.choiceId];
      const targetFocusValue = targetOption.scores[advisor.focus];
      const weakKey = advisor.focus;
      let rebuttal;
      if (target.vote.choiceId === advisor.vote.choiceId) {
        rebuttal = `我確認${target.name}的判断：${targetOption.label}在我這一路也拿到 ${advisor.vote.score}/100。異議不在結論，而在執行条件。`;
      } else if (targetFocusValue <= 2) {
        rebuttal = `${target.name}把${labelOf(target.focus)}放在首位，但${targetOption.label}的${labelOf(weakKey)}只有 ${targetFocusValue}/5——這是我不能籤署的部分。`;
      } else {
        rebuttal = `${target.name}選擇${targetOption.label}的理由我讀到了；我的${labelOf(weakKey)}讀数爲 ${targetFocusValue}/5，未達放行線，建議補證据再議。`;
      }
      rebuttal += advisor.vote.stance === 'OPPOSE'
        ? ` 我的票是反對，不随多数改口。`
        : ` 我的票是${advisor.vote.stanceLabel}，附条件。`;
      transcript.push({
        round: 2,
        advisorId: advisor.id,
        speaker: advisor.name,
        color: advisor.color,
        tag: '質詢 / REBUTTAL',
        stance: advisor.vote.stance,
        text: rebuttal
      });
    });

    return transcript;
  }

  function buildVerdict(input, advisorResults) {
    const counts = {};
    advisorResults.forEach((a) => {
      counts[a.vote.choiceId] = (counts[a.vote.choiceId] || 0) + 1;
    });
    const ranked = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
    const leadingId = ranked[0];
    const leadingCount = counts[leadingId];
    const optionById = {};
    input.options.forEach((o) => { optionById[o.id] = o; });
    const allOppose = advisorResults.every((a) => a.vote.stance === 'OPPOSE');
    const approveLeading = advisorResults.filter(
      (a) => a.vote.choiceId === leadingId && a.vote.stance === 'APPROVE'
    ).length;

    let code;
    if (allOppose) code = 'SUSPEND';
    else if (leadingCount >= 2 && approveLeading >= 2) code = 'EXECUTE';
    else if (leadingCount >= 2) code = 'CONDITIONAL';
    else code = 'DEBATE';

    let chosenId = leadingId;
    if (code === 'DEBATE') {
      const averages = input.options.map((opt) => {
        const values = advisorResults.map((a) => a.scores[opt.id]);
        const avg = values.reduce((sum, v) => sum + v, 0) / values.length;
        const riskAvg = input.options.find((o) => o.id === opt.id).scores.risk;
        return { id: opt.id, avg, riskAvg };
      });
      averages.sort((a, b) => b.avg - a.avg || a.riskAvg - b.riskAvg);
      chosenId = averages[0].id;
    }
    const chosen = optionById[chosenId];
    const conditions = [];
    if (code === 'EXECUTE') {
      conditions.push('按 T+1 与 T+7 兩个節点復核實際反饋，偏离預期即重開議題。');
    } else if (code === 'CONDITIONAL') {
      conditions.push('保留票方要求的補充證据須在行動前交齊，否則不得視爲授权。');
      conditions.push('先做最小可撤回的一步，確認反饋后再擴大投入。');
    } else if (code === 'DEBATE') {
      conditions.push('三賢人未形成多数，所選方案僅爲仲裁讀数最高項，不代表共識。');
      conditions.push('建議拆分議題或間隔 24 小時重啓議事，避免在同一份材料上循環。');
    } else {
      conditions.push('当前材料不足以支持行動，補齊關鍵信息后再提交議事。');
    }
    if (chosen && chosen.scores.risk >= 4) {
      conditions.push(`最高風險維度讀数爲 ${chosen.scores.risk}/5，須預設止損条件与退出路径。`);
    }

    const details = VERDICTS[code];
    const support = advisorResults.filter((a) => a.vote.choiceId === chosenId);
    return {
      ...details,
      chosenId: chosen ? chosen.id : null,
      chosenLabel: chosen ? chosen.label : '',
      voteSummary: advisorResults.map((a) => ({
        advisorId: a.id,
        choiceId: a.vote.choiceId,
        stance: a.vote.stance,
        stanceLabel: a.vote.stanceLabel,
        score: a.vote.score
      })),
      tally: counts,
      consensus: code === 'DEBATE' || code === 'SUSPEND' ? 0 : support.length,
      confidence: clamp(
        Math.round(
          advisorResults.reduce((sum, a) => sum + a.vote.conviction, 0) / advisorResults.length
          * (code === 'DEBATE' || code === 'SUSPEND' ? 0.55 : 1)
        ), 0, 100
      ),
      rationale: code === 'EXECUTE'
        ? `三賢人中 ${support.length} 席支持${chosen ? chosen.label : '該方案'}，且達到放行線，形成多数决議。`
        : code === 'CONDITIONAL'
          ? `多数席位指向${chosen ? chosen.label : '該方案'}，但放行票不足，决議附帶保留意見。`
          : code === 'DEBATE'
            ? '三席各執一詞，未形成多数；以三套权重下的平均讀数最高的方案作爲仲裁輸出。'
            : '全部席位判定当前材料不足以放行，議題返回准備階段。',
      conditions,
      disclaimer: '本系統爲模擬議事輔助工具，輸出不構成對現實結果的保證。'
    };
  }

  function stamped(normalized) {
    const now = new Date();
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
    return {
      id: `MAGI-${stamp}-${hashString(normalized.question + normalized.options.map((o) => o.id).join('')).toString(36).slice(0, 4).toUpperCase()}`,
      createdAt: now.toISOString()
    };
  }

  function clampScore(value, fallback) {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1 || n > 5) return fallback;
    return n;
  }

  function validStance(value) {
    return value === 'APPROVE' || value === 'CONDITIONAL' || value === 'OPPOSE' ? value : null;
  }

  function normalizeInput(input) {
    return {
      question: String(input.question).trim(),
      context: String(input.context || '').trim(),
      options: input.options.map((opt, i) => ({
        id: String(opt.id || `O${i + 1}`),
        label: String(opt.label).trim(),
        scores: Object.fromEntries(DIMENSIONS.map((d) => [d.key, opt.scores[d.key]]))
      }))
    };
  }

  function assertValid(input) {
    const validation = validateInput(input);
    if (!validation.ok) {
      const err = new Error(validation.errors.join('；'));
      err.details = validation.errors;
      throw err;
    }
  }

  function runDeliberation(input, weightsOverride) {
    assertValid(input);
    const normalized = normalizeInput(input);
    const advisorResults = buildAdvisorResults(normalized, weightsOverride);
    const transcript = buildTranscript(normalized, advisorResults);
    const verdict = buildVerdict(normalized, advisorResults);
    return finalizeDisplay({
      ...stamped(normalized),
      question: normalized.question,
      context: normalized.context,
      options: normalized.options,
      advisors: advisorResults,
      transcript,
      verdict
    });
  }

  /**
   * AI 席位議事：每席独立評分与發言，由確定性引擎匯總裁决。
   * seatPayload 形如 { 'MELCHIOR-1': { scores, choiceId, stance, statement, rebuttal, conviction, source, model, error } }
   * 任一席字段缺失或越界時退回本地計算，不把異常当成 AI 成功輸出。
   */
  function runDeliberationWithAI(input, seatPayload) {
    assertValid(input);
    const normalized = normalizeInput(input);
    const payload = seatPayload && typeof seatPayload === 'object' ? seatPayload : {};
    const scoresByAdvisor = {};
    const overrides = {};

    ADVISORS.forEach((advisor) => {
      const seat = payload[advisor.id] && typeof payload[advisor.id] === 'object' ? payload[advisor.id] : {};
      const perOption = {};
      normalized.options.forEach((opt) => {
        const raw = seat.scores && seat.scores[opt.id] && typeof seat.scores[opt.id] === 'object'
          ? seat.scores[opt.id]
          : {};
        perOption[opt.id] = Object.fromEntries(DIMENSIONS.map((d) => [d.key, clampScore(raw[d.key], opt.scores[d.key])]));
      });
      scoresByAdvisor[advisor.id] = perOption;
      overrides[advisor.id] = seat;
    });

    const advisorResults = buildAdvisorResults(normalized, null, scoresByAdvisor);
    advisorResults.forEach((advisor) => {
      const seat = overrides[advisor.id];
      const knownIds = normalized.options.map((o) => o.id);
      if (knownIds.indexOf(seat.choiceId) >= 0) {
        const chosen = normalized.options.find((o) => o.id === seat.choiceId);
        advisor.vote.choiceId = chosen.id;
        advisor.vote.choiceLabel = chosen.label;
        advisor.vote.score = advisor.scores[chosen.id];
        advisor.ranking = normalized.options
          .map((o) => ({ id: o.id, label: o.label, score: advisor.scores[o.id] }))
          .sort((a, b) => b.score - a.score || knownIds.indexOf(a.id) - knownIds.indexOf(b.id));
        const top = advisor.ranking[0];
        const second = advisor.ranking[1];
        advisor.vote.margin = Math.max(0, top.score - (second ? second.score : top.score));
      }
      const stance = validStance(seat.stance);
      if (stance) {
        advisor.vote.stance = stance;
        advisor.vote.stanceLabel = stanceLabel(stance);
      }
      if (Number.isFinite(Number(seat.conviction))) {
        advisor.vote.conviction = clamp(Math.round(Number(seat.conviction)), 0, 100);
      }
      advisor.source = seat.source === 'ai' ? 'ai' : 'local';
      advisor.model = String(seat.model || '');
      advisor.error = String(seat.error || '');
    });

    const baseTranscript = buildTranscript(normalized, advisorResults);
    const transcript = baseTranscript.map((line) => {
      const seat = overrides[line.advisorId] || {};
      const key = line.round === 1 ? 'statement' : 'rebuttal';
      const text = String(seat[key] || '').trim();
      if (!text) return { ...line, source: 'local' };
      return {
        ...line,
        text: text.length > 320 ? `${text.slice(0, 320)}…` : text,
        source: seat.source === 'ai' ? 'ai' : 'local'
      };
    });

    const verdict = buildVerdict(normalized, advisorResults);
    verdict.mode = 'ai';
    verdict.sources = advisorResults.map((a) => ({
      advisorId: a.id,
      source: a.source,
      model: a.model,
      error: a.error
    }));
    verdict.degraded = advisorResults.some((a) => a.source !== 'ai');

    return finalizeDisplay({
      ...stamped(normalized),
      mode: 'ai',
      question: normalized.question,
      context: normalized.context,
      options: normalized.options,
      advisors: advisorResults,
      transcript,
      verdict
    });
  }

  /* ---------------- 議題輸入：用戶只給文字，不給評分 ---------------- */
  const TOPIC_HINTS = {
    benefit: ['收益', '收入', '钱', '成本', '机会', '资源', '客户', '订单', '薪资', '报销', '盈利', '市场', '錢', '資源', '客戶', '訂單', '薪資', '報銷', '市場'],
    risk: ['风险', '危险', '不确定', '亏损', '损失', '违约', '压力', '加班', '裁员', '停业', '波动', '依赖', '消耗', '風險', '危險', '不確定', '虧損', '損失', '違約', '壓力', '裁員', '停業', '波動', '依賴'],
    relation: ['人际', '关系', '同事', '团队', '家人', '朋友', '伴侣', '合作', '沟通', '情义', '人脉', '信任', '人際', '關系', '團隊', '伴侶', '溝通', '情義'],
    growth: ['学习', '发展', '技能', '经验', '长期', '未来', '提升', '能力', '职业', '方向', '窗口', '学習', '發展', '經驗', '長期', '職業'],
    intuition: ['直觉', '感觉', '趋势', '时机', '心里', '愿意', '兴奋', '犹豫', '共振', '本能', '想做', '不对劲', '直覺', '感覺', '趨勢', '時机', '興奮', '不對勁']
  };

  function validateTopicInput(input) {
    const errors = [];
    if (!input || typeof input !== 'object') return { ok: false, errors: ['缺少議題'] };
    const question = String(input.question || '').trim();
    if (!question) errors.push('議題不能爲空');
    if (question.length > 200) errors.push('議題不能超過 200 字');
    if (String(input.context || '').length > 2000) errors.push('背景信息不能超過 2000 字');
    if (String(input.optionsText || '').length > 2000) errors.push('候選方案不能超過 2000 字');
    return { ok: errors.length === 0, errors };
  }

  function extractOptionsFromText(text) {
    const lines = String(text || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const options = [];
    lines.forEach((line) => {
      if (options.length >= 4) return;
      const cleaned = line
        .replace(/^\s*(?:[-*•·]|\d+\s*[.、)]|[（(]?[A-Za-z0-9]+[）)]?\s*[:：]?)\s*/, '')
        .trim();
      const label = (cleaned || line).slice(0, 60);
      if (label) options.push({ id: `O${options.length + 1}`, label });
    });
    return options;
  }

  /** 本地關鍵詞啓發式：只做文本讀数，不冒充 AI 理解 */
  function heuristicScores(text) {
    const source = String(text || '');
    const scores = {};
    Object.keys(TOPIC_HINTS).forEach((key) => {
      let hits = 0;
      TOPIC_HINTS[key].forEach((word) => { if (source.indexOf(word) >= 0) hits += 1; });
      scores[key] = Math.max(1, Math.min(5, 3 + hits));
    });
    return scores;
  }

  function prepareLocalInput(input) {
    const supplied = extractOptionsFromText(input.optionsText);
    const options = supplied.length
      ? supplied
      : [
        { id: 'O1', label: '按当前方向推進' },
        { id: 'O2', label: '暫緩并補充信息' }
      ];
    return {
      question: String(input.question || '').trim(),
      context: String(input.context || '').trim(),
      options: options.map((opt) => ({
        id: opt.id,
        label: opt.label,
        scores: heuristicScores(`${input.question || ''} ${input.context || ''} ${opt.label}`)
      })),
      agendaSource: supplied.length ? 'user' : 'placeholder'
    };
  }

  function runHeuristicDeliberation(input, weightsOverride) {
    const check = validateTopicInput(input);
    if (!check.ok) {
      const err = new Error(check.errors.join('；'));
      err.details = check.errors;
      throw err;
    }
    const prepared = prepareLocalInput(input);
    const result = runDeliberation(prepared, weightsOverride);
    result.mode = 'local';
    result.agendaSource = prepared.agendaSource;
    result.verdict.disclaimer = toFontGlyphs('本地模式使用關鍵詞啓發式讀数，不含 AI 推理；議題若未提供候選方案，則使用占位方案。輸出不構成對現實結果的保證。');
    return result;
  }

  return {
    DIMENSIONS,
    ADVISORS,
    VERDICTS,
    TOPIC_HINTS,
    validateInput,
    validateTopicInput,
    GLYPH_MAP,
    toFontGlyphs,
    extractOptionsFromText,
    heuristicScores,
    prepareLocalInput,
    scoreOption,
    runDeliberation,
    runDeliberationWithAI,
    runHeuristicDeliberation
  };
});
