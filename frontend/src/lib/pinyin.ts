/**
 * 拼音回退：英文界面缺少英文名或英文术语时，用拼音替代中文，避免中英混排。
 *
 * 两条路径：
 * 1. 实体 ID 本身就是稳定的拼音 slug（如 cao-quan-bei → "Cao Quan Bei"），
 *    标题缺英文时优先用它，覆盖作品、实物、人物、地点与笔记；
 * 2. 单语术语（书体、朝代修饰、事件类型、书名等）走常用字拼音表，
 *    未收录的汉字原样保留，避免吞字。
 *
 * 这里只做转写，不做翻译；常见词仍由 labels.ts 中的英文字典优先处理。
 */

/** 实体 ID 的常见类型前缀；去掉后剩余拼音才是名称。 */
const GENERIC_PREFIXES = new Set([
  "work",
  "works",
  "person",
  "people",
  "place",
  "places",
  "object",
  "objects",
  "obj",
  "note",
  "notes",
  "event",
  "media",
  "source",
  "src",
  "stele",
  "rubbing",
  "dynasty",
  "guide",
  "claim",
  "relation",
]);

/** 拼音 slug → 首字母大写的可读名称；纯编号 ID（如 work-001）保留类型前缀。 */
export function pinyinFromId(id?: string | null): string {
  if (!id) return "";
  const tokens = id
    .trim()
    .split(/[-_\s]+/)
    .filter(Boolean);
  if (tokens.length === 0) return "";
  let start = 0;
  const first = tokens[0].toLowerCase();
  const restHasWord = tokens.slice(1).some((token) => /[a-z]/i.test(token));
  if (tokens.length > 1 && GENERIC_PREFIXES.has(first) && restHasWord) start = 1;
  return tokens
    .slice(start)
    .map((token) => token.charAt(0).toUpperCase() + token.slice(1).toLowerCase())
    .join(" ");
}

/** 是否包含中日韩统一表意文字（含扩展 A 与兼容区）。 */
export function hasCjk(text: string): boolean {
  return /[\u3400-\u9fff\uf900-\ufaff]/.test(text);
}

/**
 * 常用字拼音表（无声调）。覆盖朝代、年号、书体、碑帖名、人物、地名与
 * 文献出版常用字；未收录的字保留原样。
 */
