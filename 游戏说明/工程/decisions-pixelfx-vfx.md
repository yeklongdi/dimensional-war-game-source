# 决策记录：战棋像素特效升级（`patch-gg/pixelfx` 方案 B）

> 日期：2026-11-29｜适用范围：`次元战争代码/src/game/ui/` 战棋表现层｜规则层、剧情正文与存档格式不变。

## 已确认结论与理由

1. **采用方案 B（实时程序化双缓冲像素引擎），不引入运行时依赖**
   - **理由**：符合项目铁律（零运行时 npm 依赖、TypeScript `strict: true`、单文件 ≤ 400 行、不用 Pixi/Phaser）。通过自研本地化的 `color` + `light` 双缓冲与 120Hz 固定子步长粒子模拟，可在任意起止坐标与任意距离下保持像素颗粒均匀，无贴图拉伸变形，并支持动态换色与确定性随机形态。
2. **像素密度采用 2× 精细像素**
   - **理由**：经 2× / 3× / 4× 原版实机并排对比，浮现战斗小人（`hero-poses.png` / `black-poses.png`）本身为 `64×64` 像素精灵按 `80×80` 关闭平滑绘制，2× 缓冲（标准 `672×564` 逻辑画布对应 `336×282` 离屏缓冲）在颗粒度上与浮现小人最自然契合，兼顾清晰细节与流畅帧率。
3. **首期采用全量精选映射（14 个核心原型 + 11 元素动态色板）**
   - **理由**：一次性覆盖序幕／第一幕物理与暗蚀战斗及十日日程全部法术、治疗、护盾、豁免、重击与倒地。核心原型参考 `patch-gg/pixelfx` 的硬色阶 + 加法辉光 + 4×4 Bayer 抖动 + 白热高光帧技法，冷门元素复用对应原型并通过 11 套元素色带动态变色，严控代码体量。
4. **正常模式下完全替换旧几何特效，保留清晰信息读数与无障碍回退**
   - **理由**：`pixelfx` 自带颜色缓冲与加法辉光，叠加旧的 `drawSweep` 直线、`drawRing` 圆环与 `drawSpark` 圆点会显杂乱。正常模式全面替换为像素特效，继续保留高清伤害／状态跳字、受击闪白后仰、命中顿帧（`holdUntil`）与震屏；开启 `reducedMotion` 时回退到原有简洁圆环表现。
5. **所有战斗特效强制从浮现小人身上释放，而非下方西洋棋子**
   - **理由**：战斗演出时参与单位会从棋子上方浮现 `80×80` 像素小人（`TOP_PAD = 84`）。特效系统显式区分三类小人锚点：
     - **手部前伸点（`hand`）**：`(footX + sign(dx) * 20, footY - 40)`，用于弹道、喷火、射线、挥砍起手；
     - **躯干中心（`torso`）**：`(footX, footY - 36)`，用于受击爆裂、爪痕、重击星爆；
     - **脚底光圈（`feet`）**：`(footX, footY - 2)`，用于治疗光柱、护盾法阵、豁免涟漪与倒地消散。
     无 `BattleChoreography` 的旧调试模式仍向后兼容 `unitAnchor`。
6. **主爆发卡现有演出节奏，余烟火星不锁玩家操作**
   - **理由**：核心打击与命中爆发严格卡在 `chess-performance.ts` 既定接触窗口内，并统一消费虚拟时钟（支持 1×/2×/4× 倍速与顿帧定格）。演出锁定结束后不硬清屏，允许残余黑烟与火星在后台自然淡出；换场、重试或 `dispose()` 时立即彻底清理。
7. **验证与同步要求**
   - **理由**：按项目规则完成 `npm run typecheck`、`npm test`、`npm run build`（含 Pages 构建）与实机浏览器验收后，连同本决策文档同步提交并推送至 `yeklongdi/dimensional-war-game-source`。

## 14 个核心原型与 `FeedbackCue` 映射表

| 模块 | 原型 | 覆盖事件 / 风格 / 元素 |
| :--- | :--- | :--- |
| `fx-melee.ts` | `swordSlash` | `melee` 物理与元素剑光挥砍 |
| `fx-melee.ts` | `fistImpact` | `fist` 男高徒手与武术附赠拳风冲击 |
| `fx-melee.ts` | `clawSwipe` | `necrotic` 暗蚀近战（黑色人形爪击） |
| `fx-melee.ts` | `rangedTracer` | `ranged` 金属装置／弓箭曳光弹道与未命中偏斜 |
| `fx-spells.ts` | `fireJet` | `fire` 火焰箭／燃烧之手流火与黑烟火星 |
| `fx-spells.ts` | `frostBurst` | `cold` 冷冻射线冰锥与冰晶爆裂 |
| `fx-spells.ts` | `lightningArc` | `lightning` 电爪／闪电分叉电弧 |
| `fx-spells.ts` | `arcaneMissile` | `force` 魔法飞弹弧线光弹与奥术拖尾 |
| `fx-spells.ts` | `toxicSplash` | `acid` / `poison` 酸液飞溅与毒气喷射气泡烟雾 |
| `fx-spells.ts` | `radiantBurst` | `radiant` / `thunder` / `psychic` 星芒脉冲与通用元素爆裂 |
| `fx-status.ts` | `critBurst` | 天然 20 重击叠加白热星爆与速度线 |
| `fx-status.ts` | `healPillar` | `heal` 受疗小人脚底光环与上升光粒 |
| `fx-status.ts` | `wardShield` | `ward` 护盾／临时 HP 六角护罩 & `save` 豁免涟漪 |
| `fx-status.ts` | `downDissolve` | `down` 倒地／击败像素烟尘消散 |
