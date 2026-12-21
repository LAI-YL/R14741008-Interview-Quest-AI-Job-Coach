# Interview Quest – AI Job Coach

> R14741008｜生成式 AI 期末專案

面試冒險：AI 求職教練 —— 以復古 RPG 遊戲包裝的 AI 履歷產生、履歷健檢與模擬面試系統。

- 前端：`index.html`（單一網頁遊戲）
- 後端：`api/chat.js`（Vercel Serverless Function，把 Prompt 轉給 Groq）
- AI 模型：Groq `openai/gpt-oss-120b`（履歷、鑑定、結算）／`openai/gpt-oss-20b`（面試追問、出題）

## 部署
1. 把這個資料夾的檔案放到 GitHub repository。
2. 在 Vercel 匯入該 repository。
3. Settings → Environment Variables 新增 `GROQ_API_KEY`（Groq API Key 只放這裡，不放進程式碼）。
4. Deploy。