const PINYIN_ENTRIES = `
先:xian 秦:qin 西:xi 东:dong 汉:han 三:san 国:guo 晋:jin 南:nan 北:bei 朝:chao 隋:sui 唐:tang 五:wu 代:dai 宋:song 元:yuan 明:ming 清:qing 民:min 现:xian 当:dang 魏:wei 蜀:shu 吴:wu 周:zhou 春:chun 秋:qiu 战:zhan 夏:xia 商:shang 初:chu 早:zao 中:zhong 晚:wan 末:mo 期:qi 叶:ye 年:nian 约:yue 公:gong 前:qian 后:hou 世:shi 纪:ji 共:gong 和:he 时:shi 两:liang 六:liu 十:shi 四:si 八:ba 九:jiu 七:qi 二:er 一:yi 零:ling 百:bai 千:qian 万:wan 零:ling
篆:zhuan 隶:li 楷:kai 行:xing 草:cao 碑:bei 帖:tie 金:jin 文:wen 甲:jia 骨:gu 大:da 小:xiao 章:zhang 今:jin 狂:kuang 分:fen 书:shu 体:ti 石:shi 刻:ke 墨:mo 迹:ji 稿:gao 本:ben 拓:tuo 片:pian 摩:mo 崖:ya 铜:tong 器:qi 铭:ming 题:ti 跋:ba 款:kuan 识:shi 印:yin 纸:zhi 临:lin 摹:mo 仿:fang 写:xie 法:fa 画:hua 字:zi 榜:bang 匾:bian 简:jian 帛:bo 竹:zhu 鸟:niao 虫:chong 鱼:yu 兽:shou 纹:wen 饰:shi 漆:qi 瘦:shou
出:chu 土:tu 发:fa 现:xian 入:ru 藏:cang 迁:qian 移:yi 著:zhu 录:lu 损:sun 毁:hui 佚:yi 失:shi 存:cun 原:yuan 址:zhi 保:bao 最:zui 地:di 点:dian 馆:guan 待:dai 考:kao 征:zheng 集:ji 购:gou 买:mai 捐:juan 赠:zeng 重:chong 翻:fan 制:zhi 展:zhan 盗:dao 掘:jue 置:zhi 修:xiu 缮:shan 坏:huai 散:san 复:fu 补:bu 配:pei 拨:bo 交:jiao 收:shou 获:huo 得:de 寻:xun 访:fang 布:bu 见:jian 于:yu 在:zai 由:you 从:cong 至:zhi 到:dao
陕:shan 林:lin 博:bo 物:wu 曲:qu 阜:fu 孔:kong 庙:miao 泰:tai 岱:dai 洛:luo 阳:yang 龙:long 门:men 窟:ku 敦:dun 煌:huang 莫:mo 高:gao 京:jing 故:gu 宫:gong 台:tai 湾:wan 香:xiang 港:gang 澳:ao 上:shang 海:hai 天:tian 津:jin 庆:qing 河:he 山:shan 江:jiang 苏:su 浙:zhe 徽:hui 福:fu 建:jian 湖:hu 广:guang 川:chuan 贵:gui 州:zhou 云:yun 甘:gan 肃:su 青:qing 宁:ning 新:xin 疆:jiang 内:nei 蒙:meng 古:gu 辽:liao 吉:ji 黑:hei 维:wei 吾:wu 尔:er 族:zu 自:zi 治:zhi 区:qu 省:sheng 市:shi 县:xian 镇:zhen 村:cun 城:cheng 开:kai 封:feng 杭:hang 成:cheng 都:du 泉:quan 水:shui 太:tai 同:tong 郑:zheng 武:wu 沙:sha 济:ji 岛:dao 沈:shen 桂:gui 扬:yang 绍:shao 兴:xing 波:bo 温:wen 厦:xia 昆:kun 兰:lan 银:yin 乌:wu 鲁:lu 木:mu 齐:qi 拉:la 萨:sa 呼:hu 浩:hao 特:te 哈:ha 滨:bin 家:jia 庄:zhuang 合:he 肥:fei 昌:chang 长:chang 圳:zhen 珠:zhu 佛:fo 莞:guan 惠:hui 汕:shan 头:tou 潮:chao 梅:mei 韶:shao 关:guan 肇:zhao 湛:zhan 茂:mao 名:ming 远:yuan 揭:jie 深:shen 口:kou 柳:liu 郃:he 华:hua 阴:yin 潼:tong 函:han 谷:gu 咸:xian 宝:bao 鸡:ji 榆:yu 延:yan 渭:wei 商:shang 绥:sui 德:de 神:shen 府:fu 靖:jing 宣:xuan 威:wei 腾:teng 冲:chong 丽:li 理:li 楚:chu 雄:xiong 昭:zhao 通:tong 红:hong 畴:chou 马:ma 砚:yan 丘:qiu 濮:pu 乡:xiang 焦:jiao 作:zuo 鹤:he 壁:bi
王:wang 李:li 张:zhang 刘:liu 陈:chen 杨:yang 黄:huang 赵:zhao 徐:xu 孙:sun 朱:zhu 胡:hu 郭:guo 何:he 罗:luo 梁:liang 谢:xie 许:xu 韩:han 冯:feng 邓:deng 曹:cao 彭:peng 曾:zeng 肖:xiao 田:tian 董:dong 袁:yuan 潘:pan 于:yu 蒋:jiang 蔡:cai 余:yu 杜:du 程:cheng 吕:lv 丁:ding 任:ren 姚:yao 卢:lu 姜:jiang 崔:cui 钟:zhong 谭:tan 陆:lu 汪:wang 范:fan 廖:liao 贾:jia 韦:wei 付:fu 方:fang 白:bai 邹:zou 孟:meng 熊:xiong 秦:qin 邱:qiu 尹:yin 薛:xue 闫:yan 段:duan 雷:lei 侯:hou 史:shi 陶:tao 黎:li 贺:he 顾:gu 毛:mao 郝:hao 龚:gong 邵:shao 钱:qian 严:yan 覃:tan 戴:dai 向:xiang 汤:tang 常:chang 康:kang 易:yi 乔:qiao 赖:lai 庞:pang 樊:fan 殷:yin 施:shi 洪:hong 翟:zhai 颜:yan 柳:liu 欧:ou 褚:chu 虞:yu 稷:ji 繇:yao 卫:wei 铄:shuo 羲:xi 之:zhi 献:xian 询:xun 遂:sui 良:liang 冰:bing 怀:huai 素:su 旭:xu 真:zhen 卿:qing 诚:cheng 悬:xuan 权:quan 辙:zhe 轼:shi 庭:ting 坚:jian 芾:fu 襄:xiang 頫:fu 其:qi 徵:zheng 允:yun 铎:duo 傅:fu 墉:yong 如:ru 秉:bing 绶:shou 基:ji 硕:shuo 启:qi 功:gong 默:mo 右:you 逸:yi 少:shao 伯:bo 喈:jie 景:jing 完:wan 仲:zhong 叔:shu 季:ji 子:zi 舆:yu 瑾:jin 玄:xuan 翼:yi 升:sheng 圣:sheng 师:shi 帝:di 教:jiao 序:xu 记:ji 侄:zhi 寒:han 食:shi 诗:shi 论:lun 多:duo 塔:ta 策:ce 军:jun 秘:mi 赋:fu 松:song 风:feng 阁:ge 苕:tiao 溪:xi 麓:lu 寺:si 麾:hui 将:jiang 峄:yi 颂:song 乙:yi 瑛:ying 晨:chen 礼:li 狭:xia 鲜:xian 璜:huang 衡:heng 宙:zhou 固:gu 熹:xi 平:ping 经:jing 正:zheng 始:shi 谶:chen 爨:cuan 猛:meng 思:si 瘗:yi 眼:yan 灵:ling 生:sheng 表:biao 赞:zan 箴:zhen 释:shi 校:jiao 注:zhu 译:yi 版:ban 社:she 局:ju 务:wu 联:lian 报:bao 刊:kan 学:xue 术:shu 汇:hui 编:bian 萃:cui 要:yao 义:yi 精:jing 选:xuan 品:pin 历:li 院:yuan 图:tu 著:zhu 辞:ci 研:yan 究:jiu 所:suo 刷:shua 览:lan 部:bu 资:zi 料:liao 全:quan 通:tong 续:xu 遗:yi 订:ding 增:zeng 卷:juan 册:ce 页:ye 第:di 号:hao 月:yue 日:ri 次:ci 店:dian 团:tuan 有:you 限:xian 司:si
美:mei 秀:xiu 英:ying 俊:jun 杰:jie 伟:wei 强:qiang 顺:shun 隆:long 盛:sheng 荣:rong 富:fu 贵:gui 寿:shou 健:jian 乐:le 喜:xi 祥:xiang 瑞:rui 凤:feng 虎:hu 柏:bai 菊:ju 荷:he 莲:lian 霞:xia 雨:yu 雪:xue 星:xing 辰:chen 森:sen 峰:feng 岭:ling 岩:yan 洞:dong 桥:qiao 亭:ting 楼:lou 殿:dian 堂:tang 斋:zhai 轩:xuan 园:yuan 里:li 坊:fang 街:jie 巷:xiang 渡:du 洲:zhou 屿:yu 浦:pu 塘:tang 堰:yan 渠:qu 陂:bei 堤:di 坝:ba
`.trim();

const PINYIN = new Map<string, string>();
for (const entry of PINYIN_ENTRIES.split(/\s+/)) {
  const [char, syllable] = entry.split(":");
  if (char && syllable && !PINYIN.has(char)) PINYIN.set(char, syllable);
}

/**
 * 中文文本 → 无声调拼音，每个汉字一个音节并按首字母大写。
 * 非汉字片段（拉丁字母、数字）原样保留；未收录的汉字保留原字。
 */
export function toPinyin(text: string): string {
  if (!text) return "";
  const tokens: string[] = [];
  let word = "";
  const flush = () => {
    if (word) {
      tokens.push(word);
      word = "";
    }
  };
  for (const char of text) {
    if (hasCjk(char)) {
      const syllable = PINYIN.get(char);
      if (syllable) {
        flush();
        tokens.push(syllable);
      } else {
        word += char;
      }
    } else if (/[A-Za-z0-9]/.test(char)) {
      word += char;
    } else {
      flush();
    }
  }
  flush();
  return tokens
    .map((token) => (hasCjk(token) ? token : token.charAt(0).toUpperCase() + token.slice(1)))
    .join(" ");
}
