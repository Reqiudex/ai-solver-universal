require('dotenv').config();
const { GoogleGenerativeAI } = require("@google/generative-ai");
// Node 20 ya tiene fetch global

async function testAPIs() {
  console.log("--- TEST DE APIS ---");
  
  // 1. Test Gemini Directo
  try {
    const genAI = new GoogleGenerativeAI(process.env.GOOGLE_API_KEY);
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
    const result = await model.generateContent("Respond ONLY with the word OK.");
    console.log("✅ Gemini Directo: OK - Resp:", result.response.text().trim());
  } catch (err) {
    console.error("❌ Gemini Directo FALLÓ:", err.stack || err.message);
  }

  // 2. Test OpenRouter
  try {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "google/gemini-2.0-flash-exp:free",
        messages: [{ role: "user", content: "Say OK" }]
      })
    });
    const data = await response.json();
    if (response.ok) {
      console.log("✅ OpenRouter: OK - Resp:", data.choices[0].message.content.trim());
    } else {
      console.error("❌ OpenRouter FALLÓ:", data.error || data);
    }
  } catch (err) {
    console.error("❌ OpenRouter FALLÓ (Excepción):", err.message);
  }
}

testAPIs();
