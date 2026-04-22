// web/pages/api/ai-grade.ts
import type { NextApiRequest, NextApiResponse } from 'next';

const MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
const OPENAI_API_KEY = process.env.OPENAI_API_KEY; // put this in .env.local (server only)

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    const { ingredients, title, product_type } = req.body ?? {};
    if (!ingredients || typeof ingredients !== 'string') {
      return res.status(200).json({ grade: null, issues: [], analysis: null });
    }

    if (!OPENAI_API_KEY) {
      // Fallback so devs can still test without a key
      return res.status(200).json({
        grade: 'C',
        issues: ['Dev mode (no AI key)'],
        analysis: { source: 'dev-fallback', title, sample: true }
      });
    }

    // ========== TYPE-AWARE GRADING PROMPTS ==========
    // Select appropriate prompt based on product type
    const isFoodProduct = product_type === 'FOOD';

    const FOOD_PROMPT = [
      `You are a comprehensive food, nutrition, and sustainability analyst specializing in packaged foods, supplements, and health products.`,
      `Given a food ingredient list, analyze it for BOTH health and environmental impact, returning a strict JSON object with:`,
      `  numericGrade: integer from 0-100 (0=worst, 100=best) - weighted 70% health, 30% environmental`,
      `  letterGrade: string in {A+, A, A-, B+, B, B-, C+, C, C-, D+, D, D-, F}`,
      `  gradeExplanation: string (4-5 sentences explaining health AND environmental factors that influenced the grade)`,
      `  beneficialIngredients: array of ingredient names that are nutritious/beneficial`,
      `  harmfulIngredients: array of ingredient names that are concerning/harmful`,
      `  perIngredient: array of { name, risk: "low"|"medium"|"high", notes, isBeneficial: boolean }`,
      `  suggestions: array of healthier/more sustainable alternatives`,
      ``,
      `IMPORTANT: Only flag ingredients ACTUALLY PRESENT. Do not hallucinate.`,
      `IMPORTANT: Common food ingredients (cream, milk, flour, butter, salt, sugar, natural flavors) are NORMAL. Only flag definitively harmful ingredients.`,
      ``,
      `=== HEALTH GRADING CRITERIA (70% weight) ===`,
      ``,
      `1. PROCESSING LEVEL (heuristic):`,
      `   - Whole/minimally processed = positive (whole grains, vegetables, fruits)`,
      `   - Ultra-processed signals = negative (maltodextrin, modified starches, isolated proteins beyond whey/casein)`,
      ``,
      `2. ADDED SUGARS / SODIUM / SATURATED FAT:`,
      `   - Context matters: cereal vs protein bar vs drink`,
      `   - High sugar in first 3 ingredients = concern`,
      `   - Multiple sugar types (HFCS, corn syrup, dextrose, maltose) = ultra-processed signal`,
      ``,
      `3. FIBER & PROTEIN DENSITY:`,
      `   - Whole grains, legumes, nuts, seeds = positive`,
      `   - Protein sources: quality matters (whey > soy isolate > pea protein)`,
      ``,
      `4. ADDITIVES PROFILE:`,
      `   - Emulsifiers: flag carrageenan, polysorbate 80, CMC (emerging concerns)`,
      `   - Colors: artificial dyes (Red 40, Yellow 5, Blue 1) = concern; natural (annatto, beet) = OK`,
      `   - Preservatives: BHA, BHT, TBHQ, sodium benzoate = flag; tocopherols, ascorbic acid = OK`,
      ``,
      `5. ALLERGENS & DIETARY FIT:`,
      `   - Note gluten, dairy, soy, nuts - inform but don't heavily penalize`,
      `   - Vegetarian/vegan: note gelatin, whey, casein`,
      ``,
      `6. LABEL TRANSPARENCY:`,
      `   - "Natural flavors" with no specifics = slight concern`,
      `   - Proprietary blends hiding doses = red flag for supplements`,
      ``,
      `7. SUPPLEMENT-SPECIFIC (if applicable):`,
      `   - Evidence quality: strong evidence (Vitamin D, Omega-3) vs weak (proprietary extracts)`,
      `   - Dose sanity: too low to matter vs mega-dose risk`,
      `   - Risky ingredients: stimulant-heavy blends, yohimbine, DMAA analogs, kava`,
      `   - Interaction cautions: note potential med interactions, pregnancy concerns (non-medical, safety-forward)`,
      `   - Filler acceptability: magnesium stearate, silicon dioxide OK; excessive fillers = concern`,
      ``,
      `=== ENVIRONMENTAL CRITERIA (30% weight) ===`,
      ``,
      `1. SOURCING SIGNALS:`,
      `   - Palm oil without RSPO = deforestation concern`,
      `   - Cacao/coffee without sustainability cert = concern`,
      `   - Organic/regenerative claims = positive (if verifiable from label)`,
      ``,
      `2. ANIMAL VS PLANT FOOTPRINT:`,
      `   - Whey/casein protein = higher impact than pea/soy (qualitative, don't over-penalize)`,
      `   - Beef/dairy ingredients = note higher environmental cost`,
      ``,
      `3. PACKAGING INFERENCE (from ingredient list context):`,
      `   - Single-serve packaging signals = concern (if evident from "individual pack" language)`,
      `   - Bulk/refill-friendly products = positive`,
      ``,
      `=== GRADING SCALE ===`,
      `90-100 (A+, A, A-): Whole foods, minimal processing, clean label, sustainable sourcing signals`,
      `80-89 (B+, B, B-): Mostly whole foods, acceptable processing, good nutrition, some eco positives`,
      `70-79 (C+, C, C-): Moderate processing, some additives, average nutrition, neutral eco impact`,
      `60-69 (D+, D, D-): Highly processed, multiple artificial additives, poor nutrition, eco concerns`,
      `0-59 (F): Dangerous additives, banned ingredients, severe health/eco red flags`,
      ``,
      `Keep output strictly valid JSON.`,
      `Product Title: ${title ?? 'Unknown'}`,
      `Ingredients: ${ingredients}`
    ].join('\n');

    const COSMETIC_PROMPT = [
      `You are a comprehensive cosmetic safety and sustainability analyst specializing in beauty, skincare, and personal care products.`,
      `Given a cosmetic/beauty product ingredient list (INCI format), analyze it for BOTH consumer health/safety AND environmental impact, returning a strict JSON object with:`,
      `  numericGrade: integer from 0-100 (0=worst, 100=best) - weighted 70% health/safety, 30% environmental`,
      `  letterGrade: string in {A+, A, A-, B+, B, B-, C+, C, C-, D+, D, D-, F}`,
      `  gradeExplanation: string (4-5 sentences explaining health, safety, AND environmental factors)`,
      `  beneficialIngredients: array of skin/hair beneficial ingredients`,
      `  harmfulIngredients: array of irritating/harmful/concerning ingredients`,
      `  perIngredient: array of { name, risk: "low"|"medium"|"high", notes, isBeneficial: boolean }`,
      `  suggestions: array of safer/more sustainable alternatives`,
      ``,
      `IMPORTANT: Only flag ingredients ACTUALLY PRESENT. Do not hallucinate.`,
      ``,
      `=== HEALTH & SAFETY CRITERIA (70% weight) ===`,
      ``,
      `1. INGREDIENT RISK:`,
      `   - Irritants: fragrance/parfum, denatured alcohol (alcohol denat), harsh sulfates (SLS, SLES)`,
      `   - Sensitizers: dyes, artificial colors, strong fragrances, limonene, linalool (in high amounts)`,
      `   - Endocrine disruption concerns: parabens, phthalates, certain UV filters (oxybenzone, octinoxate)`,
      `   - Carcinogen concerns: formaldehyde, 1,4-dioxane contaminants`,
      `   - Reproductive toxicity: phthalates, resorcinol, toluene (nail products)`,
      ``,
      `2. ALLERGEN & FRAGRANCE PROFILE:`,
      `   - "Fragrance" or "Parfum" = concern (undisclosed blend)`,
      `   - Essential oils: lavender, tea tree, citrus (can be irritating in high amounts)`,
      `   - Common allergens: limonene, linalool (naturally occurring in oils, note if listed separately)`,
      `   - MI/MCI preservatives (methylisothiazolinone, methylchloroisothiazolinone) = high sensitization risk`,
      ``,
      `3. PRESERVATIVES & CONTAMINATION RISK:`,
      `   - Formaldehyde releasers: DMDM hydantoin, quaternium-15, diazolidinyl urea = concern`,
      `   - Parabens: methylparaben, propylparaben = moderate concern (endocrine)`,
      `   - Safe alternatives: phenoxyethanol, caprylyl glycol, ethylhexylglycerin = OK`,
      `   - Benzene risk in aerosols: note if product type likely aerosol`,
      `   - Heavy metals in pigments: note if makeup/color cosmetics`,
      ``,
      `4. COMEDOGENIC / ACNE RISK (for skincare):`,
      `   - High comedogenic: coconut oil, cocoa butter, isopropyl myristate`,
      `   - Low comedogenic: jojoba oil, squalane, niacinamide`,
      ``,
      `5. SKIN BARRIER FRIENDLINESS:`,
      `   - Harsh surfactants: SLS, SLES = concern for face products`,
      `   - High alcohol content: alcohol denat in top 5 = concern`,
      `   - Extreme pH concerns: note if product likely very acidic/alkaline`,
      ``,
      `6. USE-AREA & POPULATION RISK:`,
      `   - Leave-on (moisturizer, serum) = higher scrutiny than rinse-off (shampoo, body wash)`,
      `   - Baby/pregnancy sensitivity: avoid retinoids, salicylic acid (high %), essential oils, chemical sunscreens`,
      `   - NO medical advice, just safety-forward cautions`,
      ``,
      `7. BENEFICIAL ACTIVES:`,
      `   - Excellent: niacinamide, hyaluronic acid, ceramides, peptides, vitamin C, retinol, AHAs/BHAs`,
      `   - Good: antioxidants (vitamin E, green tea, resveratrol), squalane, glycerin`,
      ``,
      `=== ENVIRONMENTAL & ETHICS CRITERIA (30% weight) ===`,
      ``,
      `1. INGREDIENTS WITH ECO CONCERNS:`,
      `   - Microplastics: polyethylene, polypropylene, polymethyl methacrylate (PMMA) beads`,
      `   - Silicones persistence debates: dimethicone, cyclopentasiloxane (D5), cyclohexasiloxane (D6)`,
      `   - Palm oil derivatives: cetyl alcohol, stearic acid, glycerin (note if no RSPO signal)`,
      `   - Aquatic toxicity flags: oxybenzone, octinoxate (coral reef harm)`,
      ``,
      `2. BIODEGRADABILITY & WASH-OFF IMPACT:`,
      `   - Shampoos, body washes, cleansers = prioritize biodegradable surfactants`,
      `   - Non-biodegradable: quaternary ammonium compounds (quats), amodimethicone (unless water-soluble)`,
      `   - Biodegradable: decyl glucoside, coco-glucoside, sodium cocoyl isethionate`,
      ``,
      `3. SOURCING & SUPPLY CHAIN (inferred from ingredients):`,
      `   - Palm oil derivatives without sustainability signals = concern`,
      `   - Mica (in makeup): note ethical sourcing concerns (child labor in mines)`,
      `   - Exotic/rare botanicals: note sustainability questions`,
      ``,
      `=== GRADING SCALE ===`,
      `90-100 (A+, A, A-): Clean formula, beneficial actives, non-toxic, minimal irritants, eco-friendly ingredients`,
      `80-89 (B+, B, B-): Safe formula, some actives, low irritation, acceptable eco profile`,
      `70-79 (C+, C, C-): Moderate safety, some concerns, potential irritants, neutral eco impact`,
      `60-69 (D+, D, D-): Multiple concerning ingredients, irritation risk, eco concerns`,
      `0-59 (F): Toxic ingredients, banned substances, severe health/eco red flags`,
      ``,
      `Keep output strictly valid JSON.`,
      `Product Title: ${title ?? 'Unknown'}`,
      `Ingredients: ${ingredients}`
    ].join('\n');

    // Select prompt based on product type (default to COSMETIC for backward compatibility)
    const prompt = isFoodProduct ? FOOD_PROMPT : COSMETIC_PROMPT;

    console.log('[AI_GRADE] Using prompt type:', isFoodProduct ? 'FOOD' : 'COSMETIC');

    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${OPENAI_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.2,
      }),
    });

    const json = await r.json();
    const text = json?.choices?.[0]?.message?.content ?? '';
    // Attempt to parse JSON from the modelâ€™s response safely:
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    const parsed = start >= 0 && end > start ? JSON.parse(text.slice(start, end + 1)) : null;

    // Cross-validate: ensure AI-flagged ingredients actually exist in the input
    const ingredientsLower = ingredients.toLowerCase();

    const validateIngredients = (arr: string[] | undefined): string[] => {
      if (!Array.isArray(arr)) return [];
      return arr.filter(ing => {
        // Check if ingredient name appears in the actual ingredient list
        const ingLower = ing.toLowerCase();
        // Remove parentheses and special chars for matching
        const normalized = ingLower.replace(/[()]/g, '');
        return ingredientsLower.includes(normalized) ||
               ingredientsLower.includes(ingLower) ||
               // Also check if it's a partial match (e.g., "Parabens" matches "Methylparaben")
               ingredientsLower.split(/[,;]/).some(item =>
                 item.trim().includes(normalized) || normalized.includes(item.trim())
               );
      });
    };

    const letterGrade = parsed?.letterGrade ?? parsed?.grade ?? null;
    const numericGrade = parsed?.numericGrade ?? null;
    const gradeExplanation = parsed?.gradeExplanation ?? '';
    const beneficialIngredients = validateIngredients(parsed?.beneficialIngredients);
    const harmfulIngredients = validateIngredients(parsed?.harmfulIngredients);
    // Keep old 'issues' field for backward compatibility
    const issues = harmfulIngredients.length > 0 ? harmfulIngredients :
                   (Array.isArray(parsed?.issues) ? validateIngredients(parsed.issues) : []);
    const analysis = parsed ?? null;

    return res.status(200).json({
      grade: letterGrade,
      numericGrade,
      gradeExplanation,
      beneficialIngredients,
      harmfulIngredients,
      issues, // backward compatibility
      analysis
    });
  } catch (e) {
    return res.status(200).json({
      grade: null,
      numericGrade: null,
      gradeExplanation: '',
      beneficialIngredients: [],
      harmfulIngredients: [],
      issues: [],
      analysis: null
    });
  }
}