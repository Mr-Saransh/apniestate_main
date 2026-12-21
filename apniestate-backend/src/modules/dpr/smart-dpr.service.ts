import { prisma } from "../../lib/prisma";

export interface SmartDprMaterialSuggestion {
  inventory_item_id: string;
  material_id: string;
  material_name: string;
  suggested_quantity: number;
  unit: string;
  available_quantity: number;
  source: "explicit" | "inferred";
  confidence: number;
  notes?: string;
}

export interface SmartDprMilestoneSuggestion {
  milestone_id: string;
  name: string;
  status: "IN_PROGRESS" | "COMPLETED";
  completion_percentage: number;
  notes?: string;
}

export interface SmartDprAnalysisResult {
  summary: string;
  work_completed: string;
  corrected_text?: string;
  work_in_progress?: string | null;
  tomorrow_plan?: string | null;
  reasons_for_delay?: string | null;
  safety_observations?: string | null;
  quality_observations?: string | null;
  weather?: string | null;
  temperature?: number | null;
  completion_percentage?: number | null;
  milestone_suggestion?: SmartDprMilestoneSuggestion | null;
  material_suggestions: SmartDprMaterialSuggestion[];
  unmatched_materials: Array<{
    material_name: string;
    quantity?: number;
    unit?: string;
    reason: string;
  }>;
  is_fallback?: boolean;
}

const STOCK_IN_TYPES = ["IN", "GRN_RECEIPT", "RETURN", "TRANSFER_IN"];
const STOCK_OUT_TYPES = ["OUT", "MATERIAL_ISSUE", "DAMAGE", "TRANSFER_OUT"];

const GEMINI_MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite"];

/**
 * Calls Gemini API with model fallback and retries.
 */
async function callGeminiApi(prompt: string, apiKey: string): Promise<any> {
  let lastError: any = null;

  for (const model of GEMINI_MODELS) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: 0.1,
            },
          }),
        });

        if (res.status === 200) {
          const json = await res.json();
          const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) {
            return JSON.parse(text);
          }
        }

        const errBody = await res.text();
        console.warn(`[SmartDPR] Gemini call failed (${model}, attempt ${attempt + 1}, status ${res.status}): ${errBody.slice(0, 200)}`);
        
        // Wait 1s before retry if 503 or 429
        if (res.status === 503 || res.status === 429) {
          await new Promise((r) => setTimeout(r, 1000));
        } else {
          break; // Try next model for other status codes (e.g. 404)
        }
      } catch (err: any) {
        lastError = err;
        console.warn(`[SmartDPR] Gemini network error (${model}, attempt ${attempt + 1}):`, err.message);
        await new Promise((r) => setTimeout(r, 800));
      }
    }
  }

  throw lastError || new Error("All Gemini models temporarily unavailable");
}

/**
 * Aggressively deduplicate stuttered/repeated words and phrases in speech text.
 * Handles patterns like "sofa set sofa set sofa set" -> "sofa set",
 * "force force sofa" -> "force sofa", "today we we we used" -> "today we used", etc.
 */
function deduplicateStutteredText(raw: string): string {
  let text = raw;

  // 1. Remove immediately repeated single words ("we we we" -> "we", "the the" -> "the")
  text = text.replace(/\b(\w+)(?:\s+\1)+\b/gi, '$1');

  // 2. Remove repeated 2-word phrases ("sofa set sofa set" -> "sofa set")
  let prev = '';
  let iters = 0;
  while (prev !== text && iters < 8) {
    prev = text;
    text = text.replace(/\b([a-zA-Z0-9]+(?:\s+[a-zA-Z0-9]+){0,3})\s+\1\b/gi, '$1');
    iters++;
  }

  // 3. Remove partial stutter restarts: "today we used 4 so today we used 4 sofa" -> "today we used 4 sofa"
  const words = text.split(/\s+/);
  if (words.length > 6) {
    for (let windowSize = Math.min(5, Math.floor(words.length / 2)); windowSize >= 3; windowSize--) {
      const prefix = words.slice(0, windowSize).join(' ').toLowerCase();
      const restText = words.slice(windowSize).join(' ').toLowerCase();
      const restartIdx = restText.indexOf(prefix);
      if (restartIdx !== -1) {
        const wordsBeforeRestart = restText.slice(0, restartIdx).split(/\s+/).filter(Boolean).length;
        text = words.slice(windowSize + wordsBeforeRestart).join(' ');
        break;
      }
    }
  }

  // 4. Collapse multiple spaces
  text = text.replace(/\s{2,}/g, ' ');

  return text.trim();
}

