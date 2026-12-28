# DoughBro React Web App - Status & Roadmap

## Currently Working On

## Recently Completed
- [x] Added separate GitHub Actions deployments for dev on master pushes and manually triggered production frontend deploys, using checked-in Firebase config files and environment-specific deploy credentials.
- [x] Removed dashboard customization, applied multi-subperiod selection across all analytics, and corrected timeline spacing and week-of-Monday labels.
- [x] Fixed dashboard KPI styling and net-spend refund calculations; added 20–100 row pagination, category labels/colors, multi-period chart selection, explicit timeframe units, and pointer cursors.
- [x] Standardized route components and filenames: Dashboard, TransactionsPage, and CategoriesPage.
- [x] Replaced the former categorization Dashboard route with the Spending Dashboard and renamed the categorization workspace to Transactions.
- [x] Added responsive spending trends with timeframe navigation, rolling comparisons, category analysis, an interactive subperiod chart, transaction filters, and saved dashboard preferences.
- [x] Rebuilt responsive login and signup experience and added first-name collection for email signup.
- [x] Added frontend profile creation calls for new email and Google accounts.
- [x] Added a hidden-transaction drop target and corrected transaction card layout and typography.
- [x] Standardized the dashboard around a minimalist white, black, and purple accent palette.
- [x] Added local transaction card editing with deferred persistence on category drop.
- [x] Seed default categories at account creation and improved dashboard category paging controls.
- [x] Added default category initialization and dashboard category paging.
- [x] Added color selection to the shared category details modal.
- [x] Added shared category details modal with transaction history, renaming, and deletion.
- [x] Added category management page with category list and add-category modal.
- [x] Added standardized category color classes for the 16-color backend palette.
- [x] Added dashboard navigation to category management.
- [x] Moved Plaid and transaction API calls into typed service modules under `/src/services`.
- [x] Added shared API response/request interfaces under `/src/types`.
- [x] Split auth context and hook modules for cleaner component exports.
- [x] Initialized React + TypeScript + Vite project in `DoughBro/Frontend/React`.
- [x] Configured Tailwind CSS and Shadcn UI component library.
- [x] Implemented Firebase Authentication context and login UI (`/src/context/AuthContext.tsx`).
- [x] Established REST API service wrapper (`/src/lib/apiClient.ts`) with Bearer token interception.
- [x] Deployed app to to Google Cloud run with CI/CD pipeline.
- [x] Created unstyled dashboard page for testing.

## Active Technical Stack & State
- **Login Flow:** Firebase Auth handles user login and JWT issuance in `/src/components/Login.tsx`
- **Auth Flow:** React gets JWT from Firebase -> Sends in API headers to .NET Backend.
- **Plaid Link Flow:** React handles Plaid Link flow in `/src/components/PlaidLinkButton.tsx` -> Sends public token to backend for exchange.
- **Category Management Flow:** React loads categories and palette usage through `/src/services/categoryService.ts`.

## Known Bugs / Tech Debt
