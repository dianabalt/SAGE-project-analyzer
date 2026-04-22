// web/pages/api/find-deals.ts
import type { NextApiRequest, NextApiResponse } from 'next';
import { getSupabaseServer } from '../../lib/supabaseServer';
import { getAuthenticatedUser } from '../../lib/authHelper';
import * as cheerio from 'cheerio';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';

// Retailer domain mapping
const RETAILER_MAP: Record<string, string> = {
  amazon: 'Amazon',
  walmart: 'Walmart',
  target: 'Target',
  costco: 'Costco',
  ebay: 'eBay',
  etsy: 'Etsy',
  sephora: 'Sephora',
  ulta: 'Ulta',
  dermstore: 'DermStore',
  skinstore: 'SkinStore',
  lookfantastic: 'LookFantastic',
  cultbeauty: 'Cult Beauty',
  spacenk: 'Space NK',
  beautylish: 'Beautylish',
  revolve: 'Revolve',
  nordstrom: 'Nordstrom',
  macys: "Macy's",
  bloomingdales: "Bloomingdale's",
  iherb: 'iHerb',
  vitacost: 'Vitacost',
  vitaminshoppe: 'Vitamin Shoppe',
  gnc: 'GNC',
  swansonvitamins: 'Swanson',
  bodybuilding: 'Bodybuilding.com',
  healthdesigns: 'Health Designs',
  wholefoods: 'Whole Foods',
  kroger: 'Kroger',
  safeway: 'Safeway',
  instacart: 'Instacart',
  thrive: 'Thrive Market'
};

// Unit normalization mapping
const UNIT_NORMALIZER: Record<string, string> = {
  'fl oz': 'fl oz', 'fluid ounce': 'fl oz', 'fluid ounces': 'fl oz',
  'oz': 'oz', 'ounce': 'oz', 'ounces': 'oz',
  'ml': 'ml', 'milliliter': 'ml', 'milliliters': 'ml',
  'l': 'l', 'liter': 'l', 'liters': 'l',
  'g': 'g', 'gram': 'g', 'grams': 'g',
  'kg': 'kg', 'kilogram': 'kg', 'kilograms': 'kg',
  'lb': 'lb', 'lbs': 'lb', 'pound': 'lb', 'pounds': 'lb',
  'count': 'count', 'ct': 'count', 'tablets': 'count', 'capsules': 'count', 'pills': 'count',
  'pack': 'pack'
};

// Retailer-specific price selectors
const RETAILER_PRICE_SELECTORS: Record<string, ($: cheerio.CheerioAPI) => string> = {
  'Amazon': ($) => $('.a-price .a-offscreen').first().text() ||
                   $('#priceblock_ourprice').text() ||
                   $('#priceblock_dealprice').text() ||
                   $('.a-price-whole').first().text(),
  'Walmart': ($) => $('[itemprop="price"]').attr('content') ||
                    $('[data-testid="price-wrap"]').text() ||
                    $('.price-characteristic').text() ||
                    $('span[class*="price"]').first().text(),
  'Target': ($) => $('[data-test="product-price"]').text() ||
                   $('[data-test*="price"]').first().text() ||
                   $('span[class*="Price"]').first().text(),
  'Sephora': ($) => $('[data-at="price"]').text() ||
                    $('.css-1va3q1n').text() ||
                    $('span[class*="price"]').first().text(),
  'Ulta': ($) => $('.ProductPricingPanel__price').text() ||
                 $('[class*="ProductPrice"]').first().text()
};

// Extract size from product title (handles oz, fl oz, ml, count, etc.)
function extractSize(title: string): { value: number; unit: string } | null {
  // Try to extract size with unit
  // Examples: "3 oz", "3 fl oz", "100 ml", "30 count", "2.5oz", "1.7 FL OZ"
  const sizePatterns = [
    /(\d+(?:\.\d+)?)\s*(fl\.?\s*oz|fluid ounce|fluid ounces)/i,  // Fluid ounces
    /(\d+(?:\.\d+)?)\s*(oz|ounce|ounces)(?!\s*count)/i,          // Regular ounces (not count)
    /(\d+(?:\.\d+)?)\s*(ml|milliliter|milliliters)/i,            // Milliliters
    /(\d+(?:\.\d+)?)\s*(l|liter|liters)/i,                       // Liters
    /(\d+(?:\.\d+)?)\s*(g|gram|grams)/i,                         // Grams
    /(\d+(?:\.\d+)?)\s*(kg|kilogram|kilograms)/i,                // Kilograms
    /(\d+(?:\.\d+)?)\s*(lb|lbs|pound|pounds)/i,                  // Pounds
    /(\d+)\s*[-/]\s*pack/i,                                       // Pack size
    /(\d+)\s*(count|ct|tablets|capsules|pills)/i,                // Count
  ];

  for (const pattern of sizePatterns) {
    const match = title.match(pattern);
    if (match) {
      const value = parseFloat(match[1]);
      let unit = match[2].toLowerCase().trim().replace(/\./g, ''); // Remove dots

      // Normalize units
      unit = UNIT_NORMALIZER[unit] || unit;

      return { value, unit };
    }
  }

  return null;
}