function normalizeSpokenNumbers(raw: string): string {
  let text = raw;

  // Convert Indian and English spoken number words
  const numberWords: Record<string, string> = {
    zero: "0",
    one: "1",
    two: "2",
    three: "3",
    four: "4",
    five: "5",
    six: "6",
    seven: "7",
    eight: "8",
    nine: "9",
    ten: "10",
    twenty: "20",
    thirty: "30",
    forty: "40",
    fifty: "50",
    sixty: "60",
    seventy: "70",
    eighty: "80",
    ninety: "90",
    hundred: "100",
    thousand: "1000",
    // Hindi
    ek: "1",
    do: "2",
    teen: "3",
    chaar: "4",
    char: "4",
    paanch: "5",
    panch: "5",
    chhah: "6",
    che: "6",
    saat: "7",
    aath: "8",
    ath: "8",
    nau: "9",
    das: "10",
    gyarah: "11",
    barah: "12",
    pandrah: "15",
    bees: "20",
    pachas: "50",
    sau: "100",
    hazaar: "1000",
    hazar: "1000",
  };

  for (const [word, digit] of Object.entries(numberWords)) {
    text = text.replace(new RegExp(`\\b${word}\\b`, "gi"), digit);
  }

  // Handle common speech recognition phonetic mishearings in site dictation
  // "force" misheard instead of "4" (e.g. "force sofa set" -> "4 sofa set", "force cement bags")
  text = text.replace(/\b(?:force|forth|fourth)\s+(?=(?:sofa|cement|bag|brick|door|window|box|ton|truck|worker|labour|labor|tile|pipe|steel|rebar|sariya|set|pcs|nos|kg|units?|item)\b)/gi, "4 ");
  text = text.replace(/\bforce\s+sofa\b/gi, "4 sofa");

  // "for" misheard instead of "4" (when not followed by time/preposition words)
  text = text.replace(/\bfor\s+(?!(?:today|tomorrow|delay|work|inspection|approval)\b)(?=[a-zA-Z])/gi, "4 ");

  // "to" / "too" misheard instead of "2"
  text = text.replace(/\b(?:to|too)\s+(?=(?:sofa|cement|bag|brick|door|window|box|ton|truck|worker|labour|labor|tile|pipe|steel|rebar|sariya)\b)/gi, "2 ");

  // "please don't" / "pleased on" / "please on" misheard instead of "placed on"
  text = text.replace(/\b(?:please don't|please on|pleased on|pleased)\s+(?=(?:second|first|third|fourth|ground|\d+(?:st|nd|rd|th)?|2nd|1st|3rd|4th|site|floor|room|hall|wall|roof|slab|terrace|tower)\b)/gi, "placed on ");

  // "second force" / "first force" -> "... floor"
  text = text.replace(/\b(second|first|third|fourth|ground)\s+force\b/gi, "$1 floor");

  // Deduplicate stuttered speech
  text = deduplicateStutteredText(text);

  return text.trim();
}

/**
 * Intelligent local regex fallback when Gemini is unavailable.
 */
const KNOWN_UNITS_SET = new Set([
  'bags', 'bag', 'tons', 'ton', 'pcs', 'pc', 'nos', 'no', 'kg', 'kgs',
  'cans', 'can', 'trucks', 'truck', 'boxes', 'box', 'brass',
  'litres', 'liters', 'ltr', 'cft', 'sqft', 'sqm', 'meters', 'meter', 'm'
]);

const MATERIAL_SYNONYMS: Record<string, string[]> = {
  steel: ['rebar', 'tmt', 'sariya', 'rod'],
  sariya: ['rebar', 'tmt', 'steel'],
  rebar: ['steel', 'tmt', 'sariya'],
  eent: ['brick', 'bricks', 'red bricks'],
  int: ['brick', 'bricks', 'red bricks'],
  bricks: ['brick', 'eent', 'red bricks'],
  brick: ['bricks', 'eent', 'red bricks'],
  cement: ['opc', 'ppc', 'cement'],
  sofa: ['sofa set'],
};

/**
 * Intelligent multi-item extraction fallback when Gemini is unavailable.
 */
function localRuleBasedFallback(
  text: string,
  siteInventory: Array<{ id: string; material_id: string; name: string; unit: string; availableStock: number }>,
  milestones: Array<{ id: string; name: string; progress_percentage: number | null }>
): SmartDprAnalysisResult {
  const normalizedText = normalizeSpokenNumbers(text);
  const lower = normalizedText.toLowerCase();

  // Summary
  const summary = normalizedText.length > 120 ? normalizedText.slice(0, 117) + "..." : normalizedText;
  const work_completed = normalizedText;

  // Weather extraction
  let weather = "Sunny";
  if (lower.includes("rain") || lower.includes("baarish")) weather = "Rainy";
  else if (lower.includes("cloud") || lower.includes("baadal")) weather = "Cloudy";
  else if (lower.includes("hot") || lower.includes("dhoop")) weather = "Sunny";

  // Temperature extraction
  const tempMatch = normalizedText.match(/(\d{1,2})\s*(?:°\s*C|degrees|degree|celsius)/i);
  const temperature = tempMatch ? parseFloat(tempMatch[1]) : null;

  // Milestone matching
  let milestone_suggestion: SmartDprMilestoneSuggestion | null = null;
  for (const m of milestones) {
    const mLower = m.name.toLowerCase();
    const words = mLower.split(/\s+/).filter((w) => w.length > 3);
    const matchesWord = words.some((w) => lower.includes(w));
    if (lower.includes(mLower) || matchesWord) {
      const isCompleted = lower.includes("complete") || lower.includes("done") || lower.includes("finish") || lower.includes("khatam");
      milestone_suggestion = {
        milestone_id: m.id,
        name: m.name,
        status: isCompleted ? "COMPLETED" : "IN_PROGRESS",
        completion_percentage: isCompleted ? 100 : Math.min(100, (m.progress_percentage || 0) + 20),
        notes: "Matched from site update keyword",
      };
      break;
    }
  }

  // --- MULTI-ITEM EXTRACTION ---
  // Insert delimiter before any number that follows a word (e.g. "sofa set 10 cement 5 doors" -> "sofa set , 10 cement , 5 doors")
  const delimited = normalizedText.replace(/([a-zA-Z])\s+([0-9]+(?:\.[0-9]+)?)\s+([a-zA-Z])/g, '$1 , $2 $3');
  const rawParts = delimited.split(/[,;&|\n]|\b(?:and|aur|plus|along with|as well as|or|ya)\b/gi);

  const parsedClauses: Array<{ qty: number; unit: string; name: string }> = [];
  for (const part of rawParts) {
    const trimmed = part.trim();
    if (!trimmed) continue;

    // Pattern 1: [qty] [unit]? [name]
    let m = trimmed.match(/^([0-9]+(?:\.[0-9]+)?)\s*(?:of\s+)?([a-zA-Z].*)$/i);
    if (m) {
      const qty = parseFloat(m[1]);
      let rest = m[2].trim();
      const words = rest.split(/\s+/);
      let unit = 'units';

      if (words.length > 1 && KNOWN_UNITS_SET.has(words[0].toLowerCase())) {
        unit = words[0].toLowerCase();
        rest = words.slice(1).join(' ').replace(/^of\s+/i, '');
      } else if (words.length > 1 && KNOWN_UNITS_SET.has(words[words.length - 1].toLowerCase())) {
        unit = words[words.length - 1].toLowerCase();
        rest = words.slice(0, -1).join(' ');
      }

      rest = rest.replace(/\b(?:consumed|used|lagaya|lagaye|dala|hai|h|done|work|today|aaj)\b/gi, '').trim();
      if (rest) parsedClauses.push({ qty, unit, name: rest });
      continue;
    }

    // Pattern 2: [name] [qty] [unit]?
    m = trimmed.match(/^([a-zA-Z].*?)\s+([0-9]+(?:\.[0-9]+)?)(?:\s+([a-zA-Z]+))?$/i);
    if (m) {
      const qty = parseFloat(m[2]);
      let rest = m[1].trim();
      let unit = m[3] && KNOWN_UNITS_SET.has(m[3].toLowerCase()) ? m[3].toLowerCase() : 'units';
      rest = rest.replace(/\b(?:consumed|used|lagaya|lagaye|dala|hai|h|done|work|today|aaj)\b/gi, '').trim();
      if (rest) parsedClauses.push({ qty, unit, name: rest });
      continue;
    }
  }

  const material_suggestions: SmartDprMaterialSuggestion[] = [];
  const unmatched_materials: SmartDprAnalysisResult["unmatched_materials"] = [];
  const matchedInventoryIds = new Set<string>();

  for (const item of parsedClauses) {
    const itemNameLower = item.name.toLowerCase();
    const itemWords = itemNameLower.split(/\s+/).filter((w) => w.length >= 3);

    let bestMatch: (typeof siteInventory)[0] | null = null;
    let bestScore = 0;

    for (const inv of siteInventory) {
      if (matchedInventoryIds.has(inv.material_id)) continue;
      const invLower = inv.name.toLowerCase();
      let score = 0;

      if (invLower === itemNameLower) {
        score = 100;
      } else if (invLower.includes(itemNameLower) || itemNameLower.includes(invLower)) {
        score = 80;
      } else {
        const invWords = invLower.split(/[\s\-_]+/).filter((w) => w.length >= 3 && !['main', 'wall', 'beams', 'beam'].includes(w));
        for (const iw of itemWords) {
          if (invWords.includes(iw)) score = Math.max(score, 60);
          if (iw.endsWith('s') && invWords.includes(iw.slice(0, -1))) score = Math.max(score, 60);
          if (invWords.some((w) => w + 's' === iw)) score = Math.max(score, 60);
          if (MATERIAL_SYNONYMS[iw]) {
            for (const syn of MATERIAL_SYNONYMS[iw]) {
              if (invWords.includes(syn) || invLower.includes(syn)) score = Math.max(score, 50);
            }
          }
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestMatch = inv;
      }
    }

    if (bestMatch && bestScore >= 50) {
      matchedInventoryIds.add(bestMatch.material_id);
      material_suggestions.push({
        inventory_item_id: bestMatch.id,
        material_id: bestMatch.material_id,
        material_name: bestMatch.name,
        suggested_quantity: item.qty,
        unit: item.unit !== 'units' ? item.unit : bestMatch.unit,
        available_quantity: bestMatch.availableStock,
        source: "explicit",
        confidence: 0.95,
        notes: `Detected ${item.qty} from "${item.name}"`,
      });
    } else {
      unmatched_materials.push({
        material_name: item.name,
        quantity: item.qty,
        unit: item.unit,
        reason: "Material not available in this site's inventory.",
      });
    }
  }

  return {
    summary,
    work_completed,
    corrected_text: normalizedText,
    work_in_progress: null,
    tomorrow_plan: null,
    reasons_for_delay: null,
    safety_observations: null,
    quality_observations: null,
    weather,
    temperature,
    completion_percentage: milestone_suggestion ? milestone_suggestion.completion_percentage : 100,
    milestone_suggestion,
    material_suggestions,
    unmatched_materials,
    is_fallback: true,
  };
}

/**
 * Main Smart DPR analysis engine.
 * Understands voice transcripts or typed text, extracts work details,
 * and proposes material consumption and milestone progression.
 */
export async function analyzeSmartDpr(
  text: string,
  siteId: string,
  projectId?: string
): Promise<SmartDprAnalysisResult> {
  if (!text || !text.trim()) {
    throw new Error("Report text is required for AI analysis");
  }
  if (!siteId) {
    throw new Error("Site ID is required");
  }

  // 1. Fetch Site & Project details
  const site = await prisma.site.findUnique({
    where: { id: siteId },
    include: { project: { select: { id: true, name: true } } },
  });

  if (!site) {
    throw new Error("Site not found");
  }

  const effectiveProjectId = projectId || site.project_id;

  // 2. Fetch live inventory across the site & project pool using canonical InventoryItem.quantity
  const rawInventory = await prisma.inventoryItem.findMany({
    where: effectiveProjectId ? { site: { project_id: effectiveProjectId } } : { site_id: siteId },
    include: {
      material: { select: { id: true, name: true, unit: true, category: true, code: true } },
    },
    orderBy: { updated_at: "desc" },
  });

  const byMat = new Map<string, {
    id: string;
    material_id: string;
    name: string;
    category: string;
    unit: string;
    code: string;
    availableStock: number;
  }>();
  for (const item of rawInventory) {
    const qty = Math.max(0, Number(item.quantity) || 0);
    const existing = byMat.get(item.material_id);
    if (!existing) {
      byMat.set(item.material_id, {
        id: item.id,
        material_id: item.material_id,
        name: item.material.name,
        category: item.material.category || "General",
        unit: item.material.unit,
        code: item.material.code || "",
        availableStock: qty,
      });
    } else {
      byMat.set(item.material_id, {
        ...(item.site_id === siteId ? {
          id: item.id,
          material_id: item.material_id,
          name: item.material.name,
          category: item.material.category || "General",
          unit: item.material.unit,
          code: item.material.code || "",
        } : existing),
        availableStock: existing.availableStock + qty,
      });
    }
  }
  const siteInventory = Array.from(byMat.values());

  // 3. Fetch Milestones for this project
  const milestones = await prisma.milestone.findMany({
    where: { project_id: effectiveProjectId },
    select: { id: true, name: true, status: true, progress_percentage: true, target_date: true },
    orderBy: { target_date: "asc" },
  });

  // 4. Fetch BOQ Items for context
  const boqItems = await prisma.bOQItem.findMany({
    where: { category: { boq: { project_id: effectiveProjectId } } },
    select: { id: true, description: true, unit: true, quantity: true, used_quantity: true },
    take: 30,
  });

  const apiKey = process.env.GEMINI_API_KEY || "AIzaSyAVswtsus_sdSKEyEfl3ugc1rCITuR_dEo";

  // 5. Pre-clean the speech text to remove stutters before sending to AI
  const preCleanedText = normalizeSpokenNumbers(text);

  // 6. Construct the Structured Prompt
  const prompt = `
You are the AI engine for Apni Estate Smart DPR (Daily Progress Report) for Indian construction projects.
A supervisor has entered or spoken the following daily update (may be in English, Hindi, or Hinglish).

RAW SPEECH TRANSCRIPT (may contain stuttering, repeated words, and speech recognition errors):
"""
${text}
"""

PRE-CLEANED VERSION (basic normalization applied, but may still need correction):
"""
${preCleanedText}
"""

PROJECT CONTEXT:
Project: ${site.project?.name || "Construction Project"}
Site: ${site.name}

AVAILABLE SITE INVENTORY (MANDATORY CONSTRAINT: ONLY MATCH FROM THIS LIST. NEVER INVENT ANY MATERIAL!):
${JSON.stringify(
  siteInventory.map((i) => ({
    inventory_item_id: i.id,
    material_id: i.material_id,
    material_name: i.name,
    category: i.category,
    unit: i.unit,
    available_quantity: i.availableStock,
  })),
  null,
  2
)}

CURRENT PROJECT MILESTONES:
${JSON.stringify(
  milestones.map((m) => ({
    milestone_id: m.id,
    name: m.name,
    current_status: m.status,
    current_progress: m.progress_percentage || 0,
  })),
  null,
  2
)}

BOQ REFERENCE:
${JSON.stringify(boqItems.map((b) => ({ description: b.description, unit: b.unit })), null, 2)}

INSTRUCTIONS & RULES:
1. SPEECH RECONSTRUCTION & AUTOCORRECT (MANDATORY):
   - The supervisor spoke or typed this update, often via microphone voice recognition (Web Speech API) on an active construction site.
   - Microphone voice recognition frequently contains acoustic confusion, phonetic mishearings, and repeated stutter loops.
   - Common examples:
     - "force sofa set" / "for sofa set" -> "4 sofa sets" (numbers misheard as "force", "for", "to", "won")
     - "please don't second floor" / "pleased on" -> "placed on second floor"
     - "second force" -> "second floor"
     - repeated duplicate words/phrases like "force force sofa set force sofa set please don't..." -> "4 sofa sets placed on second floor"
     - Hindi words (e.g. "eent" -> "bricks", "sariya" -> "rebar/steel", "chaar" -> "4")
   - In "corrected_text", reconstruct the supervisor's true intended statement into a clean, clear, grammatically correct professional English sentence (e.g. "Placed 4 sofa sets on the second floor").
2. SUMMARY: Write a concise, professional 1-2 sentence executive summary of today's progress based on the reconstructed speech.
3. WORK COMPLETED: Detail the specific construction activities completed today using the clean, corrected speech.
4. WORK IN PROGRESS: Activities ongoing or partially done, or null if none mentioned.
5. TOMORROW PLAN: Planned work or pending tasks for tomorrow, or null if not stated.
6. DELAY REASONS: Any delays, blockers, weather issues, or bottlenecks, or null.
7. SAFETY & QUALITY: Any safety observations or quality remarks, or null.
8. WEATHER & TEMPERATURE: Weather condition (Sunny, Cloudy, Rainy, Hot, Clear, etc.) and temperature in Celsius if stated.
9. MILESTONES:
   - If the update relates to any milestone listed above, suggest the match with status ("IN_PROGRESS" or "COMPLETED") and completion_percentage.
   - If brickwork or activity is stated as "completed", mark milestone as COMPLETED with 100%.
10. MATERIAL CONSUMPTION (CRITICAL - MULTIPLE ITEMS SUPPORT):
   - The supervisor may report ONE or MULTIPLE items (e.g. "4 sofa set and 10 cement bags and 5 wooden planks", "4 sofa set 10 cement 5 doors", "500 bricks, 100 kg rebar and 4 sofa set").
   - You MUST extract EVERY SINGLE item mentioned in the text.
   - For EACH mentioned item:
     - Check if it matches any item in "AVAILABLE SITE INVENTORY" (match intelligent synonyms: e.g. "bricks" matches "150mm Main Wall - Red Bricks", "rebar" or "steel" matches "8mm TMT Rebar", "sofa" matches "sofa set", "cement" matches "OPC Cement").
     - If matched in inventory: add to material_suggestions with proper inventory_item_id, material_id, material_name, suggested_quantity, unit.
     - If mentioned but NOT in "AVAILABLE SITE INVENTORY": DO NOT omit it! Add it to unmatched_materials with material_name, quantity, unit, and reason: "Material not available in this site's inventory."
   - DO NOT combine separate items into one. Extract each item as a separate entry!
11. Return strictly a JSON object matching this schema:
{
  "corrected_text": "string (Clean, reconstructed speech free of phonetic stutters)",
  "summary": "string",
  "work_completed": "string",
  "work_in_progress": "string or null",
  "tomorrow_plan": "string or null",
  "reasons_for_delay": "string or null",
  "safety_observations": "string or null",
  "quality_observations": "string or null",
  "weather": "string or null",
  "temperature": number or null,
  "completion_percentage": number or null,
  "milestone_suggestion": {
    "milestone_id": "string",
    "name": "string",
    "status": "IN_PROGRESS" | "COMPLETED",
    "completion_percentage": number,
    "notes": "string"
  } or null,
  "material_suggestions": [
    {
      "inventory_item_id": "string",
      "material_id": "string",
      "material_name": "string",
      "suggested_quantity": number,
      "unit": "string",
      "available_quantity": number,
      "source": "explicit" | "inferred",
      "confidence": number,
      "notes": "string"
    }
  ],
  "unmatched_materials": [
    {
      "material_name": "string",
      "quantity": number or null,
      "unit": "string or null",
      "reason": "Material not available in this site's inventory."
    }
  ]
}
`;

  try {
    const rawAiResult = await callGeminiApi(prompt, apiKey);

    // 6. Strict Server-Side Validation of AI Output
    const validatedMaterials: SmartDprMaterialSuggestion[] = [];
    const unmatched = Array.isArray(rawAiResult.unmatched_materials) ? [...rawAiResult.unmatched_materials] : [];

    if (Array.isArray(rawAiResult.material_suggestions)) {
      for (const sug of rawAiResult.material_suggestions) {
        // Find matching site inventory item by ID or exact material_id
        const matchedInv = siteInventory.find(
          (inv) =>
            inv.id === sug.inventory_item_id ||
            inv.material_id === sug.material_id ||
            inv.name.toLowerCase() === (sug.material_name || "").toLowerCase()
        );

        if (matchedInv && Number(sug.suggested_quantity) > 0) {
          validatedMaterials.push({
            inventory_item_id: matchedInv.id,
            material_id: matchedInv.material_id,
            material_name: matchedInv.name,
            suggested_quantity: Number(sug.suggested_quantity),
            unit: matchedInv.unit,
            available_quantity: matchedInv.availableStock,
            source: sug.source === "inferred" ? "inferred" : "explicit",
            confidence: typeof sug.confidence === "number" ? Math.min(1, Math.max(0, sug.confidence)) : 0.9,
            notes: sug.notes || undefined,
          });
        } else if (sug.material_name) {
          unmatched.push({
            material_name: sug.material_name,
            quantity: sug.suggested_quantity || null,
            unit: sug.unit || null,
            reason: "Material not available in this site's inventory.",
          });
        }
      }
    }

    // Validate milestone suggestion
    let validMilestone: SmartDprMilestoneSuggestion | null = null;
    if (rawAiResult.milestone_suggestion?.milestone_id) {
      const match = milestones.find((m) => m.id === rawAiResult.milestone_suggestion.milestone_id);
      if (match) {
        validMilestone = {
          milestone_id: match.id,
          name: match.name,
          status: rawAiResult.milestone_suggestion.status === "COMPLETED" ? "COMPLETED" : "IN_PROGRESS",
          completion_percentage: Number(rawAiResult.milestone_suggestion.completion_percentage) || 100,
          notes: rawAiResult.milestone_suggestion.notes,
        };
      }
    }

    const cleanTranscript = rawAiResult.corrected_text || normalizeSpokenNumbers(text);

    return {
      corrected_text: cleanTranscript,
      summary: rawAiResult.summary || cleanTranscript.slice(0, 100),
      work_completed: rawAiResult.work_completed || cleanTranscript,
      work_in_progress: rawAiResult.work_in_progress || null,
      tomorrow_plan: rawAiResult.tomorrow_plan || null,
      reasons_for_delay: rawAiResult.reasons_for_delay || null,
      safety_observations: rawAiResult.safety_observations || null,
      quality_observations: rawAiResult.quality_observations || null,
      weather: rawAiResult.weather || "Sunny",
      temperature: rawAiResult.temperature ? Number(rawAiResult.temperature) : null,
      completion_percentage: validMilestone ? validMilestone.completion_percentage : rawAiResult.completion_percentage || null,
      milestone_suggestion: validMilestone,
      material_suggestions: validatedMaterials,
      unmatched_materials: unmatched,
      is_fallback: false,
    };
  } catch (err: any) {
    console.warn("[SmartDPR] Gemini failed or returned error, applying smart local fallback:", err?.message || err);
    return localRuleBasedFallback(text, siteInventory, milestones);
  }
}
