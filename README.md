# SAGE - Ingredient Analyzer

SAGE is a comprehensive AI-powered ingredient analysis platform that helps users make informed decisions about cosmetics, supplements, and food products. It consists of a Next.js web application and a Chrome extension that work together to scan, analyze, and grade product ingredients.

## Features

- **AI-Powered Ingredient Analysis**: Uses OpenAI GPT-4o-mini to grade products on an A-F scale
- **Multi-Platform Support**: Web app + Chrome extension for seamless scanning
- **Image Scanning**: Upload or capture screenshots of product labels for instant analysis
- **15+ Product Sites Supported**: INCIdecoder, Sephora, Ulta, Amazon, Skinsort, OpenFoodFacts, and more
- **Find Better Alternatives**: Get AI-recommended healthier product alternatives with B+ grades
- **Price Comparison**: Find best deals across retailers (Amazon, Walmart, Target, etc.)
- **Product Type Support**: Cosmetics, skincare, supplements, and food products
- **Ingredient Autocomplete**: Learn from your scan history for faster manual entry
- **Secure Authentication**: Supabase authentication with OTP email verification

## Tech Stack

**Web Application:**
- Next.js 15 (Pages Router)
- TypeScript
- Tailwind CSS
- Supabase (PostgreSQL + Auth)
- OpenAI API (GPT-4o-mini)
- Tavily API (web research fallback)

**Chrome Extension:**
- React 18
- TypeScript
- Vite
- Manifest V3
- Chrome Side Panel API

## Prerequisites

Before setting up this project, you'll need:

1. **Node.js**: Version 18 or higher ([Download](https://nodejs.org/))
2. **npm**: Comes with Node.js
3. **Supabase Account**: Free tier available ([Sign up](https://supabase.com))
4. **OpenAI API Key**: Required for grading ([Get key](https://platform.openai.com/api-keys))
5. **Tavily API Key**: Optional, for web research fallback ([Get key](https://tavily.com))
6. **Git**: For cloning the repository

## Installation & Setup

### 1. Clone the Repository

```bash
git clone https://github.com/YOUR_USERNAME/SAGE-WEB-EX.git
cd SAGE-WEB-EX
```

### 2. Set Up Supabase Database

1. Create a new project at [Supabase Dashboard](https://app.supabase.com)
2. Go to **SQL Editor** and run the migration files in order:
   - `web/database-migrations/supabase-schema.sql`
   - `web/database-migrations/database-schema.sql`
3. Get your project credentials from **Settings → API**:
   - Project URL (looks like: `https://your-project-id.supabase.co`)
   - Anon/Public Key (starts with: `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...`)

### 3. Configure Web Application

```bash
cd web
npm install
```

Create `.env.local` in the `web/` directory:

```bash
# Supabase Configuration
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key-here

# OpenAI Configuration (required)
OPENAI_API_KEY=sk-your-openai-api-key-here
OPENAI_MODEL=gpt-4o-mini

# Tavily Search API (optional - used for web research fallback)
SEARCH_API_KEY=tvly-your-tavily-api-key-here
```

**Important**: Never commit `.env.local` to GitHub! It's already in `.gitignore`.

### 4. Configure Chrome Extension

```bash
cd sage-extension
npm install
```

Edit `sage-extension/src/lib/supabase.ts` (lines 6-9):

```typescript
// Replace these with your actual Supabase credentials
const SUPABASE_URL = 'https://your-project-id.supabase.co';
const SUPABASE_ANON_KEY = 'your-anon-key-here';
```

Edit `sage-extension/src/lib/api.ts` (line 7) if deploying to production:

```typescript
const API_BASE_URL = 'https://your-production-url.com'; // Change from http://localhost:3000
```

### 5. Run the Web Application

```bash
cd web
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### 6. Build and Load the Chrome Extension

```bash
cd sage-extension
npm run build
```

1. Open Chrome and navigate to `chrome://extensions/`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked**
4. Select the `sage-extension/dist/` folder
5. Pin the extension to your toolbar

## Usage

### Web Application

1. **Create an account**: Navigate to `/onboarding` and sign up with email + password
2. **Verify email**: Enter the 6-digit OTP code sent to your email
3. **Dashboard**: Access at `/dashboard` to scan products
4. **Scan methods**:
   - Paste a product URL (Sephora, Ulta, Amazon, etc.)
   - Manually enter product name + ingredients
5. **View results**: See A-F grade, beneficial/harmful ingredients, full analysis
6. **Find alternatives**: Click "Find Better Alternatives" for B+ graded recommendations
7. **Compare prices**: Click "Find Best Deal" for multi-retailer price comparison

### Chrome Extension

1. **Login**: Open extension popup and login with your account
2. **Scan methods**:
   - **Capture Screen**: Take a screenshot of product label (works on any website)
   - **Scan Current Page**: Extract ingredients from current product page
   - **Manual Entry**: Type product name and ingredients
3. **View results**: See grade, ingredient analysis, and safety score
4. **Sync with web app**: All scans automatically save to your account
5. **Open on website**: Click "View on SAGE Website" to see full details

## Project Structure

```
SAGE-WEB-EX/
├── web/                          # Next.js web application
│   ├── pages/                    # Pages Router
│   │   ├── api/                  # API endpoints
│   │   │   ├── extension/        # Extension-specific endpoints
│   │   │   ├── ai-grade.ts       # OpenAI grading endpoint
│   │   │   ├── find-alternatives.ts
│   │   │   ├── find-deals.ts
│   │   │   ├── resolve-ingredients.ts
│   │   │   ├── research-ingredients.ts
│   │   │   └── save-product.ts
│   │   ├── dashboard.tsx         # Main dashboard UI
│   │   ├── login.tsx
│   │   ├── onboarding.tsx
│   │   └── auth/                 # Auth callback pages
│   ├── lib/                      # Core libraries
│   │   ├── ingredientExtract.ts  # DOM parsing for 15+ sites
│   │   ├── looksLikeIngredients.ts
│   │   ├── supabaseClient.ts
│   │   ├── supabaseServer.ts
│   │   └── ...
│   ├── components/               # React components
│   ├── database-migrations/      # Supabase SQL migrations
│   └── .env.local               # Environment variables (not committed)
│
├── sage-extension/               # Chrome extension
│   ├── public/
│   │   └── manifest.json         # Manifest V3 config
│   ├── src/
│   │   ├── popup/                # Extension UI (React)
│   │   │   ├── popup.tsx
│   │   │   └── components/
│   │   ├── content/              # Content scripts
│   │   ├── background/           # Service worker
│   │   └── lib/
│   │       ├── api.ts            # API helpers
│   │       ├── supabase.ts       # Supabase client
│   │       └── storage.ts        # Chrome storage
│   └── dist/                     # Build output
│
├── CLAUDE.md                     # Detailed project documentation
├── README.md                     # This file
└── .gitignore                    # Git ignore rules
```

## API Keys and Security

**CRITICAL**: Never commit API keys to GitHub!

**Protected files** (already in `.gitignore`):
- `web/.env.local` - Contains all sensitive keys
- `.claude/settings.local.json` - Claude Code settings
- `node_modules/`, `dist/`, `.next/` - Build outputs

**Files you MUST edit** (but don't commit with real keys):
- `sage-extension/src/lib/supabase.ts` - Replace placeholder keys
- `sage-extension/src/lib/api.ts` - Update production URL

**Safe to commit**:
- `web/.env.example` - Template with placeholders
- `sage-extension/.env.example` - Template with placeholders

## Database Schema

See `web/database-migrations/` for complete schema. Key tables:

- **products**: Scanned products with grades, ingredients, and analysis
- **product_alternatives**: AI-recommended better alternatives (B+ grades)
- **product_deals**: Price comparisons across retailers (24-hour cache)
- **ingredient_suggestions**: Autocomplete cache from user's scans

All tables have Row Level Security (RLS) enabled - users can only access their own data.

## Deployment

### Web Application (Vercel)

1. Push code to GitHub (with this README)
2. Import project to [Vercel](https://vercel.com)
3. Add environment variables in Vercel dashboard:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `OPENAI_API_KEY`
   - `OPENAI_MODEL`
   - `SEARCH_API_KEY` (optional)
4. Deploy!

### Chrome Extension (Chrome Web Store)

1. Update `API_BASE_URL` in `sage-extension/src/lib/api.ts` to production URL
2. Build extension: `npm run build`
3. Zip the `dist/` folder
4. Submit to [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole)

## Troubleshooting

**Web app won't start:**
- Check all environment variables are set in `.env.local`
- Verify Supabase credentials are correct
- Run `npm install` in `web/` directory

**Extension not working:**
- Rebuild extension: `npm run build` in `sage-extension/`
- Check console logs in extension popup (right-click → Inspect)
- Verify Supabase keys in `supabase.ts` match your project
- Make sure API_BASE_URL points to running dev server or production

**Authentication issues:**
- Verify email is confirmed (check Supabase dashboard)
- Clear extension storage: Chrome DevTools → Application → Storage → Clear
- Check server logs for RLS policy violations

**Image scanning fails:**
- Ensure OpenAI API key is valid and has credits
- Check network tab for 401/403 errors
- Verify image is clear and contains ingredient list

## Development

```bash
# Web app development server
cd web && npm run dev

# Extension development build (with watch mode)
cd sage-extension && npm run dev

# Lint code
cd web && npm run lint

# Build for production
cd web && npm run build
cd sage-extension && npm run build
```

## Contributing

This is a personal project, but suggestions and bug reports are welcome! Please open an issue on GitHub.

## License

MIT License - see LICENSE file for details

## Credits

- Built with Next.js, React, and Supabase
- AI grading powered by OpenAI GPT-4o-mini
- Web research powered by Tavily API
- Ingredient data from INCIdecoder, Skinsort, OpenFoodFacts, and more

## Support

For issues or questions:
1. Check `CLAUDE.md` for detailed technical documentation
2. Review troubleshooting section above
3. Open an issue on GitHub with logs and screenshots

---

**Made with care for ingredient-conscious consumers** 🌿