// Calculate price per unit (normalized)
function calculatePricePerUnit(price: number | null, size: { value: number; unit: string } | null): number | null {
  if (!price || !size || size.value <= 0) return null;

  // Normalize to common units for comparison
  let normalizedSize = size.value;

  // Convert to fluid ounces or ounces for liquids/weights
  if (size.unit === 'ml') normalizedSize = size.value / 29.5735; // ml to fl oz
  else if (size.unit === 'l') normalizedSize = (size.value * 1000) / 29.5735; // l to fl oz
  else if (size.unit === 'g') normalizedSize = size.value / 28.3495; // g to oz
  else if (size.unit === 'kg') normalizedSize = (size.value * 1000) / 28.3495; // kg to oz
  else if (size.unit === 'lb') normalizedSize = size.value * 16; // lb to oz

  return price / normalizedSize;
}

// Format size for display
function formatSize(size: { value: number; unit: string }): string {
  return `${size.value} ${size.unit}`;
}

// Extract key product identifiers (brand, product line, shade/color) for precise matching
function extractProductIdentifiers(title: string): {
  brand?: string;
  productLine?: string;
  shade?: string;
  keyTokens: string[];
} {
  const titleLower = title.toLowerCase();

  // Extract brand (first 1-2 words that are capitalized)
  const brandMatch = title.match(/^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/);
  const brand = brandMatch?.[1];

  // Extract shade/color (often after a comma or in quotes)
  let shade: string | undefined;
  const shadePatterns = [
    /,\s*([A-Za-z\s]+(?:Black|Brown|Beige|Nude|Red|Pink|Blue|Green|Bronze|Gold|Silver|Clear|Natural))/i,
    /"([^"]+)"/,
    /\b(Blackest Black|Very Black|Black Brown|Soft Black|Deep Brown|Natural|Nude)\b/i,
  ];
  for (const pattern of shadePatterns) {
    const match = title.match(pattern);
    if (match) {
      shade = match[1].trim();
      break;
    }
  }

  // Extract product line (key middle words between brand and type)
  // Remove brand, common product types, and shade to get the product line
  const productLine = title
    .replace(brand || '', '')
    .replace(shade || '', '')
    .replace(/\b(mascara|lipstick|foundation|concealer|blush|eyeliner|eyeshadow|powder|cream|lotion|serum|cleanser|moisturizer|sunscreen|balm|gloss|primer)\b/gi, '')
    .replace(/\b(washable|waterproof|longwear|matte|satin|sheer|shimmer|hydrating|volumizing)\b/gi, '')
    .replace(/[,\(\)]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Key tokens for matching (brand + product line + shade)
  const keyTokens: string[] = [];
  if (brand) keyTokens.push(brand.toLowerCase());
  if (productLine) productLine.split(/\s+/).forEach(t => t.length > 2 && keyTokens.push(t.toLowerCase()));
  if (shade) keyTokens.push(shade.toLowerCase());

  return { brand, productLine, shade, keyTokens };
}

// Check if a search result matches the original product identifiers
function matchesProductIdentifiers(
  resultTitle: string,
  originalIdentifiers: { brand?: string; productLine?: string; shade?: string; keyTokens: string[] }
): boolean {
  const resultLower = resultTitle.toLowerCase();

  // Must match brand (if we have one)
  if (originalIdentifiers.brand && !resultLower.includes(originalIdentifiers.brand.toLowerCase())) {
    return false;
  }

  // Must match product line (if we have one)
  if (originalIdentifiers.productLine) {
    const lineTokens = originalIdentifiers.productLine.toLowerCase().split(/\s+/).filter(t => t.length > 2);
    // At least 30% of product line tokens must match (relaxed for better cross-retailer matching)
    // Different retailers use different naming conventions, so we're lenient here
    const matchedTokens = lineTokens.filter(token => resultLower.includes(token));
    if (lineTokens.length > 0 && matchedTokens.length < lineTokens.length * 0.3) {
      return false;
    }
  }

  // If we have a shade, result should ideally match it (but we're more lenient here since retailers vary)
  // We'll log a warning but not reject
  if (originalIdentifiers.shade && !resultLower.includes(originalIdentifiers.shade.toLowerCase())) {
    console.log(`[DEALS] [WARNING]  Shade mismatch: original="${originalIdentifiers.shade}", result="${resultTitle}"`);
  }

  return true;
}

