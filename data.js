(function () {
  const BUILTIN_SVGS = {
    parabola: `<svg viewBox="0 0 320 175" xmlns="http://www.w3.org/2000/svg">
      <line x1="25" y1="125" x2="295" y2="125" stroke="#94a3b8" stroke-width="1.5"/>
      <polygon points="295,125 287,121 287,129" fill="#94a3b8"/>
      <line x1="160" y1="162" x2="160" y2="18" stroke="#94a3b8" stroke-width="1.5"/>
      <polygon points="160,18 156,26 164,26" fill="#94a3b8"/>
      <path d="M 72 28 Q 160 225 248 28" fill="none" stroke="#38bdf8" stroke-width="2.6"/>
      <line x1="160" y1="25" x2="160" y2="155" stroke="#f59e0b" stroke-width="1.2" stroke-dasharray="4,4"/>
      <circle cx="111" cy="125" r="4" fill="#10b981"/>
      <circle cx="209" cy="125" r="4" fill="#10b981"/>
      <circle cx="160" cy="127" r="3.5" fill="#f59e0b"/>
      <text x="288" y="142" fill="#cbd5e1" font-size="13">x</text>
      <text x="168" y="26" fill="#cbd5e1" font-size="13">y</text>
      <text x="98" y="144" fill="#34d399" font-size="12">x₁</text>
      <text x="206" y="144" fill="#34d399" font-size="12">x₂</text>
      <text x="168" y="156" fill="#fbbf24" font-size="11">对称轴 x=-b/2a</text>
    </svg>`,

    incline: `<svg viewBox="0 0 320 175" xmlns="http://www.w3.org/2000/svg">
      <polygon points="35,152 275,152 275,45" fill="rgba(56,189,248,0.12)" stroke="#64748b" stroke-width="1.8"/>
      <g transform="translate(168,93) rotate(-24)">
        <rect x="-24" y="-26" width="48" height="26" rx="3" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
        <text x="-7" y="-8" fill="#f8fafc" font-size="13">m</text>
        <line x1="0" y1="-13" x2="0" y2="-62" stroke="#34d399" stroke-width="2.2"/>
        <polygon points="0,-66 -4,-57 4,-57" fill="#34d399"/>
        <text x="7" y="-54" fill="#34d399" font-size="12">N</text>
        <line x1="0" y1="-13" x2="48" y2="-13" stroke="#f59e0b" stroke-width="2.2"/>
        <polygon points="52,-13 43,-17 43,-9" fill="#f59e0b"/>
        <text x="34" y="-20" fill="#fbbf24" font-size="12">f</text>
      </g>
      <line x1="163" y1="81" x2="163" y2="145" stroke="#f43f5e" stroke-width="2.2"/>
      <polygon points="163,149 159,140 167,140" fill="#f43f5e"/>
      <text x="170" y="143" fill="#fda4af" font-size="12">mg</text>
      <text x="82" y="145" fill="#cbd5e1" font-size="13">θ</text>
    </svg>`,

    galvanic: `<svg viewBox="0 0 320 175" xmlns="http://www.w3.org/2000/svg">
      <rect x="38" y="65" width="96" height="92" rx="4" fill="rgba(56,189,248,0.12)" stroke="#94a3b8" stroke-width="1.8"/>
      <rect x="186" y="65" width="96" height="92" rx="4" fill="rgba(16,185,129,0.12)" stroke="#94a3b8" stroke-width="1.8"/>
      <rect x="64" y="45" width="14" height="86" fill="#cbd5e1" rx="2"/>
      <rect x="242" y="45" width="14" height="86" fill="#f59e0b" rx="2"/>
      <path d="M 71 45 V 22 H 249 V 45" fill="none" stroke="#38bdf8" stroke-width="2.2"/>
      <circle cx="160" cy="22" r="12" fill="#0f172a" stroke="#38bdf8" stroke-width="2"/>
      <text x="155" y="26" fill="#7dd3fc" font-size="12">A</text>
      <path d="M 116 92 V 56 H 204 V 92" fill="none" stroke="#a78bfa" stroke-width="8" stroke-linecap="round"/>
      <text x="148" y="50" fill="#ddd6fe" font-size="11">盐桥</text>
      <text x="48" y="148" fill="#bae6fd" font-size="11">ZnSO₄</text>
      <text x="200" y="148" fill="#a7f3d0" font-size="11">CuSO₄</text>
      <text x="54" y="40" fill="#f8fafc" font-size="11">Zn(-)</text>
      <text x="234" y="40" fill="#fde68a" font-size="11">Cu(+)</text>
      <text x="108" y="16" fill="#34d399" font-size="11">e⁻ →</text>
    </svg>`,

    thermal: `<svg viewBox="0 0 320 175" xmlns="http://www.w3.org/2000/svg">
      <line x1="20" y1="145" x2="300" y2="145" stroke="#64748b" stroke-width="2"/>
      <rect x="48" y="145" width="84" height="18" fill="rgba(244,63,94,0.28)"/>
      <rect x="188" y="145" width="84" height="18" fill="rgba(56,189,248,0.28)"/>
      <text x="72" y="158" fill="#fda4af" font-size="11">受热(低压)</text>
      <text x="206" y="158" fill="#7dd3fc" font-size="11">遇冷(高压)</text>
      <path d="M 90 135 V 42" stroke="#f43f5e" stroke-width="2.4"/>
      <polygon points="90,36 85,46 95,46" fill="#f43f5e"/>
      <path d="M 230 40 V 133" stroke="#38bdf8" stroke-width="2.4"/>
      <polygon points="230,139 225,129 235,129" fill="#38bdf8"/>
      <path d="M 102 36 H 218" stroke="#f59e0b" stroke-width="2.2"/>
      <polygon points="224,36 214,31 214,41" fill="#f59e0b"/>
      <path d="M 218 134 H 102" stroke="#10b981" stroke-width="2.2"/>
      <polygon points="96,134 106,129 106,139" fill="#10b981"/>
      <text x="74" y="28" fill="#fbbf24" font-size="11">高空高压</text>
      <text x="210" y="28" fill="#94a3b8" font-size="11">高空低压</text>
      <text x="142" y="128" fill="#34d399" font-size="11">近地面风</text>
    </svg>`,

    triangle: `<svg viewBox="0 0 320 175" xmlns="http://www.w3.org/2000/svg">
      <polygon points="55,145 255,145 255,35" fill="rgba(56,189,248,0.1)" stroke="#38bdf8" stroke-width="2.2"/>
      <polyline points="240,145 240,130 255,130" fill="none" stroke="#10b981" stroke-width="1.8"/>
      <text x="150" y="162" fill="#cbd5e1" font-size="13">b (邻边)</text>
      <text x="263" y="96" fill="#cbd5e1" font-size="13">a (对边)</text>
      <text x="128" y="82" fill="#fbbf24" font-size="13">c (斜边)</text>
      <text x="86" y="138" fill="#34d399" font-size="13">α</text>
    </svg>`
  };

  const SVG_TEMPLATES = [
    { name: '选择理科 SVG 模板...', code: '' },
    { name: '数学：二次函数抛物线', code: BUILTIN_SVGS.parabola },
    { name: '数学：直角三角形三角函数', code: BUILTIN_SVGS.triangle },
    { name: '物理：斜面受力分析', code: BUILTIN_SVGS.incline },
    { name: '化学：铜锌原电池装置', code: BUILTIN_SVGS.galvanic },
    { name: '地理：热力环流示意图', code: BUILTIN_SVGS.thermal },
    {
      name: '物理：串联基础电路',
      code: `<svg viewBox="0 0 320 175" xmlns="http://www.w3.org/2000/svg"><rect x="45" y="32" width="230" height="110" rx="4" fill="none" stroke="#38bdf8" stroke-width="2"/><rect x="125" y="22" width="66" height="20" fill="#1e293b" stroke="#f59e0b" stroke-width="2"/><text x="150" y="36" fill="#fde68a" font-size="12">R</text><circle cx="160" cy="142" r="14" fill="#0f172a" stroke="#10b981" stroke-width="2"/><text x="155" y="146" fill="#34d399" font-size="12">E</text></svg>`
    },
    {
      name: '数学：空白直角坐标系',
      code: `<svg viewBox="0 0 320 175" xmlns="http://www.w3.org/2000/svg"><line x1="25" y1="90" x2="295" y2="90" stroke="#94a3b8" stroke-width="1.6"/><polygon points="295,90 287,86 287,94" fill="#94a3b8"/><line x1="160" y1="160" x2="160" y2="18" stroke="#94a3b8" stroke-width="1.6"/><polygon points="160,18 156,26 164,26" fill="#94a3b8"/><text x="288" y="106" fill="#cbd5e1" font-size="12">x</text><text x="167" y="25" fill="#cbd5e1" font-size="12">y</text><text x="165" y="104" fill="#94a3b8" font-size="11">O</text></svg>`
    }
  ];

  const DEFAULT_SUBJECTS = ['数学', '物理', '化学', '地理', '英语', '语文'];

  const DEFAULT_CHAPTERS = {
    '数学': ['函数与方程', '三角函数', '数列与不等式'],
    '物理': ['力学与受力', '电磁学'],
    '化学': ['电化学', '元素与反应'],
    '地理': ['大气环流', '地球运动'],
    '英语': ['核心句型', '高频词汇'],
    '语文': ['文言实词', '古诗文默写']
  };

  const DEFAULT_ITEMS = [
    {
      id: 'm1',
      subject: '数学',
      chapter: '函数与方程',
      type: 'knowledge',
      question: '写出一般一元二次方程 $ax^2 + bx + c = 0\\ (a \\neq 0)$ 的求根公式及判别式条件。',
      answer: '$$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$',
      steps: [
        '判别式定义为 $\\Delta = b^2 - 4ac$。',
        '当 $\\Delta > 0$ 时，方程有两个不相等的实数根。',
        '当 $\\Delta = 0$ 时，方程有两个相等的实数根 $x_1 = x_2 = -\\frac{b}{2a}$。',
        '当 $\\Delta < 0$ 时，方程在实数范围内无实根。'
      ],
      svg: BUILTIN_SVGS.parabola,
      svgSlot: 'answer',
      svgInvert: false
    },
    {
      id: 'm2',
      subject: '数学',
      chapter: '三角函数',
      type: 'question',
      question: '已知 $\\sin\\alpha = \\frac{3}{5}$ 且 $\\alpha \\in \\left(\\frac{\\pi}{2}, \\pi\\right)$，求 $\\cos\\alpha$ 与 $\\tan\\alpha$ 的值。',
      answer: '$\\cos\\alpha = -\\frac{4}{5}$， $\\tan\\alpha = -\\frac{3}{4}$',
      steps: [
        '利用同角基本关系 $\\sin^2\\alpha + \\cos^2\\alpha = 1$，得 $|\\cos\\alpha| = \\frac{4}{5}$。',
        '由 $\\alpha$ 在第二象限，余弦为负，故 $\\cos\\alpha = -\\frac{4}{5}$。',
        '$\\tan\\alpha = \\frac{\\sin\\alpha}{\\cos\\alpha} = -\\frac{3}{4}$。'
      ],
      svg: BUILTIN_SVGS.triangle,
      svgSlot: 'answer',
      svgInvert: false
    },
    {
      id: 'p1',
      subject: '物理',
      chapter: '力学与受力',
      type: 'question',
      question: '质量为 $m$ 的物块沿倾角为 $\\theta$ 的粗糙斜面匀速下滑，求斜面支持力 $N$ 与动摩擦因数 $\\mu$。',
      answer: '$N = mg\\cos\\theta$， $\\mu = \\tan\\theta$',
      steps: [
        '沿斜面与垂直斜面建立直角坐标系分解重力。',
        '垂直斜面方向平衡：$N = mg\\cos\\theta$。',
        '沿斜面方向匀速平衡：$f = mg\\sin\\theta$，又 $f = \\mu N$，解得 $\\mu = \\tan\\theta$。'
      ],
      svg: BUILTIN_SVGS.incline,
      svgSlot: 'answer',
      svgInvert: false
    },
    {
      id: 'c1',
      subject: '化学',
      chapter: '电化学',
      type: 'knowledge',
      question: '写出铜锌原电池（含盐桥）的正负极反应式及电子流向。',
      answer: '负极：$\\text{Zn} - 2e^- = \\text{Zn}^{2+}$；正极：$\\text{Cu}^{2+} + 2e^- = \\text{Cu}$',
      steps: [
        '较活泼金属 $\\text{Zn}$ 作负极，发生氧化反应失去电子。',
        '外电路中电子由负极（$\\text{Zn}$）经导线流向正极（$\\text{Cu}$）。',
        '盐桥中阴离子移向负极区，阳离子移向正极区以维持电中性。'
      ],
      svg: BUILTIN_SVGS.galvanic,
      svgSlot: 'answer',
      svgInvert: false
    },
    {
      id: 'g1',
      subject: '地理',
      chapter: '大气环流',
      type: 'knowledge',
      question: '简述热力环流的形成过程及近地面气压与气温的对应规律。',
      answer: '近地面：受热形成低压（气流上升），遇冷形成高压（气流下沉）。',
      steps: [
        '地面冷热不均引起空气垂直运动：热处上升，冷处下沉。',
        '同一水平面产生气压差：高空形成高压（热处上空）与低压（冷处上空）。',
        '水平气压梯度力驱使空气由高压流向低压，形成闭合环流。'
      ],
      svg: BUILTIN_SVGS.thermal,
      svgSlot: 'answer',
      svgInvert: false
    },
    {
      id: 'g2',
      subject: '地理',
      chapter: '地球运动',
      type: 'question',
      question: '当北京时间（东八区）为 12 月 25 日 15:00 时，伦敦（中时区）和纽约（西五区）的区时分别是多少？',
      answer: '伦敦：12 月 25 日 07:00；纽约：12 月 25 日 02:00。',
      steps: [
        '区时计算口诀：“同区相减，异区相加；东加西减”。',
        '东八区与中时区相差 $8 - 0 = 8$ 小时，伦敦在西侧：$15:00 - 8 = 07:00$。',
        '东八区与西五区相差 $8 + 5 = 13$ 小时，纽约在西侧：$15:00 - 13 = 02:00$。'
      ],
      svg: '',
      svgSlot: 'answer',
      svgInvert: false
    },
    {
      id: 'e1',
      subject: '英语',
      chapter: '核心句型',
      type: 'knowledge',
      question: '区分并造句：not only ... but also ... 位于句首时的倒装规则。',
      answer: '前倒后不倒：Not only + 助动词/情态动词 + 主语 + 动词原形, but also + 正常语序。',
      steps: [
        '例句：Not only did he finish the task, but he also helped his classmates.',
        '注意：只有连接两个完整分句且 Not only 置于句首时才触发部分倒装。',
        '若仅连接两个主语，则遵循就近原则，不倒装。'
      ],
      svg: '',
      svgSlot: 'answer',
      svgInvert: false
    },
    {
      id: 'cn1',
      subject: '语文',
      chapter: '文言实词',
      type: 'knowledge',
      question: '解释文言实词“属”在下列句子中的含义：①属予作文以记之 ②良田美池桑竹之属',
      answer: '①通“嘱”，嘱托；②类。',
      steps: [
        '“属予作文以记之”出自《岳阳楼记》，读 zhǔ，通“嘱”，意为嘱托。',
        '“良田美池桑竹之属”出自《桃花源记》，读 shǔ，意为“类、一类”。',
        '拓展：“神情与苏、黄不属”中“属”意为“相类似”。'
      ],
      svg: '',
      svgSlot: 'answer',
      svgInvert: false
    }
  ];

  window.FLASHCARD_DATA = {
    BUILTIN_SVGS,
    SVG_TEMPLATES,
    DEFAULT_SUBJECTS,
    DEFAULT_CHAPTERS,
    DEFAULT_ITEMS
  };
})();
