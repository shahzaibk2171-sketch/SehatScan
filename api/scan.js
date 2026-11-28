export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  const apiKey = (process.env.GROQ_API_KEY || "").trim();
  const model = (process.env.GROQ_MODEL || "qwen/qwen3.8-27b").trim();

  if (!apiKey) {
    return res.status(500).json({
      error: "Server configuration error: GROQ_API_KEY is not set in environment variables."
    });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: "Invalid JSON request body." });
    }
  }

  const { imageBase64, healthConditions = [] } = body || {};
  if (!imageBase64 || typeof imageBase64 !== "string") {
    return res.status(400).json({ error: "Missing imageBase64 in request body." });
  }

  const imageUrl = imageBase64.startsWith("data:")
    ? imageBase64
    : `data:image/jpeg;base64,${imageBase64}`;

  const conditionsList = Array.isArray(healthConditions) && healthConditions.length > 0
    ? healthConditions.join(", ")
    : "None selected (General wellness check)";

  const userPrompt = `Inspect the attached packaged food label photo carefully. Read the actual printed product name, ingredients list, and nutrition facts table from the image.

User's Saved Health Conditions: ${conditionsList}

Return ONLY a valid JSON object with EXACTLY these keys:
{
  "product_name": "Short exact product name read from label (e.g. 'Lay's Classic Salted' or 'Sting Energy Drink'), or 'Packaged Food Product' if brand name is absent",
  "halal_status": "Must start with 'No Haram ingredient found' OR 'Haram / Doubtful Ingredient Detected' followed by a concise factual reason based on actual ingredients (gelatin, pork, lard, alcohol, carmine E120, E471/E472, rennet, etc.).",
  "custom_warning": "Evaluate the actual ingredients and nutrition values against the user's saved conditions (${conditionsList}). If the product harms any of the user's conditions, it MUST start with: 'As you're a [Condition] patient, this product is harmful/dangerous for you because...' citing the exact ingredient or number from the photo. Otherwise clearly explain why it is safe or compatible.",
  "nutrition_breakdown": [
    { "item": "Sugar | Fat | Oil | Sodium | Acidity", "value": "exact value or ingredient from label", "level": "Normal | Moderate | Dangerous" }
  ],
  "harmful_ingredients": [
    { "name": "Additive or harmful ingredient name", "risk": "Moderate | High", "reason": "1-line simple explanation of why it is harmful" }
  ],
  "suggestion": "Practical Desi health advice in simple English/Roman Urdu tailored to this food item and the user's health profile."
}

CRITICAL RULES:
1. "product_name": Keep it short and clear (2-5 words) suitable for a scan history list.
2. "nutrition_breakdown": ONLY include nutrients (Sugar, Fat, Oil, Sodium, Acidity, etc.) that are ACTUALLY printed or clearly present on the label. Do NOT output any 'Not Found', 'Not listed', or 'N/A' rows.
3. "harmful_ingredients": Scan the ENTIRE ingredient list for ANY harmful additive beyond basic nutrients—such as artificial colors (Tartrazine/E102, Allura Red/E129, Sunset Yellow/E110), artificial sweeteners (Aspartame, Acesulfame K, Sucralose), harmful preservatives (Sodium Benzoate, Potassium Sorbate, BHA/BHT, TBHQ), MSG (E621), hydrogenated/palm oil, high caffeine, or excessive acidity regulators. Return [] if none are detected.
4. If the image is unreadable or not a food label, set "halal_status": "Haram / Doubtful Ingredient Detected - Image could not be read clearly" and explain in "custom_warning".`;

  const requestPayload = {
    model,
    temperature: 0.15,
    max_completion_tokens: 1600,
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content: "You are SehatScan, an expert food ingredient & clinical nutrition analyst. Respond strictly with valid JSON only."
      },
      {
        role: "user",
        content: [
          { type: "text", text: userPrompt },
          { type: "image_url", image_url: { url: imageUrl } }
        ]
      }
    ]
  };

  if (/qwen|deepseek|gpt-oss/i.test(model)) {
    requestPayload.reasoning_format = "hidden";
  }

  try {
    const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`
      },
      body: JSON.stringify(requestPayload)
    });

    const groqData = await groqRes.json().catch(() => ({}));

    if (!groqRes.ok) {
      return res.status(groqRes.status).json({
        error: groqData?.error?.message || `Groq API failed with HTTP ${groqRes.status}`
      });
    }

    const rawContent = groqData?.choices?.[0]?.message?.content;
    if (!rawContent) {
      return res.status(502).json({ error: "Groq Vision returned an empty response." });
    }

    const cleanedJson = rawContent
      .replace(/<think>[\s\S]*?<\/think>/gi, "")
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();

    const parsed = JSON.parse(cleanedJson);
    return res.status(200).json(parsed);
  } catch (err) {
    return res.status(500).json({
      error: err?.message || "Unexpected server error while scanning food label."
    });
  }
}