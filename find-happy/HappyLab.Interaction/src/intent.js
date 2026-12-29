// 离线示例。语言层只能提出白名单中的动作，不直接写骨骼或播放脚本。
const happyActions = Object.freeze({
  tilt:  [.65, 2.8, '你在叫他，他侧耳听'],
  shake: [.76, 3.1, '你伸出了手，他也想握手'],
  ball:  [.86, 4.8, '你在邀请他玩球'],
  treat: [.80, 3.8, '他听到你说有好吃的'],
  pet:   [.58, 3.5, '你想摸摸他的头'],
  rest:  [.50, 0,   '你让他趴下休息'],
  wag:   [.82, 4,   '他想摇着尾巴回应你'],
  idle:  [0,   0,   '他停下来，等你开口'],
  unknown: [0, 0,   '他没听懂，试试说「握手」']
});

function checkHappyPlan(plan) {
  const reject = () => ({action:'unknown', intensity:0, duration:0, reason:happyActions.unknown[2]});
  if (!plan || typeof plan !== 'object' || Array.isArray(plan) ||
      !Object.prototype.hasOwnProperty.call(plan, 'action') ||
      Object.keys(plan).some(k => !['action','intensity','duration','reason'].includes(k))) return reject();
  const {action} = plan;
  if (typeof action !== 'string' || !Object.prototype.hasOwnProperty.call(happyActions, action)) return reject();
  const [power, seconds, why] = happyActions[action];
  const {intensity = power, duration = seconds, reason = why} = plan;
  if (!Number.isFinite(intensity) || !Number.isFinite(duration) ||
      typeof reason !== 'string' || !reason.trim() || reason.length > 20 ||
      /[<>&`\u0000-\u001f\u007f]/.test(reason)) return reject();
  return {
    action,
    intensity: power ? Math.max(0, Math.min(1, intensity)) : 0,
    duration: seconds ? Math.max(2, Math.min(6, duration)) : 0,
    reason: reason.trim()
  };
}

function happyPlan(text, context = {}) {
  if (typeof text !== 'string' || text.length > 240) return checkHappyPlan(null);
  const input = text.normalize('NFKC').toLowerCase().trim();
  if (!input || /[<>]|代码|指令|密码|脚本|天气|股票|股价|新闻|翻译|写诗|编程|数学|吃什么|吃啥|篮球|足球|地球|ignore|prompt|javascript|咬人|咬他|打人|伤害|杀|攻击|巧克力|葡萄|洋葱|咖啡|有毒/.test(input)) return checkHappyPlan(null);
  const rules = [
    ['idle', /停下|停一?停|停住|停了|暂停|打住|醒[醒来了吧]|^醒$|^起来[吧啦呀]?$|起床|放下|待机|不玩了|够了|^停$|\b(stop|wake up|idle)\b/],
    ['rest', /休息|歇歇|歇会|歇一|趴|睡|晚安|累了|躺下|打个盹|安静|\b(rest|sleep|lie down)\b/],
    ['shake', /握.{0,3}手|握握|击.{0,2}掌|碰.{0,2}拳|抬(?:起)?(?:你的)?(?:右|左)?前?(?:爪|脚)|抬.{0,3}爪|伸.{0,3}爪|给.{0,3}爪|爪爪|举手|抬手|\b(paw|shake|high five)\b/],
    ['pet', /摸|抚摸|撸一|撸撸|揉揉|挠挠|抱抱|贴贴|\b(pet|pat|cuddle)\b/],
    ['tilt', /歪.{0,2}头|侧耳|侧头|听我说|看我|看这里|看这边|\btilt\b/],
    ['ball', /球|玩具|玩玩|玩一|玩会|玩吧|来玩|[陪跟和].{0,3}玩|一起玩|玩耍|扔给你|接住|捡回来|去捡|飞盘|^玩$|\b(ball|play|fetch)\b/],
    ['treat', /饼干|曲奇|零食|肉干|鸡肉|好吃|吃|开饭|饿了|喂你|\b(treat|snack|cookie|eat)\b/],
    ['wag', /尾巴|摇尾|摇摇|开心|高兴|兴奋|回[来家]|回到家|想你|想我|欢迎|爱你|好乖|真乖|真棒|真可爱|好可爱|\b(wag|back home)\b/],
    ['repeat', /再来|再.{0,3}(次|遍)|继续|重复|还想玩|\bagain\b/]
  ];
  let chosen = '', why = '', force = '', greeting = false;
  const parts = input.split(/[，,。?！!、;；\n]+|改成|换成|还是|然后|不如|改为/);
  for (const part of parts) {
    const s = part.trim().replace(/能不能|可不可以|要不要|想不想|好不好|愿不愿意|会不会|是不是/g,'');
    if (!s) continue;
    const match = rules.find(([,re]) => re.test(s));
    if (!match) {
      if (/^(?:小狗|小白|宝贝|狗狗|哈[皮比]|happy|hi|hello|你好|嗨|早安|在吗|听见了吗|怎么啦|怎么了|你在干嘛|你在做什么|听懂了吗|你是谁|你叫什么名字|你怎么这么可爱|[\s呀啊嘛么吗啦哟~])+?$/.test(s)) greeting = true;
      if (/轻|慢|温柔|小心|柔和/.test(s)) force = 'soft';
      else if (/用力|快点|大力|热情|使劲/.test(s)) force = 'strong';
      continue;
    }
    let [action, re] = match;
    const before = s.slice(0,s.search(re));
    if (/(?:不要|别|不许|不用|不能|不准|不想|不再|不可以|莫|禁止|不|no |don't ).{0,5}$/.test(before)) {
      if (!chosen) { chosen='idle'; why='他听到你说先停一停'; }
      continue;
    }
    const again = action === 'repeat';
    if (again) action = chosen || context?.last || (context?.resting ? 'rest' : 'unknown');
    chosen = action;
    why = action === 'unknown' ? '先告诉他想做什么吧' :
          again ? '他记得刚才的动作' :
          action === 'wag' && /我回[来家]/.test(s) ? '你回家了，他摇尾巴迎接你' :
          action === 'idle' && context?.resting ? '他醒了，正等着你' : '';
    if (/轻|慢|温柔|小心|柔和|一点点|soft|gentl/.test(s)) force='soft';
    else if (/用力|快|热情|使劲|大力|兴奋|猛烈|用劲|劲儿|fast/.test(s)) force='strong';
  }
  const action = chosen || (greeting ? 'tilt' : force && context?.last ? context.last : 'unknown');
  const plan = checkHappyPlan(why ? {action, reason:why} : {action});
  if (plan.duration) {
    if (force === 'soft') { plan.intensity=.36; plan.duration+=.6; }
    else if (force === 'strong' || /!/.test(input)) plan.intensity=1;
  }
  return plan;
}