// Extract product name (remove retailer, price, and size info to get clean name)
function extractProductName(title: string, retailer: string): string {
  // Remove retailer name from beginning if present
  let cleanTitle = title.replace(new RegExp(`^${retailer}\\s*[-:]?\\s*`, 'i'), '');

  // Remove common prefixes like "Buy", "Shop", etc.
  cleanTitle = cleanTitle.replace(/^(buy|shop|get|find)\s+/i, '');

  // Remove price patterns like "$19.99", "Price: $19.99"
  cleanTitle = cleanTitle.replace(/\$\s*\d+(?:\.\d{2})?/g, '');
  cleanTitle = cleanTitle.replace(/price:\s*\$?\s*\d+(?:\.\d{2})?/gi, '');

  // Clean up extra whitespace and hyphens
  cleanTitle = cleanTitle.replace(/\s+[-–—]\s+/g, ' - ').replace(/\s+/g, ' ').trim();

  return cleanTitle;
}

// Extract price from text (handles $19.99, 19.99, $1,299.99, etc.)
function extractPrice(text: string): number | null {
  // Remove common text that might interfere
  const cleanText = text.replace(/[a-zA-Z]/g, ' ');

  const patterns = [
    /\$\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/,  // $1,299.99
    /(\d{1,4}\.\d{2})/,                        // 19.99
    /(\d{1,3}(?:,\d{3})+)/,                    // 1,299
    /(\d+)/                                     // 123
  ];

  for (const pattern of patterns) {
    const match = cleanText.match(pattern);
    if (match) {
      const num = parseFloat(match[1].replace(/,/g, ''));
      if (num >= 1 && num <= 10000) return num;
    }
  }

  return null;
}

// Check if URL is a direct product page (not a category/search page)
function isDirectProductUrl(url: string): boolean {
  const urlLower = url.toLowerCase();

  // Amazon product pages have /dp/ or /gp/product/
  if (urlLower.includes('amazon.com') && (urlLower.includes('/dp/') || urlLower.includes('/gp/product/'))) {
    return true;
  }

  // Walmart product pages have /ip/ (item page)
  if (urlLower.includes('walmart.com') && urlLower.includes('/ip/')) {
    return true;
  }

  // Target product pages have /p/ or /-A-
  if (urlLower.includes('target.com') && (urlLower.includes('/p/') || urlLower.includes('/-a-'))) {
    return true;
  }

  // Sephora product pages have /product/
  if (urlLower.includes('sephora.com') && urlLower.includes('/product/')) {
    return true;
  }

  // Ulta product pages have /p/ or /productId/
  if (urlLower.includes('ulta.com') && (urlLower.includes('/p/') || urlLower.includes('/productid/'))) {
    return true;
  }

  // Generic product URL indicators
  if (urlLower.match(/\/(product|item|p|pd|dp)\//) || urlLower.match(/\/[A-Z0-9]{8,}/)) {
    return true;
  }

  // Reject obvious category/search pages
  if (urlLower.match(/\/(browse|category|search|shop|all-products|catalog|c\/)/)) {
    return false;
  }

  // If unsure, allow it (we'll validate by fetching)
  return true;
}

// Extract price from HTML page (retailer-specific selectors)
async function extractPriceFromPage(url: string, retailer: string): Promise<number | null> {
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(10000) // 10 second timeout
    });

    if (!response.ok) return null;

    const html = await response.text();
    const $ = cheerio.load(html);

    // Try retailer-specific selectors first
    const selectorFn = RETAILER_PRICE_SELECTORS[retailer];
    let priceText = selectorFn ? selectorFn($) : '';

    // Fallback: try generic price selectors
    if (!priceText) {
      priceText = $('[itemprop="price"]').attr('content') ||
                  $('[property="product:price:amount"]').attr('content') ||
                  $('.price').first().text() ||
                  $('[class*="price"]').first().text();
    }

    if (priceText) {
      return extractPrice(priceText);
    }

    return null;
  } catch (error) {
    console.error(`[DEALS] Error fetching price from ${url}:`, error);
    return null;
  }
}

