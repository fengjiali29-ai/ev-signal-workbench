# EV Signal Workbench

> 浏览器端新能源汽车电池健康（SOH）与高密度时序信号可视化分析 / 数据质量审计工作台  
> **Vue 3 + TypeScript + Vite + ECharts + Web Worker + Vitest + Playwright**

[![CI & Pages](https://github.com/fengjiali29-ai/ev-signal-workbench/actions/workflows/ci.yml/badge.svg)](https://github.com/fengjiali29-ai/ev-signal-workbench/actions/workflows/ci.yml)

**在线体验（GitHub Pages）**：`https://fengjiali29-ai.github.io/ev-signal-workbench/`（在仓库 Settings -> Pages 开启 GitHub Actions 部署后生效）

---

## 项目背景与解决的问题

在新能源汽车电池健康状态（SOH）分析与工业时序信号处理中，常见两个工程痛点：
1. **前端渲染瓶颈**：单次充放电或高频传感采样常达 3 万 ~ 10 万+ 点，直接塞进图表容易造成页面掉帧甚至卡死；
2. **数据质量与分析割裂**：实车 CSV 数据经常存在 UTF-8 BOM、缺失值（`NaN`）、列截断、时间戳乱序和传感器毛刺，传统脚本缺乏直观的可视化交互与自动化审计报告。

本项目完全在浏览器端运行，无需独立后端即可完成**大体积 CSV 解析、LTTB 保真降采样、Web Worker 离屏信号处理（移动平均滤波 / 残差 Z-Score 异常检测 / Radix-2 FFT 频谱分析）以及自动化数据质量审计（QA Audit）**。

---

## 核心特性

- **高性能波形渲染（LTTB 降采样）**
  - 实现 Largest-Triangle-Three-Buckets（LTTB）算法，在 100,000 点高频压测波形下可压缩 98%+ 渲染点数同时保留关键波峰波谷，实时量化展示 Worker 计算耗时与 Canvas 渲染延迟。
- **Web Worker 离屏计算**
  - 将 CSV 解析、滤波、FFT 与异常检测全部移出主线程（附带单元测试降级回退策略），保障交互缩放不卡顿。
- **信号与电池分析能力**
  - 内置 3 份真实新能源电池数据集（高频充放电波形、里程-SOH 衰减曲线、多模态 SOH 预测误差评估集）+ 1 份 100K 采样点谐波与异常注入基准集；
  - 支持拖拽上传任意本地 CSV 文件；
  - 实时滑动窗口均值滤波（前缀和 $O(N)$ 实现）、Hann 窗 Radix-2 Cooley-Tukey FFT 幅值谱与 Top-5 主频识别、统计分位数（Min / P50 / P95 / P99 / Max / RMS）分布直方图。
- **数据质量审计（QA）与全链路自动化测试**
  - 自动检测缺失单元格、列数截断、横轴非单调回退、恒定卡死通道，输出 0–100 质量评分（`PASS / WARN / FAIL`）与可导出 JSON 审计报告；
  - 配套 **Vitest 单元测试**（LTTB、CSV 容错审计、FFT 频率精度、异常毛刺检出）+ **Playwright E2E UI 自动化测试** + **GitHub Actions CI/CD**。

---

## 架构设计

```mermaid
flowchart LR
    A["内置 EV 数据集 / 拖拽 CSV"] --> B["Web Worker (signalWorker.ts)"]
    B --> C["CSV 容错解析 & QA 评分"]
    B --> D["O(N) 移动平均滤波 & Z-Score 异常检测"]
    B --> E["Hann 窗 Radix-2 FFT 频谱分析"]
    B --> F["LTTB 视觉保真降采样"]
    C --> G["QA 审计与异常清单"]
    D --> H["ECharts Canvas 主波形"]
    F --> H
    E --> I["频谱 / 直方图分析视图"]
```

---

## 本地运行与测试

```bash
# 安装依赖
npm install

# 本地开发
npm run dev

# 类型检查
npm run typecheck

# 单元测试（Vitest）
npm run test:unit

# 生产构建
npm run build

# 端到端 UI 自动化测试（Playwright）
npx playwright install chromium
npm run test:e2e
```

---

## 目录结构

```text
ev-signal-workbench/
├── .github/workflows/ci.yml        # 类型检查 + 单测 + 构建 + Playwright E2E + Pages 部署
├── public/samples/                 # 内置 EV 电池真实样例数据
├── src/
│   ├── components/                 # TimeSeriesChart / SpectrumChart / HistogramChart
│   ├── composables/                # useSignalEngine (Web Worker RPC 封装)
│   ├── data/                       # 内置数据集配置 & 100K 基准波形生成器
│   ├── types/                      # 完整 TypeScript 类型定义
│   ├── utils/                      # lttb.ts / csvParser.ts / signalProcessing.ts
│   └── workers/                    # signalWorker.ts 离屏计算线程
└── tests/
    ├── unit/                       # Vitest 单元测试
    └── e2e/                        # Playwright E2E 测试
```

---

## 开源数据致谢

内置 EV 电池样例数据来源于公开发表的研究数据集：  
Liu, H., Li, C., Hu, X. et al. *Multi-modal framework for battery state of health evaluation using open-source electric vehicle data*. Nature Communications 16, 1137 (2025).