// Search for shopping deals using Tavily and extract actual prices
async function searchShoppingDeals(
  productName: string,
  originalDomain: string | null = null,
  originalUrl: string | null = null
): Promise<any[]> {
  const key = process.env.SEARCH_API_KEY || '';
  if (!key) {
    console.log('[DEALS] No Tavily API key configured');
    return [];
  }

  try {
    // Extract product identifiers for precise matching
    const originalIdentifiers = extractProductIdentifiers(productName);
    console.log('[DEALS] Original product identifiers:', {
      brand: originalIdentifiers.brand,
      productLine: originalIdentifiers.productLine,
      shade: originalIdentifiers.shade
    });

    // Build list of domains to search (exclude original domain)
    // Derive from RETAILER_MAP to avoid duplication
    const allDomains = Object.keys(RETAILER_MAP).map(key => `${key}.com`);

    const includeDomains = originalDomain
      ? allDomains.filter(domain => !originalDomain.includes(domain) && !domain.includes(originalDomain))
      : allDomains;

    if (originalDomain && includeDomains.length < allDomains.length) {
      console.log('[DEALS] 🚫 Excluding original domain from search:', originalDomain);
      console.log('[DEALS] [SUCCESS] Searching these retailers:', includeDomains.join(', '));
    }

    // More specific query to get exact product matches
    const query = `"${productName}" buy online`;
    console.log('[DEALS] Tavily search query:', query);

    const response = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${key}`
      },
      body: JSON.stringify({
        query,
        search_depth: 'advanced', // Changed to advanced for better coverage
        max_results: 30, // Increased to get comprehensive results across 25+ retailers
        include_domains: includeDomains
      })
    });

    if (!response.ok) {
      console.log('[DEALS] Tavily error:', response.status);
      return [];
    }

    const data = await response.json();
    const results = data.results || [];

    console.log('[DEALS] Found', results.length, 'search results, filtering for matching products...');

    // Filter for direct product URLs AND matching product identifiers
    const productResults = results.filter((result: any) => {
      // Skip exact same URL as original product
      if (originalUrl && result.url === originalUrl) {
        console.log('[DEALS] [SKIP]  Skipped exact original URL:', result.url);
        return false;
      }

      // Skip results from original domain (additional safety check)
      if (originalDomain) {
        try {
          const resultUrl = new URL(result.url);
          const resultDomain = resultUrl.hostname.replace(/^www\./, '');
          if (resultDomain === originalDomain || resultDomain.includes(originalDomain) || originalDomain.includes(resultDomain)) {
            console.log('[DEALS] [SKIP]  Skipped same domain as original:', resultDomain);
            return false;
          }
        } catch (err) {
          // Invalid URL, skip it
          return false;
        }
      }

      const isProduct = isDirectProductUrl(result.url);
      if (!isProduct) {
        console.log('[DEALS] [SKIP]  Skipped non-product URL:', result.url);
        return false;
      }

      // Check if product matches original identifiers
      const matches = matchesProductIdentifiers(result.title, originalIdentifiers);
      if (!matches) {
        console.log('[DEALS] [SKIP]  Skipped non-matching product:', result.title);
        return false;
      }

      return true;
    });

    console.log('[DEALS] Found', productResults.length, 'matching product pages, extracting prices...');

    // Extract prices from each product page
    // Increased to 15 products to check more retailers (balances coverage vs response time)
    const deals = await Promise.all(
      productResults.slice(0, 15).map(async (result: any) => {
        const url = new URL(result.url);
        const domain = url.hostname.replace('www.', '');

        const retailer = Object.entries(RETAILER_MAP)
          .find(([key]) => domain.includes(key))?.[1] || 'Online Store';

        // Extract size from title (e.g., "3 oz", "100 ml")
        const size = extractSize(result.title);

        // Extract clean product name
        const productName = extractProductName(result.title, retailer);

        // ALWAYS fetch actual page price for accuracy (never trust cached Tavily prices)
        console.log('[DEALS] Fetching real-time price from page:', result.url);
        const price = await extractPriceFromPage(result.url, retailer);

        // Calculate price per unit for comparison
        const pricePerUnit = calculatePricePerUnit(price, size);

        // Format display name with size
        const displayName = size ? `${productName} - ${formatSize(size)}` : productName;

        if (price) {
          const sizeInfo = size ? ` (${formatSize(size)}, $${pricePerUnit?.toFixed(2)}/unit)` : '';
          console.log('[DEALS] [SUCCESS]', retailer, '-', displayName, '- $' + price.toFixed(2) + sizeInfo);
        } else {
          console.log('[DEALS] ⚠️', retailer, '- Could not extract price from page');
        }

        return {
          retailer,
          price,
          deal_url: result.url,
          title: result.title,
          product_name: productName,
          display_name: displayName,
          size: size ? formatSize(size) : null,
          price_per_unit: pricePerUnit,
          description: result.content?.substring(0, 200),
          availability: price ? 'Available' : 'Check website'
        };
      })
    );

    // Filter out deals without prices
    const dealsWithPrices = deals.filter(deal => deal.price !== null);

    console.log('[DEALS] Extracted prices for', dealsWithPrices.length, 'out of', deals.length, 'products');

    // Deduplicate by retailer + URL (prevent showing same product multiple times)
    const uniqueDeals = new Map<string, any>();
    for (const deal of dealsWithPrices) {
      const key = `${deal.retailer}||${deal.deal_url}`;
      if (!uniqueDeals.has(key)) {
        uniqueDeals.set(key, deal);
      } else {
        console.log('[DEALS] [SKIP]  Skipped duplicate:', deal.retailer, '-', deal.display_name);
      }
    }

    const dedupedDeals = Array.from(uniqueDeals.values());
    console.log('[DEALS] After deduplication:', dedupedDeals.length, 'unique deals');

    // If we have at least some deals with prices, return those
    // Otherwise return all deals (user can check prices manually)
    return dedupedDeals.length > 0 ? dedupedDeals : deals;
  } catch (error) {
    console.error('[DEALS] Search error:', error);
    return [];
  }
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { product_id, product_title, product_url } = req.body;

    if (!product_title) {
      return res.status(400).json({ error: 'product_title is required' });
    }

    // Extract original domain for exclusion (to find deals at DIFFERENT retailers)
    let originalDomain: string | null = null;
    let originalPrice: number | null = null;

    if (product_url) {
      try {
        const url = new URL(product_url);
        originalDomain = url.hostname.replace(/^www\./, '');
        console.log('[DEALS] Original product domain:', originalDomain, '(will be excluded from search)');

        // Try to extract price from original product page
        console.log('[DEALS] Extracting price from original product...');
        const retailerName = originalDomain.includes('amazon') ? 'Amazon' :
                           originalDomain.includes('walmart') ? 'Walmart' :
                           originalDomain.includes('target') ? 'Target' :
                           originalDomain.includes('sephora') ? 'Sephora' :
                           originalDomain.includes('ulta') ? 'Ulta' :
                           'Unknown';

        originalPrice = await extractPriceFromPage(product_url, retailerName);

        if (originalPrice) {
          console.log('[DEALS] [SUCCESS] Original product price: $' + originalPrice.toFixed(2));
        } else {
          console.log('[DEALS] ⚠️  Could not extract original product price, will show all deals');
        }
      } catch (err) {
        console.log('[DEALS] Could not parse product URL, proceeding without domain exclusion');
      }
    }

    // Auth check - support both cookie auth (web) and Bearer token (extension)
    const user = await getAuthenticatedUser(req, res);
    if (!user) {
      console.error('[DEALS] No user found - not authenticated');
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const supabase = getSupabaseServer(req, res);

    console.log('[DEALS] Finding deals for:', product_title);

    // Check cache first (if product_id provided)
    if (product_id) {
      const { data: cached } = await supabase
        .from('product_deals')
        .select('*')
        .eq('product_id', product_id)
        .gt('expires_at', new Date().toISOString())
        .order('price', { ascending: true })
        .limit(5);

      if (cached && cached.length > 0) {
        console.log('[DEALS] Returning', cached.length, 'cached deals');
        return res.json({
          success: true,
          deals: cached.map(deal => {
            // Extract size and product name from cached title
            const size = extractSize(deal.product_title || '');
            const productName = extractProductName(deal.product_title || '', deal.retailer);
            const displayName = size ? `${productName} - ${formatSize(size)}` : productName;
            const pricePerUnit = calculatePricePerUnit(deal.price, size);

            return {
              retailer: deal.retailer,
              price: deal.price,
              currency: deal.currency || 'USD',
              deal_url: deal.deal_url,
              availability: deal.availability,
              rating: deal.rating,
              review_count: deal.review_count,
              title: deal.product_title,
              display_name: displayName,
              product_name: productName,
              size: size ? formatSize(size) : null,
              price_per_unit: pricePerUnit
            };
          }),
          cached: true
        });
      }
    }

    // Use Tavily search for reliable results
    // NOTE: Google Shopping scraping was removed due to unreliable pricing
    console.log('[DEALS] Searching with Tavily for accurate results...');
    const deals = await searchShoppingDeals(product_title, originalDomain, product_url);

    if (deals.length === 0) {
      console.log('[DEALS] No deals found');
      return res.json({
        success: true,
        deals: [],
        message: 'No shopping results found. Try searching manually on retailer websites.'
      });
    }

    // Filter to only show deals cheaper than the original product
    let filteredDeals = deals;
    if (originalPrice) {
      filteredDeals = deals.filter(deal => {
        if (!deal.price) return false;
        const isCheaper = deal.price < originalPrice;
        if (!isCheaper) {
          console.log('[DEALS] [SKIP]  Skipped (not cheaper):', deal.retailer, '-', deal.display_name, '- $' + deal.price.toFixed(2), 'vs original $' + originalPrice.toFixed(2));
        }
        return isCheaper;
      });

      console.log('[DEALS] Filtered to', filteredDeals.length, 'deals cheaper than original price of $' + originalPrice.toFixed(2));

      // If no cheaper deals found, return special message
      if (filteredDeals.length === 0) {
        console.log('[DEALS] User already has the best deal!');
        return res.json({
          success: true,
          deals: [],
          message: `You already have the best deal! The current price of $${originalPrice.toFixed(2)} is the lowest we found across multiple retailers.`,
          hasBestDeal: true,
          originalPrice: originalPrice
        });
      }
    }

    // Sort by price per unit (best value first), then by price as fallback
    const getSortValue = (deal: any): [number, number] => [
      deal.price_per_unit ? 0 : 1,  // Prioritize items with per-unit price
      deal.price_per_unit ?? deal.price ?? Infinity
    ];

    filteredDeals.sort((a, b) => {
      const [aPriority, aPrice] = getSortValue(a);
      const [bPriority, bPrice] = getSortValue(b);
      return aPriority !== bPriority ? aPriority - bPriority : aPrice - bPrice;
    });
    const topDeals = filteredDeals.slice(0, 5);

    console.log('[DEALS] Found', topDeals.length, 'deals, sorted by best value');

    // Cache results in database (if product_id provided)
    if (product_id && topDeals.length > 0) {
      const dealRecords = topDeals.map(deal => ({
        product_id,
        product_title: deal.title, // Store the specific deal title (has size info)
        retailer: deal.retailer,
        price: deal.price,
        currency: 'USD',
        deal_url: deal.deal_url,
        availability: deal.availability || 'Unknown',
        search_query: product_title
      }));

      // Insert deals, ignoring duplicates (UNIQUE constraint will handle)
      const { error: insertError } = await supabase
        .from('product_deals')
        .upsert(dealRecords, {
          onConflict: 'product_id,retailer,deal_url',
          ignoreDuplicates: false
        });

      if (insertError) {
        console.error('[DEALS] Cache error:', insertError);
      } else {
        console.log('[DEALS] Cached', topDeals.length, 'deals');
      }
    }

    const responseDeals = topDeals.map(deal => ({
      retailer: deal.retailer,
      price: deal.price,
      currency: 'USD',
      deal_url: deal.deal_url,
      availability: deal.availability || 'Check availability',
      title: deal.title,
      display_name: deal.display_name || deal.product_name || deal.title,
      product_name: deal.product_name,
      size: deal.size,
      price_per_unit: deal.price_per_unit
    }));

    console.log('[DEALS] Returning response with deals:', responseDeals.map(d => ({
      retailer: d.retailer,
      display_name: d.display_name,
      size: d.size,
      price: d.price,
      price_per_unit: d.price_per_unit
    })));

    return res.json({
      success: true,
      deals: responseDeals,
      cached: false
    });

  } catch (error: any) {
    console.error('[DEALS] Error:', error);
    return res.status(500).json({
      error: 'Failed to find deals',
      message: error.message
    });
  }
}
